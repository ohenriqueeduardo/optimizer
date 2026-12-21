import fs from 'fs';
import path from 'path';

export interface ResolveBinaryOptions {
  baseDir?: string;
  resourcesPath?: string;
  exists?: (filePath: string) => boolean;
}

function isInsideAsarArchive(filePath: string): boolean {
  return /app\.asar([\\/]|$)/i.test(filePath);
}

/**
 * Resolves a runnable native binary under `public/bin` (or `dist/bin`),
 * checking `app.asar.unpacked` first in packaged builds and skipping any
 * `app.asar` path because Windows cannot execute binaries inside an archive.
 */
export function resolveBinaryPath(binaryName: string, opts: ResolveBinaryOptions = {}): string | null {
  const trimmed = binaryName.trim();
  if (!trimmed || trimmed.includes('..') || /[\\/]/.test(trimmed)) {
    return null;
  }

  const baseDir =
    opts.baseDir ??
    (typeof __dirname !== 'undefined' ? __dirname : path.resolve(process.cwd(), 'dist-electron'));
  const resourcesPath =
    opts.resourcesPath ?? (typeof process !== 'undefined' ? process.resourcesPath || '' : '');
  const exists = opts.exists ?? fs.existsSync;

  const candidates: string[] = [];

  if (resourcesPath) {
    candidates.push(
      path.join(resourcesPath, 'app.asar.unpacked', 'public', 'bin', trimmed),
      path.join(resourcesPath, 'app.asar.unpacked', 'dist', 'bin', trimmed),
      path.join(resourcesPath, 'public', 'bin', trimmed),
      path.join(resourcesPath, 'bin', trimmed)
    );
  }

  candidates.push(
    path.resolve(baseDir, '..', 'public', 'bin', trimmed),
    path.resolve(baseDir, '..', 'dist', 'bin', trimmed)
  );

  for (const candidate of candidates) {
    if (isInsideAsarArchive(candidate)) continue;
    if (exists(candidate)) return candidate;
  }

  return null;
}
