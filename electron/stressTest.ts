import { BrowserWindow } from 'electron';
import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Worker } from 'worker_threads';
import { DiskSpeedResult, RamStressResult, StressProgressEvent, StressTelemetry } from '../src/types/ipc';
import { runPowerShell } from './ps';

let activeWorker: Worker | null = null;
let abortRequested = false;

function emitStressProgress(mainWindow: BrowserWindow | null, event: StressProgressEvent): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('mw:stress-progress', event);
  }
}

export function stopStressTests(): void {
  abortRequested = true;
  if (activeWorker) {
    try {
      activeWorker.postMessage('stop');
      setTimeout(() => {
        if (activeWorker) {
          try {
            activeWorker.terminate();
          } catch {
            // Ignore
          }
          activeWorker = null;
        }
      }, 250);
    } catch {
      activeWorker = null;
    }
  }
}

export async function runRamStressTest(
  mode: '1gb' | 'max',
  durationSec: number,
  mainWindow: BrowserWindow | null
): Promise<RamStressResult> {
  abortRequested = false;
  const freeMB = Math.floor(os.freemem() / (1024 * 1024));
  const targetMB =
    mode === '1gb'
      ? Math.min(1024, Math.max(256, Math.floor(freeMB * 0.75)))
      : Math.max(512, Math.min(16384, Math.floor(freeMB * 0.75)));

  const blockMB = 256;
  const blockCount = Math.max(1, Math.floor(targetMB / blockMB));
  const allocatedMB = blockCount * blockMB;
  const durationMs = Math.max(5000, durationSec * 1000);

  const workerCode = `
    const { parentPort, workerData } = require('worker_threads');
    let stopped = false;
    parentPort.on('message', (msg) => {
      if (msg === 'stop') stopped = true;
    });

    const { blockCount, blockMB, durationMs } = workerData;
    const blockBytes = blockMB * 1024 * 1024;
    const blocks = [];
    const scratch = Buffer.allocUnsafe(blockBytes);
    for (let i = 0; i < blockCount; i++) {
      try {
        blocks.push(Buffer.allocUnsafe(blockBytes));
      } catch {
        break;
      }
    }

    const actualMB = blocks.length * blockMB;
    const patterns = [0xAA, 0x55, 0x33, 0xCC];
    let errors = 0;
    let totalWriteBytes = 0;
    let totalReadBytes = 0;
    let totalWriteNs = 0;
    let totalReadNs = 0;
    let pass = 0;

    const startedAt = Date.now();
    let lastEmit = startedAt;

    while (!stopped && Date.now() - startedAt < durationMs) {
      const pat = patterns[pass % patterns.length];
      for (let b = 0; b < blocks.length; b++) {
        if (stopped || Date.now() - startedAt >= durationMs) break;
        const buf = blocks[b];

        const wStart = process.hrtime.bigint();
        buf.fill(pat);
        totalWriteNs += Number(process.hrtime.bigint() - wStart);
        totalWriteBytes += blockBytes;

        const rStart = process.hrtime.bigint();
        buf.copy(scratch);
        totalReadNs += Number(process.hrtime.bigint() - rStart);
        totalReadBytes += blockBytes;

        for (let k = 0; k < blockBytes; k += 4096) {
          if (scratch[k] !== pat) errors++;
        }

        const now = Date.now();
        if (now - lastEmit >= 450) {
          lastEmit = now;
          const writeGBs = Math.round(((totalWriteBytes / (1024 ** 3)) / Math.max(0.001, totalWriteNs / 1e9)) * 10) / 10;
          const readGBs = Math.round(((totalReadBytes / (1024 ** 3)) / Math.max(0.001, totalReadNs / 1e9)) * 10) / 10;
          const pct = Math.min(99, Math.round(((now - startedAt) / durationMs) * 100));
          parentPort.postMessage({
            type: 'progress',
            percent: pct,
            writeGBs,
            readGBs,
            testedMB: actualMB,
            errors
          });
        }
      }
      pass++;
    }

    const writeGBs = Math.round(((totalWriteBytes / (1024 ** 3)) / Math.max(0.001, totalWriteNs / 1e9)) * 10) / 10;
    const readGBs = Math.round(((totalReadBytes / (1024 ** 3)) / Math.max(0.001, totalReadNs / 1e9)) * 10) / 10;
    parentPort.postMessage({
      type: 'done',
      writeGBs,
      readGBs,
      testedMB: actualMB,
      errors,
      cancelled: stopped
    });
  `;

  return new Promise<RamStressResult>((resolve) => {
    const worker = new Worker(workerCode, {
      eval: true,
      workerData: { blockCount, blockMB, durationMs }
    });
    activeWorker = worker;

    let settled = false;
    worker.on(
      'message',
      (msg: {
        type: string;
        percent?: number;
        writeGBs: number;
        readGBs: number;
        testedMB: number;
        errors: number;
        cancelled?: boolean;
      }) => {
        if (msg.type === 'progress') {
          emitStressProgress(mainWindow, {
            kind: 'ram',
            percent: msg.percent ?? 0,
            detail: `${msg.testedMB} MB alocados`,
            writeSpeed: msg.writeGBs,
            readSpeed: msg.readGBs,
            errors: msg.errors
          });
          return;
        }
        settled = true;
        activeWorker = null;
        resolve({
          writeGBs: msg.writeGBs,
          readGBs: msg.readGBs,
          testedMB: msg.testedMB,
          errors: msg.errors,
          passed: msg.errors === 0 && msg.writeGBs > 0,
          cancelled: msg.cancelled || abortRequested
        });
      }
    );

    worker.on('error', () => {
      if (settled) return;
      settled = true;
      activeWorker = null;
      resolve({ writeGBs: 0, readGBs: 0, testedMB: allocatedMB, errors: 1, passed: false });
    });

    worker.on('exit', () => {
      if (settled) return;
      settled = true;
      activeWorker = null;
      resolve({ writeGBs: 0, readGBs: 0, testedMB: allocatedMB, errors: 0, passed: false, cancelled: true });
    });
  });
}

export async function runDiskStressTest(
  targetGB: 1 | 10 | 100,
  mainWindow: BrowserWindow | null
): Promise<DiskSpeedResult> {
  abortRequested = false;

  const workerCode = `
    const fs = require('fs');
    const os = require('os');
    const path = require('path');
    const { parentPort, workerData } = require('worker_threads');

    let stopped = false;
    parentPort.on('message', (msg) => {
      if (msg === 'stop') stopped = true;
    });

    const targetGB = workerData.targetGB;
    const tmpFile = path.join(os.tmpdir(), 'hqtech-disk-stress-' + Date.now() + '.tmp');
    const chunkSize = 16 * 1024 * 1024; // 16 MB
    const chunksPerPass = 64; // 1024 MB (1 GB) per pass
    const writeBuf = Buffer.alloc(chunkSize, 0x5a);
    const readBuf = Buffer.allocUnsafe(chunkSize);

    let totalWriteBytes = 0;
    let totalReadBytes = 0;
    let totalWriteNs = 0;
    let totalReadNs = 0;
    let passesDone = 0;

    try {
      for (let p = 0; p < targetGB; p++) {
        if (stopped) break;

        const fdW = fs.openSync(tmpFile, 'w');
        const wStart = process.hrtime.bigint();
        for (let i = 0; i < chunksPerPass; i++) {
          if (stopped) break;
          fs.writeSync(fdW, writeBuf, 0, chunkSize, null);
          totalWriteBytes += chunkSize;
        }
        fs.fsyncSync(fdW);
        fs.closeSync(fdW);
        totalWriteNs += Number(process.hrtime.bigint() - wStart);

        if (stopped) break;

        const fdR = fs.openSync(tmpFile, 'r');
        const rStart = process.hrtime.bigint();
        for (let i = 0; i < chunksPerPass; i++) {
          if (stopped) break;
          fs.readSync(fdR, readBuf, 0, chunkSize, i * chunkSize);
          totalReadBytes += chunkSize;
        }
        fs.closeSync(fdR);
        totalReadNs += Number(process.hrtime.bigint() - rStart);

        passesDone = p + 1;
        const writeMBs = Math.round((totalWriteBytes / (1024 * 1024)) / Math.max(0.01, totalWriteNs / 1e9));
        const readMBs = Math.round((totalReadBytes / (1024 * 1024)) / Math.max(0.01, totalReadNs / 1e9));
        const pct = Math.min(99, Math.round((passesDone / targetGB) * 100));
        parentPort.postMessage({
          type: 'progress',
          percent: pct,
          detail: passesDone + ' / ' + targetGB + ' GB',
          writeMBs,
          readMBs
        });
      }
    } catch {
      // Ignore write/read failures on low disk
    } finally {
      try {
        if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
      } catch {}
    }

    const writeMBs = totalWriteNs > 0 ? Math.round((totalWriteBytes / (1024 * 1024)) / (totalWriteNs / 1e9)) : 0;
    const readMBs = totalReadNs > 0 ? Math.round((totalReadBytes / (1024 * 1024)) / (totalReadNs / 1e9)) : 0;

    parentPort.postMessage({
      type: 'done',
      writeMBs,
      readMBs,
      testedMB: Math.round(totalWriteBytes / (1024 * 1024)),
      processedGB: passesDone,
      targetGB,
      cancelled: stopped
    });
  `;

  return new Promise<DiskSpeedResult>((resolve) => {
    const worker = new Worker(workerCode, {
      eval: true,
      workerData: { targetGB }
    });
    activeWorker = worker;

    let settled = false;
    worker.on(
      'message',
      (msg: {
        type: string;
        percent?: number;
        detail?: string;
        writeMBs: number;
        readMBs: number;
        testedMB?: number;
        processedGB?: number;
        targetGB?: number;
        cancelled?: boolean;
      }) => {
        if (msg.type === 'progress') {
          emitStressProgress(mainWindow, {
            kind: 'disk',
            percent: msg.percent ?? 0,
            detail: msg.detail || '',
            writeSpeed: msg.writeMBs,
            readSpeed: msg.readMBs
          });
          return;
        }
        settled = true;
        activeWorker = null;
        resolve({
          writeMBs: msg.writeMBs,
          readMBs: msg.readMBs,
          testedMB: msg.testedMB ?? 0,
          processedGB: msg.processedGB ?? 0,
          targetGB: msg.targetGB ?? targetGB,
          cancelled: msg.cancelled || abortRequested
        });
      }
    );

    worker.on('error', () => {
      if (settled) return;
      settled = true;
      activeWorker = null;
      resolve({ writeMBs: 0, readMBs: 0, testedMB: 0, processedGB: 0, targetGB });
    });

    worker.on('exit', () => {
      if (settled) return;
      settled = true;
      activeWorker = null;
      resolve({ writeMBs: 0, readMBs: 0, testedMB: 0, processedGB: 0, targetGB, cancelled: true });
    });
  });
}

let lastCpuSample: { idle: number; total: number } | null = null;
let inFlightTelemetry: Promise<StressTelemetry> | null = null;
let lastGpuUsage = 0;
let lastGpuTemp: number | null = null;
let lastCpuTemp: number | null = null;

function sampleCpuPercent(): number {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    idle += cpu.times.idle;
    total += cpu.times.user + cpu.times.nice + cpu.times.sys + cpu.times.irq + cpu.times.idle;
  }
  let pct = 0;
  if (lastCpuSample && total > lastCpuSample.total) {
    pct = Math.round((1 - (idle - lastCpuSample.idle) / (total - lastCpuSample.total)) * 1000) / 10;
  }
  lastCpuSample = { idle, total };
  return Math.max(0, Math.min(100, pct));
}

function queryNvidiaSmi(): Promise<{ temp: number | null; util: number | null }> {
  return new Promise((resolve) => {
    execFile(
      'nvidia-smi',
      ['--query-gpu=temperature.gpu,utilization.gpu', '--format=csv,noheader,nounits'],
      { windowsHide: true, timeout: 1500 },
      (err, stdout) => {
        if (err || !stdout) {
          resolve({ temp: null, util: null });
          return;
        }
        const firstLine = stdout.trim().split(/\r?\n/)[0] || '';
        const [tStr, uStr] = firstLine.split(',').map((s) => s.trim());
        const t = Number.parseFloat(tStr);
        const u = Number.parseFloat(uStr);
        resolve({
          temp: Number.isFinite(t) ? Math.round(t) : null,
          util: Number.isFinite(u) ? Math.max(0, Math.min(100, Math.round(u))) : null
        });
      }
    );
  });
}

export async function getStressTelemetry(): Promise<StressTelemetry> {
  if (inFlightTelemetry) return inFlightTelemetry;

  inFlightTelemetry = (async (): Promise<StressTelemetry> => {
    const cpuUsagePercent = sampleCpuPercent();
    const totalBytes = os.totalmem();
    const freeBytes = os.freemem();
    const usedBytes = Math.max(0, totalBytes - freeBytes);
    const totalRamGB = Math.round((totalBytes / 1024 ** 3) * 10) / 10;
    const usedRamGB = Math.round((usedBytes / 1024 ** 3) * 10) / 10;
    const usedRamPercent = totalBytes > 0 ? Math.round((usedBytes / totalBytes) * 1000) / 10 : 0;

    try {
      const nv = await queryNvidiaSmi();
      if (nv.temp !== null) lastGpuTemp = nv.temp;
      if (nv.util !== null) lastGpuUsage = nv.util;

      const ps = `
        $ProgressPreference = 'SilentlyContinue'
        $ErrorActionPreference = 'SilentlyContinue'
        $gpu = $null
        ${nv.util === null ? `
        $g = Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine |
          Where-Object { $_.Name -match 'engtype_3D' } |
          Measure-Object -Property UtilizationPercentage -Sum
        if ($g.Sum -ne $null) { $gpu = [math]::Min(100, [math]::Round([double]$g.Sum, 1)) }
        ` : ''}
        $cpuTemp = $null
        $tz = Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature | Select-Object -First 1
        if ($tz -and $tz.CurrentTemperature) {
          $c = [math]::Round(($tz.CurrentTemperature / 10) - 273.15, 0)
          if ($c -gt 10 -and $c -lt 125) { $cpuTemp = $c }
        }
        @{ gpu = $gpu; cpuTemp = $cpuTemp } | ConvertTo-Json -Compress
      `;
      const raw = await runPowerShell(ps, 3500);
      if (raw && raw.startsWith('{')) {
        const parsed = JSON.parse(raw) as { gpu?: number | null; cpuTemp?: number | null };
        if (typeof parsed.gpu === 'number' && !Number.isNaN(parsed.gpu)) {
          lastGpuUsage = Math.max(0, Math.min(100, parsed.gpu));
        }
        if (typeof parsed.cpuTemp === 'number' && !Number.isNaN(parsed.cpuTemp)) {
          lastCpuTemp = parsed.cpuTemp;
        }
      }
    } catch {
      // Keep last known values
    } finally {
      inFlightTelemetry = null;
    }

    return {
      cpuUsagePercent,
      gpuUsagePercent: lastGpuUsage,
      usedRamPercent,
      usedRamGB,
      totalRamGB,
      cpuTempC: lastCpuTemp,
      gpuTempC: lastGpuTemp
    };
  })();

  return inFlightTelemetry;
}
