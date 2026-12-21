import type {
  PawnIoStatus,
  SensorCategory,
  SensorDeviceType,
  SensorHistoryPoint,
  SensorReading,
  SensorSnapshot,
  SensorStatEntry,
  ThrottlingEvent,
} from '../src/types/ipc.ts';

const DEFAULT_MAX_POINTS = 3600;
const MAX_THROTTLING_EVENTS = 1000;
const CLOCK_DROP_THRESHOLD = 0.2;
const THROTTLE_COOLDOWN_MS = 5000;
const THROTTLE_LOAD_THRESHOLD = 90;
const THROTTLE_TEMP_THRESHOLD = 85;
const CSV_HEADER = 'Timestamp;SensorId;Name;Unit;Value';

const VALID_PAWN_IO_STATUSES = new Set<PawnIoStatus>(['active', 'missing', 'blocked', 'unknown']);
const VALID_CATEGORIES = new Set<SensorCategory>([
  'temperature',
  'voltage',
  'power',
  'fan',
  'clock',
  'load',
  'data',
  'throughput',
  'other',
]);
const VALID_DEVICE_TYPES = new Set<SensorDeviceType>([
  'cpu',
  'gpu',
  'memory',
  'motherboard',
  'storage',
  'controller',
  'other',
]);

interface StatAccumulator {
  entry: SensorStatEntry;
  sum: number;
}

interface DevicePeaks {
  maxLoad: number;
  maxTemp: number;
}

/**
 * Fixed-capacity FIFO circular buffer for sensor history samples.
 */
class CircularBuffer<T> {
  private readonly capacity: number;
  private readonly buffer: Array<T | undefined>;
  private head = 0;
  private size = 0;

  constructor(capacity: number) {
    this.capacity = Math.max(1, Math.floor(capacity));
    this.buffer = new Array<T | undefined>(this.capacity);
  }

  push(item: T): void {
    if (this.size < this.capacity) {
      const tail = (this.head + this.size) % this.capacity;
      this.buffer[tail] = item;
      this.size += 1;
      return;
    }
    this.buffer[this.head] = item;
    this.head = (this.head + 1) % this.capacity;
  }

  toArray(): T[] {
    const result: T[] = new Array<T>(this.size);
    for (let i = 0; i < this.size; i += 1) {
      result[i] = this.buffer[(this.head + i) % this.capacity] as T;
    }
    return result;
  }
}

function escapeCsvField(raw: string): string {
  if (raw.includes(';') || raw.includes('"') || raw.includes('\n') || raw.includes('\r')) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

function normalizeSensorReading(raw: unknown): SensorReading | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || obj.id.length === 0) {
    return null;
  }
  if (typeof obj.value !== 'number' || !Number.isFinite(obj.value)) {
    return null;
  }

  const category: SensorCategory =
    typeof obj.category === 'string' && VALID_CATEGORIES.has(obj.category as SensorCategory)
      ? (obj.category as SensorCategory)
      : 'other';

  const deviceType: SensorDeviceType =
    typeof obj.deviceType === 'string' && VALID_DEVICE_TYPES.has(obj.deviceType as SensorDeviceType)
      ? (obj.deviceType as SensorDeviceType)
      : 'other';

  const reading: SensorReading = {
    id: obj.id,
    deviceId: typeof obj.deviceId === 'string' ? obj.deviceId : '',
    deviceName: typeof obj.deviceName === 'string' ? obj.deviceName : 'Desconhecido',
    deviceType,
    name: typeof obj.name === 'string' ? obj.name : obj.id,
    category,
    value: obj.value,
    unit: typeof obj.unit === 'string' ? obj.unit : '',
  };

  if (typeof obj.throttled === 'boolean') {
    reading.throttled = obj.throttled;
  }

  return reading;
}

/**
 * Parses a single NDJSON line emitted by the native sensor daemon.
 * Returns `null` for empty, truncated, or malformed lines.
 */
export function parseDaemonLine(line: string): SensorSnapshot | null {
  if (typeof line !== 'string') {
    return null;
  }
  const trimmed = line.trim();
  if (trimmed.length === 0) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }

  const obj = parsed as Record<string, unknown>;
  if (typeof obj.ts !== 'number' || !Number.isFinite(obj.ts) || !Array.isArray(obj.sensors)) {
    return null;
  }

  const pawnIoStatus: PawnIoStatus =
    typeof obj.pawnIoStatus === 'string' && VALID_PAWN_IO_STATUSES.has(obj.pawnIoStatus as PawnIoStatus)
      ? (obj.pawnIoStatus as PawnIoStatus)
      : 'unknown';

  const sensors: SensorReading[] = [];
  for (const item of obj.sensors) {
    const normalized = normalizeSensorReading(item);
    if (normalized) {
      sensors.push(normalized);
    }
  }

  return {
    ts: obj.ts,
    pawnIoStatus,
    sensors,
  };
}

function collectDevicePeaks(sensors: SensorReading[]): Map<string, DevicePeaks> {
  const peaksByDevice = new Map<string, DevicePeaks>();

  for (const sensor of sensors) {
    if (sensor.category !== 'load' && sensor.category !== 'temperature') {
      continue;
    }
    const key = sensor.deviceId || sensor.deviceType;
    let peaks = peaksByDevice.get(key);
    if (!peaks) {
      peaks = { maxLoad: -Infinity, maxTemp: -Infinity };
      peaksByDevice.set(key, peaks);
    }
    if (sensor.category === 'load' && sensor.value > peaks.maxLoad) {
      peaks.maxLoad = sensor.value;
    }
    if (sensor.category === 'temperature' && sensor.value > peaks.maxTemp) {
      peaks.maxTemp = sensor.value;
    }
  }

  return peaksByDevice;
}

function inferThrottlingKind(sensor: SensorReading): 'thermal' | 'power' {
  if (sensor.category === 'power' || sensor.name.toLowerCase().includes('power')) {
    return 'power';
  }
  return 'thermal';
}

/**
 * In-memory 3600-point circular sensor history store with O(1) running stats,
 * thermal/power throttling detection, and semicolon-delimited UTF-8 CSV export.
 */
export class SensorHistoryStore {
  private readonly maxPoints: number;
  private readonly history = new Map<string, CircularBuffer<SensorHistoryPoint>>();
  private readonly stats = new Map<string, StatAccumulator>();
  private readonly sessionMaxClock = new Map<string, number>();
  private readonly lastClockDropEmittedAt = new Map<string, number>();
  private readonly lastFlaggedThrottleEmittedAt = new Map<string, number>();
  private readonly throttlingEvents: ThrottlingEvent[] = [];

  constructor(maxPoints = DEFAULT_MAX_POINTS) {
    this.maxPoints = Number.isFinite(maxPoints) && maxPoints >= 1 ? Math.floor(maxPoints) : DEFAULT_MAX_POINTS;
  }

  /**
   * Records a sensor snapshot, updates O(1) statistics, and returns current stats
   * alongside any throttling events detected in this snapshot.
   */
  ingest(snapshot: SensorSnapshot): {
    stats: Record<string, SensorStatEntry>;
    throttlingEvents: ThrottlingEvent[];
  } {
    for (const sensor of snapshot.sensors) {
      if (!Number.isFinite(sensor.value)) {
        continue;
      }
      this.appendHistoryPoint(sensor.id, snapshot.ts, sensor.value);
      this.updateStat(sensor);
    }

    const detected = this.detectThrottling(snapshot);
    for (const event of detected) {
      if (this.throttlingEvents.length >= MAX_THROTTLING_EVENTS) {
        this.throttlingEvents.shift();
      }
      this.throttlingEvents.push(event);
    }

    return {
      stats: this.getAllStats(),
      throttlingEvents: detected,
    };
  }

  /**
   * Returns chronological history points for a sensor, or an empty array if unknown.
   */
  getHistory(sensorId: string): SensorHistoryPoint[] {
    const buffer = this.history.get(sensorId);
    return buffer ? buffer.toArray() : [];
  }

  /**
   * Returns a shallow-cloned map of running statistics keyed by sensor ID.
   */
  getAllStats(): Record<string, SensorStatEntry> {
    const out: Record<string, SensorStatEntry> = {};
    for (const [sensorId, acc] of this.stats.entries()) {
      out[sensorId] = { ...acc.entry };
    }
    return out;
  }

  /**
   * Returns all throttling events recorded during this session.
   */
  getThrottlingEvents(): ThrottlingEvent[] {
    return this.throttlingEvents.map((ev) => ({ ...ev }));
  }

  /**
   * Resets min/avg/max accumulators and session throttling events so the next
   * ingested sample starts a fresh window, while preserving recorded history buffers.
   */
  resetStats(): void {
    for (const acc of this.stats.values()) {
      acc.sum = 0;
      acc.entry.sampleCount = 0;
      acc.entry.min = acc.entry.current;
      acc.entry.max = acc.entry.current;
      acc.entry.avg = acc.entry.current;
    }
    this.throttlingEvents.length = 0;
    this.lastClockDropEmittedAt.clear();
    this.lastFlaggedThrottleEmittedAt.clear();
  }

  /**
   * Exports recorded sensor history as semicolon-delimited UTF-8 CSV.
   */
  exportCsv(sensorIds?: string[]): string {
    const targetIds = sensorIds === undefined ? Array.from(this.history.keys()) : sensorIds;
    const rows: Array<{ ts: number; sensorId: string; line: string }> = [];

    for (const sensorId of targetIds) {
      const buffer = this.history.get(sensorId);
      if (!buffer) {
        continue;
      }
      const meta = this.stats.get(sensorId)?.entry;
      const name = meta ? meta.name : sensorId;
      const unit = meta ? meta.unit : '';
      const escapedId = escapeCsvField(sensorId);
      const escapedName = escapeCsvField(name);
      const escapedUnit = escapeCsvField(unit);

      for (const point of buffer.toArray()) {
        const isoTs = new Date(point.ts).toISOString();
        rows.push({
          ts: point.ts,
          sensorId,
          line: `${isoTs};${escapedId};${escapedName};${escapedUnit};${point.value}`,
        });
      }
    }

    rows.sort((a, b) => (a.ts !== b.ts ? a.ts - b.ts : a.sensorId.localeCompare(b.sensorId)));
    return [CSV_HEADER, ...rows.map((row) => row.line)].join('\n');
  }

  private appendHistoryPoint(sensorId: string, ts: number, value: number): void {
    let buffer = this.history.get(sensorId);
    if (!buffer) {
      buffer = new CircularBuffer<SensorHistoryPoint>(this.maxPoints);
      this.history.set(sensorId, buffer);
    }
    buffer.push({ ts, value });
  }

  private updateStat(sensor: SensorReading): void {
    const existing = this.stats.get(sensor.id);
    if (!existing) {
      this.stats.set(sensor.id, {
        sum: sensor.value,
        entry: {
          sensorId: sensor.id,
          name: sensor.name,
          deviceName: sensor.deviceName,
          category: sensor.category,
          unit: sensor.unit,
          current: sensor.value,
          min: sensor.value,
          avg: sensor.value,
          max: sensor.value,
          sampleCount: 1,
        },
      });
      return;
    }

    const entry = existing.entry;
    entry.name = sensor.name;
    entry.deviceName = sensor.deviceName;
    entry.category = sensor.category;
    entry.unit = sensor.unit;
    entry.current = sensor.value;

    if (entry.sampleCount === 0) {
      existing.sum = sensor.value;
      entry.min = sensor.value;
      entry.max = sensor.value;
      entry.avg = sensor.value;
      entry.sampleCount = 1;
      return;
    }

    existing.sum += sensor.value;
    entry.sampleCount += 1;
    if (sensor.value < entry.min) {
      entry.min = sensor.value;
    }
    if (sensor.value > entry.max) {
      entry.max = sensor.value;
    }
    entry.avg = existing.sum / entry.sampleCount;
  }

  private detectThrottling(snapshot: SensorSnapshot): ThrottlingEvent[] {
    const events: ThrottlingEvent[] = [];
    const peaksByDevice = collectDevicePeaks(snapshot.sensors);
    const flaggedSensorIds = new Set<string>();

    for (const sensor of snapshot.sensors) {
      if (!Number.isFinite(sensor.value)) {
        continue;
      }

      const isCpuOrGpu = sensor.deviceType === 'cpu' || sensor.deviceType === 'gpu';
      if (isCpuOrGpu && sensor.throttled === true) {
        flaggedSensorIds.add(sensor.id);
        const lastEmitted = this.lastFlaggedThrottleEmittedAt.get(sensor.id);
        if (lastEmitted === undefined || snapshot.ts - lastEmitted >= THROTTLE_COOLDOWN_MS) {
          this.lastFlaggedThrottleEmittedAt.set(sensor.id, snapshot.ts);
          const unitSuffix = sensor.unit ? ` ${sensor.unit}` : '';
          events.push({
            ts: snapshot.ts,
            kind: inferThrottlingKind(sensor),
            sensorId: sensor.id,
            deviceName: sensor.deviceName,
            message: `${sensor.deviceName}: ${sensor.name} com throttling ativo (${sensor.value}${unitSuffix})`,
          });
        }
      }

      if (sensor.category === 'clock') {
        const prevMax = this.sessionMaxClock.get(sensor.id) ?? 0;
        if (sensor.value > prevMax) {
          this.sessionMaxClock.set(sensor.id, sensor.value);
          continue;
        }
        if (flaggedSensorIds.has(sensor.id) || prevMax <= 0) {
          continue;
        }

        const dropRatio = (prevMax - sensor.value) / prevMax;
        const deviceKey = sensor.deviceId || sensor.deviceType;
        const peaks = peaksByDevice.get(deviceKey);
        if (
          dropRatio >= CLOCK_DROP_THRESHOLD - 1e-12 &&
          peaks !== undefined &&
          peaks.maxLoad >= THROTTLE_LOAD_THRESHOLD &&
          peaks.maxTemp >= THROTTLE_TEMP_THRESHOLD
        ) {
          const lastEmitted = this.lastClockDropEmittedAt.get(sensor.id);
          if (lastEmitted === undefined || snapshot.ts - lastEmitted >= THROTTLE_COOLDOWN_MS) {
            this.lastClockDropEmittedAt.set(sensor.id, snapshot.ts);
            const dropPct = Math.round(dropRatio * 100);
            events.push({
              ts: snapshot.ts,
              kind: 'thermal',
              sensorId: sensor.id,
              deviceName: sensor.deviceName,
              message: `${sensor.deviceName}: ${sensor.name} caiu ${dropPct}% (de ${prevMax} para ${sensor.value} ${sensor.unit}) a ${peaks.maxTemp}°C e ${peaks.maxLoad}% de carga`,
            });
          }
        }
      }
    }

    return events;
  }
}
