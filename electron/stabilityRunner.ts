import type { BrowserWindow } from 'electron';
import { ChildProcess, execFile, spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { resolveBinaryPath } from './binResolver.ts';
import type {
  GpuAdapterInfo,
  StabilityTestConfig,
  StabilityTestProgress,
  StabilityTestStatus,
} from '../src/types/ipc.ts';

interface RunnerMetrics {
  errors: number;
  detail: string;
  fps?: number | null;
  frametimeMs?: number | null;
  writeGBs?: number | null;
  readGBs?: number | null;
  vramAllocatedMB?: number | null;
  cpuLoadPercent?: number | null;
  gpuLoadPercent?: number | null;
}

const TICK_INTERVAL_MS = 500;

let activeWindow: BrowserWindow | null = null;
let activeConfig: StabilityTestConfig | null = null;
let activeProgress: StabilityTestProgress | null = null;
let lastErrorMessage: string | undefined;
let isRunning = false;
let stoppingByCaller = false;
let activeRunId = 0;

let cpuProcess: ChildProcess | null = null;
let gpuProcess: ChildProcess | null = null;
let tickTimer: ReturnType<typeof setInterval> | null = null;
let durationTimer: ReturnType<typeof setTimeout> | null = null;

let cpuMetrics: RunnerMetrics = { errors: 0, detail: '' };
let gpuMetrics: RunnerMetrics = { errors: 0, detail: '' };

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

function clearTimers(): void {
  if (tickTimer !== null) {
    clearInterval(tickTimer);
    tickTimer = null;
  }
  if (durationTimer !== null) {
    clearTimeout(durationTimer);
    durationTimer = null;
  }
}

function terminateProcess(proc: ChildProcess | null): void {
  if (!proc) return;
  try {
    proc.stdin?.end();
  } catch {
    // Ignorar erros ao fechar stdin
  }
  try {
    if (!proc.killed) {
      proc.kill();
    }
  } catch {
    // Ignorar erros ao encerrar processo
  }
}

function emitStabilityTick(progress: StabilityTestProgress): void {
  if (!activeWindow || activeWindow.isDestroyed()) {
    return;
  }
  const contents = activeWindow.webContents;
  if (!contents || contents.isDestroyed()) {
    return;
  }
  contents.send('mw:stability-tick', progress);
}

function buildCurrentProgress(overrideDetail?: string): StabilityTestProgress {
  const startedAt = activeProgress?.startedAt ?? Date.now();
  const elapsedSec = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
  const mode = activeConfig?.mode ?? 'cpu';
  const durationSec = activeConfig?.durationSec ?? null;

  let detail = overrideDetail ?? '';
  if (!detail) {
    if (mode === 'power') {
      const parts = [cpuMetrics.detail, gpuMetrics.detail].filter(Boolean);
      detail = parts.length > 0 ? parts.join(' | ') : 'Executando carga combinada (Fonte/Power)...';
    } else if (mode === 'cpu' || mode === 'ram') {
      detail = cpuMetrics.detail || 'Executando teste de estabilidade CPU/RAM...';
    } else {
      detail = gpuMetrics.detail || 'Executando teste de estabilidade GPU/VRAM...';
    }
  }

  return {
    running: isRunning,
    mode,
    startedAt,
    elapsedSec,
    durationSec,
    errors: cpuMetrics.errors + gpuMetrics.errors,
    throttlingCount: activeProgress?.throttlingCount ?? 0,
    detail,
    fps: gpuMetrics.fps ?? null,
    frametimeMs: gpuMetrics.frametimeMs ?? null,
    writeGBs: mode === 'vram' ? (gpuMetrics.writeGBs ?? null) : (cpuMetrics.writeGBs ?? null),
    readGBs: mode === 'vram' ? (gpuMetrics.readGBs ?? null) : (cpuMetrics.readGBs ?? null),
    vramAllocatedMB: gpuMetrics.vramAllocatedMB ?? null,
    cpuLoadPercent: cpuMetrics.cpuLoadPercent ?? null,
    gpuLoadPercent: gpuMetrics.gpuLoadPercent ?? null,
    throttlingEvents: activeProgress?.throttlingEvents ?? [],
  };
}

function attachNdjsonReader(
  proc: ChildProcess,
  target: 'cpu' | 'gpu',
  runId: number
): void {
  let buffer = '';
  let processSettled = false;

  proc.stdin?.on('error', () => {
    // Ignorar erros de pipe ao encerrar processo filho
  });

  proc.stdout?.on('data', (chunk: Buffer | string) => {
    if (runId !== activeRunId) {
      return;
    }
    buffer += chunk.toString();
    let nl = buffer.indexOf('\n');
    while (nl !== -1) {
      const line = buffer.slice(0, nl).replace(/\r$/, '').trim();
      buffer = buffer.slice(nl + 1);
      if (line.length > 0) {
        try {
          const parsed = JSON.parse(line) as Record<string, unknown>;
          const metrics = target === 'cpu' ? cpuMetrics : gpuMetrics;

          if (typeof parsed.errors === 'number' && Number.isFinite(parsed.errors)) {
            metrics.errors = parsed.errors;
          }
          if (typeof parsed.detail === 'string') {
            metrics.detail = parsed.detail;
          }
          if (typeof parsed.fps === 'number') {
            metrics.fps = parsed.fps;
          }
          if (typeof parsed.frametimeMs === 'number') {
            metrics.frametimeMs = parsed.frametimeMs;
          }
          if (typeof parsed.writeGBs === 'number') {
            metrics.writeGBs = parsed.writeGBs;
          }
          if (typeof parsed.readGBs === 'number') {
            metrics.readGBs = parsed.readGBs;
          }
          if (typeof parsed.vramAllocatedMB === 'number') {
            metrics.vramAllocatedMB = parsed.vramAllocatedMB;
          }
          if (typeof parsed.cpuLoadPercent === 'number') {
            metrics.cpuLoadPercent = parsed.cpuLoadPercent;
          }
          if (typeof parsed.gpuLoadPercent === 'number') {
            metrics.gpuLoadPercent = parsed.gpuLoadPercent;
          }
        } catch {
          // Ignorar linhas parciais ou inválidas
        }
      }
      nl = buffer.indexOf('\n');
    }
  });

  proc.stderr?.on('data', (chunk: Buffer | string) => {
    if (runId !== activeRunId) {
      return;
    }
    const msg = chunk.toString().trim();
    if (msg.length > 0) {
      console.warn(`[StabilityRunner:${target}] stderr: ${msg}`);
    }
  });

  const handleProcessTermination = (errMsg?: string, code?: number | null) => {
    if (processSettled || runId !== activeRunId) {
      return;
    }
    processSettled = true;

    if (target === 'cpu' && cpuProcess === proc) {
      cpuProcess = null;
    }
    if (target === 'gpu' && gpuProcess === proc) {
      gpuProcess = null;
    }

    if (!stoppingByCaller && isRunning) {
      if (errMsg) {
        lastErrorMessage = errMsg;
        const metrics = target === 'cpu' ? cpuMetrics : gpuMetrics;
        metrics.errors += 1;
      } else if (code !== 0 && code !== null && code !== undefined) {
        lastErrorMessage = `Processo ${target.toUpperCase()} encerrado inesperadamente (código ${code}).`;
        const metrics = target === 'cpu' ? cpuMetrics : gpuMetrics;
        metrics.errors += 1;
      }
    }

    // Só encerra o estado global se todos os processos filhos tiverem terminado
    if (!stoppingByCaller && isRunning && cpuProcess === null && gpuProcess === null) {
      isRunning = false;
      clearTimers();
      activeProgress = buildCurrentProgress(lastErrorMessage || 'Teste encerrado.');
      emitStabilityTick(activeProgress);
    }
  };

  proc.on('error', (err) => {
    console.error(`[StabilityRunner:${target}] Erro no processo:`, err);
    handleProcessTermination(
      `Falha ao iniciar processo ${target.toUpperCase()}: ${err.message}`
    );
  });

  proc.on('exit', (code) => {
    handleProcessTermination(undefined, code);
  });

  proc.on('close', (code) => {
    handleProcessTermination(undefined, code);
  });
}

function buildCpuArgs(config: StabilityTestConfig): string[] {
  const isPower = config.mode === 'power';
  const mode = config.mode === 'ram' ? 'ram' : 'cpu';
  const args = ['--mode', mode];

  if (mode === 'cpu') {
    args.push('--dataset', config.cpuDataset ?? 'medium');
    args.push('--intensity', isPower ? 'extreme' : (config.cpuIntensity ?? 'normal'));
    args.push('--load', isPower ? 'steady' : (config.cpuLoad ?? 'steady'));
    args.push('--isa', isPower ? 'auto' : (config.cpuIsa ?? 'auto'));
  } else {
    args.push('--ram-percent', String(config.ramPercent ?? 70));
  }

  if (config.cpuThreads && config.cpuThreads > 0) {
    args.push('--threads', String(config.cpuThreads));
  }

  return args;
}

function buildGpuArgs(config: StabilityTestConfig): string[] {
  const mode = config.mode === 'power' ? '3d-standard' : config.mode;
  const args = ['--mode', mode];
  if (typeof config.gpuAdapterIndex === 'number' && config.gpuAdapterIndex >= 0) {
    args.push('--adapter', String(config.gpuAdapterIndex));
  }
  return args;
}

/**
 * Lists DXGI hardware GPU adapters available for DirectX 12 stress testing.
 */
export async function listGpuAdapters(): Promise<GpuAdapterInfo[]> {
  const gpuBin = resolveBinaryPath('HqGpuStress.exe');
  if (!gpuBin) {
    throw new Error('Binário HqGpuStress.exe não encontrado em public/bin.');
  }

  return new Promise<GpuAdapterInfo[]>((resolve, reject) => {
    execFile(
      gpuBin,
      ['--list-adapters'],
      { windowsHide: true, timeout: 8000 },
      (err, stdout, stderr) => {
        if (err) {
          reject(new Error(`Falha ao listar adaptadores de GPU: ${stderr || err.message}`));
          return;
        }
        try {
          const parsed = JSON.parse(stdout.trim()) as GpuAdapterInfo[];
          resolve(Array.isArray(parsed) ? parsed : []);
        } catch (parseErr) {
          reject(new Error(`Resposta inválida de HqGpuStress.exe: ${(parseErr as Error).message}`));
        }
      }
    );
  });
}

/**
 * Starts a continuous native stability test (CPU, RAM, 3D, VRAM, or combined Power).
 * Never stops automatically on errors or thermal/power throttling; only stops on
 * `stopStabilityTest()` or optional `durationSec` timer expiration.
 */
export async function startStabilityTest(
  config: StabilityTestConfig,
  mainWindow: BrowserWindow | null
): Promise<void> {
  if (isRunning) {
    throw new Error('Um teste de estabilidade já está em execução.');
  }

  const needsCpu = config.mode === 'cpu' || config.mode === 'ram' || config.mode === 'power';
  const needsGpu =
    config.mode === '3d-standard' ||
    config.mode === '3d-adaptive' ||
    config.mode === 'vram' ||
    config.mode === 'power';

  const cpuBin = needsCpu ? resolveBinaryPath('HqStressRunner.exe') : null;
  if (needsCpu && !cpuBin) {
    throw new Error('Binário HqStressRunner.exe não encontrado em public/bin.');
  }

  const gpuBin = needsGpu ? resolveBinaryPath('HqGpuStress.exe') : null;
  if (needsGpu && !gpuBin) {
    throw new Error('Binário HqGpuStress.exe não encontrado em public/bin.');
  }

  clearTimers();
  activeRunId += 1;
  const runId = activeRunId;
  activeWindow = mainWindow;
  activeConfig = { ...config };
  lastErrorMessage = undefined;
  stoppingByCaller = false;
  isRunning = true;

  cpuMetrics = { errors: 0, detail: '' };
  gpuMetrics = { errors: 0, detail: '' };

  activeProgress = {
    running: true,
    mode: config.mode,
    startedAt: Date.now(),
    elapsedSec: 0,
    durationSec: config.durationSec ?? null,
    errors: 0,
    throttlingCount: 0,
    detail: 'Iniciando teste de estabilidade...',
    throttlingEvents: [],
  };

  if (needsCpu && cpuBin) {
    const proc = spawn(cpuBin, buildCpuArgs(config), {
      env: buildDotnetEnv(),
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    cpuProcess = proc;
    attachNdjsonReader(proc, 'cpu', runId);
  }

  if (needsGpu && gpuBin) {
    const proc = spawn(gpuBin, buildGpuArgs(config), {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    gpuProcess = proc;
    attachNdjsonReader(proc, 'gpu', runId);
  }

  emitStabilityTick(activeProgress);

  tickTimer = setInterval(() => {
    if (!isRunning) return;
    activeProgress = buildCurrentProgress();
    emitStabilityTick(activeProgress);
  }, TICK_INTERVAL_MS);

  if (config.durationSec != null && config.durationSec > 0) {
    durationTimer = setTimeout(() => {
      void finishTest('Teste concluído ao atingir o tempo programado.');
    }, config.durationSec * 1000);
  }
}

async function finishTest(reasonDetail: string): Promise<void> {
  if (!isRunning && cpuProcess === null && gpuProcess === null) {
    return;
  }

  activeRunId += 1;
  stoppingByCaller = true;
  isRunning = false;
  clearTimers();

  const cProc = cpuProcess;
  const gProc = gpuProcess;
  cpuProcess = null;
  gpuProcess = null;

  terminateProcess(cProc);
  terminateProcess(gProc);

  activeProgress = buildCurrentProgress(reasonDetail);
  emitStabilityTick(activeProgress);
}

/**
 * Stops any running stability test and terminates native runner processes.
 */
export async function stopStabilityTest(): Promise<void> {
  await finishTest('Teste interrompido pelo usuário.');
}

/**
 * Returns the current stability test status and latest progress snapshot.
 */
export function getStabilityStatus(): StabilityTestStatus {
  const progress = isRunning ? buildCurrentProgress() : activeProgress;
  return {
    running: isRunning,
    config: activeConfig ? { ...activeConfig } : null,
    progress,
    errorMessage: lastErrorMessage,
  };
}
