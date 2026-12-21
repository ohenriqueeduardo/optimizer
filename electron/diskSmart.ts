import { execFile, spawn } from 'child_process';
import { resolveBinaryPath } from './binResolver.ts';
import type { SmartAttribute, SmartDriveInfo } from '../src/types/ipc.ts';

interface SmartCtlDevice {
  name?: string;
  info_name?: string;
  type?: string;
  protocol?: string;
}

interface SmartCtlAtaAttrRaw {
  value?: number;
  string?: string;
}

interface SmartCtlAtaAttr {
  id?: number;
  name?: string;
  value?: number;
  worst?: number;
  thresh?: number;
  when_failed?: string;
  raw?: SmartCtlAtaAttrRaw;
}

interface SmartCtlNvmeLog {
  critical_warning?: number;
  temperature?: number;
  available_spare?: number;
  available_spare_threshold?: number;
  percentage_used?: number;
  data_units_read?: number;
  data_units_written?: number;
  host_reads?: number;
  host_writes?: number;
  controller_busy_time?: number;
  power_cycles?: number;
  power_on_hours?: number;
  unsafe_shutdowns?: number;
  media_errors?: number;
  num_err_log_entries?: number;
}

interface SmartCtlPayload {
  device?: SmartCtlDevice;
  model_name?: string;
  scsi_model_name?: string;
  model_family?: string;
  serial_number?: string;
  firmware_version?: string;
  scsi_revision?: string;
  user_capacity?: { bytes?: number };
  rotation_rate?: number;
  sata_version?: { string?: string };
  ata_version?: { string?: string };
  nvme_version?: { string?: string };
  nvme_pci_vendor?: { id?: number };
  nvme_namespaces?: Array<{
    eui64?: { oui?: number; ext_id?: number };
  }>;
  nvme_composite_temperature_threshold?: {
    warning?: number;
    critical?: number;
  };
  nvme_optional_nvm_commands?: {
    dataset_management?: boolean;
  };
  interface_speed?: {
    current?: { string?: string };
    max?: { string?: string };
  };
  smart_support?: { available?: boolean; enabled?: boolean };
  trim?: { supported?: boolean };
  write_cache?: { enabled?: boolean };
  read_lookahead?: { enabled?: boolean };
  ata_security?: { enabled?: boolean; supported?: boolean };
  smart_status?: { passed?: boolean };
  temperature?: { current?: number };
  power_cycle_count?: number;
  power_on_time?: { hours?: number };
  ata_smart_attributes?: {
    table?: SmartCtlAtaAttr[];
  };
  nvme_smart_health_information_log?: SmartCtlNvmeLog;
  endurance_used?: { current_percent?: number };
}

const ATA_CAUTION_ATTR_IDS = new Set([5, 196, 197, 198]);
const ATA_WEAR_ATTR_IDS = new Set([177, 202, 231, 232, 233, 245]);

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

function toIdHex(id: number): string {
  return `0x${id.toString(16).toUpperCase().padStart(2, '0')}`;
}

function safeParseObject(rawJson: string): SmartCtlPayload | null {
  if (!rawJson || typeof rawJson !== 'string') return null;
  try {
    const parsed: unknown = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    return parsed as SmartCtlPayload;
  } catch {
    return null;
  }
}

function normalizeDriveLetterToken(token: string): string | null {
  const cleaned = token.trim().toUpperCase().replace(/\\+$/, '');
  if (!cleaned) return null;
  if (/^[A-Z]$/.test(cleaned)) return `${cleaned}:`;
  if (/^[A-Z]:$/.test(cleaned)) return cleaned;
  return null;
}

function parseDriveLettersValue(rawValue: string | undefined): string[] {
  if (!rawValue) return [];
  const letters = new Set<string>();
  for (const part of rawValue.split(/[,\s;]+/)) {
    const normalized = normalizeDriveLetterToken(part);
    if (normalized) letters.add(normalized);
  }
  return Array.from(letters);
}

function computeNvmeEui64(payload: SmartCtlPayload): string | null {
  const eui = payload.nvme_namespaces?.[0]?.eui64;
  if (!eui || typeof eui.oui !== 'number' || typeof eui.ext_id !== 'number') {
    return null;
  }
  const ouiHex = eui.oui.toString(16).toUpperCase().padStart(6, '0');
  const extHex = eui.ext_id.toString(16).toUpperCase().padStart(10, '0');
  return `${ouiHex}${extHex}`;
}

function resolveDriveLetters(
  payload: SmartCtlPayload,
  driveLetterMap?: Record<string, string>
): string[] {
  if (!driveLetterMap) return [];

  const candidateKeys: string[] = [];
  if (payload.serial_number) {
    const trimmedSerial = payload.serial_number.trim();
    const hexOnly = trimmedSerial.replace(/[^0-9A-Za-z]/g, '').toUpperCase();
    candidateKeys.push(trimmedSerial, trimmedSerial.toUpperCase());
    if (hexOnly) candidateKeys.push(hexOnly);
  }

  const eui64 = computeNvmeEui64(payload);
  if (eui64) {
    candidateKeys.push(eui64, `eui.${eui64}`.toLowerCase());
  }

  if (payload.model_name) {
    candidateKeys.push(payload.model_name.trim());
  }

  if (payload.device?.name) candidateKeys.push(payload.device.name);
  if (payload.device?.info_name) candidateKeys.push(payload.device.info_name);

  for (const key of candidateKeys) {
    if (key && Object.prototype.hasOwnProperty.call(driveLetterMap, key)) {
      const letters = parseDriveLettersValue(driveLetterMap[key]);
      if (letters.length > 0) return letters;
    }
  }

  return [];
}

function resolveInterfaceType(payload: SmartCtlPayload): string {
  const proto = payload.device?.protocol?.toUpperCase();
  const type = payload.device?.type?.toLowerCase();

  if (proto === 'NVME' || type === 'nvme' || payload.nvme_smart_health_information_log) {
    return 'NVMe';
  }
  if (payload.sata_version || type === 'sat' || proto === 'ATA') {
    return 'SATA';
  }
  if (proto === 'SCSI' || type === 'scsi') {
    return 'SCSI';
  }
  return payload.device?.protocol || 'Desconhecido';
}

function resolveTransferMode(payload: SmartCtlPayload, interfaceType: string): string {
  const cur = payload.interface_speed?.current?.string?.trim();
  const max = payload.interface_speed?.max?.string?.trim();
  if (cur && max) return `${cur} | ${max}`;
  if (cur || max) return cur || max || '--';
  if (interfaceType === 'NVMe') {
    return payload.nvme_version?.string ? `PCIe NVMe ${payload.nvme_version.string}` : 'PCIe NVMe';
  }
  return '--';
}

function resolveStandard(payload: SmartCtlPayload, interfaceType: string): string {
  if (payload.ata_version?.string) return payload.ata_version.string;
  if (interfaceType === 'NVMe' && payload.nvme_version?.string) {
    return `NVM Express ${payload.nvme_version.string}`;
  }
  if (payload.sata_version?.string) return payload.sata_version.string;
  return '--';
}

function resolveFeatures(payload: SmartCtlPayload): string[] {
  const features: string[] = [];
  if (
    payload.smart_support?.available ||
    payload.smart_support?.enabled ||
    payload.ata_smart_attributes ||
    payload.nvme_smart_health_information_log
  ) {
    features.push('S.M.A.R.T.');
  }
  if (payload.trim?.supported || payload.nvme_optional_nvm_commands?.dataset_management) {
    features.push('TRIM');
  }
  if (payload.write_cache?.enabled) {
    features.push('Write Cache');
  }
  if (payload.read_lookahead?.enabled) {
    features.push('Read Look-Ahead');
  }
  if (payload.ata_security?.enabled || payload.ata_security?.supported) {
    features.push('Security');
  }
  return features;
}

function resolveRotationRate(payload: SmartCtlPayload, interfaceType: string): string {
  if (interfaceType === 'NVMe' || payload.rotation_rate === 0) {
    return 'SSD';
  }
  if (typeof payload.rotation_rate === 'number' && payload.rotation_rate > 0) {
    return `${payload.rotation_rate} RPM`;
  }
  return '--';
}

function classifyAtaAttributeStatus(attr: {
  id: number;
  name: string;
  current: number;
  threshold: number;
  rawValue: number;
  whenFailed: string;
}): 'ok' | 'warning' | 'critical' {
  if (attr.whenFailed === 'now' || (attr.threshold > 0 && attr.current <= attr.threshold)) {
    return 'critical';
  }
  if (attr.whenFailed === 'past') {
    return 'warning';
  }
  if (ATA_CAUTION_ATTR_IDS.has(attr.id) && attr.rawValue > 0) {
    return 'warning';
  }
  const isWearAttr =
    ATA_WEAR_ATTR_IDS.has(attr.id) ||
    /wear_leveling|media_wearout|ssd_life_left|remaining_lifetime|percent_lifetime/i.test(attr.name);
  if (isWearAttr && attr.current > 0 && attr.current <= 20) {
    return 'warning';
  }
  return 'ok';
}

function parseAtaTemperature(rawValue: number, rawString: string): number | null {
  if (rawValue > 0 && rawValue < 150) {
    return rawValue;
  }
  const match = rawString.match(/^\s*(\d{1,3})/);
  if (match) {
    const parsed = Number.parseInt(match[1], 10);
    if (parsed > 0 && parsed < 150) return parsed;
  }
  const masked = rawValue & 0xff;
  return masked > 0 && masked < 150 ? masked : null;
}

function parseAtaSection(payload: SmartCtlPayload): {
  attributes: SmartAttribute[];
  healthPercent: number | null;
  temperatureC: number | null;
  totalWritesGB: number | null;
  totalReadsGB: number | null;
  powerOnCount: number | null;
  powerOnHours: number | null;
} {
  const table = Array.isArray(payload.ata_smart_attributes?.table)
    ? payload.ata_smart_attributes.table
    : [];

  let healthPercent: number | null =
    typeof payload.endurance_used?.current_percent === 'number'
      ? Math.max(0, Math.min(100, 100 - payload.endurance_used.current_percent))
      : null;
  let temperatureC: number | null =
    typeof payload.temperature?.current === 'number' ? payload.temperature.current : null;
  let totalWritesGB: number | null = null;
  let totalReadsGB: number | null = null;
  let powerOnCount: number | null =
    typeof payload.power_cycle_count === 'number' ? payload.power_cycle_count : null;
  let powerOnHours: number | null =
    typeof payload.power_on_time?.hours === 'number' ? payload.power_on_time.hours : null;

  const attributes: SmartAttribute[] = [];

  for (const item of table) {
    if (typeof item.id !== 'number') continue;
    const id = item.id;
    const name = item.name || `Attribute_${id}`;
    const current = typeof item.value === 'number' ? item.value : 0;
    const worst = typeof item.worst === 'number' ? item.worst : 0;
    const threshold = typeof item.thresh === 'number' ? item.thresh : 0;
    const rawValue = typeof item.raw?.value === 'number' ? item.raw.value : 0;
    const rawString = String(item.raw?.string ?? rawValue);
    const whenFailed = typeof item.when_failed === 'string' ? item.when_failed : '';

    const status = classifyAtaAttributeStatus({
      id,
      name,
      current,
      threshold,
      rawValue,
      whenFailed,
    });

    attributes.push({
      id,
      idHex: toIdHex(id),
      name,
      current,
      worst,
      threshold,
      rawValue,
      rawString,
      status,
    });

    if (temperatureC === null && (id === 194 || id === 190)) {
      temperatureC = parseAtaTemperature(rawValue, rawString);
    }
    if (powerOnHours === null && id === 9) {
      powerOnHours = rawValue;
    }
    if (powerOnCount === null && id === 12) {
      powerOnCount = rawValue;
    }
    if (healthPercent === null) {
      const isWearAttr =
        ATA_WEAR_ATTR_IDS.has(id) ||
        /wear_leveling|media_wearout|ssd_life_left|remaining_lifetime|percent_lifetime/i.test(name);
      if (isWearAttr && current >= 0 && current <= 100) {
        healthPercent = current;
      }
    }
    if (totalWritesGB === null) {
      if (/host_writes_gib|lifetime_writes_gib|nand_writes_1gib/i.test(name)) {
        totalWritesGB = roundOneDecimal((rawValue * 1024 * 1024 * 1024) / 1e9);
      } else if (id === 241 || /total_lbas_written/i.test(name)) {
        totalWritesGB = roundOneDecimal((rawValue * 512) / 1e9);
      }
    }
    if (totalReadsGB === null) {
      if (/host_reads_gib|lifetime_reads_gib/i.test(name)) {
        totalReadsGB = roundOneDecimal((rawValue * 1024 * 1024 * 1024) / 1e9);
      } else if (id === 242 || /total_lbas_read/i.test(name)) {
        totalReadsGB = roundOneDecimal((rawValue * 512) / 1e9);
      }
    }
  }

  return {
    attributes,
    healthPercent,
    temperatureC,
    totalWritesGB,
    totalReadsGB,
    powerOnCount,
    powerOnHours,
  };
}

function makeNvmeAttr(
  id: number,
  name: string,
  rawValue: number,
  options: {
    current?: number;
    worst?: number;
    threshold?: number;
    rawString?: string;
    status?: 'ok' | 'warning' | 'critical';
  } = {}
): SmartAttribute {
  const current = options.current ?? 100;
  return {
    id,
    idHex: toIdHex(id),
    name,
    current,
    worst: options.worst ?? current,
    threshold: options.threshold ?? 0,
    rawValue,
    rawString: options.rawString ?? String(rawValue),
    status: options.status ?? 'ok',
  };
}

function parseNvmeSection(payload: SmartCtlPayload): {
  attributes: SmartAttribute[];
  healthPercent: number | null;
  temperatureC: number | null;
  totalWritesGB: number | null;
  totalReadsGB: number | null;
  powerOnCount: number | null;
  powerOnHours: number | null;
} {
  const log = payload.nvme_smart_health_information_log!;
  const tempWarn = payload.nvme_composite_temperature_threshold?.warning ?? 75;
  const tempCrit = payload.nvme_composite_temperature_threshold?.critical ?? 85;

  const criticalWarning = log.critical_warning ?? 0;
  const temperature = payload.temperature?.current ?? log.temperature ?? null;
  const availableSpare = log.available_spare ?? 100;
  const spareThreshold = log.available_spare_threshold ?? 0;
  const percentageUsed = log.percentage_used ?? payload.endurance_used?.current_percent ?? null;
  const mediaErrors = log.media_errors ?? 0;
  const errEntries = log.num_err_log_entries ?? 0;

  const spareStatus: 'ok' | 'warning' | 'critical' =
    spareThreshold > 0 && availableSpare <= spareThreshold
      ? 'critical'
      : spareThreshold > 0 && availableSpare <= spareThreshold + 10
        ? 'warning'
        : 'ok';

  const usedStatus: 'ok' | 'warning' | 'critical' =
    percentageUsed === null
      ? 'ok'
      : percentageUsed >= 100
        ? 'critical'
        : percentageUsed >= 80
          ? 'warning'
          : 'ok';

  const tempStatus: 'ok' | 'warning' | 'critical' =
    temperature === null
      ? 'ok'
      : temperature >= tempCrit
        ? 'critical'
        : temperature >= tempWarn
          ? 'warning'
          : 'ok';

  const attributes: SmartAttribute[] = [
    makeNvmeAttr(1, 'Critical Warning', criticalWarning, {
      status: criticalWarning > 0 ? 'critical' : 'ok',
    }),
    makeNvmeAttr(2, 'Composite Temperature', temperature ?? 0, {
      rawString: temperature !== null ? `${temperature} °C` : '--',
      status: tempStatus,
    }),
    makeNvmeAttr(3, 'Available Spare', availableSpare, {
      current: availableSpare,
      threshold: spareThreshold,
      rawString: `${availableSpare}%`,
      status: spareStatus,
    }),
    makeNvmeAttr(4, 'Available Spare Threshold', spareThreshold, {
      current: spareThreshold,
      rawString: `${spareThreshold}%`,
    }),
    makeNvmeAttr(5, 'Percentage Used', percentageUsed ?? 0, {
      current: percentageUsed !== null ? Math.max(0, 100 - percentageUsed) : 100,
      rawString: percentageUsed !== null ? `${percentageUsed}%` : '--',
      status: usedStatus,
    }),
    makeNvmeAttr(6, 'Data Units Read', log.data_units_read ?? 0),
    makeNvmeAttr(7, 'Data Units Written', log.data_units_written ?? 0),
    makeNvmeAttr(8, 'Host Read Commands', log.host_reads ?? 0),
    makeNvmeAttr(9, 'Host Write Commands', log.host_writes ?? 0),
    makeNvmeAttr(10, 'Controller Busy Time', log.controller_busy_time ?? 0),
    makeNvmeAttr(11, 'Power Cycles', log.power_cycles ?? payload.power_cycle_count ?? 0),
    makeNvmeAttr(12, 'Power On Hours', log.power_on_hours ?? payload.power_on_time?.hours ?? 0),
    makeNvmeAttr(13, 'Unsafe Shutdowns', log.unsafe_shutdowns ?? 0),
    makeNvmeAttr(14, 'Media and Data Integrity Errors', mediaErrors, {
      status: mediaErrors > 0 ? 'critical' : 'ok',
    }),
    makeNvmeAttr(15, 'Number of Error Information Log Entries', errEntries, {
      status: errEntries > 0 ? 'warning' : 'ok',
    }),
  ];

  const healthPercent =
    percentageUsed !== null ? Math.max(0, Math.min(100, 100 - percentageUsed)) : null;

  return {
    attributes,
    healthPercent,
    temperatureC: temperature,
    totalWritesGB:
      typeof log.data_units_written === 'number'
        ? roundOneDecimal((log.data_units_written * 512000) / 1e9)
        : null,
    totalReadsGB:
      typeof log.data_units_read === 'number'
        ? roundOneDecimal((log.data_units_read * 512000) / 1e9)
        : null,
    powerOnCount: payload.power_cycle_count ?? log.power_cycles ?? null,
    powerOnHours: payload.power_on_time?.hours ?? log.power_on_hours ?? null,
  };
}

function classifyDriveHealth(
  payload: SmartCtlPayload,
  attributes: SmartAttribute[],
  healthPercent: number | null,
  temperatureC: number | null,
  interfaceType: string
): 'Saudável' | 'Atenção' | 'Crítico' {
  if (payload.smart_status?.passed === false) {
    return 'Crítico';
  }
  if (attributes.some((attr) => attr.status === 'critical')) {
    return 'Crítico';
  }
  if (attributes.some((attr) => attr.status === 'warning')) {
    return 'Atenção';
  }
  if (healthPercent !== null && healthPercent <= 20) {
    return 'Atenção';
  }
  const highTempLimit =
    interfaceType === 'NVMe'
      ? payload.nvme_composite_temperature_threshold?.warning ?? 75
      : 60;
  if (temperatureC !== null && temperatureC >= highTempLimit) {
    return 'Atenção';
  }
  return 'Saudável';
}

export function parseSmartCtlJson(
  rawJson: string,
  driveLetterMap?: Record<string, string>
): SmartDriveInfo | null {
  const payload = safeParseObject(rawJson);
  if (!payload) return null;

  const hasDriveIdentity = Boolean(
    payload.model_name ||
      payload.scsi_model_name ||
      payload.ata_smart_attributes ||
      payload.nvme_smart_health_information_log
  );
  if (!hasDriveIdentity) return null;

  const interfaceType = resolveInterfaceType(payload);
  const parsedMetrics = payload.nvme_smart_health_information_log
    ? parseNvmeSection(payload)
    : parseAtaSection(payload);

  const healthStatus = classifyDriveHealth(
    payload,
    parsedMetrics.attributes,
    parsedMetrics.healthPercent,
    parsedMetrics.temperatureC,
    interfaceType
  );

  const capacityBytes = payload.user_capacity?.bytes;
  const capacityGB =
    typeof capacityBytes === 'number' && capacityBytes > 0
      ? roundOneDecimal(capacityBytes / 1e9)
      : null;

  return {
    device: payload.device?.name || payload.device?.info_name || '',
    model: payload.model_name || payload.scsi_model_name || payload.model_family || 'Desconhecido',
    firmware: payload.firmware_version || payload.scsi_revision || '--',
    serial: payload.serial_number || '--',
    interfaceType,
    transferMode: resolveTransferMode(payload, interfaceType),
    driveLetters: resolveDriveLetters(payload, driveLetterMap),
    standard: resolveStandard(payload, interfaceType),
    features: resolveFeatures(payload),
    healthStatus,
    healthPercent: parsedMetrics.healthPercent,
    temperatureC: parsedMetrics.temperatureC,
    totalWritesGB: parsedMetrics.totalWritesGB,
    totalReadsGB: parsedMetrics.totalReadsGB,
    rotationRate: resolveRotationRate(payload, interfaceType),
    powerOnCount: parsedMetrics.powerOnCount,
    powerOnHours: parsedMetrics.powerOnHours,
    capacityGB,
    attributes: parsedMetrics.attributes,
  };
}

function execBinary(exePath: string, args: string[], timeoutMs = 15000): Promise<string> {
  return new Promise((resolve) => {
    execFile(
      exePath,
      args,
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024 },
      (_error, stdout) => {
        // smartctl uses bitmask exit codes (e.g. 2/4/32) even when valid JSON is printed.
        resolve(typeof stdout === 'string' ? stdout.trim() : '');
      }
    );
  });
}

function execPowerShellJson(script: string, timeoutMs = 10000): Promise<string> {
  const utf8Script = `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $OutputEncoding = [System.Text.Encoding]::UTF8;\n${script}`;
  const encoded = Buffer.from(utf8Script, 'utf16le').toString('base64');

  return new Promise((resolve) => {
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { windowsHide: true }
    );

    const chunks: Buffer[] = [];
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore kill error
      }
      resolve('');
    }, timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.on('error', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve('');
    });
    child.on('close', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, '').trim());
    });
  });
}

interface DiskVolumeEntry {
  Number?: number;
  FriendlyName?: string;
  SerialNumber?: string;
  UniqueId?: string;
  Letters?: string[];
}

async function buildDriveLetterMap(): Promise<Record<string, string>> {
  const psScript = `
$disks = Get-Disk | ForEach-Object {
  $disk = $_
  $letters = @(Get-Partition -DiskNumber $disk.Number -ErrorAction SilentlyContinue | Where-Object { $_.DriveLetter } | ForEach-Object { "$($_.DriveLetter):" })
  [PSCustomObject]@{
    Number = $disk.Number
    FriendlyName = $disk.FriendlyName
    SerialNumber = $disk.SerialNumber
    UniqueId = $disk.UniqueId
    Letters = $letters
  }
}
@($disks) | ConvertTo-Json -Depth 3
`;
  const raw = await execPowerShellJson(psScript);
  if (!raw) return {};

  let entries: DiskVolumeEntry[] = [];
  try {
    const parsed: unknown = JSON.parse(raw);
    entries = Array.isArray(parsed) ? (parsed as DiskVolumeEntry[]) : [parsed as DiskVolumeEntry];
  } catch {
    return {};
  }

  const map: Record<string, string> = {};
  const modelCounts = new Map<string, number>();
  for (const entry of entries) {
    const name = entry.FriendlyName?.trim();
    if (name) modelCounts.set(name, (modelCounts.get(name) ?? 0) + 1);
  }

  for (const entry of entries) {
    const letters = Array.isArray(entry.Letters) ? entry.Letters.filter(Boolean) : [];
    if (letters.length === 0) continue;
    const joined = letters.join(', ');

    if (typeof entry.Number === 'number' && entry.Number >= 0) {
      if (entry.Number < 26) {
        const sdLetter = String.fromCharCode(97 + entry.Number);
        map[`/dev/sd${sdLetter}`] = joined;
      }
      map[`/dev/nvme${entry.Number}`] = joined;
      map[`\\\\.\\PhysicalDrive${entry.Number}`] = joined;
    }

    if (entry.SerialNumber) {
      const serial = entry.SerialNumber.trim();
      map[serial] = joined;
      map[serial.toUpperCase()] = joined;
      const hexOnly = serial.replace(/[^0-9A-Za-z]/g, '').toUpperCase();
      if (hexOnly) map[hexOnly] = joined;
    }

    if (entry.UniqueId) {
      const uid = entry.UniqueId.trim();
      map[uid] = joined;
      map[uid.toLowerCase()] = joined;
      const stripped = uid.replace(/^eui\./i, '').toUpperCase();
      if (stripped) map[stripped] = joined;
    }

    const friendly = entry.FriendlyName?.trim();
    if (friendly && modelCounts.get(friendly) === 1) {
      map[friendly] = joined;
    }
  }

  return map;
}

export async function scanSmartDrives(): Promise<SmartDriveInfo[]> {
  const smartctlPath = resolveBinaryPath('smartctl.exe');
  if (!smartctlPath) {
    return [];
  }

  const [scanRaw, driveLetterMap] = await Promise.all([
    execBinary(smartctlPath, ['--scan', '--json']),
    buildDriveLetterMap(),
  ]);

  const scanPayload = safeParseObject(scanRaw) as { devices?: SmartCtlDevice[] } | null;
  const devices = Array.isArray(scanPayload?.devices) ? scanPayload.devices : [];
  if (devices.length === 0) {
    return [];
  }

  const results = await Promise.all(
    devices.map(async (dev) => {
      if (!dev.name) return null;
      const args = ['-a', '--json'];
      if (dev.type) {
        args.push('-d', dev.type);
      }
      args.push(dev.name);

      const raw = await execBinary(smartctlPath, args);
      return parseSmartCtlJson(raw, driveLetterMap);
    })
  );

  return results.filter((drive): drive is SmartDriveInfo => drive !== null);
}
