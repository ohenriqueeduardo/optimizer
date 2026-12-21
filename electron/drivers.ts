import { app, BrowserWindow, net, shell } from 'electron';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import { runPowerShell, sendProgress } from './ps';
import { buildVendorDriverPortals, getSystemInfo } from './system';
import {
  classifyDriverDevice,
  compareDriverVersions,
  deduplicateScannedDevices,
  extractVersionFromWuaTitle,
  isCabDownloadUrl,
  isGpuEligibleForPublicFallback,
  isTrustedMicrosoftUpdateUrl,
  isValidGuidUpdateId,
  isValidOemInf,
  matchWuaOffersToDevices,
  normalizeHardwareId,
  nvidiaBranchFromWddmVersion,
  RawWmiDriverRecord,
  sanitizeBackupSlug,
  WuaDriverOffer
} from './driverRules';
import {
  DriverBackupEntry,
  DriverDeviceIssue,
  DriverOperationResult,
  DriverScanResult,
  DriverUpdateProgressEvent,
  InstalledDriverItem,
  WindowsUpdateItem
} from '../src/types/ipc';

interface RawScanPowerShellPayload {
  problemDevices?: DriverDeviceIssue | DriverDeviceIssue[];
  drivers?: RawPsDriverRow | RawPsDriverRow[];
}

interface RawPsDriverRow {
  deviceId?: string;
  deviceName?: string;
  hardwareIds?: string | string[];
  compatIds?: string | string[];
  driverVersion?: string;
  driverDate?: string;
  deviceClass?: string;
  manufacturer?: string;
  infName?: string;
  isSigned?: boolean;
}

interface RawWuaPowerShellOffer {
  updateId?: string;
  title?: string;
  driverHardwareId?: string;
  driverClass?: string;
  driverModel?: string;
  driverManufacturer?: string;
  driverVerDate?: string;
  sizeMB?: number;
  isMandatory?: boolean;
  kb?: string;
  downloadUrls?: string | string[];
  sha256?: string;
}

interface RawWuaPowerShellPayload {
  offers?: RawWuaPowerShellOffer | RawWuaPowerShellOffer[];
  error?: string | null;
}

let inFlightDriverScan: Promise<DriverScanResult> | null = null;
let inFlightDriverOperation = false;
let lastScannedDevicesCache: InstalledDriverItem[] = [];

function toArray<T>(val: T | T[] | null | undefined): T[] {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

export function getLastScannedDevices(): InstalledDriverItem[] {
  return lastScannedDevicesCache;
}

export function sendDriverProgress(
  win: BrowserWindow | null,
  event: DriverUpdateProgressEvent
): void {
  if (win && !win.isDestroyed()) {
    win.webContents.send('mw:driver-progress', event);
  }
}

function getDriverBackupsRootDir(): string {
  return path.join(app.getPath('userData'), 'driver-backups');
}

function getDriverBackupManifestPath(): string {
  return path.join(getDriverBackupsRootDir(), 'backups-index.json');
}

export function readDriverBackupsIndex(): DriverBackupEntry[] {
  try {
    const manifestPath = getDriverBackupManifestPath();
    if (!fs.existsSync(manifestPath)) return [];
    const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    if (!Array.isArray(raw)) return [];
    return (raw as DriverBackupEntry[]).filter(
      (entry) =>
        entry &&
        entry.deviceId &&
        (entry.isInboxFallback || (entry.backupDir && fs.existsSync(entry.backupDir)))
    );
  } catch {
    return [];
  }
}

function writeDriverBackupsIndex(entries: DriverBackupEntry[]): void {
  const root = getDriverBackupsRootDir();
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(getDriverBackupManifestPath(), JSON.stringify(entries, null, 2), 'utf8');
}

function findInfFilesRecursive(dirPath: string): string[] {
  const found: string[] = [];
  if (!fs.existsSync(dirPath)) return found;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const ent of entries) {
    const full = path.join(dirPath, ent.name);
    if (ent.isDirectory()) {
      found.push(...findInfFilesRecursive(full));
    } else if (ent.isFile() && ent.name.toLowerCase().endsWith('.inf')) {
      found.push(full);
    }
  }
  return found;
}

function runNativeProcess(
  exe: string,
  args: string[],
  timeoutMs = 120000
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(exe, args, { windowsHide: true });
    const outChunks: Buffer[] = [];
    const errChunks: Buffer[] = [];
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill('SIGKILL');
      } catch {
        // Ignore kill error
      }
      resolve({
        code: -1,
        stdout: Buffer.concat(outChunks).toString('utf8').trim(),
        stderr: `Timeout (${Math.round(timeoutMs / 1000)}s)`
      });
    }, timeoutMs);

    child.stdout.on('data', (c: Buffer) => outChunks.push(c));
    child.stderr.on('data', (c: Buffer) => errChunks.push(c));
    child.on('error', (err: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: -1, stdout: '', stderr: err.message });
    });
    child.on('close', (code: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        code,
        stdout: Buffer.concat(outChunks).toString('utf8').trim(),
        stderr: Buffer.concat(errChunks).toString('utf8').trim()
      });
    });
  });
}

/**
 * Part 3: Creates a silent Windows System Restore Point before applying driver update batches.
 * Handles Windows 24-hour frequency limit or disabled System Restore gracefully without crashing the batch.
 */
export async function createSilentDriverRestorePoint(): Promise<{
  created: boolean;
  note: string;
}> {
  const psScript = `
    $ProgressPreference = 'SilentlyContinue'
    $ErrorActionPreference = 'Stop'
    $status = 'CREATED'
    $detail = 'Ponto de restauracao criado com sucesso.'
    try {
      Checkpoint-Computer -Description 'HQ Tech Driver Update' -RestorePointType 'DEVICE_DRIVER_INSTALL' -WarningAction SilentlyContinue
    } catch {
      $status = 'SKIPPED'
      $detail = [string]$_.Exception.Message
    }
    @{ status = $status; detail = $detail } | ConvertTo-Json -Depth 3 -Compress
  `;
  try {
    const raw = await runPowerShell(psScript, 60000);
    const parsed = JSON.parse(raw || '{}') as { status?: string; detail?: string };
    return {
      created: parsed.status === 'CREATED',
      note: parsed.detail || 'Ponto de restauração processado.'
    };
  } catch (err) {
    return {
      created: false,
      note: err instanceof Error ? err.message : 'Ponto de restauração indisponível nesta execução.'
    };
  }
}

/**
 * Part 3: Exports the current driver package via pnputil /export-driver <oem.inf> <backup_folder>
 * before applying any modification. Returns the entry WITHOUT overwriting backups-index.json yet;
 * commitDeviceDriverBackup() persists it once Stage 3 installation succeeds so a failed install
 * never clobbers a prior known-good OEM backup.
 */
export async function exportDeviceDriverBackup(
  device: InstalledDriverItem
): Promise<DriverBackupEntry> {
  const slug = sanitizeBackupSlug(device.deviceId || device.primaryHardwareId || device.deviceName);
  const safeVer = sanitizeBackupSlug(device.driverVersion || 'v0');
  const stamp = Date.now();
  const infTrimmed = (device.infName || '').trim();

  if (!isValidOemInf(infTrimmed)) {
    // Device currently runs a built-in Microsoft inbox driver (e.g. pci.inf / nvraid.inf).
    // Do NOT create an empty backupDir or overwrite any existing OEM backup in backups-index.json.
    return {
      backupId: `${slug}_${stamp}`,
      deviceId: device.deviceId,
      deviceName: device.deviceName,
      infName: infTrimmed || 'inbox.inf',
      driverVersion: device.driverVersion,
      driverDate: device.driverDate,
      backupDir: '',
      isInboxFallback: true,
      createdAt: new Date().toISOString()
    };
  }

  const backupDir = path.join(getDriverBackupsRootDir(), slug, `${safeVer}_${stamp}`);
  fs.mkdirSync(backupDir, { recursive: true });

  const res = await runNativeProcess(
    'pnputil.exe',
    ['/export-driver', infTrimmed, backupDir],
    90000
  );

  const exportedInfs = findInfFilesRecursive(backupDir);
  if (res.code !== 0 && exportedInfs.length === 0) {
    try {
      fs.rmSync(backupDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup error
    }
    throw new Error(
      `Falha ao exportar backup do driver ${infTrimmed} via pnputil (código ${res.code}): ${res.stderr || res.stdout}`
    );
  }

  return {
    backupId: `${slug}_${stamp}`,
    deviceId: device.deviceId,
    deviceName: device.deviceName,
    infName: infTrimmed,
    driverVersion: device.driverVersion,
    driverDate: device.driverDate,
    backupDir,
    primaryInfFile: exportedInfs[0],
    isInboxFallback: false,
    createdAt: new Date().toISOString()
  };
}

function commitDeviceDriverBackup(entry: DriverBackupEntry): void {
  if (entry.isInboxFallback) return;
  const targetUpper = entry.deviceId.toUpperCase();
  const existing = readDriverBackupsIndex();
  const previousForDevice = existing.filter((b) => b.deviceId.toUpperCase() === targetUpper);
  const others = existing.filter((b) => b.deviceId.toUpperCase() !== targetUpper);

  writeDriverBackupsIndex([entry, ...others]);

  // Clean up superseded older backup directory on disk if different from the newly committed one
  for (const old of previousForDevice) {
    if (old.backupDir && old.backupDir !== entry.backupDir && fs.existsSync(old.backupDir)) {
      try {
        fs.rmSync(old.backupDir, { recursive: true, force: true });
      } catch {
        // Ignore cleanup locks
      }
    }
  }
}

/**
 * Part 3: 1-Click Driver Rollback using the local pnputil backup directory.
 */
export async function rollbackDeviceDriver(
  win: BrowserWindow | null,
  jobId: string,
  deviceId: string
): Promise<DriverOperationResult> {
  if (inFlightDriverOperation) {
    return {
      success: false,
      updatedCount: 0,
      failedCount: 1,
      rebootRequired: false,
      errors: [{ deviceId, deviceName: deviceId, error: 'Outra operação de driver já está em andamento.' }]
    };
  }
  inFlightDriverOperation = true;
  try {
  const backups = readDriverBackupsIndex();
  const backup = backups.find(
    (b) => b.deviceId.toUpperCase() === (deviceId || '').trim().toUpperCase() && !b.isInboxFallback
  );

  if (!backup || !fs.existsSync(backup.backupDir)) {
    return {
      success: false,
      updatedCount: 0,
      failedCount: 1,
      rebootRequired: false,
      errors: [
        {
          deviceId,
          deviceName: backup?.deviceName || deviceId,
          error: 'Nenhum pacote de backup OEM local encontrado para reversão deste dispositivo.'
        }
      ]
    };
  }

  const startMsg = `Revertendo driver de ${backup.deviceName} para v${backup.driverVersion}...`;
  sendDriverProgress(win, {
    jobId,
    deviceId: backup.deviceId,
    deviceName: backup.deviceName,
    stage: 'rollback',
    currentDeviceIndex: 1,
    totalDevices: 1,
    percent: 35,
    message: startMsg
  });
  sendProgress(win, {
    jobId,
    stepIndex: 1,
    totalSteps: 1,
    currentTitle: startMsg,
    logLine: `[Rollback] Restaurando backup local (${backup.backupDir}) via pnputil...`,
    status: 'running'
  });

  const infFiles = findInfFilesRecursive(backup.backupDir);
  if (infFiles.length === 0) {
    const errText = 'A pasta de backup não contém arquivos .inf válidos.';
    sendDriverProgress(win, {
      jobId,
      deviceId: backup.deviceId,
      deviceName: backup.deviceName,
      stage: 'error',
      currentDeviceIndex: 1,
      totalDevices: 1,
      percent: 100,
      message: errText
    });
    sendProgress(win, {
      jobId,
      stepIndex: 1,
      totalSteps: 1,
      currentTitle: 'Falha ao reverter driver',
      logLine: `  [X] ${errText}`,
      status: 'error'
    });
    return {
      success: false,
      updatedCount: 0,
      failedCount: 1,
      rebootRequired: false,
      errors: [{ deviceId: backup.deviceId, deviceName: backup.deviceName, error: errText }]
    };
  }

  const targetPattern = infFiles.length === 1 ? infFiles[0] : path.join(backup.backupDir, '*.inf');
  const args =
    infFiles.length === 1
      ? ['/add-driver', targetPattern, '/install']
      : ['/add-driver', targetPattern, '/subdirs', '/install'];

  const res = await runNativeProcess('pnputil.exe', args, 180000);
  // pnputil exit code 0 = success, 3010 = success + reboot required, 259 = already up to date / matching driver active
  const ok = res.code === 0 || res.code === 3010 || res.code === 259;
  const rebootRequired = res.code === 3010;

  if (!ok) {
    const errDetail = res.stderr || res.stdout || `pnputil retornou código ${res.code}`;
    sendDriverProgress(win, {
      jobId,
      deviceId: backup.deviceId,
      deviceName: backup.deviceName,
      stage: 'error',
      currentDeviceIndex: 1,
      totalDevices: 1,
      percent: 100,
      message: `Falha ao reverter: ${errDetail}`
    });
    sendProgress(win, {
      jobId,
      stepIndex: 1,
      totalSteps: 1,
      currentTitle: 'Erro na reversão de driver',
      logLine: `  [X] ${errDetail}`,
      status: 'error'
    });
    return {
      success: false,
      updatedCount: 0,
      failedCount: 1,
      rebootRequired: false,
      errors: [{ deviceId: backup.deviceId, deviceName: backup.deviceName, error: errDetail }]
    };
  }

  const doneMsg = `Driver de ${backup.deviceName} revertido para v${backup.driverVersion}${
    rebootRequired ? ' (Reinicialização recomendada)' : ''
  }.`;
  sendDriverProgress(win, {
    jobId,
    deviceId: backup.deviceId,
    deviceName: backup.deviceName,
    stage: 'completed',
    currentDeviceIndex: 1,
    totalDevices: 1,
    percent: 100,
    message: doneMsg
  });
  sendProgress(win, {
    jobId,
    stepIndex: 1,
    totalSteps: 1,
    currentTitle: 'Driver revertido com sucesso!',
    logLine: `  [OK] ${doneMsg}`,
    status: 'completed'
  });

  return {
    success: true,
    updatedCount: 1,
    failedCount: 0,
    rebootRequired,
    errors: []
  };
  } finally {
    inFlightDriverOperation = false;
  }
}

export async function queryHardwareDriversFromWmi(): Promise<{
  problemDevices: DriverDeviceIssue[];
  installedDrivers: InstalledDriverItem[];
}> {
  const psScript = `
    $ProgressPreference = 'SilentlyContinue'
    $ErrorActionPreference = 'SilentlyContinue'

    $issues = @(Get-CimInstance Win32_PnPEntity | Where-Object { ($null -ne $_.ConfigManagerErrorCode) -and ($_.ConfigManagerErrorCode -ne 0) } | ForEach-Object {
      @{
        name = [string]$_.Name
        deviceId = [string]$_.DeviceID
        status = [string]$_.Status
        errorCode = [int]$_.ConfigManagerErrorCode
        className = [string]$_.PNPClass
      }
    })

    $allowedClasses = @('DISPLAY', 'NET', 'MEDIA', 'SYSTEM', 'SCSIADAPTER', 'HDC')
    $rawDrivers = @(Get-CimInstance Win32_PnPSignedDriver | Where-Object {
      ($null -ne $_.DeviceClass) -and
      ($allowedClasses -contains ([string]$_.DeviceClass).ToUpper()) -and
      ($null -ne $_.DeviceName) -and
      ($null -ne $_.DriverVersion)
    } | ForEach-Object {
      $dDate = ''
      if ($_.DriverDate) {
        try {
          $dDate = ([datetime]$_.DriverDate).ToString('yyyy-MM-dd')
        } catch {
          $rawStr = [string]$_.DriverDate
          if ($rawStr.Length -ge 8) {
            $dDate = $rawStr.Substring(0,4) + '-' + $rawStr.Substring(4,2) + '-' + $rawStr.Substring(6,2)
          }
        }
      }
      $hwList = @()
      if ($_.HardWareID) { $hwList += @($_.HardWareID) }
      elseif ($_.CompatID) { $hwList += @($_.CompatID) }
      @{
        deviceId = [string]$_.DeviceID
        deviceName = [string]$_.DeviceName
        hardwareIds = $hwList
        driverVersion = [string]$_.DriverVersion
        driverDate = $dDate
        deviceClass = [string]$_.DeviceClass
        manufacturer = [string]$_.Manufacturer
        infName = [string]$_.InfName
        isSigned = [bool]$_.IsSigned
      }
    })

    @{
      problemDevices = $issues
      drivers = $rawDrivers
    } | ConvertTo-Json -Depth 6 -Compress
  `;

  const rawJson = await runPowerShell(psScript, 35000).catch(
    () => '{"problemDevices":[],"drivers":[]}'
  );

  let parsed: RawScanPowerShellPayload = {};
  try {
    parsed = JSON.parse(rawJson || '{}') as RawScanPowerShellPayload;
  } catch {
    parsed = {};
  }

  const problemDevices = toArray(parsed.problemDevices);
  const rawRows = toArray(parsed.drivers);

  const mappedRecords: RawWmiDriverRecord[] = rawRows.map((row) => {
    const hwIds = toArray(row.hardwareIds)
      .map((s) => String(s || '').trim())
      .filter(Boolean);
    if (hwIds.length === 0 && row.deviceId) {
      const fallbackHw = normalizeHardwareId(row.deviceId).full;
      if (fallbackHw) hwIds.push(fallbackHw);
    }
    return {
      deviceId: String(row.deviceId || '').trim(),
      deviceName: String(row.deviceName || '').trim(),
      hardwareIds: hwIds,
      driverVersion: String(row.driverVersion || '').trim(),
      driverDate: String(row.driverDate || '').trim(),
      deviceClass: String(row.deviceClass || '').trim(),
      manufacturer: String(row.manufacturer || '').trim() || 'Desconhecido',
      infName: String(row.infName || '').trim(),
      isSigned: row.isSigned !== false
    };
  });

  const uniqueRecords = deduplicateScannedDevices(mappedRecords);
  const installedDrivers: InstalledDriverItem[] = [];

  for (const rec of uniqueRecords) {
    const classification = classifyDriverDevice(rec);
    if (classification.discard) continue;

    const primaryHardwareId =
      normalizeHardwareId(rec.hardwareIds[0] || rec.deviceId).full || rec.deviceId;

    installedDrivers.push({
      deviceId: rec.deviceId,
      deviceName: rec.deviceName,
      hardwareIds: rec.hardwareIds,
      primaryHardwareId,
      deviceClass: classification.normalizedClass,
      rawDeviceClass: rec.deviceClass,
      driverVersion: rec.driverVersion,
      driverDate: rec.driverDate,
      manufacturer: rec.manufacturer,
      infName: rec.infName,
      isSigned: Boolean(rec.isSigned),
      status: classification.status,
      ignoreReason: classification.ignoreReason
    });
  }

  return { problemDevices, installedDrivers };
}

/**
 * Queries official Windows Update Agent (WUA) COM interface strictly for Type='Driver' and IsInstalled=0.
 */
export async function queryOfficialWuaDrivers(): Promise<{
  offers: WuaDriverOffer[];
  pendingItems: WindowsUpdateItem[];
  error?: string;
}> {
  const psScript = `
    $ProgressPreference = 'SilentlyContinue'
    $ErrorActionPreference = 'Stop'
    $offers = @()
    $errMsg = $null
    try {
      $session = New-Object -ComObject Microsoft.Update.Session
      $searcher = $session.CreateUpdateSearcher()
      $res = $searcher.Search("Type='Driver' and IsInstalled=0")
      foreach ($u in $res.Updates) {
        if ($u.IsHidden) { continue }
        $vDate = ''
        if ($u.DriverVerDate) {
          try { $vDate = ([datetime]$u.DriverVerDate).ToString('yyyy-MM-dd') } catch {}
        }
        $kb = ''
        if (($null -ne $u.KBArticleIDs) -and ($u.KBArticleIDs.Count -gt 0)) {
          $kb = 'KB' + [string]$u.KBArticleIDs.Item(0)
        }
        $urls = @()
        $hashHex = ''
        if ($null -ne $u.BundledUpdates) {
          for ($b = 0; $b -lt $u.BundledUpdates.Count; $b++) {
            $child = $u.BundledUpdates.Item($b)
            if ($null -ne $child.DownloadContents) {
              for ($c = 0; $c -lt $child.DownloadContents.Count; $c++) {
                $dc = $child.DownloadContents.Item($c)
                if ($dc.DownloadUrl) {
                  $urls += [string]$dc.DownloadUrl
                }
              }
            }
          }
        }
        if (($urls.Count -eq 0) -and ($null -ne $u.DownloadContents)) {
          for ($c = 0; $c -lt $u.DownloadContents.Count; $c++) {
            $dc = $u.DownloadContents.Item($c)
            if ($dc.DownloadUrl) {
              $urls += [string]$dc.DownloadUrl
            }
          }
        }
        $offers += @{
          updateId = [string]$u.Identity.UpdateID
          title = [string]$u.Title
          driverHardwareId = [string]$u.DriverHardwareID
          driverClass = [string]$u.DriverClass
          driverModel = [string]$u.DriverModel
          driverManufacturer = [string]$u.DriverManufacturer
          driverVerDate = $vDate
          sizeMB = [math]::Round(($u.MaxDownloadSize / 1MB), 1)
          isMandatory = [bool]$u.IsMandatory
          kb = $kb
          downloadUrls = $urls
          sha256 = $hashHex
        }
      }
    } catch {
      $errMsg = $_.Exception.Message
    }

    @{
      offers = $offers
      error = $errMsg
    } | ConvertTo-Json -Depth 6 -Compress
  `;

  try {
    const raw = await runPowerShell(psScript, 45000);
    const parsed = JSON.parse(raw || '{}') as RawWuaPowerShellPayload;
    const rawOffers = toArray(parsed.offers);

    const offers: WuaDriverOffer[] = rawOffers.map((o) => ({
      updateId: String(o.updateId || '').trim(),
      title: String(o.title || '').trim(),
      driverHardwareId: String(o.driverHardwareId || '').trim(),
      driverClass: String(o.driverClass || '').trim(),
      driverModel: String(o.driverModel || '').trim(),
      driverManufacturer: String(o.driverManufacturer || '').trim(),
      driverVerDate: String(o.driverVerDate || '').trim(),
      driverVersion: extractVersionFromWuaTitle(String(o.title || '')),
      sizeMB: Number(o.sizeMB) || 0,
      downloadUrls: toArray(o.downloadUrls).map((u) => String(u || '').trim()).filter(Boolean),
      sha256: o.sha256 ? String(o.sha256).trim() : undefined
    }));

    const pendingItems: WindowsUpdateItem[] = rawOffers.map((o) => ({
      title: String(o.title || 'Driver WHQL Oficial'),
      kb: String(o.kb || 'WHQL'),
      isDriver: true,
      isMandatory: Boolean(o.isMandatory),
      sizeMB: Number(o.sizeMB) || 0
    }));

    return {
      offers,
      pendingItems,
      error: parsed.error || undefined
    };
  } catch (err) {
    return {
      offers: [],
      pendingItems: [],
      error: err instanceof Error ? err.message : 'Falha ao consultar Windows Update Agent (WUA).'
    };
  }
}

async function fetchTextWithTimeout(url: string, timeoutMs = 4500): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await net.fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'HQ-Tech-Control-Center/2.8',
        Accept: 'application/json, text/plain, text/html'
      }
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Optional vendor public endpoint check for GPU devices when WUA has no newer WHQL package yet.
 * Strictly read-only version query against official NVIDIA / AMD / Intel public release pages/APIs.
 */
async function enrichGpuWithVendorPublicFallback(
  devices: InstalledDriverItem[],
  osBuild: number
): Promise<InstalledDriverItem[]> {
  const displayCandidates = devices.filter(
    (d) => d.deviceClass === 'DISPLAY' && d.status === 'up-to-date'
  );
  if (displayCandidates.length === 0) return devices;

  const updatedById = new Map<string, InstalledDriverItem>();
  // NVIDIA osID: 135 = Windows 11 64-bit (build >= 22000), 57 = Windows 10 64-bit
  const nvidiaOsId = osBuild >= 22000 ? 135 : 57;

  await Promise.all(
    displayCandidates.map(async (gpu) => {
      const upperName = `${gpu.manufacturer} ${gpu.deviceName}`.toUpperCase();

      // 1. NVIDIA Official Public Driver Ajax Endpoint (only modern mainline RTX / GTX 16 architectures)
      if (
        (upperName.includes('NVIDIA') || upperName.includes('GEFORCE') || upperName.includes('RTX') || upperName.includes('GTX')) &&
        isGpuEligibleForPublicFallback('NVIDIA', gpu.deviceName, gpu.driverVersion)
      ) {
        const currentBranch = nvidiaBranchFromWddmVersion(gpu.driverVersion);
        if (!currentBranch) return;

        const nvText = await fetchTextWithTimeout(
          `https://gfwsl.geforce.com/services_toolkit/services/com/nvidia/services/AjaxDriverService.php?func=DriverManualLookup&osID=${nvidiaOsId}&languageCode=1046&isWHQL=1&dch=1&numberOfResults=1`
        );
        if (nvText) {
          try {
            const data = JSON.parse(nvText) as {
              IDS?: { downloadInfo?: { Version?: string; ReleaseDateTime?: string; DownloadURL?: string } }[];
            };
            const info = data?.IDS?.[0]?.downloadInfo;
            const latestBranch = (info?.Version || '').trim();
            if (latestBranch && /^\d{3}\.\d{2}$/.test(latestBranch) && compareDriverVersions(latestBranch, currentBranch) > 0) {
              updatedById.set(gpu.deviceId, {
                ...gpu,
                status: 'update-available',
                availableUpdate: {
                  source: 'vendor-fallback',
                  title: `NVIDIA GeForce Game Ready WHQL ${latestBranch} (Atual: ${currentBranch})`,
                  version: latestBranch,
                  driverDate: info?.ReleaseDateTime || undefined,
                  sizeMB: 0,
                  vendorPortalUrl: 'https://www.nvidia.com/pt-br/geforce/drivers/',
                  whqlSigned: true
                }
              });
            }
          } catch {
            // Ignore malformed response
          }
        }
        return;
      }

      // 2. AMD Official Release Notes Public Check (only modern RDNA mainline architectures)
      if (
        (upperName.includes('AMD') || upperName.includes('RADEON')) &&
        isGpuEligibleForPublicFallback('AMD', gpu.deviceName, gpu.driverVersion)
      ) {
        const amdHtml = await fetchTextWithTimeout(
          'https://www.amd.com/en/resources/support-articles/release-notes/RN-RAD-WIN-LATEST.html'
        );
        if (amdHtml) {
          const verMatch = amdHtml.match(/AMD Software:\s*Adrenalin Edition\s+(\d{2}\.\d{1,2}\.\d{1,2})/i);
          const wddmMatch = amdHtml.match(/\b(3[12]\.0\.\d{4,5}\.\d{3,5})\b/);
          if (wddmMatch && compareDriverVersions(wddmMatch[1], gpu.driverVersion) > 0) {
            updatedById.set(gpu.deviceId, {
              ...gpu,
              status: 'update-available',
              availableUpdate: {
                source: 'vendor-fallback',
                title: `AMD Software Adrenalin WHQL ${verMatch ? verMatch[1] : wddmMatch[1]}`,
                version: wddmMatch[1],
                sizeMB: 0,
                vendorPortalUrl: 'https://www.amd.com/pt/support/download/drivers.html',
                whqlSigned: true
              }
            });
          }
        }
        return;
      }

      // 3. Intel Arc / Iris Xe Official Graphics Public Check (only eligible Arc / Iris Xe 32.0.101 GPUs)
      if (
        upperName.includes('INTEL') &&
        isGpuEligibleForPublicFallback('Intel', gpu.deviceName, gpu.driverVersion)
      ) {
        const intelHtml = await fetchTextWithTimeout(
          'https://www.intel.com/content/www/us/en/download/785597/intel-arc-iris-xe-graphics-windows.html'
        );
        if (intelHtml) {
          const wddmMatch = intelHtml.match(/\b(32\.0\.101\.\d{4})\b/);
          if (wddmMatch && compareDriverVersions(wddmMatch[1], gpu.driverVersion) > 0) {
            updatedById.set(gpu.deviceId, {
              ...gpu,
              status: 'update-available',
              availableUpdate: {
                source: 'vendor-fallback',
                title: `Intel Graphics WHQL ${wddmMatch[1]}`,
                version: wddmMatch[1],
                sizeMB: 0,
                vendorPortalUrl: 'https://www.intel.com.br/content/www/br/pt/support/detect.html',
                whqlSigned: true
              }
            });
          }
        }
      }
    })
  );

  if (updatedById.size === 0) return devices;
  return devices.map((d) => updatedById.get(d.deviceId) || d);
}

function sortScannedDrivers(list: InstalledDriverItem[]): InstalledDriverItem[] {
  const classPriority: Record<string, number> = {
    DISPLAY: 1,
    NET: 2,
    MEDIA: 3,
    SCSIADAPTER: 4,
    HDC: 5,
    SYSTEM: 6,
    OTHER: 7
  };

  return [...list].sort((a, b) => {
    if (a.status !== b.status) {
      if (a.status === 'update-available') return -1;
      if (b.status === 'update-available') return 1;
      if (a.status === 'ignored') return 1;
      if (b.status === 'ignored') return -1;
    }
    const pa = classPriority[a.deviceClass] || 99;
    const pb = classPriority[b.deviceClass] || 99;
    if (pa !== pb) return pa - pb;
    return a.deviceName.localeCompare(b.deviceName);
  });
}

export async function scanDrivers(): Promise<DriverScanResult> {
  if (inFlightDriverScan) return inFlightDriverScan;

  inFlightDriverScan = (async (): Promise<DriverScanResult> => {
    try {
      const [sysInfo, wmiData, wuaData] = await Promise.all([
        getSystemInfo(false),
        queryHardwareDriversFromWmi(),
        queryOfficialWuaDrivers()
      ]);

      let mergedDrivers = matchWuaOffersToDevices(wmiData.installedDrivers, wuaData.offers);
      mergedDrivers = await enrichGpuWithVendorPublicFallback(mergedDrivers, sysInfo.osBuild);

      // Attach any existing local OEM backups for 1-click rollback availability
      const backups = readDriverBackupsIndex();
      if (backups.length > 0) {
        const backupByDeviceId = new Map<string, DriverBackupEntry>();
        for (const b of backups) {
          if (!b.isInboxFallback) {
            backupByDeviceId.set(b.deviceId.toUpperCase(), b);
          }
        }
        mergedDrivers = mergedDrivers.map((d) => ({
          ...d,
          backup: backupByDeviceId.get(d.deviceId.toUpperCase())
        }));
      }

      mergedDrivers = sortScannedDrivers(mergedDrivers);

      lastScannedDevicesCache = mergedDrivers;

      return {
        checkedAt: new Date().toLocaleTimeString(),
        problemDevices: wmiData.problemDevices,
        installedDrivers: mergedDrivers,
        pendingWindowsUpdateDrivers: wuaData.pendingItems,
        vendorPortals: buildVendorDriverPortals(sysInfo),
        wuaError: wuaData.error
      };
    } finally {
      inFlightDriverScan = null;
    }
  })();

  return inFlightDriverScan;
}

async function verifyAuthenticodeSignature(filePaths: string[]): Promise<{
  valid: boolean;
  reason?: string;
}> {
  if (filePaths.length === 0) {
    return { valid: false, reason: 'Nenhum pacote ou catálogo para validar assinatura.' };
  }

  const escapedList = filePaths.map((p) => `'${p.replace(/'/g, "''")}'`).join(', ');
  const psScript = `
    $ProgressPreference = 'SilentlyContinue'
    $ErrorActionPreference = 'Stop'
    $paths = @(${escapedList})
    $invalid = @()
    foreach ($p in $paths) {
      if (-not (Test-Path -LiteralPath $p)) {
        $invalid += ("Ausente: " + $p)
        continue
      }
      $sig = Get-AuthenticodeSignature -LiteralPath $p
      if (($null -eq $sig) -or ($sig.Status -ne 'Valid')) {
        $st = if ($null -ne $sig) { [string]$sig.Status } else { 'NullSignature' }
        $invalid += ($p + " [" + $st + "]")
      }
    }
    @{
      valid = ($invalid.Count -eq 0)
      reason = ($invalid -join '; ')
    } | ConvertTo-Json -Depth 3 -Compress
  `;

  try {
    const raw = await runPowerShell(psScript, 35000);
    const parsed = JSON.parse(raw || '{}') as { valid?: boolean; reason?: string };
    return {
      valid: Boolean(parsed.valid),
      reason: parsed.reason || undefined
    };
  } catch (err) {
    return {
      valid: false,
      reason: err instanceof Error ? err.message : 'Erro ao validar assinatura Authenticode.'
    };
  }
}

function findFilesByExtRecursive(dirPath: string, extLower: string): string[] {
  const found: string[] = [];
  if (!fs.existsSync(dirPath)) return found;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const ent of entries) {
    const full = path.join(dirPath, ent.name);
    if (ent.isDirectory()) {
      found.push(...findFilesByExtRecursive(full, extLower));
    } else if (ent.isFile() && ent.name.toLowerCase().endsWith(extLower)) {
      found.push(full);
    }
  }
  return found;
}

async function downloadVerifiedCabPackages(
  urls: string[],
  expectedSha256: string | undefined,
  tempDir: string
): Promise<string[]> {
  const cabPaths: string[] = [];

  for (let i = 0; i < urls.length; i++) {
    const url = urls[i];
    if (!isTrustedMicrosoftUpdateUrl(url)) {
      throw new Error(`URL bloqueada por política de segurança (domínio não oficial): ${url}`);
    }

    const res = await net.fetch(url, {
      headers: { 'User-Agent': 'Windows-Update-Agent/10.0.26100.1 HQ-Tech-Optimizer' }
    });
    if (!res.ok) {
      throw new Error(`Falha no download oficial (HTTP ${res.status}) para ${url}`);
    }

    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 256) {
      throw new Error('Pacote baixado inválido ou truncado.');
    }

    if (expectedSha256 && urls.length === 1) {
      const actualHash = crypto.createHash('sha256').update(buf).digest('hex').toUpperCase();
      if (actualHash !== expectedSha256.trim().toUpperCase()) {
        throw new Error(`Falha na verificação de hash SHA-256 (esperado ${expectedSha256}, obtido ${actualHash}).`);
      }
    }

    const cabFile = path.join(tempDir, `driver_pkg_${i + 1}.cab`);
    fs.writeFileSync(cabFile, buf);
    cabPaths.push(cabFile);
  }

  // Verify Microsoft / WHQL Authenticode signature on downloaded .cab archive(s)
  const cabSig = await verifyAuthenticodeSignature(cabPaths);
  if (!cabSig.valid) {
    throw new Error(`Assinatura digital Authenticode inválida no pacote .cab: ${cabSig.reason || 'Não assinado'}`);
  }

  return cabPaths;
}

async function installViaWuaComFallback(updateId: string): Promise<{
  installed: boolean;
  rebootRequired: boolean;
  error?: string;
}> {
  if (!isValidGuidUpdateId(updateId)) {
    return { installed: false, rebootRequired: false, error: 'UpdateID WUA inválido.' };
  }

  const psScript = `
    $ProgressPreference = 'SilentlyContinue'
    $ErrorActionPreference = 'Stop'
    $installed = $false
    $rebootReq = $false
    $errMsg = $null
    try {
      $session = New-Object -ComObject Microsoft.Update.Session
      $searcher = $session.CreateUpdateSearcher()
      $res = $searcher.Search("UpdateID='${updateId}' and Type='Driver' and IsInstalled=0")
      if ($res.Updates.Count -eq 0) {
        throw 'Pacote de driver nao encontrado na fila ativa do Windows Update.'
      }
      $coll = New-Object -ComObject Microsoft.Update.UpdateColl
      $upd = $res.Updates.Item(0)
      if (-not $upd.EulaAccepted) { $upd.AcceptEula() }
      $coll.Add($upd) | Out-Null

      $downloader = $session.CreateUpdateDownloader()
      $downloader.Updates = $coll
      $dlRes = $downloader.Download()
      if ($dlRes.ResultCode -ne 2) {
        throw ("Falha no download COM WUA (ResultCode=" + $dlRes.ResultCode + ")")
      }

      $installer = $session.CreateUpdateInstaller()
      $installer.Updates = $coll
      $instRes = $installer.Install()
      $installed = ($instRes.ResultCode -eq 2)
      $rebootReq = [bool]$instRes.RebootRequired
      if (-not $installed) {
        $errMsg = "Instalador WUA retornou ResultCode=" + $instRes.ResultCode
      }
    } catch {
      $errMsg = [string]$_.Exception.Message
    }

    @{
      installed = $installed
      rebootRequired = $rebootReq
      error = $errMsg
    } | ConvertTo-Json -Depth 3 -Compress
  `;

  try {
    const raw = await runPowerShell(psScript, 300000);
    const parsed = JSON.parse(raw || '{}') as {
      installed?: boolean;
      rebootRequired?: boolean;
      error?: string;
    };
    return {
      installed: Boolean(parsed.installed),
      rebootRequired: Boolean(parsed.rebootRequired),
      error: parsed.error || undefined
    };
  } catch (err) {
    return {
      installed: false,
      rebootRequired: false,
      error: err instanceof Error ? err.message : 'Erro no instalador oficial WUA.'
    };
  }
}

/**
 * Part 4: Silent, clean, verified driver update executor (Batch or Individual).
 * Pipeline per driver: Restore Point (batch start) -> Download & Verify Signature -> Pre-Install Backup -> Clean INF Install via pnputil.
 */
export async function installDriverUpdates(
  win: BrowserWindow | null,
  jobId: string,
  deviceIds?: string[]
): Promise<DriverOperationResult> {
  if (inFlightDriverOperation) {
    return {
      success: false,
      updatedCount: 0,
      failedCount: 1,
      rebootRequired: false,
      errors: [{ deviceId: 'batch', deviceName: 'Drivers', error: 'Outra operação de driver já está em andamento.' }]
    };
  }
  inFlightDriverOperation = true;
  try {
  if (lastScannedDevicesCache.length === 0) {
    await scanDrivers();
  }

  const wantedIds =
    deviceIds && deviceIds.length > 0
      ? new Set(deviceIds.map((id) => id.trim().toUpperCase()))
      : null;

  const targets = lastScannedDevicesCache.filter((d) => {
    if (d.status !== 'update-available' || !d.availableUpdate) return false;
    if (!wantedIds) return true;
    return wantedIds.has(d.deviceId.toUpperCase());
  });

  if (targets.length === 0) {
    return {
      success: true,
      updatedCount: 0,
      failedCount: 0,
      rebootRequired: false,
      errors: []
    };
  }

  // Separate WUA installable packages from read-only Vendor GPU Fallback notices.
  // Batch mode (no explicit deviceIds) ONLY runs silent WUA packages and never opens unsolicited browser tabs.
  const wuaTargets = targets.filter((t) => t.availableUpdate?.source === 'wua');
  const vendorFallbackTargets = wantedIds
    ? targets.filter((t) => t.availableUpdate?.source === 'vendor-fallback')
    : [];

  for (const vf of vendorFallbackTargets) {
    if (vf.availableUpdate?.vendorPortalUrl) {
      sendProgress(win, {
        jobId,
        stepIndex: 1,
        totalSteps: targets.length,
        currentTitle: `Portal Oficial GPU: ${vf.deviceName}`,
        logLine: `[GPU Oficial] Abrindo página oficial WHQL sem bloatware automático para ${vf.deviceName} (v${vf.availableUpdate.version})...`,
        status: 'running'
      });
      await shell.openExternal(vf.availableUpdate.vendorPortalUrl).catch(() => undefined);
    }
  }

  if (wuaTargets.length === 0) {
    sendDriverProgress(win, {
      jobId,
      stage: 'completed',
      currentDeviceIndex: vendorFallbackTargets.length,
      totalDevices: vendorFallbackTargets.length,
      percent: 100,
      message: 'Portal oficial do fabricante aberto para download limpo da GPU.'
    });
    sendProgress(win, {
      jobId,
      stepIndex: vendorFallbackTargets.length,
      totalSteps: vendorFallbackTargets.length,
      currentTitle: 'Consulta oficial concluída',
      logLine: '[OK] Portal oficial do fabricante aberto no navegador.',
      status: 'completed'
    });
    return {
      success: true,
      updatedCount: 0,
      failedCount: 0,
      rebootRequired: false,
      errors: []
    };
  }

  // Step 0: Create System Restore Point silently before applying updates
  sendDriverProgress(win, {
    jobId,
    stage: 'restore-point',
    currentDeviceIndex: 0,
    totalDevices: wuaTargets.length,
    percent: 5,
    message: 'Criando Ponto de Restauração do Sistema antes da atualização...'
  });
  sendProgress(win, {
    jobId,
    stepIndex: 0,
    totalSteps: wuaTargets.length,
    currentTitle: 'Criando Ponto de Restauração...',
    logLine: '[Segurança] Criando Ponto de Restauração do Windows (DEVICE_DRIVER_INSTALL)...',
    status: 'running'
  });

  const rp = await createSilentDriverRestorePoint();
  sendProgress(win, {
    jobId,
    stepIndex: 0,
    totalSteps: wuaTargets.length,
    currentTitle: 'Ponto de Restauração verificado',
    logLine: rp.created
      ? '  [OK] Ponto de Restauração criado com sucesso.'
      : `  [INFO] Ponto de Restauração: ${rp.note}`,
    status: 'running'
  });

  let updatedCount = 0;
  let rebootRequired = false;
  const errors: { deviceId: string; deviceName: string; error: string }[] = [];

  for (let idx = 0; idx < wuaTargets.length; idx++) {
    const dev = wuaTargets[idx];
    const upd = dev.availableUpdate!;
    const deviceNum = idx + 1;
    const basePercent = Math.round((idx / wuaTargets.length) * 90) + 5;
    const slice = Math.round(90 / wuaTargets.length);

    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hqtech-drv-'));
    const extractDir = path.join(tempRoot, 'extracted');
    fs.mkdirSync(extractDir, { recursive: true });

    let uncommittedBackup: DriverBackupEntry | null = null;

    try {
      const cabUrls = (upd.downloadUrls || []).filter((u) => isCabDownloadUrl(u));

      // Stage 1: Download & Signature Verification
      sendDriverProgress(win, {
        jobId,
        deviceId: dev.deviceId,
        deviceName: dev.deviceName,
        stage: 'download',
        currentDeviceIndex: deviceNum,
        totalDevices: wuaTargets.length,
        percent: Math.min(95, basePercent + Math.round(slice * 0.2)),
        message: `[${deviceNum}/${wuaTargets.length}] Baixando pacote WHQL oficial: ${dev.deviceName}...`
      });
      sendProgress(win, {
        jobId,
        stepIndex: deviceNum,
        totalSteps: wuaTargets.length,
        currentTitle: `Download: ${dev.deviceName}`,
        logLine: `[${deviceNum}/${wuaTargets.length}] Baixando e verificando assinatura digital para ${dev.deviceName} (${upd.title})...`,
        status: 'running'
      });

      let cabFiles: string[] = [];
      if (cabUrls.length > 0) {
        cabFiles = await downloadVerifiedCabPackages(cabUrls, upd.sha256, tempRoot);
        sendDriverProgress(win, {
          jobId,
          deviceId: dev.deviceId,
          deviceName: dev.deviceName,
          stage: 'verify',
          currentDeviceIndex: deviceNum,
          totalDevices: wuaTargets.length,
          percent: Math.min(95, basePercent + Math.round(slice * 0.4)),
          message: `[${deviceNum}/${wuaTargets.length}] Assinatura digital Authenticode WHQL validada.`
        });
      }

      // Stage 2: Pre-Installation Backup via pnputil /export-driver
      sendDriverProgress(win, {
        jobId,
        deviceId: dev.deviceId,
        deviceName: dev.deviceName,
        stage: 'backup',
        currentDeviceIndex: deviceNum,
        totalDevices: wuaTargets.length,
        percent: Math.min(96, basePercent + Math.round(slice * 0.6)),
        message: `[${deviceNum}/${wuaTargets.length}] Exportando backup do driver atual (${dev.infName || 'inbox'})...`
      });
      sendProgress(win, {
        jobId,
        stepIndex: deviceNum,
        totalSteps: wuaTargets.length,
        currentTitle: `Backup: ${dev.deviceName}`,
        logLine: `  -> Exportando backup pré-instalação (${dev.infName || 'driver nativo'}) v${dev.driverVersion}...`,
        status: 'running'
      });

      const backupEntry = await exportDeviceDriverBackup(dev);
      uncommittedBackup = backupEntry;
      sendProgress(win, {
        jobId,
        stepIndex: deviceNum,
        totalSteps: wuaTargets.length,
        currentTitle: `Backup salvo: ${dev.deviceName}`,
        logLine: backupEntry.isInboxFallback
          ? '  [OK] Driver atual é nativo do Windows (mantido no DriverStore).'
          : `  [OK] Backup exportado em: ${backupEntry.backupDir}`,
        status: 'running'
      });

      // Stage 3: Clean Installation via pnputil /add-driver *.inf /install (zero bloatware)
      sendDriverProgress(win, {
        jobId,
        deviceId: dev.deviceId,
        deviceName: dev.deviceName,
        stage: 'install',
        currentDeviceIndex: deviceNum,
        totalDevices: wuaTargets.length,
        percent: Math.min(98, basePercent + Math.round(slice * 0.85)),
        message: `[${deviceNum}/${wuaTargets.length}] Instalando driver limpo (.inf) em ${dev.deviceName}...`
      });

      if (cabFiles.length > 0) {
        for (let cIdx = 0; cIdx < cabFiles.length; cIdx++) {
          const cabSubDir = path.join(extractDir, `cab_${cIdx + 1}`);
          fs.mkdirSync(cabSubDir, { recursive: true });
          const expRes = await runNativeProcess('expand.exe', ['-F:*', cabFiles[cIdx], cabSubDir], 120000);
          if (expRes.code !== 0) {
            throw new Error(`Falha ao extrair pacote .cab oficial: ${expRes.stderr || expRes.stdout}`);
          }
        }

        const catFiles = findFilesByExtRecursive(extractDir, '.cat');
        if (catFiles.length === 0) {
          throw new Error('Pacote extraído não possui catálogo de assinatura digital WHQL (.cat).');
        }
        const catSig = await verifyAuthenticodeSignature(catFiles);
        if (!catSig.valid) {
          throw new Error(`Catálogo WHQL (.cat) com assinatura inválida: ${catSig.reason}`);
        }

        const infFiles = findInfFilesRecursive(extractDir);
        if (infFiles.length === 0) {
          throw new Error('Nenhum arquivo .inf encontrado dentro do pacote oficial extraído.');
        }

        const addArgs =
          infFiles.length === 1
            ? ['/add-driver', infFiles[0], '/install']
            : ['/add-driver', path.join(extractDir, '*.inf'), '/subdirs', '/install'];

        const pnpRes = await runNativeProcess('pnputil.exe', addArgs, 240000);
        const pnpOk = pnpRes.code === 0 || pnpRes.code === 3010 || pnpRes.code === 259;
        if (!pnpOk) {
          throw new Error(
            `pnputil /add-driver falhou (código ${pnpRes.code}): ${pnpRes.stderr || pnpRes.stdout}`
          );
        }
        if (pnpRes.code === 3010) {
          rebootRequired = true;
        }
      } else if (upd.updateId) {
        // Official WUA COM Fallback when bundle exposes no direct standalone .cab URL
        const comRes = await installViaWuaComFallback(upd.updateId);
        if (!comRes.installed) {
          throw new Error(comRes.error || 'Falha na instalação via Windows Update Agent.');
        }
        if (comRes.rebootRequired) {
          rebootRequired = true;
        }
      } else {
        throw new Error('Pacote sem URL .cab ou UpdateID oficial disponível.');
      }

      // Commit backup to manifest ONLY after Stage 3 installation succeeded
      if (uncommittedBackup) {
        commitDeviceDriverBackup(uncommittedBackup);
        uncommittedBackup = null;
      }

      updatedCount++;
      sendProgress(win, {
        jobId,
        stepIndex: deviceNum,
        totalSteps: wuaTargets.length,
        currentTitle: `Instalado: ${dev.deviceName}`,
        logLine: `  [OK] Driver limpo aplicado com sucesso para ${dev.deviceName} (-> ${upd.version}).`,
        status: 'running'
      });
    } catch (err) {
      // Remove uncommitted backup directory on disk if installation failed so prior backup stays intact
      if (uncommittedBackup && !uncommittedBackup.isInboxFallback && uncommittedBackup.backupDir) {
        try {
          fs.rmSync(uncommittedBackup.backupDir, { recursive: true, force: true });
        } catch {
          // Ignore cleanup locks
        }
      }
      const msg = err instanceof Error ? err.message : String(err);
      errors.push({ deviceId: dev.deviceId, deviceName: dev.deviceName, error: msg });
      sendProgress(win, {
        jobId,
        stepIndex: deviceNum,
        totalSteps: wuaTargets.length,
        currentTitle: `Erro em ${dev.deviceName}`,
        logLine: `  [X] Falha em ${dev.deviceName}: ${msg}`,
        status: 'running'
      });
    } finally {
      try {
        fs.rmSync(tempRoot, { recursive: true, force: true });
      } catch {
        // Ignore temp cleanup locks
      }
    }
  }

  const finalSuccess = errors.length === 0;
  const summaryMsg =
    errors.length === 0
      ? `${updatedCount} driver(s) oficial(is) atualizado(s) com sucesso!`
      : `Concluído: ${updatedCount} atualizado(s), ${errors.length} falha(s).`;

  sendDriverProgress(win, {
    jobId,
    stage: finalSuccess ? 'completed' : 'error',
    currentDeviceIndex: wuaTargets.length,
    totalDevices: wuaTargets.length,
    percent: 100,
    message: summaryMsg
  });
  sendProgress(win, {
    jobId,
    stepIndex: wuaTargets.length,
    totalSteps: wuaTargets.length,
    currentTitle: summaryMsg,
    logLine: `[Resumo] ${summaryMsg}${rebootRequired ? ' Reinicialização recomendada.' : ''}`,
    status: finalSuccess ? 'completed' : 'error'
  });

  return {
    success: finalSuccess,
    updatedCount,
    failedCount: errors.length,
    rebootRequired,
    restorePointCreated: rp.created,
    errors
  };
  } finally {
    inFlightDriverOperation = false;
  }
}
