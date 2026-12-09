import fs from 'fs';
import os from 'os';
import { runPowerShell } from './ps';
import {
  SystemInfo,
  LiveMetrics,
  WindowsUpdateStatus,
  WindowsUpdateItem,
  DriverScanResult,
  DriverDeviceIssue,
  InstalledDriverItem,
  VendorDriverPortal
} from '../src/types/ipc';

interface StaticHardwareSnapshot {
  isAdmin: boolean;
  osName: string;
  osVersion: string;
  osBuild: number;
  computerManufacturer: string;
  computerModel: string;
  cpuName: string;
  cpuVendor: 'AMD' | 'Intel' | 'Other';
  cpuCores?: number;
  cpuThreads?: number;
  gpuList: SystemInfo['gpuList'];
  gpuVramMB?: number;
  motherboard: SystemInfo['motherboard'];
  diskTotalGB: number;
  diskFreeGB: number;
  storageType?: 'NVMe' | 'SSD' | 'HDD' | 'Unknown';
}

interface OemPortalRule {
  keywords: string[];
  id: string;
  component: string;
  vendorName: string;
  portalName: string;
  url: string;
  wingetId?: string;
  recommendation: string;
  useBoardHardware?: boolean;
  checkLocalPath?: string;
}

const OEM_PORTAL_RULES: OemPortalRule[] = [
  {
    keywords: ['VAIO', 'POSITIVO'],
    id: 'oem-vaio',
    component: 'Notebook / OEM',
    vendorName: 'VAIO Brasil',
    portalName: 'Portal de Drivers VAIO',
    url: 'https://www.br.vaio.com/suporte/drivers',
    recommendation: 'Drivers de Áudio, Control Center, Touchpad e WLAN pelo número de série.',
    checkLocalPath: 'E:\\Drivers VAIO FE16'
  },
  {
    keywords: ['DELL', 'ALIENWARE'],
    id: 'oem-dell',
    component: 'Computador / Notebook OEM',
    vendorName: 'Dell',
    portalName: 'Dell SupportAssist & Drivers',
    url: 'https://www.dell.com/support/home/pt-br?app=drivers',
    wingetId: 'Dell.CommandUpdate',
    recommendation: 'Atualize BIOS e drivers via Dell Command Update ou Service Tag.'
  },
  {
    keywords: ['LENOVO', 'THINKPAD', 'IDEAPAD', 'LEGION'],
    id: 'oem-lenovo',
    component: 'Computador / Notebook OEM',
    vendorName: 'Lenovo',
    portalName: 'Lenovo Vantage & Suporte',
    url: 'https://pcsupport.lenovo.com/br/pt/',
    recommendation: 'Use a detecção automática Lenovo ou o app Lenovo Vantage.'
  },
  {
    keywords: ['HP', 'HEWLETT'],
    id: 'oem-hp',
    component: 'Computador / Notebook OEM',
    vendorName: 'HP',
    portalName: 'HP Support Assistant',
    url: 'https://support.hp.com/br-pt/drivers',
    recommendation: 'Atualize BIOS, áudio e rede pelo portal oficial HP.'
  },
  {
    keywords: ['ACER', 'NITRO', 'PREDATOR'],
    id: 'oem-acer',
    component: 'Computador / Notebook OEM',
    vendorName: 'Acer',
    portalName: 'Acer Drivers & Manuais',
    url: 'https://www.acer.com/br-pt/support/drivers-and-manuals',
    recommendation: 'Consulte pelo SNID para drivers de chipset e áudio.'
  },
  {
    keywords: ['ASUS', 'ASUSTEK'],
    id: 'oem-asus',
    component: 'Placa-Mãe / Notebook',
    vendorName: 'ASUS',
    portalName: 'Centro de Downloads ASUS',
    url: 'https://www.asus.com/br/support/download-center/',
    recommendation: 'Drivers de BIOS, Áudio Realtek, LAN e Chipset para sua placa.',
    useBoardHardware: true
  },
  {
    keywords: ['GIGABYTE'],
    id: 'oem-gigabyte',
    component: 'Placa-Mãe',
    vendorName: 'GIGABYTE',
    portalName: 'GIGABYTE Suporte & Downloads',
    url: 'https://www.gigabyte.com/br/Support/Consumer/Download',
    recommendation: 'Drivers de áudio, LAN e BIOS para sua placa-mãe.',
    useBoardHardware: true
  },
  {
    keywords: ['MSI', 'MICRO-STAR'],
    id: 'oem-msi',
    component: 'Placa-Mãe / Notebook',
    vendorName: 'MSI',
    portalName: 'MSI Center & Suporte',
    url: 'https://br.msi.com/support/download',
    recommendation: 'Drivers de LAN, Áudio e utilitários oficiais MSI.',
    useBoardHardware: true
  },
  {
    keywords: ['ASROCK'],
    id: 'oem-asrock',
    component: 'Placa-Mãe',
    vendorName: 'ASRock',
    portalName: 'ASRock Suporte & Drivers',
    url: 'https://www.asrock.com/support/index.br.asp',
    recommendation: 'Drivers oficiais para sua placa-mãe ASRock.',
    useBoardHardware: true
  },
  {
    keywords: ['SAMSUNG'],
    id: 'oem-samsung',
    component: 'Notebook',
    vendorName: 'Samsung',
    portalName: 'Samsung Update',
    url: 'https://www.samsung.com/br/support/computing/',
    recommendation: 'Utilize o app oficial Samsung Update para drivers Galaxy Book.'
  }
];

const GPU_PORTAL_META: Record<
  'NVIDIA' | 'AMD' | 'Intel',
  {
    component: string;
    portalName: string;
    url: string;
    suiteUrl?: string;
    suitePaths: string[];
    wingetId?: string;
    recommendation: string;
  }
> = {
  NVIDIA: {
    component: 'Placa de Vídeo (GPU)',
    portalName: 'NVIDIA App / Drivers GeForce',
    url: 'https://www.nvidia.com/pt-br/geforce/drivers/',
    suiteUrl: 'https://www.nvidia.com/pt-br/software/nvidia-app/',
    suitePaths: [
      'C:\\Program Files\\NVIDIA Corporation\\NVIDIA app\\CEF\\NVIDIA app.exe',
      'C:\\Program Files\\NVIDIA Corporation\\NVIDIA GeForce Experience\\NVIDIA GeForce Experience.exe'
    ],
    recommendation: 'Drivers Game Ready ou Studio direto pelo NVIDIA App ou portal GeForce.'
  },
  AMD: {
    component: 'Placa de Vídeo (GPU)',
    portalName: 'AMD Software: Adrenalin Edition',
    url: 'https://www.amd.com/pt/support/download/drivers.html',
    suitePaths: ['C:\\Program Files\\AMD\\CNext\\CNext\\RadeonSoftware.exe'],
    recommendation: 'Auto-Detect AMD para pacote Adrenalin certificado.'
  },
  Intel: {
    component: 'Gráficos Integrados / GPU',
    portalName: 'Intel Driver & Support Assistant',
    url: 'https://www.intel.com.br/content/www/br/pt/support/detect.html',
    suitePaths: [
      'C:\\Program Files (x86)\\Intel\\Driver and Support Assistant\\DSATray.exe',
      'C:\\Program Files\\Intel\\Driver and Support Assistant\\DSATray.exe'
    ],
    wingetId: 'Intel.IntelDriverAndSupportAssistant',
    recommendation: 'Verifica drivers gráficos, Wi-Fi e Bluetooth Intel.'
  }
};

function findFirstExistingPath(paths: string[]): string | undefined {
  for (const p of paths) {
    try {
      if (fs.existsSync(p)) return p;
    } catch {
      // Ignore path access errors
    }
  }
  return undefined;
}

let cachedHardware: StaticHardwareSnapshot | null = null;
let cachedWindowsUpdates: WindowsUpdateItem[] = [];
let cachedWindowsUpdateStatus: WindowsUpdateStatus | null = null;
let lastWuCheckedAt = 0;
const WU_BACKGROUND_CACHE_MS = 10 * 60 * 1000;
let inFlightSysInfo: Promise<SystemInfo> | null = null;
let inFlightWU: Promise<WindowsUpdateStatus> | null = null;
let inFlightDrivers: Promise<DriverScanResult> | null = null;
let inFlightMetrics: Promise<LiveMetrics> | null = null;
let lastCpuTimes: { idle: number; total: number } | null = null;
let lastGpuUsage = 0;

function classifyGpuVendor(name: string): 'NVIDIA' | 'AMD' | 'Intel' | 'Other' {
  const upper = name.toUpperCase();
  if (upper.includes('NVIDIA') || upper.includes('GEFORCE') || upper.includes('RTX') || upper.includes('GTX')) {
    return 'NVIDIA';
  }
  if (upper.includes('AMD') || upper.includes('RADEON')) return 'AMD';
  if (upper.includes('INTEL') || upper.includes('UHD') || upper.includes('IRIS') || upper.includes('ARC')) {
    return 'Intel';
  }
  return 'Other';
}

function getLiveRamStats(): { totalRamGB: number; freeRamGB: number; usedRamPercent: number } {
  const totalBytes = os.totalmem();
  const freeBytes = os.freemem();
  const totalRamGB = Math.round((totalBytes / 1024 ** 3) * 100) / 100;
  const freeRamGB = Math.round((freeBytes / 1024 ** 3) * 100) / 100;
  const usedRamPercent = totalBytes > 0 ? Math.round(((totalBytes - freeBytes) / totalBytes) * 1000) / 10 : 0;
  return { totalRamGB, freeRamGB, usedRamPercent };
}

function getLiveCpuUsage(): number {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    idle += cpu.times.idle;
    total += cpu.times.user + cpu.times.nice + cpu.times.sys + cpu.times.idle + cpu.times.irq;
  }

  let percent = 0;
  if (lastCpuTimes && total > lastCpuTimes.total) {
    const idleDiff = idle - lastCpuTimes.idle;
    const totalDiff = total - lastCpuTimes.total;
    percent = Math.round((1 - idleDiff / totalDiff) * 1000) / 10;
  }
  lastCpuTimes = { idle, total };
  return Math.max(0, Math.min(100, percent));
}

export async function getLiveMetrics(): Promise<LiveMetrics> {
  if (inFlightMetrics) return inFlightMetrics;

  inFlightMetrics = (async (): Promise<LiveMetrics> => {
    const cpuUsagePercent = getLiveCpuUsage();
    const ram = getLiveRamStats();

    try {
      const psScript = `
        $ProgressPreference = 'SilentlyContinue'
        $ErrorActionPreference = 'SilentlyContinue'
        $g = Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine |
          Where-Object { $_.Name -match 'engtype_3D' } |
          Measure-Object -Property UtilizationPercentage -Sum
        [math]::Min(100, [math]::Round([double]$g.Sum, 1))
      `;
      const raw = await runPowerShell(psScript, 6000);
      const val = parseFloat(raw.replace(',', '.'));
      if (!Number.isNaN(val)) {
        lastGpuUsage = Math.max(0, Math.min(100, val));
      }
    } catch {
      // Keep last known GPU value on transient counter timeout
    } finally {
      inFlightMetrics = null;
    }

    return {
      cpuUsagePercent,
      gpuUsagePercent: lastGpuUsage,
      ...ram
    };
  })();

  return inFlightMetrics;
}

export function buildVendorDriverPortals(sys: SystemInfo): VendorDriverPortal[] {
  const portals: VendorDriverPortal[] = [];

  for (const gpu of sys.gpuList) {
    if (gpu.vendor === 'Other') continue;
    const meta = GPU_PORTAL_META[gpu.vendor];
    const suiteLaunchPath = findFirstExistingPath(meta.suitePaths);
    portals.push({
      id: `gpu-${gpu.vendor.toLowerCase()}-${gpu.name}`,
      component: meta.component,
      detectedHardware: `${gpu.name} (v${gpu.driverVersion || 'Detectado'})`,
      vendorName: gpu.vendor,
      portalName: meta.portalName,
      url: meta.url,
      suiteUrl: meta.suiteUrl,
      wingetId: meta.wingetId,
      suiteInstalled: Boolean(suiteLaunchPath),
      suiteLaunchPath,
      recommendation: meta.recommendation
    });
  }

  if (sys.cpuVendor === 'AMD') {
    portals.push({
      id: 'cpu-amd-chipset',
      component: 'Processador & Chipset',
      detectedHardware: `${sys.cpuName} (${sys.motherboard.manufacturer} ${sys.motherboard.product})`,
      vendorName: 'AMD',
      portalName: 'Drivers de Chipset AMD',
      url: 'https://www.amd.com/pt/support/download/drivers.html',
      recommendation: 'Chipset Ryzen, energia e barramentos PCIe/USB.'
    });
  } else if (sys.cpuVendor === 'Intel') {
    const intelDsaPath = findFirstExistingPath(GPU_PORTAL_META.Intel.suitePaths);
    portals.push({
      id: 'cpu-intel-chipset',
      component: 'Processador & Chipset',
      detectedHardware: `${sys.cpuName} (${sys.motherboard.manufacturer} ${sys.motherboard.product})`,
      vendorName: 'Intel',
      portalName: 'Intel Driver & Support Assistant',
      url: 'https://www.intel.com.br/content/www/br/pt/support/detect.html',
      wingetId: 'Intel.IntelDriverAndSupportAssistant',
      suiteInstalled: Boolean(intelDsaPath),
      suiteLaunchPath: intelDsaPath,
      recommendation: 'Drivers de Chipset INF, MEI, Rapid Storage e rede.'
    });
  }

  // Strictly match OEM rules ONLY against this machine's actual hardware strings
  const combinedOem = `${sys.computerManufacturer} ${sys.computerModel} ${sys.motherboard.manufacturer} ${sys.motherboard.product}`.toUpperCase();

  for (const rule of OEM_PORTAL_RULES) {
    const matched = rule.keywords.some((kw) => combinedOem.includes(kw));
    if (!matched) continue;

    const localFound = rule.checkLocalPath ? fs.existsSync(rule.checkLocalPath) : false;
    portals.push({
      id: rule.id,
      component: rule.component,
      detectedHardware: rule.useBoardHardware
        ? `${sys.motherboard.manufacturer} ${sys.motherboard.product}`
        : `${sys.computerManufacturer} ${sys.computerModel}`,
      vendorName: rule.vendorName,
      portalName: rule.portalName,
      url: rule.url,
      wingetId: rule.wingetId,
      recommendation: localFound
        ? `Pacote local "${rule.checkLocalPath}" disponível para este modelo.`
        : rule.recommendation
    });
  }

  return portals;
}

export async function getSystemInfo(forceHardwareRefresh = false): Promise<SystemInfo> {
  if (cachedHardware && !forceHardwareRefresh) {
    return { ...cachedHardware, ...getLiveRamStats() };
  }

  if (inFlightSysInfo) return inFlightSysInfo;

  inFlightSysInfo = (async (): Promise<SystemInfo> => {
    const psScript = `
      $ProgressPreference = 'SilentlyContinue'
      $ErrorActionPreference = 'SilentlyContinue'
      $isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
      $os = Get-CimInstance Win32_OperatingSystem
      $cs = Get-CimInstance Win32_ComputerSystem
      $cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
      $gpus = @(Get-CimInstance Win32_VideoController | ForEach-Object {
        $dDate = ''
        if ($_.DriverDate) { $dDate = $_.DriverDate.ToString('yyyy-MM-dd') }
        @{
          name = [string]$_.Name
          driverVersion = [string]$_.DriverVersion
          driverDate = $dDate
        }
      })
      $board = Get-CimInstance Win32_BaseBoard | Select-Object -First 1
      $disk = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'"
      $storageType = 'Unknown'
      try {
        $part = Get-Partition -DriveLetter C -ErrorAction SilentlyContinue
        $phys = if ($part) { Get-PhysicalDisk -ErrorAction SilentlyContinue | Where-Object { $_.DeviceId -eq $part.DiskNumber } | Select-Object -First 1 } else { $null }
        if (-not $phys) { $phys = Get-PhysicalDisk -ErrorAction SilentlyContinue | Select-Object -First 1 }
        if ($phys) {
          if ($phys.BusType -eq 'NVMe') { $storageType = 'NVMe' }
          elseif ($phys.MediaType -eq 'SSD') { $storageType = 'SSD' }
          elseif ($phys.MediaType -eq 'HDD') { $storageType = 'HDD' }
        }
      } catch {}
      $gpuVramMB = 0
      try {
        $q = Get-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}\0*' -ErrorAction SilentlyContinue |
          Where-Object { $_.'HardwareInformation.qwMemorySize' } |
          Select-Object -ExpandProperty 'HardwareInformation.qwMemorySize' |
          Measure-Object -Maximum
        if ($q.Maximum) { $gpuVramMB = [math]::Round([double]$q.Maximum / 1MB, 0) }
      } catch {}
      @{
        isAdmin = $isAdmin
        osName = [string]$os.Caption
        osVersion = [string]$os.Version
        osBuild = [int]$os.BuildNumber
        computerManufacturer = [string]$cs.Manufacturer
        computerModel = [string]$cs.Model
        cpuName = [string]$cpu.Name
        cpuCores = [int]$cpu.NumberOfCores
        cpuThreads = [int]$cpu.NumberOfLogicalProcessors
        gpuList = $gpus
        gpuVramMB = $gpuVramMB
        motherboard = @{
          manufacturer = [string]$board.Manufacturer
          product = [string]$board.Product
        }
        diskTotalGB = [math]::Round($disk.Size / 1GB, 1)
        diskFreeGB = [math]::Round($disk.FreeSpace / 1GB, 1)
        storageType = $storageType
      } | ConvertTo-Json -Depth 4 -Compress
    `;

    try {
      const raw = await runPowerShell(psScript, 25000);
      const parsed = JSON.parse(raw);

      const cpuUpper = (parsed.cpuName || '').toUpperCase();
      const cpuVendor: SystemInfo['cpuVendor'] = cpuUpper.includes('AMD')
        ? 'AMD'
        : cpuUpper.includes('INTEL')
        ? 'Intel'
        : 'Other';

      const rawGpus = Array.isArray(parsed.gpuList) ? parsed.gpuList : [parsed.gpuList].filter(Boolean);
      const gpuList: SystemInfo['gpuList'] = rawGpus.map(
        (g: { name: string; driverVersion: string; driverDate: string }) => ({
          ...g,
          vendor: classifyGpuVendor(g.name || '')
        })
      );

      cachedHardware = {
        isAdmin: !!parsed.isAdmin,
        osName: parsed.osName || 'Windows 11',
        osVersion: parsed.osVersion || '10.0',
        osBuild: Number(parsed.osBuild) || 0,
        computerManufacturer: parsed.computerManufacturer || 'PC',
        computerModel: parsed.computerModel || 'Desktop',
        cpuName: parsed.cpuName || 'Processador x64',
        cpuVendor,
        cpuCores: Number(parsed.cpuCores) || undefined,
        cpuThreads: Number(parsed.cpuThreads) || undefined,
        gpuList,
        gpuVramMB: Number(parsed.gpuVramMB) || undefined,
        motherboard: parsed.motherboard || { manufacturer: '', product: '' },
        diskTotalGB: Number(parsed.diskTotalGB) || 0,
        diskFreeGB: Number(parsed.diskFreeGB) || 0,
        storageType: parsed.storageType || 'Unknown'
      };

      return { ...cachedHardware, ...getLiveRamStats() };
    } catch (err) {
      console.error('[System] Failed to query hardware:', err);
      return {
        isAdmin: false,
        osName: 'Windows 11',
        osVersion: '10.0.26100',
        osBuild: 26100,
        computerManufacturer: 'PC',
        computerModel: 'Desktop',
        cpuName: 'Processador x64',
        cpuVendor: 'Other',
        gpuList: [],
        motherboard: { manufacturer: '', product: '' },
        diskTotalGB: 0,
        diskFreeGB: 0,
        ...getLiveRamStats()
      };
    } finally {
      inFlightSysInfo = null;
    }
  })();

  return inFlightSysInfo;
}

export async function checkWindowsUpdate(forceRefresh = true): Promise<WindowsUpdateStatus> {
  if (!forceRefresh && cachedWindowsUpdateStatus && Date.now() - lastWuCheckedAt < WU_BACKGROUND_CACHE_MS) {
    return cachedWindowsUpdateStatus;
  }

  if (inFlightWU) return inFlightWU;

  inFlightWU = (async (): Promise<WindowsUpdateStatus> => {
    const psScript = `
      $ProgressPreference = 'SilentlyContinue'
      $ErrorActionPreference = 'SilentlyContinue'
      $rebootRequired = Test-Path "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\WindowsUpdate\\Auto Update\\RebootRequired"
      $updatesList = @()
      $errMsg = $null
      try {
        $session = New-Object -ComObject Microsoft.Update.Session
        $searcher = $session.CreateUpdateSearcher()
        $searchResult = $searcher.Search("IsInstalled=0 and IsHidden=0")
        foreach ($upd in $searchResult.Updates) {
          $isDrv = ($null -ne $upd.DriverModel) -or ($upd.Title -match 'Driver')
          $kb = ''
          if ($upd.KBArticleIDs.Count -gt 0) { $kb = "KB" + $upd.KBArticleIDs.Item(0) }
          $updatesList += @{
            title = [string]$upd.Title
            kb = [string]$kb
            isDriver = [bool]$isDrv
            isMandatory = [bool]$upd.IsMandatory
            sizeMB = [math]::Round($upd.MaxDownloadSize / 1MB, 1)
          }
        }
      } catch {
        $errMsg = $_.Exception.Message
      }

      $drvCount = @($updatesList | Where-Object { $_.isDriver -eq $true }).Count
      @{
        checkedAt = (Get-Date).ToString('HH:mm:ss')
        pendingCount = $updatesList.Count
        driverUpdatesCount = $drvCount
        rebootRequired = [bool]$rebootRequired
        updates = $updatesList
        error = $errMsg
      } | ConvertTo-Json -Depth 4 -Compress
    `;

    try {
      const raw = await runPowerShell(psScript, 45000);
      const parsed = JSON.parse(raw);
      const updates: WindowsUpdateItem[] = Array.isArray(parsed.updates)
        ? parsed.updates
        : parsed.updates
        ? [parsed.updates]
        : [];
      cachedWindowsUpdates = updates;
      const result: WindowsUpdateStatus = {
        checkedAt: parsed.checkedAt || new Date().toLocaleTimeString(),
        pendingCount: updates.length,
        driverUpdatesCount: Number(parsed.driverUpdatesCount) || 0,
        rebootRequired: !!parsed.rebootRequired,
        updates,
        error: parsed.error || undefined
      };
      if (!result.error) {
        cachedWindowsUpdateStatus = result;
        lastWuCheckedAt = Date.now();
      }
      return result;
    } catch (err: unknown) {
      return {
        checkedAt: new Date().toLocaleTimeString(),
        pendingCount: 0,
        driverUpdatesCount: 0,
        rebootRequired: false,
        updates: [],
        error: err instanceof Error ? err.message : 'Tempo limite ou erro ao consultar Windows Update.'
      };
    } finally {
      inFlightWU = null;
    }
  })();

  return inFlightWU;
}

export async function scanDrivers(): Promise<DriverScanResult> {
  if (inFlightDrivers) return inFlightDrivers;

  inFlightDrivers = (async (): Promise<DriverScanResult> => {
    try {
      const psScript = `
        $ProgressPreference = 'SilentlyContinue'
        $ErrorActionPreference = 'SilentlyContinue'
        $issues = @(Get-CimInstance Win32_PnPEntity | Where-Object { $_.ConfigManagerErrorCode -ne 0 -and $null -ne $_.ConfigManagerErrorCode } | ForEach-Object {
          @{
            name = [string]$_.Name
            deviceId = [string]$_.DeviceID
            status = [string]$_.Status
            errorCode = [int]$_.ConfigManagerErrorCode
            className = [string]$_.PNPClass
          }
        })

        $drivers = @(Get-CimInstance Win32_PnPSignedDriver |
          Where-Object {
            $_.DeviceClass -in @('DISPLAY','NET','MEDIA','BLUETOOTH','USB','SCSIADAPTER','HDC') -and
            $_.DriverVersion -and
            $_.DeviceName -and
            $_.DeviceName -notmatch 'WAN Miniport|Kernel Debug|Root Hub|Generic'
          } |
          Sort-Object -Property DeviceClass, DeviceName -Unique |
          Select-Object -First 40 |
          ForEach-Object {
            $dDate = ''
            if ($_.DriverDate) { $dDate = $_.DriverDate.ToString('yyyy-MM-dd') }
            @{
              deviceName = [string]$_.DeviceName
              deviceClass = [string]$_.DeviceClass
              driverVersion = [string]$_.DriverVersion
              driverDate = $dDate
              manufacturer = [string]$_.Manufacturer
            }
          })

        @{ problemDevices = $issues; installedDrivers = $drivers } | ConvertTo-Json -Depth 4 -Compress
      `;

      const [sysInfo, scanRaw] = await Promise.all([
        getSystemInfo(false),
        runPowerShell(psScript, 30000).catch(() => '{"problemDevices":[],"installedDrivers":[]}')
      ]);

      const parsed = JSON.parse(scanRaw || '{"problemDevices":[],"installedDrivers":[]}');
      const problemDevices: DriverDeviceIssue[] = Array.isArray(parsed.problemDevices)
        ? parsed.problemDevices
        : parsed.problemDevices
        ? [parsed.problemDevices]
        : [];
      const installedDrivers: InstalledDriverItem[] = Array.isArray(parsed.installedDrivers)
        ? parsed.installedDrivers
        : parsed.installedDrivers
        ? [parsed.installedDrivers]
        : [];

      return {
        checkedAt: new Date().toLocaleTimeString(),
        problemDevices,
        installedDrivers,
        pendingWindowsUpdateDrivers: cachedWindowsUpdates.filter((u) => u.isDriver),
        vendorPortals: buildVendorDriverPortals(sysInfo)
      };
    } finally {
      inFlightDrivers = null;
    }
  })();

  return inFlightDrivers;
}
