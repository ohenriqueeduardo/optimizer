import { BrowserWindow } from 'electron';
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { InstalledAppItem } from '../src/types/ipc';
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
  installLocation: string,
  source: 'win32' | 'store'
): InstalledAppItem['category'] {
  if (source === 'store') {
    const low = `${name} ${publisher}`.toLowerCase();
    if (low.includes('xbox') || low.includes('gaming') || low.includes('minecraft')) {
      return 'Jogo / Launcher';
    }
    return 'Microsoft Store';
  }

  const combined = `${name} ${publisher} ${installLocation}`.toLowerCase();
  if (GAME_KEYWORDS.some((kw) => combined.includes(kw)) || combined.includes('steamapps')) {
    return 'Jogo / Launcher';
  }
  return 'Programa';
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
        })
      }
    }

    Get-AppxPackage | Where-Object { -not $_.IsFramework -and $_.SignatureKind -ne 'System' } | ForEach-Object {
      $pkgName = [string]$_.Name
      if ([string]::IsNullOrWhiteSpace($pkgName)) { return }
      $cleanName = ($pkgName -replace '^[^.]+\\.', '') -replace '\\.', ' '
      if ([string]::IsNullOrWhiteSpace($cleanName)) { $cleanName = $pkgName }
      $results.Add(@{
        id = [string]$_.PackageFullName
        name = $cleanName.Trim()
        version = [string]$_.Version
        publisher = [string]$_.PublisherDisplayName
        source = 'store'
        sizeMB = 0
        installLocation = [string]$_.InstallLocation
        uninstallString = ''
        quietUninstallString = ''
        registryPath = ''
        packageFullName = [string]$_.PackageFullName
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
    const items: InstalledAppItem[] = [];

    for (const row of list) {
      const name = String(row.name || '').trim();
      if (!name) continue;
      const source: 'win32' | 'store' = row.source === 'store' ? 'store' : 'win32';
      const dedupeKey = `${source}:${name.toLowerCase()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const publisher = String(row.publisher || '').trim();
      const installLocation = String(row.installLocation || '').trim();

      items.push({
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
      });
    }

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
  const appData = (process.env.APPDATA || path.join(home, 'AppData', 'Roaming')).toLowerCase();
  const programData = (process.env.ProgramData || 'C:\\ProgramData').toLowerCase();
  const programFiles = (process.env.ProgramFiles || 'C:\\Program Files').toLowerCase();
  const programFiles86 = (process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)').toLowerCase();
  const winDir = (process.env.WINDIR || 'C:\\Windows').toLowerCase();

  const protectedPaths = new Set([
    'c:\\',
    'd:\\',
    'e:\\',
    winDir,
    programFiles,
    programFiles86,
    programData,
    'c:\\users',
    home,
    localAppData,
    path.join(localAppData, 'programs'),
    path.join(localAppData, 'microsoft'),
    appData,
    path.join(appData, 'microsoft'),
    path.join(programData, 'microsoft'),
    path.join(home, 'documents'),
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

function sanitizeFolderNames(app: InstalledAppItem): string[] {
  const names = new Set<string>();
  const base = app.name
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s+v?\d+(\.\d+)*$/i, '')
    .trim();

  if (app.name.length >= 3) names.add(app.name);
  if (base.length >= 3) names.add(base);
  const compact = base.replace(/[^a-zA-Z0-9._-]/g, '');
  if (compact.length >= 4) names.add(compact);
  return Array.from(names);
}

function findLeftoverFolders(app: InstalledAppItem): string[] {
  const candidates = new Set<string>();

  if (app.installLocation && isSafeLeftoverPath(app.installLocation) && fs.existsSync(app.installLocation)) {
    candidates.add(path.resolve(app.installLocation));
  }

  const home = os.homedir();
  const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
  const programData = process.env.ProgramData || 'C:\\ProgramData';
  const roots = [
    localAppData,
    path.join(localAppData, 'Programs'),
    appData,
    programData,
    path.join(home, 'Saved Games'),
    path.join(home, 'Documents', 'My Games')
  ];

  const appNames = sanitizeFolderNames(app);
  const pubClean = app.publisher.replace(/[<>:"/\\|?*]/g, '').trim();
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
  cleanLeftovers: boolean
): Promise<{ success: boolean; removedFolders: number; freedMB: number }> {
  let removedFolders = 0;
  let freedBytes = 0;
  const total = apps.length;

  for (let i = 0; i < total; i++) {
    const app = apps[i];
    sendProgress(mainWindow, {
      jobId,
      stepIndex: i,
      totalSteps: total,
      currentTitle: `Desinstalando ${app.name}`,
      logLine: `[${i + 1}/${total}] Executando desinstalador de "${app.name}"...`,
      status: 'running'
    });

    const uninstalled = await runSingleUninstaller(app);
    sendProgress(mainWindow, {
      jobId,
      stepIndex: i,
      totalSteps: total,
      currentTitle: `Desinstalando ${app.name}`,
      logLine: uninstalled
        ? `✓ Desinstalador de "${app.name}" concluído.`
        : `⚠ Desinstalador de "${app.name}" retornou aviso ou foi cancelado.`,
      status: 'running'
    });

    if (cleanLeftovers) {
      const leftovers = findLeftoverFolders(app);
      if (leftovers.length === 0) {
        sendProgress(mainWindow, {
          jobId,
          stepIndex: i,
          totalSteps: total,
          currentTitle: `Limpando resquícios de ${app.name}`,
          logLine: `  • Nenhuma pasta residual encontrada para "${app.name}".`,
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
              currentTitle: `Limpando resquícios de ${app.name}`,
              logLine: `  ✓ Pasta residual removida: ${folder} (${mb} MB)`,
              status: 'running'
            });
          } catch {
            sendProgress(mainWindow, {
              jobId,
              stepIndex: i,
              totalSteps: total,
              currentTitle: `Limpando resquícios de ${app.name}`,
              logLine: `  ⚠ Não foi possível remover (em uso ou sem permissão): ${folder}`,
              status: 'running'
            });
          }
        }
      }
    }
  }

  const freedMB = Math.round((freedBytes / (1024 * 1024)) * 10) / 10;
  sendProgress(mainWindow, {
    jobId,
    stepIndex: total,
    totalSteps: total,
    currentTitle: 'Desinstalação concluída',
    logLine: `=== Concluído: ${total} app(s) processado(s), ${removedFolders} pasta(s) residual(is) removida(s) (${freedMB} MB liberados) ===`,
    status: 'completed'
  });

  return { success: true, removedFolders, freedMB };
}
