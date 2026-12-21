import type {
  DriverDeviceClass,
  DriverItemStatus,
  InstalledDriverItem
} from '../src/types/ipc.ts';

export interface WuaDriverOffer {
  updateId: string;
  title: string;
  driverHardwareId: string;
  driverClass?: string;
  driverModel?: string;
  driverManufacturer?: string;
  driverVerDate?: string;
  driverVersion?: string;
  sizeMB: number;
  downloadUrls: string[];
  sha256?: string;
}

export interface RawWmiDriverRecord {
  deviceId: string;
  deviceName: string;
  hardwareIds: string[];
  driverVersion: string;
  driverDate: string;
  deviceClass: string;
  manufacturer: string;
  infName: string;
  isSigned?: boolean;
}

export interface NormalizedHardwareId {
  full: string;
  threePart: string;
  base: string;
}

export interface DriverClassificationResult {
  discard: boolean;
  normalizedClass: DriverDeviceClass;
  status: DriverItemStatus;
  ignoreReason?: string;
}

const WHITELISTED_CLASSES = new Set<DriverDeviceClass>([
  'DISPLAY',
  'NET',
  'MEDIA',
  'SYSTEM',
  'SCSIADAPTER',
  'HDC'
]);

const HARD_BLACKLIST_CLASS_SET = new Set([
  'MONITOR',
  'USB',
  'USBHUB',
  'HIDCLASS',
  'KEYBOARD',
  'MOUSE',
  'PRINTQUEUE',
  'PRINTER',
  'SOFTWARECOMPONENT',
  'SOFTWAREDEVICE',
  'VOLUME',
  'VOLUMESNAPSHOT',
  'DISKDRIVE',
  'COMPUTER',
  'PROCESSOR',
  'FIRMWARE',
  'BATTERY'
]);

const VIRTUAL_OR_BLACKLIST_NAME_REGEX =
  /\b(VMware|VirtualBox|VBox|Hyper-V|WAN Miniport|Kernel Debug|Microsoft Virtual|NDIS Virtual|Remote Desktop|Generic PnP Monitor|Monitor PnP Gen[eé]rico|USB Root Hub|Generic USB Hub|Standard USB Hub|HID-compliant|Dispositivo compat[ií]vel com HID|Composite Bus Enumerator|UMBus| Plug and Play Software Device Enumerator|Microsoft Basic Display|Microsoft Basic Render|Virtual Audio|VB-Audio|Loopback)\b/i;

const VIRTUAL_OR_BLACKLIST_HWID_REGEX =
  /^(ROOT\\(VMWARE|VBOX|VID|RDPBUS|UMB|COMPOSITEBUS|BASICDISPLAY|BASICRENDER|MSSMBIOS|SYSTEM|VDRVROOT)|VMBUS\\|UMB\\|SWD\\|BTHENUM\\|MONITOR\\|HID\\|USB\\ROOT_HUB|\*VMNET|\*ISATAP|\*TEREDO|MS_MM)/i;

const VIRTUAL_MANUFACTURER_REGEX = /\b(VMware|Oracle Corporation|innotek GmbH)\b/i;

const GENERIC_SYSTEM_PLACEHOLDER_NAME_REGEX =
  /^(System timer|System speaker|System board|System CMOS\/real time clock|Programmable interrupt controller|Numeric data processor|High precision event timer|Direct memory access controller|Motherboard resources|PCI standard (host CPU|ISA|PCI-to-PCI) bridge|PCI Express Root Port|ACPI (Fixed Feature Button|Fan|Thermal Zone|Processor Aggregator|Power Button|Sleep Button|Lid)|Legacy device|Volume Manager|Plug and Play Software Device Enumerator|Microsoft ACPI-Compliant System|Microsoft System Management BIOS Driver|Microsoft Windows Management Interface for ACPI|Microsoft UEFI-Compliant System|NDIS Virtual Network Adapter Enumerator|Remote Desktop Device Redirector Bus)$/i;

const GENERIC_SYSTEM_MANUFACTURER_REGEX =
  /^(\(Standard system devices\)|\(Dispositivos de sistema padr[aã]o\)|\(Standard IDE ATA\/ATAPI controllers\)|\(Controladores IDE ATA\/ATAPI padr[aã]o\)|Microsoft)$/i;

export function normalizeHardwareId(rawId: string): NormalizedHardwareId {
  const cleaned = (rawId || '').trim().replace(/\//g, '\\').toUpperCase();
  if (!cleaned) {
    return { full: '', threePart: '', base: '' };
  }

  // Strip instance tail if a DeviceID was passed instead of HardwareID (e.g. PCI\VEN_10DE&DEV_2684&SUBSYS_...\4&1234 -> keep first 2 segments)
  const parts = cleaned.split('\\');
  const busAndProps = parts.length >= 2 ? `${parts[0]}\\${parts[1]}` : cleaned;

  const ampTokens = busAndProps.split('&');
  // For PCI\VEN_XXXX&DEV_YYYY&SUBSYS_ZZZZ&REV_RR:
  // ampTokens[0] = PCI\VEN_XXXX, ampTokens[1] = DEV_YYYY, ampTokens[2] = SUBSYS_ZZZZ
  const base = ampTokens.length >= 2 ? `${ampTokens[0]}&${ampTokens[1]}` : busAndProps;
  const threePart = ampTokens.length >= 3 ? `${ampTokens[0]}&${ampTokens[1]}&${ampTokens[2]}` : base;

  return {
    full: busAndProps,
    threePart,
    base
  };
}

export function normalizeDeviceClass(rawClass: string): DriverDeviceClass {
  const upper = (rawClass || '').trim().toUpperCase();
  if (WHITELISTED_CLASSES.has(upper as DriverDeviceClass)) {
    return upper as DriverDeviceClass;
  }
  return 'OTHER';
}

export function classifyDriverDevice(record: RawWmiDriverRecord): DriverClassificationResult {
  const rawClassUpper = (record.deviceClass || '').trim().toUpperCase();
  const normalizedClass = normalizeDeviceClass(rawClassUpper);
  const name = (record.deviceName || '').trim();
  const manufacturer = (record.manufacturer || '').trim();
  const infName = (record.infName || '').trim().toLowerCase();
  const deviceId = (record.deviceId || '').trim().toUpperCase();
  const hwIds = (record.hardwareIds || []).map((h) => h.trim().toUpperCase()).filter(Boolean);

  if (!name || !record.driverVersion) {
    return { discard: true, normalizedClass, status: 'ignored', ignoreReason: 'Registro WMI incompleto' };
  }

  // 1. Hard Blacklist: Non-whitelisted classes (Monitors, USB Hubs, HID peripherals, etc.)
  if (HARD_BLACKLIST_CLASS_SET.has(rawClassUpper) || normalizedClass === 'OTHER') {
    return {
      discard: true,
      normalizedClass,
      status: 'ignored',
      ignoreReason: 'Fora da whitelist crítica de hardware'
    };
  }

  // 2. Automatic Blacklist: Virtual machines (VMware, VirtualBox, Hyper-V), WAN Miniports, generic hubs/HID/monitors
  if (
    VIRTUAL_OR_BLACKLIST_NAME_REGEX.test(name) ||
    VIRTUAL_MANUFACTURER_REGEX.test(manufacturer) ||
    VIRTUAL_OR_BLACKLIST_HWID_REGEX.test(deviceId) ||
    hwIds.some((id) => VIRTUAL_OR_BLACKLIST_HWID_REGEX.test(id))
  ) {
    return {
      discard: true,
      normalizedClass,
      status: 'ignored',
      ignoreReason: 'Dispositivo virtual ou genérico filtrado pela blacklist'
    };
  }

  // 3. Inside Whitelist: Check if it is a generic Microsoft / ACPI / Standard inbox system device
  const isOemInf = /^oem\d+\.inf$/i.test(infName);
  const isLegacyPnpAcpi =
    hwIds.length > 0 &&
    hwIds.every((id) => id.startsWith('*PNP') || id.startsWith('ACPI\\VEN_PNP') || id.startsWith('ACPI\\PNP'));

  if (
    !isOemInf &&
    (GENERIC_SYSTEM_PLACEHOLDER_NAME_REGEX.test(name) ||
      isLegacyPnpAcpi ||
      (normalizedClass === 'SYSTEM' && GENERIC_SYSTEM_MANUFACTURER_REGEX.test(manufacturer)))
  ) {
    return {
      discard: false,
      normalizedClass,
      status: 'ignored',
      ignoreReason: 'Dispositivo Genérico/Sistema (Inbox Microsoft)'
    };
  }

  return {
    discard: false,
    normalizedClass,
    status: 'up-to-date'
  };
}

export function deduplicateScannedDevices<T extends RawWmiDriverRecord>(records: T[]): T[] {
  const seenDeviceIds = new Set<string>();
  const seenComposite = new Set<string>();
  const result: T[] = [];

  for (const rec of records) {
    const devIdKey = (rec.deviceId || '').trim().toUpperCase();
    if (devIdKey && seenDeviceIds.has(devIdKey)) {
      continue;
    }

    const primaryHw = normalizeHardwareId(rec.hardwareIds?.[0] || rec.deviceId || '').full;
    const compositeKey = `${(rec.deviceClass || '').toUpperCase()}|${(rec.deviceName || '').trim().toUpperCase()}|${(rec.infName || '').trim().toLowerCase()}|${primaryHw}`;
    if (seenComposite.has(compositeKey)) {
      continue;
    }

    if (devIdKey) seenDeviceIds.add(devIdKey);
    seenComposite.add(compositeKey);
    result.push(rec);
  }

  return result;
}

export function compareDriverVersions(verA: string, verB: string): number {
  const parse = (v: string) =>
    (v || '')
      .trim()
      .replace(/^v/i, '')
      .split(/[^0-9]+/)
      .filter(Boolean)
      .map((n) => parseInt(n, 10) || 0);

  const a = parse(verA);
  const b = parse(verB);
  if (a.length === 0 && b.length === 0) return 0;
  if (a.length > 0 && b.length === 0) return 1;
  if (a.length === 0 && b.length > 0) return -1;

  const maxLen = Math.max(a.length, b.length);
  for (let i = 0; i < maxLen; i++) {
    const na = a[i] ?? 0;
    const nb = b[i] ?? 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  return 0;
}

export function extractVersionFromWuaTitle(title: string): string {
  if (!title) return '';
  // Match standard Windows 3 or 4 segment driver versions like 32.0.15.6636 or 23.90.0.8
  const matches = title.match(/\b(\d+\.\d+\.\d+(?:\.\d+)?)\b/g);
  if (!matches || matches.length === 0) return '';
  return matches[matches.length - 1];
}

/**
 * Converts NVIDIA WDDM version (e.g. 32.0.15.6094) to public GeForce branch string (e.g. 560.94).
 */
export function nvidiaBranchFromWddmVersion(wddmVersion: string): string | null {
  const parts = (wddmVersion || '').trim().split('.');
  if (parts.length !== 4) return null;
  const third = parts[2];
  const fourth = parts[3];
  if (!/^1\d$/.test(third) || !/^\d{4}$/.test(fourth)) return null;
  const combined = `${third.slice(-1)}${fourth}`;
  if (combined.length !== 5) return null;
  return `${combined.slice(0, 3)}.${combined.slice(3)}`;
}

function hasSpecificDeviceIdentifier(hwIdUpper: string): boolean {
  if (!hwIdUpper) return false;
  // Require both vendor and device tokens (PCI/HDAUDIO VEN+DEV, USB VID+PID) or an explicit multi-token ACPI device ID
  if (
    (hwIdUpper.includes('VEN_') && hwIdUpper.includes('&DEV_')) ||
    (hwIdUpper.includes('VID_') && hwIdUpper.includes('&PID_'))
  ) {
    return true;
  }
  if (hwIdUpper.startsWith('ACPI\\')) {
    const token = hwIdUpper.slice(5).split('&')[0] || '';
    return token.length >= 7 && !token.startsWith('PNP');
  }
  return false;
}

function scoreHardwareIdMatch(deviceHwIds: string[], offerHwRaw: string): number {
  const offerNorm = normalizeHardwareId(offerHwRaw);
  if (!offerNorm.full || !hasSpecificDeviceIdentifier(offerNorm.full)) {
    return 0;
  }

  let bestScore = 0;
  for (const rawDevHw of deviceHwIds) {
    const devNorm = normalizeHardwareId(rawDevHw);
    if (!devNorm.full) continue;
    if (devNorm.full === offerNorm.full) {
      bestScore = Math.max(bestScore, 100);
    } else if (
      offerNorm.full.includes('&SUBSYS_') &&
      devNorm.full.includes('&SUBSYS_') &&
      (devNorm.full.startsWith(`${offerNorm.full}&`) || offerNorm.full.startsWith(`${devNorm.threePart}`)) &&
      devNorm.threePart === offerNorm.threePart
    ) {
      bestScore = Math.max(bestScore, 88);
    } else if (devNorm.full.startsWith(`${offerNorm.full}&`)) {
      // Offer targets VEN+DEV (or FUNC+VEN+DEV) without SUBSYS/REV, while device has full SUBSYS/REV
      bestScore = Math.max(
        bestScore,
        offerNorm.full.includes('&SUBSYS_') ? 85 : 65
      );
    }
  }
  return bestScore;
}

export function matchWuaOffersToDevices(
  devices: InstalledDriverItem[],
  offers: WuaDriverOffer[]
): InstalledDriverItem[] {
  if (!offers || offers.length === 0) {
    return devices.map((d) => ({ ...d }));
  }

  return devices.map((dev) => {
    const candidateIds = [...(dev.hardwareIds || []), dev.primaryHardwareId].filter(Boolean);
    let bestOffer: WuaDriverOffer | null = null;
    let bestScore = 0;

    for (const offer of offers) {
      let score = scoreHardwareIdMatch(candidateIds, offer.driverHardwareId);

      // Secondary fallback match when WUA leaves DriverHardwareID empty AND device is NOT an ignored generic system placeholder
      if (
        score === 0 &&
        dev.status !== 'ignored' &&
        !offer.driverHardwareId &&
        offer.driverModel &&
        offer.driverModel.trim().toUpperCase() === dev.deviceName.trim().toUpperCase()
      ) {
        score = 50;
      }

      // Ignored generic inbox system placeholders require an exact/SUBSYS-grade HardwareID match (>= 85) to be promoted
      if (dev.status === 'ignored' && score < 85) {
        continue;
      }

      if (score > bestScore) {
        bestScore = score;
        bestOffer = offer;
      } else if (score > 0 && score === bestScore && bestOffer) {
        const verCurrentBest = bestOffer.driverVersion || extractVersionFromWuaTitle(bestOffer.title);
        const verCandidate = offer.driverVersion || extractVersionFromWuaTitle(offer.title);
        if (compareDriverVersions(verCandidate, verCurrentBest) > 0) {
          bestOffer = offer;
        }
      }
    }

    if (!bestOffer || bestScore === 0) {
      return { ...dev };
    }

    const extractedVer = bestOffer.driverVersion || extractVersionFromWuaTitle(bestOffer.title);
    // Avoid offering an update if WUA reports an older version than currently installed
    if (extractedVer && dev.driverVersion && compareDriverVersions(extractedVer, dev.driverVersion) <= 0) {
      return { ...dev };
    }

    const offerVersionLabel = extractedVer || (bestOffer.driverVerDate ? `WHQL (${bestOffer.driverVerDate})` : 'Pacote WHQL');

    return {
      ...dev,
      status: 'update-available',
      ignoreReason: undefined,
      availableUpdate: {
        source: 'wua',
        updateId: bestOffer.updateId,
        title: bestOffer.title,
        version: offerVersionLabel,
        driverDate: bestOffer.driverVerDate || undefined,
        matchedHardwareId: bestOffer.driverHardwareId || undefined,
        sizeMB: bestOffer.sizeMB,
        downloadUrls: bestOffer.downloadUrls,
        sha256: bestOffer.sha256,
        whqlSigned: true
      }
    };
  });
}

export function isValidOemInf(infName: string): boolean {
  return /^oem\d+\.inf$/i.test((infName || '').trim());
}

export function sanitizeBackupSlug(raw: string): string {
  const cleaned = (raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleaned) return 'device_driver';
  return cleaned.slice(0, 64);
}

const TRUSTED_MICROSOFT_HOST_SUFFIXES = [
  '.windowsupdate.com',
  '.update.microsoft.com',
  '.delivery.mp.microsoft.com',
  '.download.microsoft.com'
];

export function isTrustedMicrosoftUpdateUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL((rawUrl || '').trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    return TRUSTED_MICROSOFT_HOST_SUFFIXES.some(
      (suffix) => host === suffix.slice(1) || host.endsWith(suffix)
    );
  } catch {
    return false;
  }
}

export function isValidGuidUpdateId(rawId: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    (rawId || '').trim()
  );
}

export function isCabDownloadUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL((rawUrl || '').trim());
    return parsed.pathname.toLowerCase().endsWith('.cab');
  } catch {
    return false;
  }
}

/**
 * Prevents false-positive GPU public fallback notices on older/legacy GPU architectures
 * that are maintained on separate legacy driver branches.
 */
export function isGpuEligibleForPublicFallback(
  vendor: 'NVIDIA' | 'AMD' | 'Intel',
  deviceName: string,
  driverVersion: string
): boolean {
  const upper = (deviceName || '').toUpperCase();
  const ver = (driverVersion || '').trim();

  if (vendor === 'NVIDIA') {
    // Only modern RTX (20/30/40/50+) and GTX 16-series share the active mainline Game Ready branch
    const isModernRtxOrGtx16 =
      /\bRTX\s*[2-9]\d{2,3}\b/.test(upper) || /\bGTX\s*16\d{2}\b/.test(upper);
    const onWddm31Plus = /^3[1-9]\.0\.15\.\d{4}$/.test(ver);
    return isModernRtxOrGtx16 && onWddm31Plus;
  }

  if (vendor === 'AMD') {
    // Only RDNA (RX 5000 / 6000 / 7000 / 9000+ or Radeon 700M/800M) run mainline Adrenalin 32.0.1xxxx+
    const isModernRdna =
      /\bRX\s*[56789]\d{2,3}\b/.test(upper) || /\bRADEON\s*[789]\d{2}M\b/.test(upper);
    const onMainline32 = /^3[2-9]\.0\.[12]\d{4}\./.test(ver);
    return isModernRdna && onMainline32;
  }

  if (vendor === 'Intel') {
    // Download 785597 (32.0.101.xxxx) applies to Intel Arc and Iris Xe / Core Ultra GPUs (not 6th-10th Gen UHD 620/630)
    const isArcOrIrisXe =
      /\bARC\b/.test(upper) || /\bIRIS\(R\)?\s*XE\b/.test(upper) || /\bINTEL\(R\)?\s*GRAPHICS\b/.test(upper);
    const notLegacyUhd6xx7xx = !/\bUHD\s*GRAPHICS\s*(6\d{2}|7[1-5]0)\b/.test(upper);
    const onModern32Branch = /^3[2-9]\.0\.101\./.test(ver);
    return isArcOrIrisXe && notLegacyUhd6xx7xx && onModern32Branch;
  }

  return false;
}
