import { app, BrowserWindow, ipcMain, shell } from 'electron';
import path from 'path';
import fs from 'fs';
import { spawn } from 'child_process';
import { runPowerShell, sendProgress } from './ps';
import { getSystemInfo, getLiveMetrics, checkWindowsUpdate, scanDrivers } from './system';
import { scanUpgradableApps, upgradeApps, installApps } from './winget';

let mainWindow: BrowserWindow | null = null;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 1024,
    minHeight: 700,
    backgroundColor: '#030712',
    title: 'MW Informática - Control Center & Otimizador Windows 11',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

async function openUriSafely(uri: string): Promise<void> {
  if (uri.startsWith('ms-settings:') || uri.startsWith('ms-windows-store:') || uri.startsWith('https://') || uri.startsWith('http://')) {
    await shell.openExternal(uri);
    return;
  }
  if (uri === 'devmgmt.msc' || uri === 'wuapp') {
    spawn('cmd.exe', ['/c', 'start', '', uri], { windowsHide: true, detached: true }).unref();
    return;
  }
  if (fs.existsSync(uri)) {
    await shell.openPath(uri);
  }
}

async function runOptimizationTasks(
  jobId: string,
  tasks: { id: string; title: string; commands: string[] }[],
  simulateOnly: boolean
): Promise<{ success: boolean; logPath: string }> {
  const totalSteps = tasks.length;
  const logLines: string[] = [];
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const logDir = path.join(app.getPath('userData'), 'logs');
  const logPath = path.join(logDir, `otimizacao-${timestamp}.log`);

  for (let i = 0; i < totalSteps; i++) {
    const t = tasks[i];
    const stepIndex = i + 1;

    sendProgress(mainWindow, {
      jobId,
      stepIndex,
      totalSteps,
      currentTitle: t.title,
      logLine: `[${stepIndex}/${totalSteps}] ${simulateOnly ? '[SIMULAÇÃO] ' : ''}Executando: ${t.title}...`,
      status: 'running'
    });

    if (simulateOnly) {
      for (const cmd of t.commands) {
        const simMsg = `  -> [SIMULADO] ${cmd}`;
        logLines.push(simMsg);
        sendProgress(mainWindow, {
          jobId,
          stepIndex,
          totalSteps,
          currentTitle: t.title,
          logLine: simMsg,
          status: 'running'
        });
      }
      await new Promise((r) => setTimeout(r, 120));
      continue;
    }

    // Batch all commands for this task into a single PowerShell invocation to avoid cold-start overhead
    const batchedScript = `$ErrorActionPreference = 'Continue'\n${t.commands.join('\n')}`;
    try {
      await runPowerShell(batchedScript, 120000);
      const okMsg = `  -> [OK] ${t.commands.length} comando(s) aplicados para "${t.title}".`;
      logLines.push(okMsg);
      sendProgress(mainWindow, {
        jobId,
        stepIndex,
        totalSteps,
        currentTitle: t.title,
        logLine: okMsg,
        status: 'running'
      });
    } catch (err: unknown) {
      const errMsg = `  -> [AVISO] ${err instanceof Error ? err.message : String(err)}`;
      logLines.push(errMsg);
      sendProgress(mainWindow, {
        jobId,
        stepIndex,
        totalSteps,
        currentTitle: t.title,
        logLine: errMsg,
        status: 'running'
      });
    }
  }

  try {
    fs.mkdirSync(logDir, { recursive: true });
    fs.writeFileSync(logPath, logLines.join('\n'), 'utf8');
  } catch (err) {
    console.error('[Log] Failed to write optimization log:', err);
  }

  sendProgress(mainWindow, {
    jobId,
    stepIndex: totalSteps,
    totalSteps,
    currentTitle: 'Otimização concluída com sucesso!',
    logLine: `✔ Todas as ${totalSteps} etapas selecionadas foram finalizadas. Log salvo em: ${logPath}`,
    status: 'completed'
  });

  return { success: true, logPath };
}

app.whenReady().then(() => {
  ipcMain.handle('mw:get-system-info', () => getSystemInfo(false));
  ipcMain.handle('mw:get-live-metrics', () => getLiveMetrics());
  ipcMain.handle('mw:check-windows-update', () => checkWindowsUpdate());
  ipcMain.handle('mw:scan-drivers', () => scanDrivers());
  ipcMain.handle('mw:open-uri', (_event, uri: string) => openUriSafely(uri));

  ipcMain.handle('mw:relaunch-admin', async () => {
    const exePath = process.execPath.replace(/'/g, "''");
    const rawArgs = process.argv.slice(1);
    const argClause =
      rawArgs.length > 0
        ? `-ArgumentList @(${rawArgs.map((a) => `'${a.replace(/'/g, "''")}'`).join(', ')})`
        : '';
    try {
      await runPowerShell(`Start-Process -FilePath '${exePath}' ${argClause} -Verb RunAs`, 15000);
      app.quit();
    } catch (err) {
      console.warn('[Admin] Elevation cancelled or failed:', err);
    }
  });

  ipcMain.handle(
    'mw:run-optimization-tasks',
    (
      _event,
      payload: {
        jobId: string;
        tasks: { id: string; title: string; commands: string[] }[];
        simulateOnly: boolean;
      }
    ) => runOptimizationTasks(payload.jobId, payload.tasks, payload.simulateOnly)
  );

  ipcMain.handle('mw:scan-upgradable-apps', () => scanUpgradableApps());
  ipcMain.handle(
    'mw:upgrade-apps',
    (_event, payload: { jobId: string; options: { winget: boolean; msStore: boolean; selectedIds?: string[] } }) =>
      upgradeApps(mainWindow, payload.jobId, payload.options)
  );
  ipcMain.handle(
    'mw:install-apps',
    (
      _event,
      payload: {
        jobId: string;
        apps: { id: string; name: string; wingetId: string; fallbackUrl: string; silent: boolean }[];
      }
    ) => installApps(mainWindow, payload.jobId, payload.apps)
  );

  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
