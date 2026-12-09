import { app } from 'electron';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { ChildProcessWithoutNullStreams, spawn } from 'child_process';
import { OverlayConfig, OverlayMetrics } from '../src/types/ipc';

export const DEFAULT_OVERLAY_CONFIG: OverlayConfig = {
  enabled: false,
  position: 'top-left',
  layout: 'horizontal',
  opacity: 0.86,
  scale: 1,
  hotkey: 'CommandOrControl+Shift+O',
  resetHotkey: 'CommandOrControl+Shift+R',
  showFps: true,
  showFpsStats: true,
  showCpu: true,
  showGpu: true,
  showVram: true,
  showRam: true,
  showProcessName: true
};

const EXCLUDED_PROCESSES = new Set([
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

function getOverlayConfigPath(): string {
  return path.join(app.getPath('userData'), 'overlay-config.json');
}

export function readOverlayConfig(): OverlayConfig {
  try {
    const file = getOverlayConfigPath();
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<OverlayConfig>;
      return { ...DEFAULT_OVERLAY_CONFIG, ...parsed, layout: 'horizontal' };
    }
  } catch {
    // Fallback to defaults on malformed config
  }
  return { ...DEFAULT_OVERLAY_CONFIG };
}

export function writeOverlayConfig(patch: Partial<OverlayConfig>): OverlayConfig {
  const next = { ...readOverlayConfig(), ...patch };
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.writeFileSync(getOverlayConfigPath(), JSON.stringify(next, null, 2), 'utf8');
  } catch {
    // Ignore disk write failures
  }
  return next;
}

function resolvePresentMonPath(): string | null {
  const candidates = [
    path.join(__dirname, '../public/bin/PresentMon.exe'),
    path.join(__dirname, '../dist/bin/PresentMon.exe'),
    path.join(process.resourcesPath || '', 'public/bin/PresentMon.exe'),
    path.join(process.resourcesPath || '', 'bin/PresentMon.exe')
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

interface CpuSample {
  idle: number;
  total: number;
}

interface FrameSample {
  ts: number;
  ms: number;
}

interface ProcessFrameBuffer {
  name: string;
  samples: FrameSample[];
}

export class OverlayTelemetryService {
  private demands = new Set<'overlay' | 'preview'>();
  private listeners = new Set<(metrics: OverlayMetrics) => void>();
  private tickTimer: NodeJS.Timeout | null = null;
  private gpuWorker: ChildProcessWithoutNullStreams | null = null;
  private presentMon: ChildProcessWithoutNullStreams | null = null;

  private lastCpuSample: CpuSample | null = null;
  private gpuUsagePercent = 0;
  private vramUsedMB = 0;
  private vramTotalMB = 0;

  private fpsStatus: OverlayMetrics['fpsStatus'] = 'idle';
  private processBuffers = new Map<number, ProcessFrameBuffer>();
  private pmHeader: { appIdx: number; pidIdx: number; msIdx: number } | null = null;
  private pmStdoutBuffer = '';
  private gpuStdoutBuffer = '';

  private trackedPid: number | null = null;
  private trackedProcessName: string | null = null;
  private fpsMin: number | null = null;
  private fpsMax: number | null = null;
  private fpsSum = 0;
  private fpsCount = 0;
  private lastActiveFrameTs = 0;

  public subscribe(listener: (metrics: OverlayMetrics) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public setDemand(source: 'overlay' | 'preview', active: boolean): void {
    if (active) {
      this.demands.add(source);
    } else {
      this.demands.delete(source);
    }

    if (this.demands.size > 0) {
      this.start();
    } else {
      this.stop();
    }
  }

  public resetStats(): void {
    this.fpsMin = null;
    this.fpsMax = null;
    this.fpsSum = 0;
    this.fpsCount = 0;
    this.emitSnapshot();
  }

  public stop(): void {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    this.stopGpuWorker();
    this.stopPresentMon();
    this.processBuffers.clear();
    this.lastCpuSample = null;
  }

  private start(): void {
    if (this.tickTimer) return;

    this.lastCpuSample = this.sampleCpuTimes();
    this.startGpuWorker();
    this.startPresentMon();

    this.emitSnapshot();
    this.tickTimer = setInterval(() => {
      this.emitSnapshot();
    }, 1000);
  }

  private sampleCpuTimes(): CpuSample {
    const cpus = os.cpus();
    let idle = 0;
    let total = 0;
    for (const cpu of cpus) {
      idle += cpu.times.idle;
      total += cpu.times.user + cpu.times.nice + cpu.times.sys + cpu.times.irq + cpu.times.idle;
    }
    return { idle, total };
  }

  private getCpuUsagePercent(): number {
    const current = this.sampleCpuTimes();
    let percent = 0;
    if (this.lastCpuSample && current.total > this.lastCpuSample.total) {
      const idleDiff = current.idle - this.lastCpuSample.idle;
      const totalDiff = current.total - this.lastCpuSample.total;
      percent = Math.round((1 - idleDiff / totalDiff) * 1000) / 10;
    }
    this.lastCpuSample = current;
    return Math.max(0, Math.min(100, percent));
  }

  private getRamStats(): { usedRamGB: number; totalRamGB: number; usedRamPercent: number } {
    const totalBytes = os.totalmem();
    const freeBytes = os.freemem();
    const usedBytes = Math.max(0, totalBytes - freeBytes);
    const totalRamGB = Math.round((totalBytes / 1024 ** 3) * 10) / 10;
    const usedRamGB = Math.round((usedBytes / 1024 ** 3) * 10) / 10;
    const usedRamPercent = totalBytes > 0 ? Math.round((usedBytes / totalBytes) * 1000) / 10 : 0;
    return { usedRamGB, totalRamGB, usedRamPercent };
  }

  private startGpuWorker(): void {
    if (this.gpuWorker) return;

    const psLoop = `
      $ProgressPreference = 'SilentlyContinue'
      $ErrorActionPreference = 'SilentlyContinue'
      $vramTotalMB = 0
      try {
        $q = Get-ItemProperty -Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}\\0*' |
          Where-Object { $_.'HardwareInformation.qwMemorySize' } |
          Select-Object -ExpandProperty 'HardwareInformation.qwMemorySize' |
          Measure-Object -Maximum
        if ($q.Maximum) { $vramTotalMB = [math]::Round([double]$q.Maximum / 1MB, 0) }
      } catch {}
      while ($true) {
        $g = Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine |
          Where-Object { $_.Name -match 'engtype_3D' } |
          Measure-Object -Property UtilizationPercentage -Sum
        $m = Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUAdapterMemory |
          Measure-Object -Property DedicatedUsage -Sum
        $gpu = if ($g.Sum) { [math]::Min(100, [math]::Round([double]$g.Sum, 1)) } else { 0 }
        $vramUsed = if ($m.Sum) { [math]::Round([double]$m.Sum / 1MB, 0) } else { 0 }
        [Console]::WriteLine(('{"gpu":' + $gpu + ',"vramUsedMB":' + $vramUsed + ',"vramTotalMB":' + $vramTotalMB + '}'))
        Start-Sleep -Milliseconds 1000
      }
    `;

    try {
      this.gpuStdoutBuffer = '';
      this.gpuWorker = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psLoop],
        { windowsHide: true }
      );

      this.gpuWorker.stdout.on('data', (chunk: Buffer) => {
        this.gpuStdoutBuffer += chunk.toString('utf8');
        const lines = this.gpuStdoutBuffer.split(/\r?\n/);
        this.gpuStdoutBuffer = lines.pop() ?? '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('{')) continue;
          try {
            const parsed = JSON.parse(trimmed) as { gpu?: number; vramUsedMB?: number; vramTotalMB?: number };
            if (typeof parsed.gpu === 'number' && !Number.isNaN(parsed.gpu)) {
              this.gpuUsagePercent = Math.max(0, Math.min(100, parsed.gpu));
            }
            if (typeof parsed.vramUsedMB === 'number' && !Number.isNaN(parsed.vramUsedMB)) {
              this.vramUsedMB = Math.max(0, parsed.vramUsedMB);
            }
            if (typeof parsed.vramTotalMB === 'number' && parsed.vramTotalMB > 0) {
              this.vramTotalMB = parsed.vramTotalMB;
            }
          } catch {
            // Ignore malformed JSON line
          }
        }
      });

      this.gpuWorker.on('exit', () => {
        this.gpuWorker = null;
      });
    } catch {
      this.gpuWorker = null;
    }
  }

  private stopGpuWorker(): void {
    if (this.gpuWorker) {
      try {
        this.gpuWorker.kill();
      } catch {
        // Ignore kill error
      }
      this.gpuWorker = null;
    }
  }

  private startPresentMon(): void {
    if (this.presentMon) return;
    const pmPath = resolvePresentMonPath();
    if (!pmPath) {
      this.fpsStatus = 'unavailable';
      return;
    }

    this.pmHeader = null;
    this.pmStdoutBuffer = '';
    this.fpsStatus = 'idle';

    const args = [
      '--output_stdout',
      '--v2_metrics',
      '--stop_existing_session',
      '--session_name',
      'HQTechOverlay',
      '--no_track_input',
      '--no_track_gpu',
      '--exclude',
      'dwm.exe',
      '--exclude',
      'explorer.exe',
      '--exclude',
      'electron.exe',
      '--exclude',
      'HQ Tech Control Center.exe',
      '--exclude',
      'ShellExperienceHost.exe',
      '--exclude',
      'StartMenuExperienceHost.exe',
      '--exclude',
      'SearchHost.exe',
      '--exclude',
      'TextInputHost.exe',
      '--exclude',
      'LockApp.exe',
      '--exclude',
      'msedgewebview2.exe'
    ];

    try {
      this.presentMon = spawn(pmPath, args, { windowsHide: true });

      this.presentMon.stdout.on('data', (chunk: Buffer) => {
        this.pmStdoutBuffer += chunk.toString('utf8');
        const lines = this.pmStdoutBuffer.split(/\r?\n/);
        this.pmStdoutBuffer = lines.pop() ?? '';
        for (const line of lines) {
          this.parsePresentMonLine(line);
        }
      });

      this.presentMon.stderr.on('data', (chunk: Buffer) => {
        const text = chunk.toString('utf8').toLowerCase();
        if (text.includes('access denied') || text.includes('administrative privileges')) {
          this.fpsStatus = 'requires-admin';
        }
      });

      this.presentMon.on('exit', () => {
        this.presentMon = null;
      });
    } catch {
      this.presentMon = null;
      this.fpsStatus = 'unavailable';
    }
  }

  private stopPresentMon(): void {
    if (this.presentMon) {
      try {
        this.presentMon.kill();
      } catch {
        // Ignore kill error
      }
      this.presentMon = null;
    }
  }

  private parsePresentMonLine(rawLine: string): void {
    const line = rawLine.trim();
    if (!line) return;

    if (!this.pmHeader) {
      if (line.startsWith('Application,')) {
        const cols = line.split(',');
        const appIdx = cols.indexOf('Application');
        const pidIdx = cols.indexOf('ProcessID');
        let msIdx = cols.indexOf('MsBetweenPresents');
        if (msIdx === -1) msIdx = cols.indexOf('FrameTime');
        if (appIdx !== -1 && pidIdx !== -1 && msIdx !== -1) {
          this.pmHeader = { appIdx, pidIdx, msIdx };
        }
      }
      return;
    }

    const parts = line.split(',');
    const { appIdx, pidIdx, msIdx } = this.pmHeader;
    if (parts.length <= Math.max(appIdx, pidIdx, msIdx)) return;

    const appName = parts[appIdx]?.trim();
    if (!appName || EXCLUDED_PROCESSES.has(appName.toLowerCase())) return;

    const pid = Number.parseInt(parts[pidIdx], 10);
    const ms = Number.parseFloat(parts[msIdx]);
    if (!Number.isFinite(pid) || !Number.isFinite(ms) || ms <= 0.4 || ms > 2000) return;

    const now = Date.now();
    let buf = this.processBuffers.get(pid);
    if (!buf) {
      buf = { name: appName, samples: [] };
      this.processBuffers.set(pid, buf);
    }
    buf.name = appName;
    buf.samples.push({ ts: now, ms });
    if (buf.samples.length > 600) {
      buf.samples.splice(0, buf.samples.length - 600);
    }
  }

  private computeFpsSnapshot(): {
    fps: number | null;
    fpsMin: number | null;
    fpsAvg: number | null;
    fpsMax: number | null;
    fpsStatus: OverlayMetrics['fpsStatus'];
    processName: string | null;
  } {
    if (this.fpsStatus === 'requires-admin' || this.fpsStatus === 'unavailable') {
      return {
        fps: null,
        fpsMin: null,
        fpsAvg: null,
        fpsMax: null,
        fpsStatus: this.fpsStatus,
        processName: null
      };
    }

    const now = Date.now();
    const cutoff = now - 1100;

    let bestPid: number | null = null;
    let bestBuf: ProcessFrameBuffer | null = null;
    let bestCount = 0;

    for (const [pid, buf] of this.processBuffers.entries()) {
      buf.samples = buf.samples.filter((s) => s.ts >= cutoff);
      if (buf.samples.length === 0) {
        this.processBuffers.delete(pid);
        continue;
      }
      if (buf.samples.length > bestCount) {
        bestCount = buf.samples.length;
        bestPid = pid;
        bestBuf = buf;
      }
    }

    if (bestPid !== null && bestBuf && bestCount >= 3) {
      if (this.trackedPid !== bestPid) {
        this.trackedPid = bestPid;
        this.trackedProcessName = bestBuf.name;
        this.fpsMin = null;
        this.fpsMax = null;
        this.fpsSum = 0;
        this.fpsCount = 0;
      }

      const avgMs = bestBuf.samples.reduce((acc, s) => acc + s.ms, 0) / bestBuf.samples.length;
      const currentFps = Math.max(1, Math.round(1000 / avgMs));
      this.lastActiveFrameTs = now;
      this.fpsStatus = 'active';

      this.fpsMin = this.fpsMin === null ? currentFps : Math.min(this.fpsMin, currentFps);
      this.fpsMax = this.fpsMax === null ? currentFps : Math.max(this.fpsMax, currentFps);
      this.fpsSum += currentFps;
      this.fpsCount += 1;

      return {
        fps: currentFps,
        fpsMin: this.fpsMin,
        fpsAvg: Math.round(this.fpsSum / this.fpsCount),
        fpsMax: this.fpsMax,
        fpsStatus: 'active',
        processName: this.trackedProcessName
      };
    }

    // Keep last stats visible briefly if frame delivery pauses (e.g. loading screen), otherwise idle
    const stale = now - this.lastActiveFrameTs > 3500;
    return {
      fps: stale ? null : 0,
      fpsMin: this.fpsMin,
      fpsAvg: this.fpsCount > 0 ? Math.round(this.fpsSum / this.fpsCount) : null,
      fpsMax: this.fpsMax,
      fpsStatus: 'idle',
      processName: stale ? null : this.trackedProcessName
    };
  }

  private emitSnapshot(): void {
    const cpuUsagePercent = this.getCpuUsagePercent();
    const ram = this.getRamStats();
    const fpsData = this.computeFpsSnapshot();

    const snapshot: OverlayMetrics = {
      ...fpsData,
      cpuUsagePercent,
      gpuUsagePercent: this.gpuUsagePercent,
      vramUsedMB: this.vramUsedMB,
      vramTotalMB: this.vramTotalMB,
      ...ram,
      updatedAt: Date.now()
    };

    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}

export const overlayTelemetry = new OverlayTelemetryService();
