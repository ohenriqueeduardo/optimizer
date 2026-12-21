import { BrowserWindow } from 'electron';
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { InstalledAppItem } from '../src/types/ipc';
import {
  extractExeFromCommand,
  GENERIC_SYSTEM_EXECUTABLES,
  resolveHighResIconsBatch
} from './icons';
import { runPowerShell, sendProgress } from './ps';

const GAME_KEYWORDS = [
  'steam',
  'epic games',
  'riot games',
  'valorant',
  'league of legends',
  'ubisoft',
  'ea app',
  'origin',
  'battle.net',
  'blizzard',
  'rockstar',
  'gog galaxy',
  'minecraft',
  'roblox',
  'fortnite',
  'counter-strike',
  'cyberpunk',
  'red dead',
  'elden ring',
  'hogwarts',
  'gta ',
  'xbox'
];

const GENERIC_PUBLISHERS = new Set([
  '',
  'microsoft',
  'microsoft corporation',
  'google',
  'google llc',
  'adobe',
  'adobe inc.',
  'valve',
  'valve corporation',
  'epic games, inc.',
  'electronic arts',
  'unknown'
]);

function classifyCategory(
  name: string,
  publisher: string,
  _installLocation: string,
  source: 'win32' | 'store'
): InstalledAppItem['category'] {
  if (source === 'store') {
    return 'Store & Microsoft';
  }

  const nameLow = name.toLowerCase();
  const pubLow = publisher.toLowerCase();
  if (
    pubLow.includes('microsoft') ||
    nameLow.startsWith('microsoft ') ||
    nameLow.includes('onedrive') ||
    nameLow.includes('cortana') ||
    nameLow.includes('xbox') ||
    nameLow.includes('copilot') ||
    nameLow.includes('clipchamp') ||
    nameLow.includes('bing ')
  ) {
    return 'Store & Microsoft';
  }

  return 'Aplicativos da Máquina';
}

export async function scanInstalledApps(): Promise<InstalledAppItem[]> {
  const psScript = `
    $ProgressPreference = 'SilentlyContinue'
    $ErrorActionPreference = 'SilentlyContinue'
    $results = New-Object System.Collections.Generic.List[object]

    $regPaths = @(
      'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
      'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
      'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
    )

    foreach ($rp in $regPaths) {
      Get-ItemProperty -Path $rp | ForEach-Object {
        $name = [string]$_.DisplayName
        if ([string]::IsNullOrWhiteSpace($name)) { return }
        if ($_.SystemComponent -eq 1) { return }
        if ($_.ReleaseType -eq 'Security Update' -or $_.ReleaseType -eq 'Update Rollup') { return }
        $uninst = [string]$_.UninstallString
        $quiet = [string]$_.QuietUninstallString
        if ([string]::IsNullOrWhiteSpace($uninst) -and [string]::IsNullOrWhiteSpace($quiet)) { return }

        $sizeKB = 0
        if ($_.EstimatedSize) { $sizeKB = [int]$_.EstimatedSize }
        $results.Add(@{
          id = [string]$_.PSChildName
          name = $name.Trim()
          version = [string]$_.DisplayVersion
          publisher = [string]$_.Publisher
          source = 'win32'
          sizeMB = [math]::Round($sizeKB / 1024, 1)
          installLocation = [string]$_.InstallLocation
          uninstallString = $uninst
          quietUninstallString = $quiet
          registryPath = [string]$_.PSPath
          packageFullName = ''
          displayIcon = [string]$_.DisplayIcon
          storeIconPath = ''
        })
      }
    }

    Get-AppxPackage | Where-Object { -not $_.IsFramework -and $_.SignatureKind -ne 'System' } | ForEach-Object {
      $pkgName = [string]$_.Name
      if ([string]::IsNullOrWhiteSpace($pkgName)) { return }
      $cleanName = ($pkgName -replace '^[^.]+\\.', '') -replace '\\.', ' '
      if ([string]::IsNullOrWhiteSpace($cleanName)) { $cleanName = $pkgName }

      $storeIconPath = ''
      $loc = [string]$_.InstallLocation
      if (-not [string]::IsNullOrWhiteSpace($loc)) {
        $manifestPath = Join-Path $loc 'AppxManifest.xml'
        if (Test-Path -LiteralPath $manifestPath) {
          try {
            [xml]$xml = Get-Content -LiteralPath $manifestPath -ErrorAction Stop
            $ve = $xml.Package.Applications.Application.VisualElements | Select-Object -First 1
            $candRels = @()
            if ($ve -and $ve.Square44x44Logo) { $candRels += [string]$ve.Square44x44Logo }
            if ($xml.Package.Properties.Logo) { $candRels += [string]$xml.Package.Properties.Logo }

            foreach ($logoRel in $candRels) {
              if ([string]::IsNullOrWhiteSpace($logoRel)) { continue }
              $exactLogo = Join-Path $loc $logoRel
              $logoDir = Split-Path -Path $exactLogo -Parent
              $logoBase = [System.IO.Path]::GetFileNameWithoutExtension($exactLogo)
              $logoExt = [System.IO.Path]::GetExtension($exactLogo)
              if ((Test-Path -LiteralPath $logoDir) -and (-not [string]::IsNullOrWhiteSpace($logoBase))) {
                $files = Get-ChildItem -LiteralPath $logoDir -Filter "$logoBase*$logoExt" -File
                $best = $files | Where-Object { $_.Name -like '*altform-unplated*' -and $_.Name -like '*targetsize-64*' } | Select-Object -First 1
                if (-not $best) { $best = $files | Where-Object { $_.Name -like '*altform-unplated*' -and $_.Name -like '*targetsize-48*' } | Select-Object -First 1 }
                if (-not $best) { $best = $files | Where-Object { $_.Name -like '*altform-unplated*' } | Select-Object -First 1 }
                if (-not $best) { $best = $files | Where-Object { $_.Name -like '*targetsize-64*' -or $_.Name -like '*targetsize-48*' } | Select-Object -First 1 }
                if (-not $best) { $best = $files | Where-Object { $_.Name -like '*scale-200*' -or $_.Name -like '*scale-150*' } | Select-Object -First 1 }
                if (-not $best) { $best = $files | Select-Object -First 1 }
                if ($best) {
                  $storeIconPath = $best.FullName
                  break
                }
              }
              if (Test-Path -LiteralPath $exactLogo) {
                $storeIconPath = $exactLogo
                break
              }
            }
          } catch {}
        }
      }

      $results.Add(@{
        id = [string]$_.PackageFullName
        name = $cleanName.Trim()
        version = [string]$_.Version
        publisher = [string]$_.PublisherDisplayName
        source = 'store'
        sizeMB = 0
        installLocation = $loc
        uninstallString = ''
        quietUninstallString = ''
        registryPath = ''
        packageFullName = [string]$_.PackageFullName
        displayIcon = ''
        storeIconPath = $storeIconPath
      })
    }

    $results | ConvertTo-Json -Depth 4 -Compress
  `;

  try {
    const raw = await runPowerShell(psScript, 30000);
    if (!raw || raw === 'null') return [];
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : [parsed];

    const seen = new Set<string>();
    const rawEntries: {
      item: InstalledAppItem;
      displayIcon: string;
      storeIconPath: string;
    }[] = [];

    for (const row of list) {
      const name = String(row.name || '').trim();
      if (!name) continue;
      const source: 'win32' | 'store' = row.source === 'store' ? 'store' : 'win32';
      const dedupeKey = `${source}:${name.toLowerCase()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const publisher = String(row.publisher || '').trim();
      const installLocation = String(row.installLocation || '').trim();

      rawEntries.push({
        item: {
          id: `${source}-${String(row.id || name)}`,
          name,
          version: String(row.version || '').trim(),
          publisher,
          source,
          category: classifyCategory(name, publisher, installLocation, source),
          sizeMB: Number(row.sizeMB) || 0,
          installLocation,
          uninstallString: String(row.uninstallString || '').trim(),
          quietUninstallString: String(row.quietUninstallString || '').trim(),
          registryPath: String(row.registryPath || '').trim() || undefined,
          packageFullName: String(row.packageFullName || '').trim() || undefined
        },
        displayIcon: String(row.displayIcon || '').trim(),
        storeIconPath: String(row.storeIconPath || '').trim()
      });
    }

    const iconMap = await resolveHighResIconsBatch(
      rawEntries.map((entry) => ({
        key: entry.item.id,
        displayIcon: entry.displayIcon,
        installLocation: entry.item.installLocation,
        uninstallString: entry.item.uninstallString,
        storeIconPath: entry.storeIconPath
      }))
    );

    const items = rawEntries.map((e) => ({
      ...e.item,
      iconDataUrl: iconMap.get(e.item.id)
    }));
    items.sort((a, b) => {
      if (b.sizeMB !== a.sizeMB) return b.sizeMB - a.sizeMB;
      return a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' });
    });
    return items;
  } catch (err) {
    console.error('[Uninstaller] Failed to scan installed apps:', err);
    return [];
  }
}

function normalizeWinPath(p: string): string {
  return path.resolve(p.replace(/^"+|"+$/g, '').trim()).toLowerCase();
}

function isSafeLeftoverPath(candidatePath: string): boolean {
  if (!candidatePath || candidatePath.length < 6) return false;
  const resolved = path.resolve(candidatePath.replace(/^"+|"+$/g, '').trim());
  const norm = resolved.toLowerCase();

  const home = os.homedir().toLowerCase();
  const localAppData = (process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')).toLowerCase();
  const localLow = path.join(home, 'AppData', 'LocalLow').toLowerCase();
  const appData = (process.env.APPDATA || path.join(home, 'AppData', 'Roaming')).toLowerCase();
  const programData = (process.env.ProgramData || 'C:\\ProgramData').toLowerCase();
  const programFiles = (process.env.ProgramFiles || 'C:\\Program Files').toLowerCase();
  const programFiles86 = (process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)').toLowerCase();
  const publicDir = (process.env.PUBLIC || 'C:\\Users\\Public').toLowerCase();
  const tmpDir = os.tmpdir().toLowerCase();
  const winDir = (process.env.WINDIR || 'C:\\Windows').toLowerCase();

  const protectedPaths = new Set([
    'c:\\',
    'd:\\',
    'e:\\',
    winDir,
    programFiles,
    programFiles86,
    path.join(programFiles, 'common files'),
    path.join(programFiles86, 'common files'),
    path.join(programFiles, 'windowsapps'),
    programData,
    path.join(programData, 'microsoft'),
    path.join(programData, 'microsoft', 'windows'),
    path.join(programData, 'microsoft', 'windows', 'start menu'),
    path.join(programData, 'microsoft', 'windows', 'start menu', 'programs'),
    'c:\\users',
    home,
    publicDir,
    path.join(publicDir, 'documents'),
    path.join(publicDir, 'desktop'),
    localAppData,
    localLow,
    tmpDir,
    path.join(localAppData, 'programs'),
    path.join(localAppData, 'microsoft'),
    appData,
    path.join(appData, 'microsoft'),
    path.join(appData, 'microsoft', 'windows'),
    path.join(appData, 'microsoft', 'windows', 'start menu'),
    path.join(appData, 'microsoft', 'windows', 'start menu', 'programs'),
    path.join(home, 'documents'),
    path.join(home, 'documents', 'my games'),
    path.join(home, 'desktop'),
    path.join(home, 'downloads'),
    path.join(home, 'saved games'),
    path.join(programFiles86, 'steam'),
    path.join(programFiles86, 'steam', 'steamapps'),
    path.join(programFiles86, 'steam', 'steamapps', 'common')
  ]);

  if (protectedPaths.has(norm)) return false;
  if (norm.startsWith(winDir)) return false;

  // Must have at least 3 path segments (e.g. C:\Program Files\AppName)
  const segments = resolved.split(path.sep).filter(Boolean);
  return segments.length >= 3;
}

function getFolderSizeBytes(dirPath: string, depth = 0): number {
  if (depth > 6) return 0;
  let total = 0;
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        total += getFolderSizeBytes(full, depth + 1);
      } else if (entry.isFile()) {
        total += fs.statSync(full).size;
      }
    }
  } catch {
    // Ignore locked/inaccessible files
  }
  return total;
}

function sanitizeFolderNames(appItem: InstalledAppItem): string[] {
  const names = new Set<string>();
  const base = appItem.name
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s+v?\d+(\.\d+)*$/i, '')
    .trim();

  if (appItem.name.length >= 3) names.add(appItem.name);
  if (base.length >= 3) names.add(base);
  const compact = base.replace(/[^a-zA-Z0-9._-]/g, '');
  if (compact.length >= 4) names.add(compact);
  return Array.from(names);
}

function findLeftoverFolders(appItem: InstalledAppItem): string[] {
  const candidates = new Set<string>();

  if (appItem.installLocation && isSafeLeftoverPath(appItem.installLocation) && fs.existsSync(appItem.installLocation)) {
    candidates.add(path.resolve(appItem.installLocation));
  }

  const uninstExe = extractExeFromCommand(appItem.uninstallString || appItem.quietUninstallString);
  if (uninstExe && !GENERIC_SYSTEM_EXECUTABLES.has(path.basename(uninstExe).toLowerCase())) {
    const uninstDir = path.dirname(uninstExe);
    if (isSafeLeftoverPath(uninstDir) && fs.existsSync(uninstDir)) {
      const dirName = path.basename(uninstDir).toLowerCase();
      const appNamesLower = sanitizeFolderNames(appItem).map((n) => n.toLowerCase());
      if (appNamesLower.some((n) => dirName === n || dirName.includes(n))) {
        candidates.add(path.resolve(uninstDir));
      }
    }
  }

  const home = os.homedir();
  const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  const localLow = path.join(home, 'AppData', 'LocalLow');
  const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
  const programData = process.env.ProgramData || 'C:\\ProgramData';
  const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
  const programFiles86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const publicDir = process.env.PUBLIC || 'C:\\Users\\Public';

  const roots = [
    programFiles,
    programFiles86,
    path.join(programFiles, 'Common Files'),
    path.join(programFiles86, 'Common Files'),
    localAppData,
    path.join(localAppData, 'Programs'),
    localLow,
    appData,
    programData,
    os.tmpdir(),
    path.join(home, 'Saved Games'),
    path.join(home, 'Documents'),
    path.join(home, 'Documents', 'My Games'),
    path.join(publicDir, 'Documents'),
    path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(programData, 'Microsoft', 'Windows', 'Start Menu', 'Programs')
  ];

  const appNames = sanitizeFolderNames(appItem);
  const pubClean = appItem.publisher.replace(/[<>:"/\\|?*]/g, '').trim();
  const hasSpecificPublisher = pubClean.length >= 3 && !GENERIC_PUBLISHERS.has(pubClean.toLowerCase());

  for (const root of roots) {
    for (const name of appNames) {
      const direct = path.join(root, name);
      if (isSafeLeftoverPath(direct) && fs.existsSync(direct)) {
        candidates.add(path.resolve(direct));
      }
      if (hasSpecificPublisher) {
        const nested = path.join(root, pubClean, name);
        if (isSafeLeftoverPath(nested) && fs.existsSync(nested)) {
          candidates.add(path.resolve(nested));
        }
      }
    }
  }

  // Deduplicate case-insensitively
  const unique: string[] = [];
  const seenNorm = new Set<string>();
  for (const c of candidates) {
    const n = normalizeWinPath(c);
    if (!seenNorm.has(n)) {
      seenNorm.add(n);
      unique.push(c);
    }
  }
  return unique;
}

function findLeftoverShortcuts(appItem: InstalledAppItem): string[] {
  const home = os.homedir();
  const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
  const programData = process.env.ProgramData || 'C:\\ProgramData';
  const publicDir = process.env.PUBLIC || 'C:\\Users\\Public';

  const shortcutDirs = [
    path.join(home, 'Desktop'),
    path.join(publicDir, 'Desktop'),
    path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(programData, 'Microsoft', 'Windows', 'Start Menu', 'Programs')
  ];

  const appNamesLower = sanitizeFolderNames(appItem)
    .map((n) => n.toLowerCase())
    .filter((n) => n.length >= 4);

  if (appNamesLower.length === 0) return [];

  const found: string[] = [];
  for (const dir of shortcutDirs) {
    try {
      if (!fs.existsSync(dir)) continue;
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isFile()) continue;
        const lowerName = entry.name.toLowerCase();
        if (!lowerName.endsWith('.lnk') && !lowerName.endsWith('.url')) continue;
        const base = path.basename(lowerName, path.extname(lowerName)).trim();
        if (appNamesLower.some((n) => base === n || base.startsWith(`${n} `) || base.startsWith(`${n}-`))) {
          found.push(path.join(dir, entry.name));
        }
      }
    } catch {
      // Ignore inaccessible shortcut directories
    }
  }
  return found;
}

async function cleanRegistryAndSystemTraces(appItem: InstalledAppItem): Promise<string[]> {
  const appNames = sanitizeFolderNames(appItem).filter((n) => n.length >= 4);
  const pubClean = appItem.publisher.replace(/[<>:"/\\|?*]/g, '').trim();
  const hasSpecificPublisher = pubClean.length >= 4 && !GENERIC_PUBLISHERS.has(pubClean.toLowerCase());
  const installLoc = (appItem.installLocation || '').replace(/^"+|"+$/g, '').trim();
  const regPath = (appItem.registryPath || '').trim();

  const payloadJson = JSON.stringify({
    appNames,
    publisher: hasSpecificPublisher ? pubClean : '',
    installLocation: installLoc.length >= 10 ? installLoc : '',
    registryPath: regPath
  });

  const payloadB64 = Buffer.from(payloadJson, 'utf8').toString('base64');

  const psScript = `
    $ErrorActionPreference = 'SilentlyContinue'
    $ProgressPreference = 'SilentlyContinue'
    $raw = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${payloadB64}'))
    $cfg = $raw | ConvertFrom-Json
    $removed = New-Object System.Collections.Generic.List[string]

    $protected = @(
      'microsoft', 'windows', 'system', 'policies', 'classes', 'clients',
      'currentversion', 'intel', 'amd', 'nvidia', 'realtek', 'qualcomm',
      'broadcom', 'adobe', 'google', 'mozilla', 'valve', 'steam',
      'epic games', 'electronic arts', 'oracle', 'python', 'nodejs', 'git'
    )

    function Is-SafeRegName([string]$n) {
      if ([string]::IsNullOrWhiteSpace($n)) { return $false }
      $low = $n.Trim().ToLowerInvariant()
      if ($low.Length -lt 4) { return $false }
      return -not ($protected -contains $low)
    }

    # 1. Orphaned Uninstall Registry Key
    if (-not [string]::IsNullOrWhiteSpace($cfg.registryPath)) {
      if (Test-Path -LiteralPath $cfg.registryPath) {
        try {
          Remove-Item -LiteralPath $cfg.registryPath -Recurse -Force -ErrorAction Stop
          $removed.Add("Registro (Uninstall): $($cfg.registryPath)")
        } catch {}
      }
    }

    # 2. Software keys in HKCU / HKLM / WOW6432Node
    $swRoots = @(
      'HKCU:\\Software',
      'HKLM:\\SOFTWARE',
      'HKLM:\\SOFTWARE\\WOW6432Node'
    )
    foreach ($root in $swRoots) {
      if (-not (Test-Path -LiteralPath $root)) { continue }
      foreach ($name in $cfg.appNames) {
        if (-not (Is-SafeRegName $name)) { continue }
        $directKey = Join-Path $root $name
        if (Test-Path -LiteralPath $directKey) {
          try {
            Remove-Item -LiteralPath $directKey -Recurse -Force -ErrorAction Stop
            $removed.Add("Registro (Software): $directKey")
          } catch {}
        }
        if (-not [string]::IsNullOrWhiteSpace($cfg.publisher)) {
          $pubKey = Join-Path $root $cfg.publisher
          $nestedKey = Join-Path $pubKey $name
          if (Test-Path -LiteralPath $nestedKey) {
            try {
              Remove-Item -LiteralPath $nestedKey -Recurse -Force -ErrorAction Stop
              $removed.Add("Registro (Software): $nestedKey")
              $kObj = Get-Item -LiteralPath $pubKey -ErrorAction SilentlyContinue
              if ($kObj -and $kObj.SubKeyCount -eq 0 -and $kObj.ValueCount -eq 0) {
                Remove-Item -LiteralPath $pubKey -Force -ErrorAction SilentlyContinue
              }
            } catch {}
          }
        }
      }
    }

    # 3. App Paths
    $appPathsRoots = @(
      'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\App Paths',
      'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths',
      'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\App Paths'
    )
    $locLower = if ($cfg.installLocation) { $cfg.installLocation.ToLowerInvariant() } else { '' }
    foreach ($apRoot in $appPathsRoots) {
      if (-not (Test-Path -LiteralPath $apRoot)) { continue }
      Get-ChildItem -LiteralPath $apRoot | ForEach-Object {
        $subName = $_.PSChildName -replace '\\.exe$', ''
        $matched = $false
        foreach ($n in $cfg.appNames) {
          if ((Is-SafeRegName $n) -and ($subName.ToLowerInvariant() -eq $n.ToLowerInvariant())) {
            $matched = $true
            break
          }
        }
        if (-not $matched -and $locLower) {
          $defVal = [string](Get-ItemProperty -LiteralPath $_.PSPath -Name '(default)' -ErrorAction SilentlyContinue).'(default)'
          if ($defVal -and $defVal.ToLowerInvariant().Contains($locLower)) {
            $matched = $true
          }
        }
        if ($matched) {
          try {
            Remove-Item -LiteralPath $_.PSPath -Recurse -Force -ErrorAction Stop
            $removed.Add("Registro (App Paths): $($_.PSChildName)")
          } catch {}
        }
      }
    }

    # 4. Startup Run entries
    $runRoots = @(
      'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
      'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run',
      'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run'
    )
    foreach ($runRoot in $runRoots) {
      if (-not (Test-Path -LiteralPath $runRoot)) { continue }
      $props = Get-ItemProperty -LiteralPath $runRoot
      if (-not $props) { continue }
      foreach ($p in $props.PSObject.Properties) {
        if ($p.Name -in @('PSPath', 'PSParentPath', 'PSChildName', 'PSDrive', 'PSProvider')) { continue }
        $pNameLow = $p.Name.ToLowerInvariant()
        $pValLow = ([string]$p.Value).ToLowerInvariant()
        $matchRun = $false
        foreach ($n in $cfg.appNames) {
          if ((Is-SafeRegName $n) -and ($pNameLow -eq $n.ToLowerInvariant())) {
            $matchRun = $true
            break
          }
        }
        if (-not $matchRun -and $locLower -and $pValLow.Contains($locLower)) {
          $matchRun = $true
        }
        if ($matchRun) {
          try {
            Remove-ItemProperty -LiteralPath $runRoot -Name $p.Name -Force -ErrorAction Stop
            $removed.Add("Registro (Inicialização): $($p.Name)")
          } catch {}
        }
      }
    }

    # 5. MuiCache & Scheduled Tasks tied to InstallLocation
    if ($locLower) {
      $muiPath = 'HKCU:\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\Shell\\MuiCache'
      if (Test-Path -LiteralPath $muiPath) {
        $muiProps = Get-ItemProperty -LiteralPath $muiPath
        if ($muiProps) {
          foreach ($p in $muiProps.PSObject.Properties) {
            if ($p.Name.ToLowerInvariant().StartsWith($locLower)) {
              try {
                Remove-ItemProperty -LiteralPath $muiPath -Name $p.Name -Force -ErrorAction Stop
                $removed.Add("Registro (MuiCache): $($p.Name)")
              } catch {}
            }
          }
        }
      }

      Get-ScheduledTask | Where-Object { $_.TaskPath -notlike '\\Microsoft\\*' } | ForEach-Object {
        $task = $_
        $hit = $false
        foreach ($act in $task.Actions) {
          if ($act.Execute -and $act.Execute.ToLowerInvariant().Contains($locLower)) {
            $hit = $true
            break
          }
        }
        if ($hit) {
          try {
            Unregister-ScheduledTask -TaskName $task.TaskName -TaskPath $task.TaskPath -Confirm:$false -ErrorAction Stop
            $removed.Add("Tarefa Agendada: $($task.TaskName)")
          } catch {}
        }
      }
    }

    $removed | ConvertTo-Json -Compress
  `;

  try {
    const raw = await runPowerShell(psScript, 25000);
    if (!raw || raw === 'null') return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [String(parsed)];
  } catch {
    return [];
  }
}

function runCommandAsync(command: string, args: string[], timeoutMs = 120000): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { windowsHide: true, shell: false });
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        // Ignore
      }
      resolve(1);
    }, timeoutMs);

    child.on('close', (code) => {
      clearTimeout(timer);
      resolve(code ?? 1);
    });
    child.on('error', () => {
      clearTimeout(timer);
      resolve(1);
    });
  });
}

async function runSingleUninstaller(app: InstalledAppItem): Promise<boolean> {
  if (app.source === 'store' && app.packageFullName) {
    const escaped = app.packageFullName.replace(/'/g, "''");
    try {
      await runPowerShell(`Remove-AppxPackage -Package '${escaped}' -ErrorAction Stop`, 60000);
      return true;
    } catch {
      return false;
    }
  }

  const rawCmd = app.quietUninstallString || app.uninstallString;
  if (!rawCmd) return false;

  const lower = rawCmd.toLowerCase();
  if (lower.includes('msiexec')) {
    const guidMatch = rawCmd.match(/\{[0-9a-fA-F-]{36}\}/);
    if (guidMatch) {
      const code = await runCommandAsync('msiexec.exe', ['/x', guidMatch[0], '/qn', '/norestart']);
      if (code === 0 || code === 3010) return true;
      const fallbackCode = await runCommandAsync('msiexec.exe', ['/x', guidMatch[0], '/passive', '/norestart']);
      return fallbackCode === 0 || fallbackCode === 3010;
    }
  }

  const code = await runCommandAsync('cmd.exe', ['/c', rawCmd]);
  return code === 0;
}

export async function uninstallApps(
  mainWindow: BrowserWindow | null,
  jobId: string,
  apps: InstalledAppItem[],
  _cleanLeftovers = true
): Promise<{ success: boolean; removedFolders: number; freedMB: number }> {
  let removedFolders = 0;
  let removedTraces = 0;
  let freedBytes = 0;
  const total = apps.length;

  for (let i = 0; i < total; i++) {
    const appItem = apps[i];
    sendProgress(mainWindow, {
      jobId,
      stepIndex: i,
      totalSteps: total,
      currentTitle: `Desinstalando ${appItem.name}`,
      logLine: `[${i + 1}/${total}] Executando desinstalador de "${appItem.name}"...`,
      status: 'running'
    });

    const uninstalled = await runSingleUninstaller(appItem);
    sendProgress(mainWindow, {
      jobId,
      stepIndex: i,
      totalSteps: total,
      currentTitle: `Desinstalando ${appItem.name}`,
      logLine: uninstalled
        ? `✓ Desinstalador de "${appItem.name}" concluído.`
        : `⚠ Desinstalador de "${appItem.name}" retornou aviso ou foi cancelado.`,
      status: 'running'
    });

    // 1. Pastas raízes e diretórios residuais
    const leftovers = findLeftoverFolders(appItem);
    if (leftovers.length === 0) {
      sendProgress(mainWindow, {
        jobId,
        stepIndex: i,
        totalSteps: total,
        currentTitle: `Limpando pastas de ${appItem.name}`,
        logLine: `  • Nenhuma pasta residual encontrada para "${appItem.name}".`,
        status: 'running'
      });
    } else {
      for (const folder of leftovers) {
        const folderBytes = getFolderSizeBytes(folder);
        try {
          fs.rmSync(folder, { recursive: true, force: true });
          removedFolders += 1;
          freedBytes += folderBytes;
          const mb = Math.round((folderBytes / (1024 * 1024)) * 10) / 10;
          sendProgress(mainWindow, {
            jobId,
            stepIndex: i,
            totalSteps: total,
            currentTitle: `Limpando pastas de ${appItem.name}`,
            logLine: `  ✓ Pasta residual removida: ${folder} (${mb} MB)`,
            status: 'running'
          });
        } catch {
          sendProgress(mainWindow, {
            jobId,
            stepIndex: i,
            totalSteps: total,
            currentTitle: `Limpando pastas de ${appItem.name}`,
            logLine: `  ⚠ Não foi possível remover (em uso ou sem permissão): ${folder}`,
            status: 'running'
          });
        }
      }
    }

    // 2. Atalhos residuais (Área de Trabalho e Menu Iniciar)
    const shortcuts = findLeftoverShortcuts(appItem);
    for (const shortcutPath of shortcuts) {
      try {
        fs.rmSync(shortcutPath, { force: true });
        removedTraces += 1;
        sendProgress(mainWindow, {
          jobId,
          stepIndex: i,
          totalSteps: total,
          currentTitle: `Limpando atalhos de ${appItem.name}`,
          logLine: `  ✓ Atalho residual removido: ${shortcutPath}`,
          status: 'running'
        });
      } catch {
        // Ignore locked shortcut
      }
    }

    // 3. Registro do Windows, App Paths, Inicialização, MuiCache e Tarefas Agendadas
    sendProgress(mainWindow, {
      jobId,
      stepIndex: i,
      totalSteps: total,
      currentTitle: `Varrendo registro de ${appItem.name}`,
      logLine: `  • Varrendo chaves de registro e rastros de "${appItem.name}"...`,
      status: 'running'
    });

    const regTraces = await cleanRegistryAndSystemTraces(appItem);
    if (regTraces.length === 0) {
      sendProgress(mainWindow, {
        jobId,
        stepIndex: i,
        totalSteps: total,
        currentTitle: `Varrendo registro de ${appItem.name}`,
        logLine: `  • Nenhum rastro adicional de registro encontrado.`,
        status: 'running'
      });
    } else {
      for (const trace of regTraces) {
        removedTraces += 1;
        sendProgress(mainWindow, {
          jobId,
          stepIndex: i,
          totalSteps: total,
          currentTitle: `Limpando registro de ${appItem.name}`,
          logLine: `  ✓ Rastro removido: ${trace}`,
          status: 'running'
        });
      }
    }
  }

  const freedMB = Math.round((freedBytes / (1024 * 1024)) * 10) / 10;
  sendProgress(mainWindow, {
    jobId,
    stepIndex: total,
    totalSteps: total,
    currentTitle: 'Desinstalação concluída',
    logLine: `=== Concluído: ${total} app(s) processado(s), ${removedFolders} pasta(s) e ${removedTraces} rastro(s) de registro/atalho removido(s) (${freedMB} MB liberados) ===`,
    status: 'completed'
  });

  return { success: true, removedFolders, freedMB };
}
