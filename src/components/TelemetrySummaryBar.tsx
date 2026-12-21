import React, { useId, useMemo } from 'react';
import { Cpu, MemoryStick, Monitor } from 'lucide-react';
import type { SensorHistoryPoint, SensorReading, SensorSnapshot } from '../types/ipc';

export interface TelemetrySummaryBarProps {
  snapshot: SensorSnapshot | null;
  historyMap: Record<string, Array<{ ts: number; value: number }>>;
  historyVersion?: number;
}

interface CpuSummary {
  modelName: string;
  tempC: number | null;
  vcoreV: number | null;
  powerW: number | null;
  loadPct: number | null;
  clockMhz: number | null;
  sparklinePoints: SensorHistoryPoint[];
  sparklineLabel: string;
}

interface MemorySummary {
  loadPct: number | null;
  usedGb: number | null;
  totalGb: number | null;
  availableGb: number | null;
  spdTempC: number | null;
}

interface GpuSummary {
  modelName: string;
  tempC: number | null;
  voltageV: number | null;
  powerW: number | null;
  loadPct: number | null;
  clockMhz: number | null;
  vramUsedMb: number | null;
  vramTotalMb: number | null;
}

const MISSING_VALUE = '—';
const SPARKLINE_MAX_POINTS = 40;

function formatPtNumber(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return MISSING_VALUE;
  }
  return value.toFixed(decimals).replace('.', ',');
}

function formatMetric(value: number | null | undefined, decimals: number, unit: string): string {
  const formatted = formatPtNumber(value, decimals);
  return formatted === MISSING_VALUE ? MISSING_VALUE : `${formatted} ${unit}`;
}

function pickSensor(
  sensors: SensorReading[],
  predicate: (sensor: SensorReading) => boolean,
  preferredPatterns: RegExp[]
): SensorReading | null {
  const matches = sensors.filter((sensor) => Number.isFinite(sensor.value) && predicate(sensor));
  if (matches.length === 0) {
    return null;
  }

  for (const pattern of preferredPatterns) {
    const found = matches.find((sensor) => pattern.test(sensor.name) || pattern.test(sensor.id));
    if (found) {
      return found;
    }
  }

  return matches[0];
}

function toGigabytes(sensor: SensorReading | null): number | null {
  if (!sensor || !Number.isFinite(sensor.value)) {
    return null;
  }
  const unitUpper = sensor.unit.trim().toUpperCase();
  if (unitUpper === 'MB' || unitUpper === 'MIB') {
    return sensor.value / 1024;
  }
  return sensor.value;
}

function toMegabytes(sensor: SensorReading | null): number | null {
  if (!sensor || !Number.isFinite(sensor.value)) {
    return null;
  }
  const unitUpper = sensor.unit.trim().toUpperCase();
  if (unitUpper === 'GB' || unitUpper === 'GIB') {
    return sensor.value * 1024;
  }
  return sensor.value;
}

function resolveCpuClockMhz(cpuSensors: SensorReading[]): { value: number | null; sensorId: string | null } {
  const explicitClock = pickSensor(
    cpuSensors,
    (s) => s.category === 'clock' && !/bus|bclk|fsb/i.test(s.name),
    [/efetiv|effective/i, /average|m[eé]dio/i]
  );

  if (explicitClock && /efetiv|effective|average|m[eé]dio/i.test(explicitClock.name)) {
    return { value: explicitClock.value, sensorId: explicitClock.id };
  }

  const coreClocks = cpuSensors.filter(
    (s) =>
      s.category === 'clock' &&
      Number.isFinite(s.value) &&
      !/bus|bclk|fsb/i.test(s.name) &&
      /core|ccd|p-core|e-core|clock/i.test(s.name)
  );

  if (coreClocks.length === 0) {
    return explicitClock
      ? { value: explicitClock.value, sensorId: explicitClock.id }
      : { value: null, sensorId: null };
  }

  let sum = 0;
  for (const sensor of coreClocks) {
    sum += sensor.value;
  }
  return {
    value: sum / coreClocks.length,
    sensorId: coreClocks[0].id,
  };
}

function extractCpuSummary(
  sensors: SensorReading[],
  historyMap: Record<string, SensorHistoryPoint[]>
): CpuSummary {
  const cpuSensors = sensors.filter((s) => s.deviceType === 'cpu');
  const motherboardSensors = sensors.filter((s) => s.deviceType === 'motherboard');

  const tempSensor = pickSensor(cpuSensors, (s) => s.category === 'temperature', [
    /package/i,
    /tctl|tdie/i,
    /core average|core max/i,
    /core/i,
  ]);

  const vcoreSensor =
    pickSensor(cpuSensors, (s) => s.category === 'voltage', [
      /vcore/i,
      /svi2\s*tfn/i,
      /cpu core/i,
      /core voltage/i,
      /\bvid\b/i,
    ]) ??
    pickSensor(motherboardSensors, (s) => s.category === 'voltage', [/\bvcore\b/i, /cpu.*core/i]);

  const powerSensor = pickSensor(cpuSensors, (s) => s.category === 'power', [
    /package/i,
    /\bppt\b/i,
    /cores/i,
    /total/i,
  ]);

  const loadSensor = pickSensor(cpuSensors, (s) => s.category === 'load', [
    /cpu total/i,
    /^total$/i,
    /package/i,
  ]);

  const clock = resolveCpuClockMhz(cpuSensors);

  const sparklineCandidates: Array<{ id: string | undefined; label: string }> = [
    { id: loadSensor?.id, label: 'Carga (%)' },
    { id: tempSensor?.id, label: 'Temp. (°C)' },
    { id: clock.sensorId ?? undefined, label: 'Clock (MHz)' },
  ];

  let sparklinePoints: SensorHistoryPoint[] = [];
  let sparklineLabel = 'Carga (%)';

  for (const candidate of sparklineCandidates) {
    if (!candidate.id) continue;
    const pts = historyMap[candidate.id];
    if (pts && pts.length > 0) {
      sparklinePoints = pts.slice(-SPARKLINE_MAX_POINTS);
      sparklineLabel = candidate.label;
      break;
    }
  }

  return {
    modelName: cpuSensors[0]?.deviceName || MISSING_VALUE,
    tempC: tempSensor ? tempSensor.value : null,
    vcoreV: vcoreSensor ? vcoreSensor.value : null,
    powerW: powerSensor ? powerSensor.value : null,
    loadPct: loadSensor ? loadSensor.value : null,
    clockMhz: clock.value,
    sparklinePoints,
    sparklineLabel,
  };
}

function extractMemorySummary(sensors: SensorReading[]): MemorySummary {
  const memSensors = sensors.filter((s) => s.deviceType === 'memory');
  const physicalMemSensors = memSensors.filter((s) => !/virtual/i.test(s.name));

  const loadSensor = pickSensor(physicalMemSensors, (s) => s.category === 'load', [
    /^memory$/i,
    /uso de mem[oó]ria/i,
    /load/i,
  ]);

  const usedSensor = pickSensor(physicalMemSensors, (s) => s.category === 'data', [
    /memory used/i,
    /mem[oó]ria em uso/i,
    /^used$/i,
  ]);

  const availSensor = pickSensor(physicalMemSensors, (s) => s.category === 'data', [
    /memory available/i,
    /mem[oó]ria dispon[ií]vel/i,
    /^available$/i,
  ]);

  const totalSensor = pickSensor(physicalMemSensors, (s) => s.category === 'data', [/total/i]);
  const spdTempSensor = pickSensor(memSensors, (s) => s.category === 'temperature', [
    /spd|dimm|dram|memory/i,
  ]);

  const usedGb = toGigabytes(usedSensor);
  const availableGb = toGigabytes(availSensor);
  let totalGb = toGigabytes(totalSensor);
  if (totalGb === null && usedGb !== null && availableGb !== null) {
    totalGb = usedGb + availableGb;
  }

  return {
    loadPct: loadSensor ? loadSensor.value : null,
    usedGb,
    totalGb,
    availableGb,
    spdTempC: spdTempSensor ? spdTempSensor.value : null,
  };
}

function selectPrimaryGpuSensors(gpuSensors: SensorReading[]): SensorReading[] {
  if (gpuSensors.length === 0) {
    return [];
  }

  const byDevice = new Map<string, SensorReading[]>();
  for (const sensor of gpuSensors) {
    const key = sensor.deviceId || sensor.deviceName;
    const list = byDevice.get(key);
    if (list) {
      list.push(sensor);
    } else {
      byDevice.set(key, [sensor]);
    }
  }

  let bestList: SensorReading[] = [];
  let bestScore = -1;

  for (const list of byDevice.values()) {
    let score = list.length;
    if (list.some((s) => s.category === 'temperature')) score += 5;
    if (list.some((s) => s.category === 'power')) score += 4;
    if (list.some((s) => s.category === 'clock')) score += 3;
    if (score > bestScore) {
      bestScore = score;
      bestList = list;
    }
  }

  return bestList;
}

function extractGpuSummary(sensors: SensorReading[]): GpuSummary {
  const gpuSensors = selectPrimaryGpuSensors(sensors.filter((s) => s.deviceType === 'gpu'));

  const tempSensor = pickSensor(gpuSensors, (s) => s.category === 'temperature', [
    /gpu core/i,
    /^core$/i,
    /edge/i,
    /hot ?spot/i,
  ]);

  const voltageSensor = pickSensor(gpuSensors, (s) => s.category === 'voltage', [
    /gpu core/i,
    /^core$/i,
    /vddc/i,
  ]);

  const powerSensor = pickSensor(gpuSensors, (s) => s.category === 'power', [
    /package|board|total|gpu power/i,
    /gpu core/i,
  ]);

  const loadSensor = pickSensor(gpuSensors, (s) => s.category === 'load', [
    /gpu core/i,
    /^core$/i,
    /d3d 3d/i,
  ]);

  const clockSensor = pickSensor(gpuSensors, (s) => s.category === 'clock', [
    /gpu core/i,
    /^core$/i,
    /graphics/i,
  ]);

  const vramUsedSensor = pickSensor(gpuSensors, (s) => s.category === 'data', [
    /vram usada/i,
    /gpu memory used/i,
    /dedicated.*used/i,
    /memory used/i,
  ]);

  const vramTotalSensor = pickSensor(gpuSensors, (s) => s.category === 'data', [
    /vram total/i,
    /gpu memory total/i,
    /memory total/i,
  ]);

  return {
    modelName: gpuSensors[0]?.deviceName || MISSING_VALUE,
    tempC: tempSensor ? tempSensor.value : null,
    voltageV: voltageSensor ? voltageSensor.value : null,
    powerW: powerSensor ? powerSensor.value : null,
    loadPct: loadSensor ? loadSensor.value : null,
    clockMhz: clockSensor ? clockSensor.value : null,
    vramUsedMb: toMegabytes(vramUsedSensor),
    vramTotalMb: toMegabytes(vramTotalSensor),
  };
}

function getThermalTone(tempC: number | null): string {
  if (tempC === null) return 'text-slate-200';
  if (tempC >= 85) return 'text-rose-400';
  if (tempC >= 72) return 'text-amber-300';
  return 'text-cyan-400';
}

function getLoadTone(loadPct: number | null): string {
  if (loadPct === null) return 'text-slate-200';
  if (loadPct >= 90) return 'text-rose-400';
  if (loadPct >= 75) return 'text-amber-300';
  return 'text-cyan-300';
}

interface MetricCellProps {
  label: string;
  value: string;
  valueClassName?: string;
}

function MetricCell({ label, value, valueClassName = 'text-slate-100' }: MetricCellProps) {
  return (
    <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl px-2.5 py-1.5 min-w-0">
      <div className="text-[10px] font-medium text-slate-400 truncate">{label}</div>
      <div className={`text-xs font-mono font-semibold tabular-nums truncate mt-0.5 ${valueClassName}`}>
        {value}
      </div>
    </div>
  );
}

interface CpuSparklineProps {
  points: SensorHistoryPoint[];
  label: string;
}

function CpuSparkline({ points, label }: CpuSparklineProps) {
  const gradientId = useId();
  const geometry = useMemo(() => {
    if (points.length < 2) {
      return null;
    }

    const width = 128;
    const height = 28;
    const padY = 3;

    let minVal = Infinity;
    let maxVal = -Infinity;
    for (const pt of points) {
      if (pt.value < minVal) minVal = pt.value;
      if (pt.value > maxVal) maxVal = pt.value;
    }

    if (label.includes('%')) {
      minVal = 0;
      maxVal = Math.max(100, maxVal);
    } else if (maxVal - minVal < 1) {
      minVal -= 1;
      maxVal += 1;
    }

    const span = maxVal - minVal || 1;
    const coords = points.map((pt, idx) => {
      const x = (idx / (points.length - 1)) * width;
      const norm = (pt.value - minVal) / span;
      const y = height - padY - norm * (height - padY * 2);
      return { x, y };
    });

    const linePath = coords.map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
    const areaPath = `${linePath} L${width},${height} L0,${height} Z`;
    const last = coords[coords.length - 1];

    return { linePath, areaPath, lastX: last.x, lastY: last.y };
  }, [points, label]);

  return (
    <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl px-2.5 py-1.5 flex flex-col justify-between min-w-0">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-medium text-slate-400 truncate">Tendência • {label}</span>
        <span className="text-[10px] font-mono text-cyan-400/90 tabular-nums shrink-0">
          {points.length > 0 ? `${points.length} pts` : MISSING_VALUE}
        </span>
      </div>
      {geometry ? (
        <svg viewBox="0 0 128 28" className="w-full h-7 mt-0.5 overflow-visible" preserveAspectRatio="none">
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#00E1FF" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#00E1FF" stopOpacity="0.0" />
            </linearGradient>
          </defs>
          <path d={geometry.areaPath} fill={`url(#${gradientId})`} />
          <path d={geometry.linePath} fill="none" stroke="#00E1FF" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx={geometry.lastX} cy={geometry.lastY} r="2.2" fill="#00E1FF" />
        </svg>
      ) : (
        <div className="h-7 mt-0.5 flex items-center text-[10px] font-mono text-slate-500">
          Aguardando histórico...
        </div>
      )}
    </div>
  );
}

/**
 * Top telemetry summary bar displaying real-time CPU, Memory, and GPU cards
 * in HQ Tech dark slate/cyan style with zero synthetic placeholder numbers.
 */
export const TelemetrySummaryBar = React.memo(function TelemetrySummaryBar({
  snapshot,
  historyMap,
  historyVersion,
}: TelemetrySummaryBarProps) {
  const sensors = snapshot?.sensors ?? [];

  const cpu = useMemo(
    () => extractCpuSummary(sensors, historyMap),
    [sensors, historyMap, historyVersion]
  );
  const memory = useMemo(() => extractMemorySummary(sensors), [sensors]);
  const gpu = useMemo(() => extractGpuSummary(sensors), [sensors]);

  const memoryUsageCapacityText = useMemo(() => {
    if (memory.usedGb === null) {
      return MISSING_VALUE;
    }
    if (memory.totalGb !== null) {
      if (memory.totalGb < 1) {
        return `${Math.round(memory.usedGb * 1024)} / ${Math.round(memory.totalGb * 1024)} MB`;
      }
      return `${formatPtNumber(memory.usedGb, 1)} / ${formatPtNumber(memory.totalGb, 1)} GB`;
    }
    return formatMetric(memory.usedGb, 1, 'GB');
  }, [memory.usedGb, memory.totalGb]);

  const vramText = useMemo(() => {
    if (gpu.vramUsedMb === null) {
      return MISSING_VALUE;
    }
    if (gpu.vramTotalMb !== null) {
      return `${Math.round(gpu.vramUsedMb)} / ${Math.round(gpu.vramTotalMb)} MB`;
    }
    return `${Math.round(gpu.vramUsedMb)} MB`;
  }, [gpu.vramUsedMb, gpu.vramTotalMb]);

  return (
    <section
      aria-label="Resumo de telemetria em tempo real"
      className="grid grid-cols-1 lg:grid-cols-3 gap-3 shrink-0"
    >
      {/* Processador */}
      <article className="bg-slate-900/80 border border-slate-800 rounded-2xl p-3.5 flex flex-col gap-2.5 min-w-0">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shrink-0">
              <Cpu className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-cyan-400 tracking-tight">Processador</div>
              <div className="text-xs font-semibold text-slate-100 truncate" title={cpu.modelName}>
                {cpu.modelName}
              </div>
            </div>
          </div>
          <span className={`text-sm font-mono font-bold tabular-nums shrink-0 ${getThermalTone(cpu.tempC)}`}>
            {formatMetric(cpu.tempC, 1, '°C')}
          </span>
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          <MetricCell label="VCore" value={formatMetric(cpu.vcoreV, 3, 'V')} />
          <MetricCell label="Potência" value={formatMetric(cpu.powerW, 1, 'W')} />
          <MetricCell
            label="Uso"
            value={cpu.loadPct !== null ? `${Math.round(cpu.loadPct)} %` : MISSING_VALUE}
            valueClassName={getLoadTone(cpu.loadPct)}
          />
          <MetricCell
            label="Clock Médio"
            value={cpu.clockMhz !== null ? `${Math.round(cpu.clockMhz)} MHz` : MISSING_VALUE}
          />
        </div>

        <CpuSparkline points={cpu.sparklinePoints} label={cpu.sparklineLabel} />
      </article>

      {/* Memória */}
      <article className="bg-slate-900/80 border border-slate-800 rounded-2xl p-3.5 flex flex-col gap-2.5 min-w-0">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shrink-0">
              <MemoryStick className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-cyan-400 tracking-tight">Memória</div>
              <div className="text-xs font-semibold text-slate-100 truncate">
                RAM do Sistema
              </div>
            </div>
          </div>
          <span className={`text-sm font-mono font-bold tabular-nums shrink-0 ${getLoadTone(memory.loadPct)}`}>
            {formatMetric(memory.loadPct, 1, '%')}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5 flex-1 content-start">
          <MetricCell
            label="Em Uso / Total"
            value={memoryUsageCapacityText}
            valueClassName="text-cyan-300"
          />
          <MetricCell
            label="Disponível"
            value={formatMetric(memory.availableGb, 1, 'GB')}
          />
          <MetricCell
            label="Uso (%)"
            value={formatMetric(memory.loadPct, 1, '%')}
            valueClassName={getLoadTone(memory.loadPct)}
          />
          <MetricCell
            label="Temp. SPD"
            value={formatMetric(memory.spdTempC, 1, '°C')}
            valueClassName={getThermalTone(memory.spdTempC)}
          />
        </div>

        {/* Barra proporcional real quando o uso percentual está disponível */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl px-2.5 py-2 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[10px]">
            <span className="text-slate-400 font-medium">Ocupação Física</span>
            <span className="font-mono text-slate-300 tabular-nums">{memoryUsageCapacityText}</span>
          </div>
          <div className="h-1.5 rounded-full bg-slate-800/90 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${memory.loadPct !== null ? Math.max(0, Math.min(100, memory.loadPct)) : 0}%`,
                backgroundColor:
                  memory.loadPct !== null && memory.loadPct >= 88
                    ? '#f43f5e'
                    : memory.loadPct !== null && memory.loadPct >= 75
                    ? '#f59e0b'
                    : '#00E1FF',
              }}
            />
          </div>
        </div>
      </article>

      {/* Placa de Vídeo */}
      <article className="bg-slate-900/80 border border-slate-800 rounded-2xl p-3.5 flex flex-col gap-2.5 min-w-0">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shrink-0">
              <Monitor className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-cyan-400 tracking-tight">Placa de Vídeo</div>
              <div className="text-xs font-semibold text-slate-100 truncate" title={gpu.modelName}>
                {gpu.modelName}
              </div>
            </div>
          </div>
          <span className={`text-sm font-mono font-bold tabular-nums shrink-0 ${getThermalTone(gpu.tempC)}`}>
            {formatMetric(gpu.tempC, 1, '°C')}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5 flex-1 content-start">
          <MetricCell label="Tensão" value={formatMetric(gpu.voltageV, 3, 'V')} />
          <MetricCell label="Potência" value={formatMetric(gpu.powerW, 1, 'W')} />
          <MetricCell
            label="Uso"
            value={gpu.loadPct !== null ? `${Math.round(gpu.loadPct)} %` : MISSING_VALUE}
            valueClassName={getLoadTone(gpu.loadPct)}
          />
          <MetricCell
            label="Clock"
            value={gpu.clockMhz !== null ? `${Math.round(gpu.clockMhz)} MHz` : MISSING_VALUE}
          />
          <div className="col-span-2">
            <MetricCell label="VRAM Usada" value={vramText} valueClassName="text-cyan-300" />
          </div>
        </div>
      </article>
    </section>
  );
});
