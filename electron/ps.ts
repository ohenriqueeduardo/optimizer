import { BrowserWindow } from 'electron';
import { spawn } from 'child_process';
import { TaskProgressEvent } from '../src/types/ipc';

/**
 * Executes a PowerShell script using -EncodedCommand without spawning a cmd.exe shell.
 * Enforces a hard timeout that kills the child process to prevent zombie processes.
 */
export function runPowerShell(script: string, timeoutMs = 45000): Promise<string> {
  const utf8Script = `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $OutputEncoding = [System.Text.Encoding]::UTF8;\n${script}`;
  const encoded = Buffer.from(utf8Script, 'utf16le').toString('base64');

  return new Promise((resolve, reject) => {
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { windowsHide: true }
    );

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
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
      stdoutChunks.push(chunk);
    });

    child.stderr.on('data', (chunk: Buffer) => {
      stderrChunks.push(chunk);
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
      const out = Buffer.concat(stdoutChunks).toString('utf8').replace(/^\uFEFF/, '').trim();
      const err = Buffer.concat(stderrChunks).toString('utf8').replace(/^\uFEFF/, '').trim();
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
