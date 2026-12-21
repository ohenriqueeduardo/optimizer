import type { BrowserWindow } from 'electron';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { resolveBinaryPath } from './binResolver.ts';
import type {
  DiskBenchProfile,
  DiskBenchProfileResult,
  DiskBenchRequest,
  DiskBenchResult,
} from '../src/types/ipc.ts';

const BENCH_FILE_NAME = '.hqbench.tmp';
const SAFETY_MARGIN_BYTES = 2 * 1024 ** 3; // 2 GiB safety margin
const MIB_BYTES = 1024 * 1024;
const VALID_PROFILES = new Set<Exclude<DiskBenchProfile, 'all'>>([
  'seq1m_q8t1',
  'seq128k_q32t1',
  'rnd4k_q32t16',
  'rnd4k_q1t1',
]);

let benchRunning = false;

export interface DiskBenchProgressEvent {
  drive: string;
  profile: string;
  label: string;
  phase: 'prepare' | 'write' | 'read' | 'done';
  pass: number;
  totalPasses: number;
  percent: number;
  readMBs: number;
  writeMBs: number;
}

export interface DiskBenchDeps {
  getFreeBytes?: (driveRoot: string) => number;
  binaryPath?: string | null;
}

function formatGiB(bytes: number): string {
  const gib = bytes / (1024 ** 3);
  return `${gib.toFixed(2).replace('.', ',')} GiB`;
}

function buildDotnetEnv(): NodeJS.ProcessEnv {
  if (process.env.DOTNET_ROOT) {
    return process.env;
  }

  const programFilesDotnet = path.join(
    process.env.ProgramFiles || 'C:\\Program Files',
    'dotnet',
    'dotnet.exe'
  );
  if (fs.existsSync(programFilesDotnet)) {
    return process.env;
  }

  const localAppData = process.env.LOCALAPPDATA;
  if (localAppData) {
    const userDotnetDir = path.join(localAppData, 'Microsoft', 'dotnet');
    if (fs.existsSync(path.join(userDotnetDir, 'dotnet.exe'))) {
      return { ...process.env, DOTNET_ROOT: userDotnetDir };
    }
  }

  return process.env;
}

function normalizeDrive(drive: string): { driveLabel: string; driveRoot: string } | null {
  const trimmed = (drive ?? '').trim();
  const match = /^([A-Za-z])(?::(?:[\\/])?)?$/.exec(trimmed);
  if (!match) {
    return null;
  }
  const letter = match[1].toUpperCase();
  return {
    driveLabel: `${letter}:`,
    driveRoot: `${letter}:${path.sep}`,
  };
}

function normalizeCleanupRoot(root: string): string | null {
  const trimmed = (root ?? '').trim();
  if (!trimmed) {
    return null;
  }
  if (/^[A-Za-z]$/.test(trimmed)) {
    return `${trimmed.toUpperCase()}:${path.sep}`;
  }
  if (/^[A-Za-z]:$/.test(trimmed)) {
    return `${trimmed.toUpperCase()}${path.sep}`;
  }
  if (/^[A-Za-z]:[\\/]$/.test(trimmed)) {
    return `${trimmed[0].toUpperCase()}:${path.sep}`;
  }
  return path.resolve(trimmed);
}

function readFreeDiskBytes(driveRoot: string): number {
  const stats = fs.statfsSync(driveRoot);
  return Number(stats.bavail) * Number(stats.bsize);
}

function emitProgress(mainWindow: BrowserWindow | null, event: DiskBenchProgressEvent): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }
  const contents = mainWindow.webContents;
  if (!contents || contents.isDestroyed()) {
    return;
  }
  contents.send('mw:disk-bench-progress', event);
}

function makeErrorResult(req: DiskBenchRequest, driveLabel: string, error: string): DiskBenchResult {
  return {
    drive: driveLabel,
    sizeMB: req.sizeMB,
    passes: req.passes,
    results: [],
    completedAt: Date.now(),
    error,
  };
}

/**
 * Validates whether a target drive has enough free space for the benchmark file
 * plus a mandatory 2 GiB safety margin.
 */
export function validateDiskBenchSpace(
  freeBytes: number,
  sizeMB: number
): { ok: boolean; requiredBytes: number; reason?: string } {
  if (!Number.isFinite(sizeMB) || sizeMB <= 0) {
    return {
      ok: false,
      requiredBytes: SAFETY_MARGIN_BYTES,
      reason: 'Tamanho do arquivo de benchmark inválido.',
    };
  }

  const requiredBytes = Math.round(sizeMB * MIB_BYTES) + SAFETY_MARGIN_BYTES;

  if (!Number.isFinite(freeBytes) || freeBytes < 0) {
    return {
      ok: false,
      requiredBytes,
      reason: 'Não foi possível verificar o espaço livre disponível na unidade.',
    };
  }

  if (freeBytes < requiredBytes) {
    return {
      ok: false,
      requiredBytes,
      reason: `Espaço livre insuficiente na unidade: são necessários ${formatGiB(requiredBytes)} (arquivo de teste + 2,00 GiB de margem de segurança), mas há apenas ${formatGiB(freeBytes)} disponíveis.`,
    };
  }

  return {
    ok: true,
    requiredBytes,
  };
}

/**
 * Removes any leftover `.hqbench.tmp` files in the given drive roots (or directories).
 * Unrelated files are never touched. Returns the number of deleted files.
 */
export function cleanupOrphanBenchFiles(driveRoots: string[]): number {
  const uniqueRoots = new Set<string>();
  for (const rawRoot of driveRoots) {
    const normalized = normalizeCleanupRoot(rawRoot);
    if (normalized) {
      uniqueRoots.add(normalized);
    }
  }

  let removed = 0;
  for (const root of uniqueRoots) {
    const targetPath = path.join(root, BENCH_FILE_NAME);
    try {
      const stat = fs.lstatSync(targetPath);
      if (stat.isFile()) {
        fs.unlinkSync(targetPath);
        removed += 1;
      }
    } catch {
      // Ignora diretórios inexistentes ou arquivos ausentes
    }
  }

  return removed;
}

/**
 * Executes a CrystalDiskMark-style multi-queue disk benchmark via `HqDiskBench.exe`
 * with pre-flight 2 GiB free-space verification and guaranteed `.hqbench.tmp` cleanup.
 */
export async function runDiskBench(
  req: DiskBenchRequest,
  mainWindow: BrowserWindow | null,
  deps: DiskBenchDeps = {}
): Promise<DiskBenchResult> {
  const normalized = normalizeDrive(req.drive);
  if (!normalized) {
    return makeErrorResult(
      req,
      req.drive,
      'Unidade inválida. Informe uma letra de unidade válida (ex.: C: ou D:).'
    );
  }

  const { driveLabel, driveRoot } = normalized;

  if (req.sizeMB !== 256 && req.sizeMB !== 1024 && req.sizeMB !== 4096) {
    return makeErrorResult(
      req,
      driveLabel,
      'Tamanho de teste inválido. Escolha 256 MB, 1024 MB ou 4096 MB.'
    );
  }

  if (req.passes !== 1 && req.passes !== 3 && req.passes !== 5) {
    return makeErrorResult(
      req,
      driveLabel,
      'Quantidade de passagens inválida. Escolha 1, 3 ou 5 passagens.'
    );
  }

  if (req.profile !== 'all' && !VALID_PROFILES.has(req.profile)) {
    return makeErrorResult(req, driveLabel, 'Perfil de benchmark inválido.');
  }

  if (benchRunning) {
    return makeErrorResult(req, driveLabel, 'Já existe um benchmark de disco em execução.');
  }

  let freeBytes: number;
  try {
    const getFreeBytes = deps.getFreeBytes ?? readFreeDiskBytes;
    freeBytes = getFreeBytes(driveRoot);
  } catch {
    return makeErrorResult(
      req,
      driveLabel,
      `Não foi possível acessar a unidade ${driveLabel}. Verifique se o disco está conectado.`
    );
  }

  const spaceCheck = validateDiskBenchSpace(freeBytes, req.sizeMB);
  if (!spaceCheck.ok) {
    return makeErrorResult(
      req,
      driveLabel,
      spaceCheck.reason ?? 'Espaço livre insuficiente para executar o benchmark.'
    );
  }

  const binPath =
    deps.binaryPath !== undefined ? deps.binaryPath : resolveBinaryPath('HqDiskBench.exe');
  if (!binPath) {
    return makeErrorResult(
      req,
      driveLabel,
      'Binário HqDiskBench.exe não encontrado em public/bin.'
    );
  }

  benchRunning = true;
  cleanupOrphanBenchFiles([driveRoot]);

  try {
    const args = [
      '--drive',
      driveLabel,
      '--size-mb',
      String(req.sizeMB),
      '--passes',
      String(req.passes),
      '--profile',
      req.profile,
    ];

    return await new Promise<DiskBenchResult>((resolve) => {
      const proc = spawn(binPath, args, {
        env: buildDotnetEnv(),
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      const results: DiskBenchProfileResult[] = [];
      let stdoutBuffer = '';
      let stderrOutput = '';
      let nativeError: string | undefined;
      let settled = false;

      const finish = (error?: string): void => {
        if (settled) return;
        settled = true;
        resolve({
          drive: driveLabel,
          sizeMB: req.sizeMB,
          passes: req.passes,
          results,
          completedAt: Date.now(),
          ...(error ? { error } : {}),
        });
      };

      const processLine = (rawLine: string): void => {
        const line = rawLine.trim();
        if (!line) return;

        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(line) as Record<string, unknown>;
        } catch {
          return;
        }

        const msgType = typeof parsed.type === 'string' ? parsed.type : '';
        if (msgType === 'progress') {
          emitProgress(mainWindow, {
            drive: driveLabel,
            profile: typeof parsed.profile === 'string' ? parsed.profile : req.profile,
            label: typeof parsed.label === 'string' ? parsed.label : '',
            phase:
              parsed.phase === 'prepare' ||
              parsed.phase === 'write' ||
              parsed.phase === 'read' ||
              parsed.phase === 'done'
                ? parsed.phase
                : 'prepare',
            pass: typeof parsed.pass === 'number' ? parsed.pass : 0,
            totalPasses: typeof parsed.totalPasses === 'number' ? parsed.totalPasses : req.passes,
            percent: typeof parsed.percent === 'number' ? parsed.percent : 0,
            readMBs: typeof parsed.readMBs === 'number' ? parsed.readMBs : 0,
            writeMBs: typeof parsed.writeMBs === 'number' ? parsed.writeMBs : 0,
          });
          return;
        }

        if (msgType === 'profile') {
          const profile = parsed.profile;
          if (typeof profile === 'string' && VALID_PROFILES.has(profile as Exclude<DiskBenchProfile, 'all'>)) {
            const entry: DiskBenchProfileResult = {
              profile: profile as Exclude<DiskBenchProfile, 'all'>,
              label: typeof parsed.label === 'string' ? parsed.label : profile,
              readMBs: typeof parsed.readMBs === 'number' ? parsed.readMBs : 0,
              writeMBs: typeof parsed.writeMBs === 'number' ? parsed.writeMBs : 0,
            };
            const existingIdx = results.findIndex((r) => r.profile === entry.profile);
            if (existingIdx >= 0) {
              results[existingIdx] = entry;
            } else {
              results.push(entry);
            }

            emitProgress(mainWindow, {
              drive: driveLabel,
              profile: entry.profile,
              label: entry.label,
              phase: 'done',
              pass: req.passes,
              totalPasses: req.passes,
              percent: 100,
              readMBs: entry.readMBs,
              writeMBs: entry.writeMBs,
            });
          }
          return;
        }

        if (msgType === 'error' && typeof parsed.message === 'string') {
          nativeError = parsed.message;
        }
      };

      proc.stdout?.on('data', (chunk: Buffer | string) => {
        stdoutBuffer += chunk.toString();
        let nl = stdoutBuffer.indexOf('\n');
        while (nl !== -1) {
          const line = stdoutBuffer.slice(0, nl).replace(/\r$/, '');
          stdoutBuffer = stdoutBuffer.slice(nl + 1);
          processLine(line);
          nl = stdoutBuffer.indexOf('\n');
        }
      });

      proc.stderr?.on('data', (chunk: Buffer | string) => {
        stderrOutput += chunk.toString();
      });

      proc.on('error', (err) => {
        finish(`Falha ao iniciar o executável de benchmark: ${err.message}`);
      });

      proc.on('close', (code) => {
        if (stdoutBuffer.trim().length > 0) {
          processLine(stdoutBuffer);
          stdoutBuffer = '';
        }

        if (nativeError) {
          finish(nativeError);
          return;
        }

        if (code !== 0) {
          const detail = stderrOutput.trim();
          finish(
            detail
              ? `Benchmark encerrado com erro (código ${code}): ${detail}`
              : `Benchmark encerrado inesperadamente (código ${code}).`
          );
          return;
        }

        finish();
      });
    });
  } finally {
    benchRunning = false;
    cleanupOrphanBenchFiles([driveRoot]);
  }
}
