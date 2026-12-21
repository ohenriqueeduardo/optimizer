import fs from 'fs';
import path from 'path';

export const EXCLUDED_PROCESSES = new Set([
  '<unknown>',
  'dwm.exe',
  'explorer.exe',
  'electron.exe',
  'hq tech control center.exe',
  'shellexperiencehost.exe',
  'startmenuexperiencehost.exe',
  'searchhost.exe',
  'textinputhost.exe',
  'lockapp.exe',
  'msedgewebview2.exe',
  'applicationframehost.exe',
  'systemsettings.exe',
  'taskmgr.exe',
  'nvidia overlay.exe',
  'nvcontainer.exe'
]);

export interface PresentMonHeader {
  appIdx: number;
  pidIdx: number;
  msIdx: number;
}

export interface PresentMonSample {
  appName: string;
  pid: number;
  ms: number;
}

export interface ResolvePresentMonOptions {
  baseDir?: string;
  resourcesPath?: string;
  exists?: (filePath: string) => boolean;
}

function isInsideAsarArchive(filePath: string): boolean {
  return /app\.asar([\\/]|$)/i.test(filePath);
}

/**
 * Resolves a runnable PresentMon.exe path on disk, skipping app.asar paths
 * because Windows CreateProcess cannot execute binaries inside an asar archive.
 */
export function resolvePresentMonPath(options: ResolvePresentMonOptions = {}): string | null {
  const baseDir = options.baseDir ?? __dirname;
  const resourcesPath = options.resourcesPath ?? (process.resourcesPath || '');
  const exists = options.exists ?? fs.existsSync;

  const candidates: string[] = [];

  if (resourcesPath) {
    candidates.push(
      path.join(resourcesPath, 'app.asar.unpacked', 'public', 'bin', 'PresentMon.exe'),
      path.join(resourcesPath, 'app.asar.unpacked', 'dist', 'bin', 'PresentMon.exe'),
      path.join(resourcesPath, 'public', 'bin', 'PresentMon.exe'),
      path.join(resourcesPath, 'bin', 'PresentMon.exe')
    );
  }

  candidates.push(
    path.join(baseDir, '../public/bin/PresentMon.exe'),
    path.join(baseDir, '../dist/bin/PresentMon.exe')
  );

  for (const candidate of candidates) {
    if (isInsideAsarArchive(candidate)) continue;
    if (exists(candidate)) return candidate;
  }

  return null;
}

/**
 * Parses the PresentMon CSV header line for v1 (MsBetweenPresents) or v2 (FrameTime) metrics.
 */
export function parsePresentMonHeader(rawLine: string): PresentMonHeader | null {
  const line = rawLine.trim();
  if (!line.startsWith('Application,')) return null;

  const cols = line.split(',');
  const appIdx = cols.indexOf('Application');
  const pidIdx = cols.indexOf('ProcessID');
  let msIdx = cols.indexOf('MsBetweenPresents');
  if (msIdx === -1) msIdx = cols.indexOf('FrameTime');

  if (appIdx === -1 || pidIdx === -1 || msIdx === -1) return null;
  return { appIdx, pidIdx, msIdx };
}

/**
 * Parses a single PresentMon CSV data row into a validated frame sample.
 */
export function parsePresentMonSample(rawLine: string, header: PresentMonHeader): PresentMonSample | null {
  const line = rawLine.trim();
  if (!line) return null;

  const parts = line.split(',');
  const { appIdx, pidIdx, msIdx } = header;
  if (parts.length <= Math.max(appIdx, pidIdx, msIdx)) return null;

  const appName = parts[appIdx]?.trim();
  if (!appName || EXCLUDED_PROCESSES.has(appName.toLowerCase())) return null;

  const pid = Number.parseInt(parts[pidIdx], 10);
  const ms = Number.parseFloat(parts[msIdx]);
  if (!Number.isFinite(pid) || !Number.isFinite(ms) || ms <= 0.4 || ms > 2000) return null;

  return { appName, pid, ms };
}
