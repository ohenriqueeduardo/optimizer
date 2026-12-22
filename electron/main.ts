import { app, BrowserWindow, globalShortcut, ipcMain, Menu, nativeImage, net, Notification, screen, shell, Tray } from 'electron';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { spawn, spawnSync } from 'child_process';
import {
  AppSettings,
  AppUpdateInfo,
  NavigableTab,
  OptimizationComparisonState,
  OptimizationSnapshot,
  OverlayConfig,
  SilentActionId,
  SilentJobStatus
} from '../src/types/ipc';
import { DEEP_OPTIMIZATION_TASKS, WEEKLY_OPTIMIZATION_TASKS } from '../src/data/catalog';
import { runPowerShell, sendProgress } from './ps';
import { getSystemInfo, getLiveMetrics, getLiveDiskStats, getLiveRamStats, checkWindowsUpdate } from './system';
import { scanDrivers, installDriverUpdates, rollbackDeviceDriver } from './drivers';
import { scanUpgradableApps, upgradeApps, installApps } from './winget';
import { overlayTelemetry, readOverlayConfig, writeOverlayConfig } from './overlay';
import { scanInstalledApps, uninstallApps } from './uninstaller';
import {
  TRAY_HUD_HEIGHT,
  TRAY_HUD_WIDTH,
  computeTrayHudBounds,
  formatSilentActionNotification,
  parseTrayActionArg
} from './trayUtils';

let mainWindow: BrowserWindow | null = null;
let overlayWindow: BrowserWindow | null = null;
let trayHudWindow: BrowserWindow | null = null;
let trayHudLastBlurAt = 0;
let tray: Tray | null = null;
let isQuitting = false;
let registeredToggleHotkey: string | null = null;
let registeredResetHotkey: string | null = null;
const runningSilentJobs: Partial<Record<SilentActionId, { startedAt: number; label: string }>> = {};
const isAutoStart = process.argv.includes('--autostart');
const AUTOSTART_TASK_NAME = 'HQ Tech Control Center';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const WEEKLY_INTERVAL_MS = 7 * ONE_DAY_MS;
const DEEP_INTERVAL_MS = 90 * ONE_DAY_MS;
const UPDATE_NOTIFY_COOLDOWN_MS = 6 * 60 * 60 * 1000;

interface SchedulerState {
  lastWeeklyRunAt?: number;
  lastDeepRunAt?: number;
  lastUpdateNotifiedAt?: number;
  lastWeeklyNotifiedAt?: number;
  lastDeepNotifiedAt?: number;
  autoStartConfigured?: boolean;
  autoStartEnabled?: boolean;
  autoCheckAppUpdates?: boolean;
  notificationsEnabled?: boolean;
}

function getSchedulerStatePath(): string {
  return path.join(app.getPath('userData'), 'scheduler-state.json');
}

function readSchedulerState(): SchedulerState {
  try {
    const file = getSchedulerStatePath();
    if (fs.existsSync(file)) {
      return JSON.parse(fs.readFileSync(file, 'utf8')) as SchedulerState;
    }
  } catch {
    // Ignore malformed scheduler state
  }
  return {};
}

function writeSchedulerState(patch: Partial<SchedulerState>): void {
  try {
    const current = readSchedulerState();
    const next = { ...current, ...patch };
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.writeFileSync(getSchedulerStatePath(), JSON.stringify(next, null, 2), 'utf8');
  } catch {
    // Ignore write errors
  }
}

function isAutoStartTaskRegistered(): boolean {
  try {
    const res = spawnSync('schtasks', ['/Query', '/TN', AUTOSTART_TASK_NAME], { windowsHide: true });
    return res.status === 0;
  } catch {
    return false;
  }
}

function getAutoStartStatus(): boolean {
  if (!app.isPackaged) {
    return Boolean(readSchedulerState().autoStartEnabled);
  }
  if (isAutoStartTaskRegistered()) return true;
  return app.getLoginItemSettings({ args: ['--autostart'] }).openAtLogin;
}

function setAutoStartEnabled(enabled: boolean): boolean {
  writeSchedulerState({ autoStartConfigured: true, autoStartEnabled: enabled });

  if (app.isPackaged) {
    if (enabled) {
      const taskCmd = `"${process.execPath}" --autostart`;
      const res = spawnSync(
        'schtasks',
        ['/Create', '/TN', AUTOSTART_TASK_NAME, '/TR', taskCmd, '/SC', 'ONLOGON', '/RL', 'HIGHEST', '/F'],
        { windowsHide: true }
      );
      if (res.status !== 0) {
        app.setLoginItemSettings({
          openAtLogin: true,
          path: process.execPath,
          args: ['--autostart']
        });
      }
    } else {
      spawnSync('schtasks', ['/Delete', '/TN', AUTOSTART_TASK_NAME, '/F'], { windowsHide: true });
      app.setLoginItemSettings({ openAtLogin: false });
    }
  }

  const current = getAutoStartStatus();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('mw:auto-start-changed', current);
  }
  if (trayHudWindow && !trayHudWindow.isDestroyed()) {
    trayHudWindow.webContents.send('mw:auto-start-changed', current);
  }
  updateTrayMenu();
  return current;
}

function isRunningAsAdmin(): boolean {
  try {
    const res = spawnSync('net', ['session'], { windowsHide: true });
    return res.status === 0;
  } catch {
    return false;
  }
}

function showMainWindow(tab?: NavigableTab): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.maximize();
  mainWindow.focus();
  if (tab) {
    mainWindow.webContents.send('mw:navigate-tab', tab);
  }
}

function sendTrayAction(action: 'upgrade-all' | 'run-weekly' | 'run-deep' | 'check-updates'): void {
  showMainWindow();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('mw:tray-action', action);
  }
}

function getAppSettings(): AppSettings {
  const state = readSchedulerState();
  return {
    autoStartEnabled: getAutoStartStatus(),
    autoCheckAppUpdates: state.autoCheckAppUpdates !== false,
    notificationsEnabled: state.notificationsEnabled !== false,
    appVersion: app.getVersion()
  };
}

function updateAppSettings(
  patch: Partial<Pick<AppSettings, 'autoStartEnabled' | 'autoCheckAppUpdates' | 'notificationsEnabled'>>
): AppSettings {
  if (patch.autoStartEnabled !== undefined) {
    setAutoStartEnabled(patch.autoStartEnabled);
  }
  const statePatch: Partial<SchedulerState> = {};
  if (patch.autoCheckAppUpdates !== undefined) {
    statePatch.autoCheckAppUpdates = patch.autoCheckAppUpdates;
  }
  if (patch.notificationsEnabled !== undefined) {
    statePatch.notificationsEnabled = patch.notificationsEnabled;
  }
  if (Object.keys(statePatch).length > 0) {
    writeSchedulerState(statePatch);
  }
  return getAppSettings();
}

function showAppNotification(title: string, body: string, onClick?: () => void, force = false): void {
  if (!Notification.isSupported()) return;
  if (!force && readSchedulerState().notificationsEnabled === false) return;
  const iconPath = resolveAppIcon();
  const notif = new Notification({
    title,
    body,
    icon: iconPath ? nativeImage.createFromPath(iconPath) : undefined
  });
  if (onClick) {
    notif.on('click', () => {
      onClick();
    });
  } else {
    notif.on('click', () => showMainWindow());
  }
  notif.show();
}

function resolveAppIcon(): string | undefined {
  const candidates = [
    path.join(__dirname, '../public/icon.ico'),
    path.join(__dirname, '../dist/icon.ico'),
    path.join(__dirname, '../public/icon.png'),
    path.join(__dirname, '../dist/icon.png')
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function createWindow(hideOnStart = isAutoStart): void {
  Menu.setApplicationMenu(null);

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 1024,
    minHeight: 700,
    show: !hideOnStart,
    backgroundColor: '#0B0D10',
    icon: resolveAppIcon(),
    title: 'HQ Tech Control Center',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#0B0D10',
      symbolColor: '#B6B6B8',
      height: 36
    },
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.removeMenu();
  if (!hideOnStart) {
    mainWindow.maximize();
  }

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

function getOverlayWindowBounds(config: OverlayConfig): { x: number; y: number; width: number; height: number } {
  const display = screen.getPrimaryDisplay();
  const { x: dx, y: dy, width: dw, height: dh } = display.bounds;
  const scale = Math.max(0.5, Math.min(1.5, config.scale || 1));
  const baseWidth = 880;
  const baseHeight = 96;
  const margin = 16;
  const width = Math.min(dw - margin * 2, Math.round(baseWidth * scale));
  const height = Math.min(dh - margin * 2, Math.round(baseHeight * scale));

  const x = config.position.endsWith('right')
    ? dx + dw - width - margin
    : config.position.endsWith('center')
      ? dx + Math.round((dw - width) / 2)
      : dx + margin;
  const y = config.position.startsWith('bottom')
    ? dy + dh - height - margin
    : config.position.startsWith('middle')
      ? dy + Math.round((dh - height) / 2)
      : dy + margin;
  return { x, y, width, height };
}

function positionOverlayWindow(config: OverlayConfig): void {
  if (!overlayWindow || overlayWindow.isDestroyed()) return;
  const bounds = getOverlayWindowBounds(config);
  overlayWindow.setResizable(true);
  overlayWindow.setBounds(bounds);
  overlayWindow.setResizable(false);
}

function createOrShowOverlayWindow(config: OverlayConfig): void {
  const bounds = getOverlayWindowBounds(config);

  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.setResizable(true);
    overlayWindow.setBounds(bounds);
    overlayWindow.setResizable(false);
    overlayWindow.showInactive();
    overlayWindow.webContents.send('mw:overlay-config', config);
    return;
  }

  overlayWindow = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    focusable: false,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  overlayWindow.setAlwaysOnTop(true, 'screen-saver');
  overlayWindow.setIgnoreMouseEvents(true);

  overlayWindow.once('ready-to-show', () => {
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.showInactive();
    }
  });

  overlayWindow.webContents.on('did-finish-load', () => {
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.webContents.send('mw:overlay-config', readOverlayConfig());
    }
  });

  overlayWindow.on('closed', () => {
    overlayWindow = null;
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    const separator = devUrl.includes('?') ? '&' : '?';
    overlayWindow.loadURL(`${devUrl}${separator}overlay=1`);
  } else {
    overlayWindow.loadFile(path.join(__dirname, '../dist/index.html'), { search: 'overlay=1' });
  }
}

function hideOverlayWindow(): void {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.hide();
  }
}

function destroyOverlayWindow(): void {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.destroy();
  }
  overlayWindow = null;
}

function registerOverlayShortcuts(config: OverlayConfig): void {
  const nextToggle = config.hotkey || null;
  const nextReset = config.resetHotkey || null;

  if (nextToggle === registeredToggleHotkey && nextReset === registeredResetHotkey) {
    return;
  }

  globalShortcut.unregisterAll();
  registeredToggleHotkey = null;
  registeredResetHotkey = null;

  if (nextToggle) {
    try {
      const ok = globalShortcut.register(nextToggle, () => {
        setImmediate(() => {
          const current = readOverlayConfig();
          applyOverlayConfig({ ...current, enabled: !current.enabled });
        });
      });
      if (ok) registeredToggleHotkey = nextToggle;
    } catch {
      // Ignore invalid hotkey accelerator
    }
  }

  if (nextReset) {
    try {
      const ok = globalShortcut.register(nextReset, () => {
        setImmediate(() => {
          overlayTelemetry.resetStats();
        });
      });
      if (ok) registeredResetHotkey = nextReset;
    } catch {
      // Ignore invalid reset hotkey accelerator
    }
  }
}

function applyOverlayConfig(nextConfig: OverlayConfig): OverlayConfig {
  const saved = writeOverlayConfig(nextConfig);
  overlayTelemetry.setDemand('overlay', saved.enabled);

  if (saved.enabled) {
    createOrShowOverlayWindow(saved);
    positionOverlayWindow(saved);
  } else {
    hideOverlayWindow();
  }

  registerOverlayShortcuts(saved);

  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('mw:overlay-config', saved);
  }
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('mw:overlay-config', saved);
  }
  if (trayHudWindow && !trayHudWindow.isDestroyed()) {
    trayHudWindow.webContents.send('mw:overlay-config', saved);
  }

  return saved;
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

function getComparisonStatePath(): string {
  return path.join(app.getPath('userData'), 'optimization-comparison.json');
}

function readComparisonState(): OptimizationComparisonState | null {
  try {
    const file = getComparisonStatePath();
    if (fs.existsSync(file)) {
      return JSON.parse(fs.readFileSync(file, 'utf8')) as OptimizationComparisonState;
    }
  } catch {
    // Ignore malformed comparison state
  }
  return null;
}

function writeComparisonState(state: OptimizationComparisonState): void {
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.writeFileSync(getComparisonStatePath(), JSON.stringify(state, null, 2), 'utf8');
  } catch {
    // Ignore write errors
  }
}

async function captureOptimizationSnapshot(): Promise<OptimizationSnapshot> {
  const totalBytes = os.totalmem();
  const freeBytes = os.freemem();
  const totalRamGB = Math.round((totalBytes / 1024 ** 3) * 100) / 100;
  const freeRamGB = Math.round((freeBytes / 1024 ** 3) * 100) / 100;
  const usedRamPercent = totalBytes > 0 ? Math.round(((totalBytes - freeBytes) / totalBytes) * 1000) / 10 : 0;

  let diskTotalGB = 0;
  let diskFreeGB = 0;
  let processCount = 0;
  let runningServicesCount = 0;

  try {
    const ps = `
      $d = Get-PSDrive -Name C -ErrorAction SilentlyContinue
      $procs = @(Get-Process -ErrorAction SilentlyContinue).Count
      $svcs = @(Get-Service -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Running' }).Count
      [PSCustomObject]@{
        DiskTotal = if ($d) { [math]::Round(($d.Used + $d.Free)/1GB, 1) } else { 0 }
        DiskFree = if ($d) { [math]::Round($d.Free/1GB, 1) } else { 0 }
        Procs = $procs
        Svcs = $svcs
      } | ConvertTo-Json -Compress
    `;
    const raw = await runPowerShell(ps, 12000);
    const parsed = JSON.parse(raw) as { DiskTotal: number; DiskFree: number; Procs: number; Svcs: number };
    diskTotalGB = parsed.DiskTotal || 0;
    diskFreeGB = parsed.DiskFree || 0;
    processCount = parsed.Procs || 0;
    runningServicesCount = parsed.Svcs || 0;
  } catch {
    // Keep defaults if PowerShell fails
  }

  return {
    capturedAt: new Date().toISOString(),
    usedRamPercent,
    freeRamGB,
    totalRamGB,
    diskFreeGB,
    diskTotalGB,
    processCount,
    runningServicesCount
  };
}

async function runOptimizationTasks(
  jobId: string,
  tasks: { id: string; title: string; commands: string[] }[],
  simulateOnly: boolean,
  options?: { silent?: boolean }
): Promise<{ success: boolean; logPath: string; succeededSteps: number; failedSteps: number }> {
  const isSilent = Boolean(options?.silent);
  const emitProgress = (event: import('../src/types/ipc').TaskProgressEvent) => {
    if (!isSilent) {
      sendProgress(mainWindow, event);
    }
  };

  if (!simulateOnly && !isSilent && (jobId.startsWith('opt-weekly-') || jobId.startsWith('opt-deep-'))) {
    const before = await captureOptimizationSnapshot();
    writeComparisonState({
      pending: true,
      mode: jobId.startsWith('opt-deep-') ? 'deep' : 'weekly',
      startedAt: new Date().toISOString(),
      before,
      dismissed: false
    });
  }

  const totalSteps = tasks.length;
  let succeededSteps = 0;
  let failedSteps = 0;
  const logLines: string[] = [];
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const logDir = path.join(app.getPath('userData'), 'logs');
  const logPath = path.join(logDir, `otimizacao-${timestamp}.log`);

  for (let i = 0; i < totalSteps; i++) {
    const t = tasks[i];
    const stepIndex = i + 1;

    emitProgress({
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
        emitProgress({
          jobId,
          stepIndex,
          totalSteps,
          currentTitle: t.title,
          logLine: simMsg,
          status: 'running'
        });
      }
      succeededSteps++;
      await new Promise((r) => setTimeout(r, 120));
      continue;
    }

    // Batch all commands for this task into a single PowerShell invocation to avoid cold-start overhead
    const batchedScript = `$ErrorActionPreference = 'Continue'\n${t.commands.join('\n')}`;
    try {
      await runPowerShell(batchedScript, 120000);
      succeededSteps++;
      const okMsg = `  -> [OK] ${t.commands.length} comando(s) aplicados para "${t.title}".`;
      logLines.push(okMsg);
      emitProgress({
        jobId,
        stepIndex,
        totalSteps,
        currentTitle: t.title,
        logLine: okMsg,
        status: 'running'
      });
    } catch (err: unknown) {
      failedSteps++;
      const errMsg = `  -> [AVISO] ${err instanceof Error ? err.message : String(err)}`;
      logLines.push(errMsg);
      emitProgress({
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

  emitProgress({
    jobId,
    stepIndex: totalSteps,
    totalSteps,
    currentTitle: 'Otimização concluída com sucesso!',
    logLine: `✔ Todas as ${totalSteps} etapas selecionadas foram finalizadas. Log salvo em: ${logPath}`,
    status: 'completed'
  });

  if (!simulateOnly) {
    const now = Date.now();
    if (jobId.includes('weekly')) {
      writeSchedulerState({ lastWeeklyRunAt: now });
    } else if (jobId.includes('deep')) {
      writeSchedulerState({ lastDeepRunAt: now });
    }
  }

  return { success: true, logPath, succeededSteps, failedSteps };
}

const SILENT_ACTION_LABELS: Record<SilentActionId, string> = {
  'clean-ram': 'Limpando RAM & Cache...',
  'run-weekly': 'Otimização Semanal...',
  'run-deep': 'Otimização Profunda...',
  'upgrade-all': 'Atualizando Apps...',
  'check-updates': 'Verificando Atualizações...'
};

function getSilentJobStatus(): SilentJobStatus {
  return { running: { ...runningSilentJobs } };
}

function broadcastSilentJobStatus(): void {
  const status = getSilentJobStatus();
  if (trayHudWindow && !trayHudWindow.isDestroyed()) {
    trayHudWindow.webContents.send('mw:silent-job-status', status);
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('mw:silent-job-status', status);
  }
}

function broadcastSilentActionCompleted(action: SilentActionId): void {
  const payload = { action, completedAt: Date.now() };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('mw:silent-action-completed', payload);
  }
  if (trayHudWindow && !trayHudWindow.isDestroyed()) {
    trayHudWindow.webContents.send('mw:silent-action-completed', payload);
  }
}

function runSilentTrayAction(
  action: SilentActionId,
  opts?: { fromScheduler?: boolean }
): { started: boolean; alreadyRunning?: boolean } {
  if (runningSilentJobs[action]) {
    return { started: false, alreadyRunning: true };
  }

  const forceNotify = !opts?.fromScheduler;
  runningSilentJobs[action] = {
    startedAt: Date.now(),
    label: SILENT_ACTION_LABELS[action]
  };
  broadcastSilentJobStatus();

  (async () => {
    try {
      if (action === 'clean-ram') {
        const targetIds = new Set(['weekly_ram_workingset', 'weekly_network_dns', 'weekly_temp_recycle']);
        const tasks = WEEKLY_OPTIMIZATION_TASKS.filter((t) => targetIds.has(t.id)).map((t) => ({
          id: t.id,
          title: t.title,
          commands: t.commands
        }));
        const ramBefore = getLiveRamStats();
        const diskBefore = getLiveDiskStats();
        const res = await runOptimizationTasks(`silent-ram-${Date.now()}`, tasks, false, { silent: true });
        const ramAfter = getLiveRamStats();
        const diskAfter = getLiveDiskStats();
        const msg = formatSilentActionNotification({
          action: 'clean-ram',
          ramBeforeFreeGB: ramBefore.freeRamGB,
          ramAfterFreeGB: ramAfter.freeRamGB,
          ramBeforePercent: ramBefore.usedRamPercent,
          ramAfterPercent: ramAfter.usedRamPercent,
          diskBeforeFreeGB: diskBefore?.diskFreeGB,
          diskAfterFreeGB: diskAfter?.diskFreeGB,
          succeededSteps: res.succeededSteps,
          failedSteps: res.failedSteps
        });
        showAppNotification(msg.title, msg.body, () => showMainWindow('dashboard'), forceNotify);
        broadcastSilentActionCompleted('clean-ram');
        return;
      }

      if (action === 'run-weekly') {
        const tasks = WEEKLY_OPTIMIZATION_TASKS.map((t) => ({
          id: t.id,
          title: t.title,
          commands: t.commands
        }));
        const ramBefore = getLiveRamStats();
        const diskBefore = getLiveDiskStats();
        const res = await runOptimizationTasks(`silent-opt-weekly-${Date.now()}`, tasks, false, { silent: true });
        const ramAfter = getLiveRamStats();
        const diskAfter = getLiveDiskStats();
        const msg = formatSilentActionNotification({
          action: 'run-weekly',
          totalSteps: tasks.length,
          succeededSteps: res.succeededSteps,
          failedSteps: res.failedSteps,
          ramBeforeFreeGB: ramBefore.freeRamGB,
          ramAfterFreeGB: ramAfter.freeRamGB,
          diskBeforeFreeGB: diskBefore?.diskFreeGB,
          diskAfterFreeGB: diskAfter?.diskFreeGB
        });
        showAppNotification(msg.title, msg.body, () => showMainWindow('dashboard'), forceNotify);
        broadcastSilentActionCompleted('run-weekly');
        return;
      }

      if (action === 'run-deep') {
        const tasks = DEEP_OPTIMIZATION_TASKS.map((t) => ({
          id: t.id,
          title: t.title,
          commands: t.commands
        }));
        const res = await runOptimizationTasks(`silent-opt-deep-${Date.now()}`, tasks, false, { silent: true });
        const msg = formatSilentActionNotification({
          action: 'run-deep',
          totalSteps: tasks.length,
          succeededSteps: res.succeededSteps,
          failedSteps: res.failedSteps
        });
        showAppNotification(msg.title, msg.body, () => showMainWindow('dashboard'), forceNotify);
        broadcastSilentActionCompleted('run-deep');
        return;
      }

      if (action === 'upgrade-all') {
        const beforeApps = await scanUpgradableApps().catch(() => []);
        if (beforeApps.length === 0) {
          const msg = formatSilentActionNotification({
            action: 'upgrade-all',
            beforeCount: 0,
            afterCount: 0,
            updatedCount: 0
          });
          showAppNotification(msg.title, msg.body, () => showMainWindow('updater'), forceNotify);
          broadcastSilentActionCompleted('upgrade-all');
          return;
        }
        await upgradeApps(null, `silent-upg-${Date.now()}`, { winget: true, msStore: false });
        const afterApps = await scanUpgradableApps().catch(() => []);
        const updatedCount = Math.max(0, beforeApps.length - afterApps.length);
        const msg = formatSilentActionNotification({
          action: 'upgrade-all',
          beforeCount: beforeApps.length,
          afterCount: afterApps.length,
          updatedCount
        });
        showAppNotification(
          msg.title,
          msg.body,
          () => showMainWindow(afterApps.length > 0 ? 'updater' : 'dashboard'),
          forceNotify
        );
        broadcastSilentActionCompleted('upgrade-all');
        return;
      }

      if (action === 'check-updates') {
        const [apps, wu, appUpd] = await Promise.all([
          scanUpgradableApps().catch(() => []),
          checkWindowsUpdate(false).catch(() => null),
          checkForAppUpdate(false, getAppSettings().autoCheckAppUpdates).catch(() => null)
        ]);
        const wuCount = wu?.pendingCount || 0;
        const driverCount = wu?.driverUpdatesCount || 0;
        const appUpdateVersion = appUpd?.available ? appUpd.latestVersion : undefined;
        const hasAny = wuCount > 0 || apps.length > 0 || driverCount > 0 || Boolean(appUpdateVersion);
        const msg = formatSilentActionNotification({
          action: 'check-updates',
          wuCount,
          appsCount: apps.length,
          driverCount,
          appUpdateVersion
        });
        showAppNotification(
          msg.title,
          msg.body,
          () => showMainWindow(hasAny ? 'updater' : 'dashboard'),
          forceNotify
        );
        broadcastSilentActionCompleted('check-updates');
      }
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      showAppNotification(
        'Erro na Ação em 2º Plano • HQ Tech',
        `Não foi possível concluir "${SILENT_ACTION_LABELS[action]}": ${detail}`,
        () => showMainWindow('dashboard'),
        forceNotify
      );
    } finally {
      delete runningSilentJobs[action];
      broadcastSilentJobStatus();
    }
  })();

  return { started: true };
}

function createTrayHudWindow(): BrowserWindow {
  if (trayHudWindow && !trayHudWindow.isDestroyed()) {
    return trayHudWindow;
  }

  trayHudWindow = new BrowserWindow({
    width: TRAY_HUD_WIDTH,
    height: TRAY_HUD_HEIGHT,
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  trayHudWindow.setAlwaysOnTop(true, 'pop-up-menu');

  trayHudWindow.on('blur', () => {
    trayHudLastBlurAt = Date.now();
    hideTrayHudWindow();
  });

  trayHudWindow.on('closed', () => {
    trayHudWindow = null;
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    const separator = devUrl.includes('?') ? '&' : '?';
    trayHudWindow.loadURL(`${devUrl}${separator}tray=1`);
  } else {
    trayHudWindow.loadFile(path.join(__dirname, '../dist/index.html'), { search: 'tray=1' });
  }

  return trayHudWindow;
}

function hideTrayHudWindow(): void {
  if (trayHudWindow && !trayHudWindow.isDestroyed() && trayHudWindow.isVisible()) {
    trayHudWindow.hide();
    trayHudWindow.webContents.send('mw:tray-hud-visibility', false);
  }
}

function showTrayHudWindow(): void {
  const win = createTrayHudWindow();
  const trayBounds = tray ? tray.getBounds() : { x: 0, y: 0, width: 0, height: 0 };
  const anchorPoint =
    trayBounds.width > 0 || trayBounds.height > 0
      ? { x: trayBounds.x + Math.round(trayBounds.width / 2), y: trayBounds.y + Math.round(trayBounds.height / 2) }
      : screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(anchorPoint) || screen.getPrimaryDisplay();
  const bounds = computeTrayHudBounds(trayBounds, display.workArea);

  win.setResizable(true);
  win.setBounds(bounds);
  win.setResizable(false);
  win.show();
  win.focus();

  win.webContents.send('mw:tray-hud-visibility', true);
  win.webContents.send('mw:overlay-config', readOverlayConfig());
  win.webContents.send('mw:auto-start-changed', getAutoStartStatus());
  win.webContents.send('mw:silent-job-status', getSilentJobStatus());
}

function toggleTrayHudWindow(): void {
  if (trayHudWindow && !trayHudWindow.isDestroyed() && trayHudWindow.isVisible()) {
    hideTrayHudWindow();
    return;
  }
  if (Date.now() - trayHudLastBlurAt < 250) {
    return;
  }
  showTrayHudWindow();
}

function updateTrayMenu(): void {
  if (trayHudWindow && !trayHudWindow.isDestroyed()) {
    trayHudWindow.webContents.send('mw:auto-start-changed', getAutoStartStatus());
  }
}

function createTray(): void {
  if (tray) return;
  const iconPath = resolveAppIcon();
  const icon = iconPath ? nativeImage.createFromPath(iconPath) : nativeImage.createEmpty();
  tray = new Tray(icon);
  tray.setToolTip('HQ Tech Control Center');

  createTrayHudWindow();
  tray.on('click', () => toggleTrayHudWindow());
  tray.on('right-click', () => toggleTrayHudWindow());
  tray.on('double-click', () => {
    hideTrayHudWindow();
    showMainWindow();
  });
}

async function runScheduledMaintenanceChecks(): Promise<void> {
  const now = Date.now();
  const state = readSchedulerState();

  try {
    const [wu, apps] = await Promise.all([
      checkWindowsUpdate(false).catch(() => null),
      scanUpgradableApps().catch(() => [])
    ]);

    const wuCount = wu?.pendingCount || 0;
    const appsCount = apps.length;

    if (
      (wuCount > 0 || appsCount > 0) &&
      (!state.lastUpdateNotifiedAt || now - state.lastUpdateNotifiedAt >= UPDATE_NOTIFY_COOLDOWN_MS)
    ) {
      const parts: string[] = [];
      if (wuCount > 0) parts.push(`${wuCount} atualização(ões) do Windows`);
      if (appsCount > 0) parts.push(`${appsCount} aplicativo(s) desatualizado(s)`);
      showAppNotification(
        'Atualizações Disponíveis • HQ Tech',
        `Detectado: ${parts.join(' e ')}. Clique para abrir e atualizar.`,
        () => showMainWindow('updater')
      );
      writeSchedulerState({ lastUpdateNotifiedAt: now });
    }
  } catch {
    // Ignore background update check errors
  }

  // Initialize baseline timestamps on first run so we don't trigger immediately on day 0
  if (!state.lastWeeklyRunAt && !state.lastDeepRunAt) {
    writeSchedulerState({ lastWeeklyRunAt: now, lastDeepRunAt: now });
    return;
  }

  if (
    state.lastDeepRunAt &&
    now - state.lastDeepRunAt >= DEEP_INTERVAL_MS &&
    (!state.lastDeepNotifiedAt || now - state.lastDeepNotifiedAt >= ONE_DAY_MS)
  ) {
    writeSchedulerState({ lastDeepNotifiedAt: now });
    showAppNotification(
      'Otimização Profunda (3 Meses) • HQ Tech',
      'Já se passaram 3 meses desde a última otimização pesada. Executando silenciosamente em 2º plano.',
      () => showMainWindow('dashboard')
    );
    runSilentTrayAction('run-deep', { fromScheduler: true });
    return;
  }

  if (
    state.lastWeeklyRunAt &&
    now - state.lastWeeklyRunAt >= WEEKLY_INTERVAL_MS &&
    (!state.lastWeeklyNotifiedAt || now - state.lastWeeklyNotifiedAt >= ONE_DAY_MS)
  ) {
    writeSchedulerState({ lastWeeklyNotifiedAt: now });
    showAppNotification(
      'Otimização Semanal • HQ Tech',
      'Já se passaram 7 dias desde a última manutenção semanal. Executando silenciosamente em 2º plano.',
      () => showMainWindow('dashboard')
    );
    runSilentTrayAction('run-weekly', { fromScheduler: true });
  }
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    const silentAction = parseTrayActionArg(argv);
    if (silentAction) {
      runSilentTrayAction(silentAction);
      return;
    }
    showMainWindow();
  });
}

const GITHUB_LATEST_RELEASE_API = 'https://api.github.com/repos/ohenriqueeduardo/optimizer/releases/latest';

function isNewerVersion(latestRaw: string, currentRaw: string): boolean {
  const clean = (v: string) =>
    v
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
  const a = clean(latestRaw);
  const b = clean(currentRaw);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const va = a[i] || 0;
    const vb = b[i] || 0;
    if (va > vb) return true;
    if (va < vb) return false;
  }
  return false;
}

let inFlightAppUpdate: Promise<AppUpdateInfo> | null = null;

async function checkForAppUpdate(notifyIfAvailable = true, autoDownload = true): Promise<AppUpdateInfo> {
  if (inFlightAppUpdate) return inFlightAppUpdate;

  inFlightAppUpdate = (async (): Promise<AppUpdateInfo> => {
    const currentVersion = app.getVersion();
    try {
      const res = await net.fetch(GITHUB_LATEST_RELEASE_API, {
        headers: {
          'User-Agent': 'HQ-Tech-Control-Center-Updater',
          Accept: 'application/vnd.github+json'
        }
      });
      if (!res.ok) {
        return { available: false, currentVersion };
      }
      const data = (await res.json()) as {
        tag_name?: string;
        name?: string;
        html_url?: string;
        assets?: { name?: string; size?: number; browser_download_url?: string }[];
      };
      const latestVersion = (data.tag_name || '').replace(/^v/i, '');
      if (!latestVersion || !isNewerVersion(latestVersion, currentVersion)) {
        return { available: false, currentVersion, latestVersion };
      }

      const exeAsset = (data.assets || []).find(
        (a) => a.name && a.name.toLowerCase().endsWith('.exe') && a.browser_download_url
      );

      let downloaded = false;
      let localInstallerPath: string | undefined;

      if (autoDownload && exeAsset?.browser_download_url) {
        const safeVer = latestVersion.replace(/[^a-zA-Z0-9._-]/g, '');
        const targetPath = path.join(os.tmpdir(), `HQ-Tech-Control-Center-Setup-${safeVer}.exe`);
        const expectedSize = Number(exeAsset.size) || 0;

        try {
          if (
            fs.existsSync(targetPath) &&
            (expectedSize > 0 ? fs.statSync(targetPath).size === expectedSize : fs.statSync(targetPath).size > 10_000_000)
          ) {
            downloaded = true;
            localInstallerPath = targetPath;
          } else {
            const dlRes = await net.fetch(exeAsset.browser_download_url, {
              headers: { 'User-Agent': 'HQ-Tech-Control-Center-Updater' }
            });
            if (dlRes.ok) {
              const arrayBuf = await dlRes.arrayBuffer();
              const partPath = `${targetPath}.part`;
              fs.writeFileSync(partPath, Buffer.from(arrayBuf));
              fs.renameSync(partPath, targetPath);
              downloaded = true;
              localInstallerPath = targetPath;
            }
          }
        } catch (err) {
          console.warn('[Updater] Auto-download failed, falling back to manual download:', err);
        }
      }

      const info: AppUpdateInfo = {
        available: true,
        currentVersion,
        latestVersion,
        releaseName: data.name || `HQ Tech Control Center v${latestVersion}`,
        downloadUrl: exeAsset?.browser_download_url || data.html_url,
        releaseUrl: data.html_url,
        downloaded,
        localInstallerPath
      };

      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('mw:app-update-available', info);
      }
      if (notifyIfAvailable) {
        showAppNotification(
          `Nova Atualização: v${latestVersion} • HQ Tech`,
          downloaded
            ? 'A nova versão já foi baixada. Reinicie o aplicativo para atualizar.'
            : 'Uma nova versão do HQ Tech Control Center está disponível. Clique para atualizar.'
        );
      }
      return info;
    } catch {
      return { available: false, currentVersion };
    } finally {
      inFlightAppUpdate = null;
    }
  })();

  return inFlightAppUpdate;
}

async function downloadAndInstallAppUpdate(
  downloadUrlOrLocalPath: string
): Promise<{ success: boolean; error?: string }> {
  try {
    if (downloadUrlOrLocalPath && fs.existsSync(downloadUrlOrLocalPath) && downloadUrlOrLocalPath.toLowerCase().endsWith('.exe')) {
      spawn(downloadUrlOrLocalPath, [], { detached: true, stdio: 'ignore' }).unref();
      isQuitting = true;
      setTimeout(() => app.quit(), 600);
      return { success: true };
    }

    if (!downloadUrlOrLocalPath.toLowerCase().endsWith('.exe')) {
      await shell.openExternal(downloadUrlOrLocalPath);
      return { success: true };
    }

    const res = await net.fetch(downloadUrlOrLocalPath, {
      headers: { 'User-Agent': 'HQ-Tech-Control-Center-Updater' }
    });
    if (!res.ok) {
      return { success: false, error: `Falha ao baixar instalador (HTTP ${res.status})` };
    }

    const arrayBuf = await res.arrayBuffer();
    const setupPath = path.join(os.tmpdir(), 'HQ-Tech-Control-Center-Setup.exe');
    fs.writeFileSync(setupPath, Buffer.from(arrayBuf));

    spawn(setupPath, [], { detached: true, stdio: 'ignore' }).unref();
    isQuitting = true;
    setTimeout(() => app.quit(), 600);
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Erro desconhecido ao baixar atualização.'
    };
  }
}

app.setName('HQ Tech Control Center');
app.setAppUserModelId('com.hqtech.controlcenter');

app.whenReady().then(async () => {
  // Packaged builds run elevated by default (requireAdministrator in manifest + fallback here).
  // Unpackaged local dev skips auto-elevation so restricted non-admin machines can run/test freely.
  if (app.isPackaged && !isRunningAsAdmin()) {
    const exePath = process.execPath.replace(/'/g, "''");
    const rawArgs = process.argv.slice(1);
    const argClause =
      rawArgs.length > 0
        ? `-ArgumentList @(${rawArgs.map((a) => `'${a.replace(/'/g, "''")}'`).join(', ')})`
        : '';
    try {
      await runPowerShell(`Start-Process -FilePath '${exePath}' ${argClause} -Verb RunAs`, 15000);
      app.quit();
      return;
    } catch {
      // If user cancels UAC, continue in standard mode with manual elevate option in Settings
    }
  }

  ipcMain.handle('mw:get-system-info', () => getSystemInfo(false));
  ipcMain.handle('mw:get-live-metrics', () => getLiveMetrics());
  ipcMain.handle('mw:check-windows-update', () => checkWindowsUpdate());
  ipcMain.handle('mw:scan-drivers', () => scanDrivers());
  ipcMain.handle(
    'mw:install-drivers',
    (_event, payload?: { jobId?: string; deviceIds?: string[] }) =>
      installDriverUpdates(mainWindow, payload?.jobId || `drv-${Date.now()}`, payload?.deviceIds)
  );
  ipcMain.handle(
    'mw:rollback-driver',
    (_event, payload?: { jobId?: string; deviceId?: string }) =>
      rollbackDeviceDriver(mainWindow, payload?.jobId || `rb-${Date.now()}`, payload?.deviceId || '')
  );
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
  ipcMain.handle('mw:scan-installed-apps', () => scanInstalledApps());
  ipcMain.handle(
    'mw:uninstall-apps',
    (
      _event,
      payload: {
        jobId: string;
        apps: import('../src/types/ipc').InstalledAppItem[];
        cleanLeftovers: boolean;
      }
    ) => uninstallApps(mainWindow, payload.jobId, payload.apps, payload.cleanLeftovers)
  );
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

  ipcMain.handle('mw:reboot-pc', () => {
    spawn('shutdown', ['/r', '/t', '0'], { windowsHide: true, detached: true }).unref();
  });

  ipcMain.handle('mw:get-optimization-comparison', async () => {
    const state = readComparisonState();
    if (!state || state.dismissed) return null;
    if (state.pending && !state.after) {
      const after = await captureOptimizationSnapshot();
      const updated: OptimizationComparisonState = {
        ...state,
        pending: false,
        after
      };
      writeComparisonState(updated);
      return updated;
    }
    return state.after ? state : null;
  });

  ipcMain.handle('mw:dismiss-optimization-comparison', () => {
    const state = readComparisonState();
    if (state) {
      writeComparisonState({ ...state, pending: false, dismissed: true });
    }
  });

  ipcMain.handle('mw:check-app-update', () => checkForAppUpdate(false));
  ipcMain.handle('mw:install-app-update', (_event, downloadUrl: string) =>
    downloadAndInstallAppUpdate(downloadUrl)
  );

  ipcMain.handle('mw:get-overlay-config', () => readOverlayConfig());
  ipcMain.handle('mw:set-overlay-config', (_event, patch: Partial<OverlayConfig>) => {
    const current = readOverlayConfig();
    return applyOverlayConfig({ ...current, ...patch });
  });
  ipcMain.handle('mw:toggle-overlay', () => {
    const current = readOverlayConfig();
    return applyOverlayConfig({ ...current, enabled: !current.enabled });
  });
  ipcMain.handle('mw:reset-overlay-stats', () => {
    overlayTelemetry.resetStats();
  });
  ipcMain.handle('mw:set-overlay-preview', (_event, active: boolean) => {
    overlayTelemetry.setDemand('preview', Boolean(active));
  });
  ipcMain.handle('mw:get-auto-start', () => getAutoStartStatus());
  ipcMain.handle('mw:set-auto-start', (_event, enabled: boolean) => setAutoStartEnabled(Boolean(enabled)));
  ipcMain.handle('mw:get-app-settings', () => getAppSettings());
  ipcMain.handle(
    'mw:set-app-settings',
    (_event, patch: Partial<Pick<AppSettings, 'autoStartEnabled' | 'autoCheckAppUpdates' | 'notificationsEnabled'>>) =>
      updateAppSettings(patch)
  );
  ipcMain.handle('mw:open-logs-dir', async () => {
    await shell.openPath(app.getPath('userData'));
  });
  ipcMain.handle('mw:run-silent-action', (_event, action: SilentActionId) =>
    runSilentTrayAction(action)
  );
  ipcMain.handle('mw:get-silent-job-status', () => getSilentJobStatus());
  ipcMain.handle('mw:open-main-window', (_event, tab?: NavigableTab) => {
    hideTrayHudWindow();
    showMainWindow(tab);
  });
  ipcMain.handle('mw:hide-tray-hud', () => {
    hideTrayHudWindow();
  });
  ipcMain.handle('mw:quit-app', () => {
    isQuitting = true;
    app.quit();
  });

  overlayTelemetry.subscribe((metrics) => {
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.webContents.send('mw:overlay-metrics', metrics);
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('mw:overlay-metrics', metrics);
    }
  });

  const startupTrayAction = parseTrayActionArg(process.argv);

  if (process.platform === 'win32') {
    const iconPath = resolveAppIcon() || process.execPath;
    app.setUserTasks([
      {
        program: process.execPath,
        arguments: '--tray-action=clean-ram',
        iconPath,
        iconIndex: 0,
        title: 'Limpar RAM & Cache',
        description: 'Libera RAM, limpa temporários e cache DNS em 2º plano'
      },
      {
        program: process.execPath,
        arguments: '--tray-action=upgrade-all',
        iconPath,
        iconIndex: 0,
        title: 'Atualizar Apps (Silencioso)',
        description: 'Atualiza todos os aplicativos via Winget em 2º plano'
      },
      {
        program: process.execPath,
        arguments: '--tray-action=run-weekly',
        iconPath,
        iconIndex: 0,
        title: 'Otimização Semanal (Silencioso)',
        description: 'Executa a manutenção semanal em 2º plano e notifica'
      },
      {
        program: process.execPath,
        arguments: '--tray-action=check-updates',
        iconPath,
        iconIndex: 0,
        title: 'Verificar Atualizações',
        description: 'Verifica Windows, apps e drivers em 2º plano'
      }
    ]);
  }

  createWindow(isAutoStart || Boolean(startupTrayAction));
  createTray();
  applyOverlayConfig(readOverlayConfig());

  if (startupTrayAction) {
    runSilentTrayAction(startupTrayAction);
  }

  if (app.isPackaged && !readSchedulerState().autoStartConfigured) {
    setAutoStartEnabled(true);
  }

  setTimeout(() => {
    runScheduledMaintenanceChecks();
    if (getAppSettings().autoCheckAppUpdates) {
      checkForAppUpdate(true, true);
    }
  }, 15000);

  setInterval(() => {
    runScheduledMaintenanceChecks();
  }, 60 * 60 * 1000);

  setInterval(() => {
    if (getAppSettings().autoCheckAppUpdates) {
      checkForAppUpdate(true, true);
    }
  }, 6 * 60 * 60 * 1000);
});

app.on('before-quit', () => {
  isQuitting = true;
  overlayTelemetry.stop();
  globalShortcut.unregisterAll();
  destroyOverlayWindow();
  if (trayHudWindow && !trayHudWindow.isDestroyed()) {
    trayHudWindow.destroy();
  }
  trayHudWindow = null;
});

app.on('window-all-closed', () => {
  // Keep running in system tray until user selects Sair
});
