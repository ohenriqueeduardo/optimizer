import { BrowserWindow } from 'electron';
import { spawn } from 'child_process';
import { TaskProgressEvent } from '../src/types/ipc';

/**
 * Executes a PowerShell script using -EncodedCommand without spawning a cmd.exe shell.
 * Enforces a hard timeout that kills the child process to prevent zombie processes.
 */
export function runPowerShell(script: string, timeoutMs = 45000): Promise<string> {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');

  return new Promise((resolve, reject) => {
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { windowsHide: true }
    );

    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill('SIGKILL');
      } catch {
        // Ignore kill errors if already exited
      }
      reject(new Error(`PowerShell timeout after ${Math.round(timeoutMs / 1000)}s`));
    }, timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });

    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });

    child.on('close', (code: number | null) => {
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

export function sendProgress(win: BrowserWindow | null, event: TaskProgressEvent): void {
  if (win && !win.isDestroyed()) {
    win.webContents.send('mw:task-progress', event);
  }
}
