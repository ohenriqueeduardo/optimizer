"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// electron/main.ts
var import_electron2 = require("electron");
var import_path = __toESM(require("path"), 1);
var import_fs2 = __toESM(require("fs"), 1);
var import_child_process3 = require("child_process");

// electron/ps.ts
var import_child_process = require("child_process");
function runPowerShell(script, timeoutMs = 45e3) {
  const encoded = Buffer.from(script, "utf16le").toString("base64");
  return new Promise((resolve, reject) => {
    const child = (0, import_child_process.spawn)(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded],
      { windowsHide: true }
    );
    let stdout = "";
    let stderr = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill("SIGKILL");
      } catch {
      }
      reject(new Error(`PowerShell timeout after ${Math.round(timeoutMs / 1e3)}s`));
    }, timeoutMs);
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const out = stdout.trim();
      const err = stderr.trim();
      if (code !== 0 && !out) {
        reject(new Error(err || `PowerShell exited with code ${code}`));
      } else {
        resolve(out);
      }
    });
  });
}
function sendProgress(win, event) {
  if (win && !win.isDestroyed()) {
    win.webContents.send("mw:task-progress", event);
  }
}

// electron/system.ts
var import_fs = __toESM(require("fs"), 1);
var import_os = __toESM(require("os"), 1);
var OEM_PORTAL_RULES = [
  {
    keywords: ["VAIO", "POSITIVO"],
    id: "oem-vaio",
    component: "Notebook / OEM",
    vendorName: "VAIO Brasil",
    portalName: "Portal de Drivers VAIO",
    url: "https://www.br.vaio.com/suporte/drivers",
    recommendation: "Drivers de \xC1udio, Control Center, Touchpad e WLAN pelo n\xFAmero de s\xE9rie.",
    checkLocalPath: "E:\\Drivers VAIO FE16"
  },
  {
    keywords: ["DELL", "ALIENWARE"],
    id: "oem-dell",
    component: "Computador / Notebook OEM",
    vendorName: "Dell",
    portalName: "Dell SupportAssist & Drivers",
    url: "https://www.dell.com/support/home/pt-br?app=drivers",
    wingetId: "Dell.CommandUpdate",
    recommendation: "Atualize BIOS e drivers via Dell Command Update ou Service Tag."
  },
  {
    keywords: ["LENOVO", "THINKPAD", "IDEAPAD", "LEGION"],
    id: "oem-lenovo",
    component: "Computador / Notebook OEM",
    vendorName: "Lenovo",
    portalName: "Lenovo Vantage & Suporte",
    url: "https://pcsupport.lenovo.com/br/pt/",
    recommendation: "Use a detec\xE7\xE3o autom\xE1tica Lenovo ou o app Lenovo Vantage."
  },
  {
    keywords: ["HP", "HEWLETT"],
    id: "oem-hp",
    component: "Computador / Notebook OEM",
    vendorName: "HP",
    portalName: "HP Support Assistant",
    url: "https://support.hp.com/br-pt/drivers",
    recommendation: "Atualize BIOS, \xE1udio e rede pelo portal oficial HP."
  },
  {
    keywords: ["ACER", "NITRO", "PREDATOR"],
    id: "oem-acer",
    component: "Computador / Notebook OEM",
    vendorName: "Acer",
    portalName: "Acer Drivers & Manuais",
    url: "https://www.acer.com/br-pt/support/drivers-and-manuals",
    recommendation: "Consulte pelo SNID para drivers de chipset e \xE1udio."
  },
  {
    keywords: ["ASUS", "ASUSTEK"],
    id: "oem-asus",
    component: "Placa-M\xE3e / Notebook",
    vendorName: "ASUS",
    portalName: "Centro de Downloads ASUS",
    url: "https://www.asus.com/br/support/download-center/",
    recommendation: "Drivers de BIOS, \xC1udio Realtek, LAN e Chipset para sua placa.",
    useBoardHardware: true
  },
  {
    keywords: ["GIGABYTE"],
    id: "oem-gigabyte",
    component: "Placa-M\xE3e",
    vendorName: "GIGABYTE",
    portalName: "GIGABYTE Suporte & Downloads",
    url: "https://www.gigabyte.com/br/Support/Consumer/Download",
    recommendation: "Drivers de \xE1udio, LAN e BIOS para sua placa-m\xE3e.",
    useBoardHardware: true
  },
  {
    keywords: ["MSI", "MICRO-STAR"],
    id: "oem-msi",
    component: "Placa-M\xE3e / Notebook",
    vendorName: "MSI",
    portalName: "MSI Center & Suporte",
    url: "https://br.msi.com/support/download",
    recommendation: "Drivers de LAN, \xC1udio e utilit\xE1rios oficiais MSI.",
    useBoardHardware: true
  },
  {
    keywords: ["ASROCK"],
    id: "oem-asrock",
    component: "Placa-M\xE3e",
    vendorName: "ASRock",
    portalName: "ASRock Suporte & Drivers",
    url: "https://www.asrock.com/support/index.br.asp",
    recommendation: "Drivers oficiais para sua placa-m\xE3e ASRock.",
    useBoardHardware: true
  },
  {
    keywords: ["SAMSUNG"],
    id: "oem-samsung",
    component: "Notebook",
    vendorName: "Samsung",
    portalName: "Samsung Update",
    url: "https://www.samsung.com/br/support/computing/",
    recommendation: "Utilize o app oficial Samsung Update para drivers Galaxy Book."
  }
];
var GPU_PORTAL_META = {
  NVIDIA: {
    component: "Placa de V\xEDdeo (GPU)",
    portalName: "NVIDIA Drivers / NVIDIA App",
    url: "https://www.nvidia.com/pt-br/geforce/drivers/",
    wingetId: "Nvidia.GeForceExperience",
    recommendation: "Drivers Game Ready ou Studio direto pelo portal NVIDIA."
  },
  AMD: {
    component: "Placa de V\xEDdeo (GPU)",
    portalName: "AMD Software: Adrenalin Edition",
    url: "https://www.amd.com/pt/support/download/drivers.html",
    recommendation: "Auto-Detect AMD para pacote Adrenalin certificado."
  },
  Intel: {
    component: "Gr\xE1ficos Integrados / GPU",
    portalName: "Intel Driver & Support Assistant",
    url: "https://www.intel.com.br/content/www/br/pt/support/detect.html",
    wingetId: "Intel.IntelDriverAndSupportAssistant",
    recommendation: "Verifica drivers gr\xE1ficos, Wi-Fi e Bluetooth Intel."
  }
};
var cachedHardware = null;
var cachedWindowsUpdates = [];
var inFlightSysInfo = null;
var inFlightWU = null;
var inFlightDrivers = null;
var inFlightMetrics = null;
var lastCpuTimes = null;
var lastGpuUsage = 0;
function classifyGpuVendor(name) {
  const upper = name.toUpperCase();
  if (upper.includes("NVIDIA") || upper.includes("GEFORCE") || upper.includes("RTX") || upper.includes("GTX")) {
    return "NVIDIA";
  }
  if (upper.includes("AMD") || upper.includes("RADEON")) return "AMD";
  if (upper.includes("INTEL") || upper.includes("UHD") || upper.includes("IRIS") || upper.includes("ARC")) {
    return "Intel";
  }
  return "Other";
}
function getLiveRamStats() {
  const totalBytes = import_os.default.totalmem();
  const freeBytes = import_os.default.freemem();
  const totalRamGB = Math.round(totalBytes / 1024 ** 3 * 100) / 100;
  const freeRamGB = Math.round(freeBytes / 1024 ** 3 * 100) / 100;
  const usedRamPercent = totalBytes > 0 ? Math.round((totalBytes - freeBytes) / totalBytes * 1e3) / 10 : 0;
  return { totalRamGB, freeRamGB, usedRamPercent };
}
function getLiveCpuUsage() {
  const cpus = import_os.default.cpus();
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
    percent = Math.round((1 - idleDiff / totalDiff) * 1e3) / 10;
  }
  lastCpuTimes = { idle, total };
  return Math.max(0, Math.min(100, percent));
}
async function getLiveMetrics() {
  if (inFlightMetrics) return inFlightMetrics;
  inFlightMetrics = (async () => {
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
      const raw = await runPowerShell(psScript, 6e3);
      const val = parseFloat(raw.replace(",", "."));
      if (!Number.isNaN(val)) {
        lastGpuUsage = Math.max(0, Math.min(100, val));
      }
    } catch {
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
function buildVendorDriverPortals(sys) {
  const portals = [];
  for (const gpu of sys.gpuList) {
    if (gpu.vendor === "Other") continue;
    const meta = GPU_PORTAL_META[gpu.vendor];
    portals.push({
      id: `gpu-${gpu.vendor.toLowerCase()}-${gpu.name}`,
      component: meta.component,
      detectedHardware: `${gpu.name} (v${gpu.driverVersion || "Detectado"})`,
      vendorName: gpu.vendor,
      portalName: meta.portalName,
      url: meta.url,
      wingetId: meta.wingetId,
      recommendation: meta.recommendation
    });
  }
  if (sys.cpuVendor === "AMD") {
    portals.push({
      id: "cpu-amd-chipset",
      component: "Processador & Chipset",
      detectedHardware: `${sys.cpuName} (${sys.motherboard.manufacturer} ${sys.motherboard.product})`,
      vendorName: "AMD",
      portalName: "Drivers de Chipset AMD",
      url: "https://www.amd.com/pt/support/download/drivers.html",
      recommendation: "Chipset Ryzen, energia e barramentos PCIe/USB."
    });
  } else if (sys.cpuVendor === "Intel") {
    portals.push({
      id: "cpu-intel-chipset",
      component: "Processador & Chipset",
      detectedHardware: `${sys.cpuName} (${sys.motherboard.manufacturer} ${sys.motherboard.product})`,
      vendorName: "Intel",
      portalName: "Intel Driver & Support Assistant",
      url: "https://www.intel.com.br/content/www/br/pt/support/detect.html",
      wingetId: "Intel.IntelDriverAndSupportAssistant",
      recommendation: "Drivers de Chipset INF, MEI, Rapid Storage e rede."
    });
  }
  const combinedOem = `${sys.computerManufacturer} ${sys.computerModel} ${sys.motherboard.manufacturer} ${sys.motherboard.product}`.toUpperCase();
  for (const rule of OEM_PORTAL_RULES) {
    const matched = rule.keywords.some((kw) => combinedOem.includes(kw));
    if (!matched) continue;
    const localFound = rule.checkLocalPath ? import_fs.default.existsSync(rule.checkLocalPath) : false;
    portals.push({
      id: rule.id,
      component: rule.component,
      detectedHardware: rule.useBoardHardware ? `${sys.motherboard.manufacturer} ${sys.motherboard.product}` : `${sys.computerManufacturer} ${sys.computerModel}`,
      vendorName: rule.vendorName,
      portalName: rule.portalName,
      url: rule.url,
      wingetId: rule.wingetId,
      recommendation: localFound ? `Pacote local "${rule.checkLocalPath}" dispon\xEDvel para este modelo.` : rule.recommendation
    });
  }
  return portals;
}
async function getSystemInfo(forceHardwareRefresh = false) {
  if (cachedHardware && !forceHardwareRefresh) {
    return { ...cachedHardware, ...getLiveRamStats() };
  }
  if (inFlightSysInfo) return inFlightSysInfo;
  inFlightSysInfo = (async () => {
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
      @{
        isAdmin = $isAdmin
        osName = [string]$os.Caption
        osVersion = [string]$os.Version
        osBuild = [int]$os.BuildNumber
        computerManufacturer = [string]$cs.Manufacturer
        computerModel = [string]$cs.Model
        cpuName = [string]$cpu.Name
        gpuList = $gpus
        motherboard = @{
          manufacturer = [string]$board.Manufacturer
          product = [string]$board.Product
        }
        diskTotalGB = [math]::Round($disk.Size / 1GB, 1)
        diskFreeGB = [math]::Round($disk.FreeSpace / 1GB, 1)
      } | ConvertTo-Json -Depth 4 -Compress
    `;
    try {
      const raw = await runPowerShell(psScript, 25e3);
      const parsed = JSON.parse(raw);
      const cpuUpper = (parsed.cpuName || "").toUpperCase();
      const cpuVendor = cpuUpper.includes("AMD") ? "AMD" : cpuUpper.includes("INTEL") ? "Intel" : "Other";
      const rawGpus = Array.isArray(parsed.gpuList) ? parsed.gpuList : [parsed.gpuList].filter(Boolean);
      const gpuList = rawGpus.map(
        (g) => ({
          ...g,
          vendor: classifyGpuVendor(g.name || "")
        })
      );
      cachedHardware = {
        isAdmin: !!parsed.isAdmin,
        osName: parsed.osName || "Windows 11",
        osVersion: parsed.osVersion || "10.0",
        osBuild: Number(parsed.osBuild) || 0,
        computerManufacturer: parsed.computerManufacturer || "PC",
        computerModel: parsed.computerModel || "Desktop",
        cpuName: parsed.cpuName || "Processador x64",
        cpuVendor,
        gpuList,
        motherboard: parsed.motherboard || { manufacturer: "", product: "" },
        diskTotalGB: Number(parsed.diskTotalGB) || 0,
        diskFreeGB: Number(parsed.diskFreeGB) || 0
      };
      return { ...cachedHardware, ...getLiveRamStats() };
    } catch (err) {
      console.error("[System] Failed to query hardware:", err);
      return {
        isAdmin: false,
        osName: "Windows 11",
        osVersion: "10.0.26100",
        osBuild: 26100,
        computerManufacturer: "PC",
        computerModel: "Desktop",
        cpuName: "Processador x64",
        cpuVendor: "Other",
        gpuList: [],
        motherboard: { manufacturer: "", product: "" },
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
async function checkWindowsUpdate() {
  if (inFlightWU) return inFlightWU;
  inFlightWU = (async () => {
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
      const raw = await runPowerShell(psScript, 45e3);
      const parsed = JSON.parse(raw);
      const updates = Array.isArray(parsed.updates) ? parsed.updates : parsed.updates ? [parsed.updates] : [];
      cachedWindowsUpdates = updates;
      return {
        checkedAt: parsed.checkedAt || (/* @__PURE__ */ new Date()).toLocaleTimeString(),
        pendingCount: updates.length,
        driverUpdatesCount: Number(parsed.driverUpdatesCount) || 0,
        rebootRequired: !!parsed.rebootRequired,
        updates,
        error: parsed.error || void 0
      };
    } catch (err) {
      return {
        checkedAt: (/* @__PURE__ */ new Date()).toLocaleTimeString(),
        pendingCount: 0,
        driverUpdatesCount: 0,
        rebootRequired: false,
        updates: [],
        error: err instanceof Error ? err.message : "Tempo limite ou erro ao consultar Windows Update."
      };
    } finally {
      inFlightWU = null;
    }
  })();
  return inFlightWU;
}
async function scanDrivers() {
  if (inFlightDrivers) return inFlightDrivers;
  inFlightDrivers = (async () => {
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
        runPowerShell(psScript, 3e4).catch(() => '{"problemDevices":[],"installedDrivers":[]}')
      ]);
      const parsed = JSON.parse(scanRaw || '{"problemDevices":[],"installedDrivers":[]}');
      const problemDevices = Array.isArray(parsed.problemDevices) ? parsed.problemDevices : parsed.problemDevices ? [parsed.problemDevices] : [];
      const installedDrivers = Array.isArray(parsed.installedDrivers) ? parsed.installedDrivers : parsed.installedDrivers ? [parsed.installedDrivers] : [];
      return {
        checkedAt: (/* @__PURE__ */ new Date()).toLocaleTimeString(),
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

// electron/winget.ts
var import_electron = require("electron");
var import_child_process2 = require("child_process");
function runWingetCommand(args, timeoutMs, onOutput) {
  return new Promise((resolve) => {
    const proc = (0, import_child_process2.spawn)("winget.exe", args, { windowsHide: true });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        proc.kill("SIGKILL");
      } catch {
      }
      resolve({ code: -1, stdout, stderr: `${stderr}
Timeout after ${Math.round(timeoutMs / 1e3)}s`.trim() });
    }, timeoutMs);
    const emitLines = (chunk) => {
      const text = chunk.toString("utf8");
      stdout += text;
      if (!onOutput) return;
      for (const rawLine of text.split(/[\r\n]+/)) {
        const clean = rawLine.trim();
        if (clean.length > 2 && !/^[-\\|/]+$/.test(clean)) {
          onOutput(clean);
        }
      }
    };
    proc.stdout.on("data", emitLines);
    proc.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    proc.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: err.message });
    });
    proc.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}
async function scanUpgradableApps() {
  try {
    const { stdout } = await runWingetCommand(
      ["upgrade", "--include-unknown", "--accept-source-agreements"],
      45e3
    );
    const lines = stdout.split(/\r?\n/).map((l) => l.replace(/^.*?\r/, "").trim()).filter((l) => l.length > 5);
    const separatorIdx = lines.findIndex((l) => /^-{10,}/.test(l));
    if (separatorIdx === -1) return [];
    const apps = [];
    for (let i = separatorIdx + 1; i < lines.length; i++) {
      const line = lines[i];
      if (line.includes("atualiza\xE7\xF5es dispon\xEDveis") || line.includes("upgrades available") || line.startsWith("-")) {
        continue;
      }
      const parts = line.split(/\s{2,}/);
      if (parts.length >= 4) {
        apps.push({
          name: parts[0],
          id: parts[1],
          currentVersion: parts[2],
          availableVersion: parts[3],
          source: parts[4] || "winget"
        });
        continue;
      }
      const tokens = line.split(/\s+/);
      if (tokens.length >= 4) {
        const source = tokens[tokens.length - 1];
        const availableVersion = tokens[tokens.length - 2];
        const currentVersion = tokens[tokens.length - 3];
        const id = tokens[tokens.length - 4];
        const name = tokens.slice(0, tokens.length - 4).join(" ") || id;
        if (id.includes(".") || source === "winget" || source === "msstore") {
          apps.push({ name, id, currentVersion, availableVersion, source });
        }
      }
    }
    return apps;
  } catch (err) {
    console.error("[Winget] scanUpgradableApps error:", err);
    return [];
  }
}
async function upgradeApps(win, jobId, options) {
  const steps = [];
  if (options.selectedIds && options.selectedIds.length > 0) {
    for (const appId of options.selectedIds) {
      steps.push({
        title: `Atualizando ${appId} via Winget...`,
        run: async (stepIndex, totalSteps) => {
          await runWingetCommand(
            [
              "upgrade",
              "--id",
              appId,
              "-e",
              "--include-unknown",
              "--accept-package-agreements",
              "--accept-source-agreements",
              "--silent"
            ],
            18e4,
            (line) => sendProgress(win, {
              jobId,
              stepIndex,
              totalSteps,
              currentTitle: `Atualizando ${appId}`,
              logLine: `  ${line}`,
              status: "running"
            })
          );
        }
      });
    }
  } else if (options.winget) {
    steps.push({
      title: "Atualizando todos os aplicativos Desktop & Store via Winget...",
      run: async (stepIndex, totalSteps) => {
        await runWingetCommand(
          [
            "upgrade",
            "--all",
            "--include-unknown",
            "--accept-package-agreements",
            "--accept-source-agreements",
            "--silent"
          ],
          3e5,
          (line) => sendProgress(win, {
            jobId,
            stepIndex,
            totalSteps,
            currentTitle: "Winget Upgrade --all",
            logLine: `  ${line}`,
            status: "running"
          })
        );
      }
    });
  }
  if (options.msStore) {
    steps.push({
      title: "Acionando verifica\xE7\xE3o de atualiza\xE7\xF5es da Microsoft Store (CIM ScanMethod)...",
      run: async () => {
        await runPowerShell(
          `Get-CimInstance -Namespace "Root\\cimv2\\mdm\\dmmap" -ClassName "MDM_EnterpriseModernAppManagement_AppManagement01" -ErrorAction SilentlyContinue | Invoke-CimMethod -MethodName UpdateScanMethod -ErrorAction SilentlyContinue | Out-Null`,
          3e4
        ).catch(() => void 0);
      }
    });
  }
  for (let i = 0; i < steps.length; i++) {
    const stepIndex = i + 1;
    const s = steps[i];
    sendProgress(win, {
      jobId,
      stepIndex,
      totalSteps: steps.length,
      currentTitle: s.title,
      logLine: `[${stepIndex}/${steps.length}] ${s.title}`,
      status: "running"
    });
    await s.run(stepIndex, steps.length);
  }
  sendProgress(win, {
    jobId,
    stepIndex: steps.length,
    totalSteps: steps.length,
    currentTitle: "Atualiza\xE7\xE3o de aplicativos conclu\xEDda!",
    logLine: "\u2714 Todos os gerenciadores selecionados finalizaram a atualiza\xE7\xE3o.",
    status: "completed"
  });
  return { success: true };
}
async function installApps(win, jobId, apps) {
  const total = apps.length;
  for (let i = 0; i < total; i++) {
    const item = apps[i];
    const stepIndex = i + 1;
    sendProgress(win, {
      jobId,
      stepIndex,
      totalSteps: total,
      currentTitle: `Instalando ${item.name}...`,
      logLine: `[${stepIndex}/${total}] Instalando ${item.name} (${item.wingetId})...`,
      status: "running"
    });
    const args = ["install", "--id", item.wingetId, "-e", "--accept-source-agreements", "--accept-package-agreements"];
    if (item.silent) args.push("--silent");
    const { code } = await runWingetCommand(args, 24e4);
    if (code === 0) {
      sendProgress(win, {
        jobId,
        stepIndex,
        totalSteps: total,
        currentTitle: `${item.name} instalado`,
        logLine: `  \u2714 ${item.name} instalado com sucesso via winget.`,
        status: "running"
      });
    } else {
      sendProgress(win, {
        jobId,
        stepIndex,
        totalSteps: total,
        currentTitle: `Fallback para ${item.name}`,
        logLine: `  \u26A0 Winget retornou c\xF3digo ${code} para ${item.name}. Abrindo link oficial: ${item.fallbackUrl}`,
        status: "running"
      });
      await import_electron.shell.openExternal(item.fallbackUrl).catch(() => void 0);
    }
  }
  sendProgress(win, {
    jobId,
    stepIndex: total,
    totalSteps: total,
    currentTitle: "Instala\xE7\xE3o de programas conclu\xEDda!",
    logLine: `\u2714 Processo de instala\xE7\xE3o finalizado para ${total} programa(s).`,
    status: "completed"
  });
  return { success: true };
}

// electron/main.ts
var mainWindow = null;
function createWindow() {
  mainWindow = new import_electron2.BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 1024,
    minHeight: 700,
    backgroundColor: "#030712",
    title: "MW Inform\xE1tica - Control Center & Otimizador Windows 11",
    autoHideMenuBar: true,
    webPreferences: {
      preload: import_path.default.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(import_path.default.join(__dirname, "../dist/index.html"));
  }
}
async function openUriSafely(uri) {
  if (uri.startsWith("ms-settings:") || uri.startsWith("ms-windows-store:") || uri.startsWith("https://") || uri.startsWith("http://")) {
    await import_electron2.shell.openExternal(uri);
    return;
  }
  if (uri === "devmgmt.msc" || uri === "wuapp") {
    (0, import_child_process3.spawn)("cmd.exe", ["/c", "start", "", uri], { windowsHide: true, detached: true }).unref();
    return;
  }
  if (import_fs2.default.existsSync(uri)) {
    await import_electron2.shell.openPath(uri);
  }
}
async function runOptimizationTasks(jobId, tasks, simulateOnly) {
  const totalSteps = tasks.length;
  const logLines = [];
  const timestamp = (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-");
  const logDir = import_path.default.join(import_electron2.app.getPath("userData"), "logs");
  const logPath = import_path.default.join(logDir, `otimizacao-${timestamp}.log`);
  for (let i = 0; i < totalSteps; i++) {
    const t = tasks[i];
    const stepIndex = i + 1;
    sendProgress(mainWindow, {
      jobId,
      stepIndex,
      totalSteps,
      currentTitle: t.title,
      logLine: `[${stepIndex}/${totalSteps}] ${simulateOnly ? "[SIMULA\xC7\xC3O] " : ""}Executando: ${t.title}...`,
      status: "running"
    });
    if (simulateOnly) {
      for (const cmd of t.commands) {
        const simMsg = `  -> [SIMULADO] ${cmd}`;
        logLines.push(simMsg);
        sendProgress(mainWindow, {
          jobId,
          stepIndex,
          totalSteps,
          currentTitle: t.title,
          logLine: simMsg,
          status: "running"
        });
      }
      await new Promise((r) => setTimeout(r, 120));
      continue;
    }
    const batchedScript = `$ErrorActionPreference = 'Continue'
${t.commands.join("\n")}`;
    try {
      await runPowerShell(batchedScript, 12e4);
      const okMsg = `  -> [OK] ${t.commands.length} comando(s) aplicados para "${t.title}".`;
      logLines.push(okMsg);
      sendProgress(mainWindow, {
        jobId,
        stepIndex,
        totalSteps,
        currentTitle: t.title,
        logLine: okMsg,
        status: "running"
      });
    } catch (err) {
      const errMsg = `  -> [AVISO] ${err instanceof Error ? err.message : String(err)}`;
      logLines.push(errMsg);
      sendProgress(mainWindow, {
        jobId,
        stepIndex,
        totalSteps,
        currentTitle: t.title,
        logLine: errMsg,
        status: "running"
      });
    }
  }
  try {
    import_fs2.default.mkdirSync(logDir, { recursive: true });
    import_fs2.default.writeFileSync(logPath, logLines.join("\n"), "utf8");
  } catch (err) {
    console.error("[Log] Failed to write optimization log:", err);
  }
  sendProgress(mainWindow, {
    jobId,
    stepIndex: totalSteps,
    totalSteps,
    currentTitle: "Otimiza\xE7\xE3o conclu\xEDda com sucesso!",
    logLine: `\u2714 Todas as ${totalSteps} etapas selecionadas foram finalizadas. Log salvo em: ${logPath}`,
    status: "completed"
  });
  return { success: true, logPath };
}
import_electron2.app.whenReady().then(() => {
  import_electron2.ipcMain.handle("mw:get-system-info", () => getSystemInfo(false));
  import_electron2.ipcMain.handle("mw:get-live-metrics", () => getLiveMetrics());
  import_electron2.ipcMain.handle("mw:check-windows-update", () => checkWindowsUpdate());
  import_electron2.ipcMain.handle("mw:scan-drivers", () => scanDrivers());
  import_electron2.ipcMain.handle("mw:open-uri", (_event, uri) => openUriSafely(uri));
  import_electron2.ipcMain.handle("mw:relaunch-admin", async () => {
    const exePath = process.execPath.replace(/'/g, "''");
    const rawArgs = process.argv.slice(1);
    const argClause = rawArgs.length > 0 ? `-ArgumentList @(${rawArgs.map((a) => `'${a.replace(/'/g, "''")}'`).join(", ")})` : "";
    try {
      await runPowerShell(`Start-Process -FilePath '${exePath}' ${argClause} -Verb RunAs`, 15e3);
      import_electron2.app.quit();
    } catch (err) {
      console.warn("[Admin] Elevation cancelled or failed:", err);
    }
  });
  import_electron2.ipcMain.handle(
    "mw:run-optimization-tasks",
    (_event, payload) => runOptimizationTasks(payload.jobId, payload.tasks, payload.simulateOnly)
  );
  import_electron2.ipcMain.handle("mw:scan-upgradable-apps", () => scanUpgradableApps());
  import_electron2.ipcMain.handle(
    "mw:upgrade-apps",
    (_event, payload) => upgradeApps(mainWindow, payload.jobId, payload.options)
  );
  import_electron2.ipcMain.handle(
    "mw:install-apps",
    (_event, payload) => installApps(mainWindow, payload.jobId, payload.apps)
  );
  createWindow();
});
import_electron2.app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    import_electron2.app.quit();
  }
});
//# sourceMappingURL=main.cjs.map
