import type { BrowserWindow } from 'electron';
import { ChildProcess, execFile, spawn } from 'child_process';
import fs from 'fs';
import https from 'https';
import os from 'os';
import path from 'path';
import { resolveBinaryPath } from './binResolver.ts';
import { SensorHistoryStore, parseDaemonLine } from './sensorHistory.ts';
import type {
  SensorHistoryPoint,
  SensorSnapshot,
  SensorStatEntry,
  SensorTickPayload,
  ThrottlingEvent,
} from '../src/types/ipc.ts';

const RESTART_BACKOFF_MS = [1000, 2000, 5000] as const;
const PAWNIO_SETUP_URL = 'https://github.com/namazso/PawnIO.Setup/releases/latest/download/PawnIO_setup.exe';

const historyStore = new SensorHistoryStore();

let activeWindow: BrowserWindow | null = null;
let daemonProcess: ChildProcess | null = null;
let stdoutBuffer = '';
let restartTimer: ReturnType<typeof setTimeout> | null = null;
let restartAttempt = 0;
let stoppedByCaller = false;
let latestSnapshot: SensorSnapshot | null = null;

function clearRestartTimer(): void {
  if (restartTimer !== null) {
    clearTimeout(restartTimer);
    restartTimer = null;
  }
}

function emitSensorTick(payload: SensorTickPayload): void {
  if (!activeWindow || activeWindow.isDestroyed()) {
    return;
  }
  const contents = activeWindow.webContents;
  if (!contents || contents.isDestroyed()) {
    return;
  }
  contents.send('mw:sensor-tick', payload);
}

function handleStdoutChunk(chunk: Buffer | string): void {
  stdoutBuffer += chunk.toString();

  let newlineIndex = stdoutBuffer.indexOf('\n');
  while (newlineIndex !== -1) {
    const rawLine = stdoutBuffer.slice(0, newlineIndex).replace(/\r$/, '');
    stdoutBuffer = stdoutBuffer.slice(newlineIndex + 1);

    const snapshot = parseDaemonLine(rawLine);
    if (snapshot) {
      restartAttempt = 0;
      latestSnapshot = snapshot;
      const { stats, throttlingEvents } = historyStore.ingest(snapshot);
      emitSensorTick({ snapshot, stats, throttlingEvents });
    }

    newlineIndex = stdoutBuffer.indexOf('\n');
  }
}

function scheduleRestart(): void {
  if (stoppedByCaller || restartTimer !== null) {
    return;
  }
  const delayMs = RESTART_BACKOFF_MS[Math.min(restartAttempt, RESTART_BACKOFF_MS.length - 1)];
  restartAttempt += 1;

  restartTimer = setTimeout(() => {
    restartTimer = null;
    if (!stoppedByCaller) {
      spawnDaemon();
    }
  }, delayMs);
}

function buildDaemonEnv(): NodeJS.ProcessEnv {
  if (process.env.DOTNET_ROOT) {
    return process.env;
  }

  const programFilesDotnet = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'dotnet', 'dotnet.exe');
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

function spawnDaemon(): void {
  if (stoppedByCaller || daemonProcess !== null) {
    return;
  }

  const binaryPath = resolveBinaryPath('HqSensorDaemon.exe');
  if (!binaryPath) {
    console.warn('[SensorDaemon] Binário HqSensorDaemon.exe não encontrado em public/bin.');
    return;
  }

  stdoutBuffer = '';

  const child = spawn(binaryPath, [], {
    env: buildDaemonEnv(),
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  daemonProcess = child;

  child.stdin?.on('error', () => {
    // Ignore broken pipe errors when stopping daemon
  });

  child.stdout?.on('data', handleStdoutChunk);

  child.stderr?.on('data', (chunk: Buffer | string) => {
    const text = chunk.toString().trim();
    if (text.length > 0) {
      console.warn(`[SensorDaemon] stderr: ${text}`);
    }
  });

  child.on('error', (err) => {
    console.error('[SensorDaemon] Erro ao iniciar processo:', err);
    if (daemonProcess === child) {
      daemonProcess = null;
    }
    scheduleRestart();
  });

  child.on('exit', (code, signal) => {
    if (daemonProcess === child) {
      daemonProcess = null;
    }
    if (!stoppedByCaller) {
      console.warn(`[SensorDaemon] Processo encerrado inesperadamente (code=${code}, signal=${signal}). Reiniciando...`);
      scheduleRestart();
    }
  });
}

/**
 * Starts the persistent 500 ms native sensor daemon and streams `mw:sensor-tick`
 * payloads to the given Electron BrowserWindow.
 */
export function startSensorDaemon(mainWindow: BrowserWindow | null): void {
  activeWindow = mainWindow;
  stoppedByCaller = false;
  clearRestartTimer();

  if (daemonProcess !== null && !daemonProcess.killed) {
    return;
  }

  spawnDaemon();
}

/**
 * Stops the native sensor daemon and cancels any pending restart timers.
 */
export function stopSensorDaemon(): void {
  stoppedByCaller = true;
  clearRestartTimer();
  stdoutBuffer = '';

  if (daemonProcess !== null) {
    const proc = daemonProcess;
    daemonProcess = null;
    try {
      proc.stdin?.end();
    } catch {
      // Ignore pipe close errors
    }
    try {
      proc.kill();
    } catch {
      // Ignore process kill errors
    }
  }
}

/**
 * Returns the most recent sensor snapshot emitted by the daemon, or `null` if none yet.
 */
export function getSensorSnapshot(): SensorSnapshot | null {
  return latestSnapshot;
}

/**
 * Returns the recorded chronological history points for a given sensor ID.
 */
export function getSensorHistory(sensorId: string): SensorHistoryPoint[] {
  return historyStore.getHistory(sensorId);
}

/**
 * Returns current O(1) running min/avg/max statistics for all observed sensors.
 */
export function getSensorStats(): Record<string, SensorStatEntry> {
  return historyStore.getAllStats();
}

/**
 * Returns all thermal or power throttling events detected during the current session.
 */
export function getThrottlingEvents(): ThrottlingEvent[] {
  return historyStore.getThrottlingEvents();
}

/**
 * Resets min/avg/max sensor statistics while keeping history buffers intact.
 */
export function resetSensorStats(): void {
  historyStore.resetStats();
}

/**
 * Exports recorded sensor history as semicolon-delimited UTF-8 CSV.
 */
export function exportSensorsCsv(sensorIds?: string[]): string {
  return historyStore.exportCsv(sensorIds);
}

function runCommandAsync(file: string, args: string[], timeoutMs = 120_000): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout: timeoutMs }, (err, stdout, stderr) => {
      resolve({
        ok: err === null,
        stdout: stdout ?? '',
        stderr: stderr ?? '',
      });
    });
  });
}

function downloadFile(url: string, destPath: string, redirectsLeft = 5): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { 'User-Agent': 'HQ-Tech-Control-Center' } }, (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400 && res.headers.location && redirectsLeft > 0) {
        res.resume();
        downloadFile(res.headers.location, destPath, redirectsLeft - 1).then(resolve, reject);
        return;
      }
      if (status < 200 || status >= 300) {
        res.resume();
        reject(new Error(`HTTP ${status}`));
        return;
      }

      const fileStream = fs.createWriteStream(destPath);
      res.pipe(fileStream);
      fileStream.on('finish', () => {
        fileStream.close(() => resolve());
      });
      fileStream.on('error', (err) => {
        fs.unlink(destPath, () => reject(err));
      });
    });

    req.on('error', reject);
    req.setTimeout(30_000, () => {
      req.destroy(new Error('Tempo limite excedido ao baixar instalador do PawnIO.'));
    });
  });
}

function restartDaemonIfRunning(): void {
  if (daemonProcess !== null || !stoppedByCaller) {
    const win = activeWindow;
    stopSensorDaemon();
    startSensorDaemon(win);
  }
}

/**
 * Installs the signed PawnIO kernel driver via winget or the official PawnIO installer
 * (with UAC elevation), then restarts the sensor daemon if active.
 */
export async function installPawnIoDriver(): Promise<{ success: boolean; message: string }> {
  const wingetAttempt = await runCommandAsync('winget', [
    'install',
    'PawnIO',
    '--silent',
    '--accept-package-agreements',
    '--accept-source-agreements',
  ]);

  if (wingetAttempt.ok) {
    restartDaemonIfRunning();
    return {
      success: true,
      message: 'Driver PawnIO instalado com sucesso via winget.',
    };
  }

  const installerPath = path.join(os.tmpdir(), 'PawnIO_setup.exe');
  try {
    await downloadFile(PAWNIO_SETUP_URL, installerPath);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      message: `Não foi possível baixar o instalador oficial do PawnIO (${detail}).`,
    };
  }

  try {
    const escapedPath = installerPath.replace(/'/g, "''");
    const psCmd = `Start-Process -FilePath '${escapedPath}' -ArgumentList '-install','-silent' -Verb RunAs -Wait`;
    const installRes = await runCommandAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psCmd]);

    if (!installRes.ok) {
      return {
        success: false,
        message: 'A instalação do driver PawnIO foi cancelada ou falhou durante a elevação UAC.',
      };
    }

    restartDaemonIfRunning();
    return {
      success: true,
      message: 'Driver PawnIO instalado com sucesso.',
    };
  } finally {
    try {
      fs.unlinkSync(installerPath);
    } catch {
      // Ignore temp file cleanup errors
    }
  }
}
