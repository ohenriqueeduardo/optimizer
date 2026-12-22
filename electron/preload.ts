import { contextBridge, ipcRenderer } from 'electron';
import {
  SystemInfo,
  WindowsUpdateStatus,
  DriverScanResult,
  DriverOperationResult,
  DriverUpdateProgressEvent,
  UpgradableApp,
  TaskProgressEvent,
  OptimizationComparisonState,
  AppUpdateInfo,
  AppSettings,
  OverlayConfig,
  OverlayMetrics,
  InstalledAppItem,
  NavigableTab,
  SilentActionId,
  SilentJobStatus,
  MwApi
} from '../src/types/ipc';

const mwApi: MwApi = {
  getSystemInfo: (): Promise<SystemInfo> => ipcRenderer.invoke('mw:get-system-info'),
  getLiveMetrics: (): Promise<import('../src/types/ipc').LiveMetrics> => ipcRenderer.invoke('mw:get-live-metrics'),
  checkWindowsUpdate: (): Promise<WindowsUpdateStatus> => ipcRenderer.invoke('mw:check-windows-update'),
  scanDrivers: (): Promise<DriverScanResult> => ipcRenderer.invoke('mw:scan-drivers'),
  installDrivers: (jobId: string, deviceIds?: string[]): Promise<DriverOperationResult> =>
    ipcRenderer.invoke('mw:install-drivers', { jobId, deviceIds }),
  rollbackDriver: (jobId: string, deviceId: string): Promise<DriverOperationResult> =>
    ipcRenderer.invoke('mw:rollback-driver', { jobId, deviceId }),
  onDriverProgress: (callback: (event: DriverUpdateProgressEvent) => void) => {
    const listener = (_event: unknown, data: DriverUpdateProgressEvent) => callback(data);
    ipcRenderer.on('mw:driver-progress', listener);
    return () => ipcRenderer.removeListener('mw:driver-progress', listener);
  },
  openSystemUri: (uri: string): Promise<void> => ipcRenderer.invoke('mw:open-uri', uri),
  runOptimizationTasks: (
    jobId: string,
    tasks: { id: string; title: string; commands: string[] }[],
    simulateOnly: boolean
  ): Promise<{ success: boolean; logPath: string }> =>
    ipcRenderer.invoke('mw:run-optimization-tasks', { jobId, tasks, simulateOnly }),
  scanUpgradableApps: (): Promise<UpgradableApp[]> => ipcRenderer.invoke('mw:scan-upgradable-apps'),
  upgradeAllApps: (
    jobId: string,
    options: { winget: boolean; msStore: boolean; selectedIds?: string[] }
  ): Promise<{ success: boolean }> => ipcRenderer.invoke('mw:upgrade-apps', { jobId, options }),
  installSelectedApps: (
    jobId: string,
    apps: { id: string; name: string; wingetId: string; fallbackUrl: string; silent: boolean }[]
  ): Promise<{ success: boolean }> => ipcRenderer.invoke('mw:install-apps', { jobId, apps }),
  relaunchAsAdmin: (): Promise<void> => ipcRenderer.invoke('mw:relaunch-admin'),
  rebootPc: (): Promise<void> => ipcRenderer.invoke('mw:reboot-pc'),
  getOptimizationComparison: (): Promise<OptimizationComparisonState | null> =>
    ipcRenderer.invoke('mw:get-optimization-comparison'),
  dismissOptimizationComparison: (): Promise<void> => ipcRenderer.invoke('mw:dismiss-optimization-comparison'),
  checkAppUpdate: (): Promise<AppUpdateInfo> => ipcRenderer.invoke('mw:check-app-update'),
  installAppUpdate: (downloadUrl: string): Promise<{ success: boolean; error?: string }> =>
    ipcRenderer.invoke('mw:install-app-update', downloadUrl),
  onAppUpdateAvailable: (callback: (info: AppUpdateInfo) => void) => {
    const listener = (_event: unknown, info: AppUpdateInfo) => callback(info);
    ipcRenderer.on('mw:app-update-available', listener);
    return () => ipcRenderer.removeListener('mw:app-update-available', listener);
  },
  onTaskProgress: (callback: (event: TaskProgressEvent) => void) => {
    const listener = (_event: unknown, data: TaskProgressEvent) => callback(data);
    ipcRenderer.on('mw:task-progress', listener);
    return () => ipcRenderer.removeListener('mw:task-progress', listener);
  },
  onTrayAction: (callback: (action: 'upgrade-all' | 'run-weekly' | 'run-deep' | 'check-updates') => void) => {
    const listener = (_event: unknown, action: 'upgrade-all' | 'run-weekly' | 'run-deep' | 'check-updates') =>
      callback(action);
    ipcRenderer.on('mw:tray-action', listener);
    return () => ipcRenderer.removeListener('mw:tray-action', listener);
  },
  runSilentAction: (action: SilentActionId): Promise<{ started: boolean; alreadyRunning?: boolean }> =>
    ipcRenderer.invoke('mw:run-silent-action', action),
  getSilentJobStatus: (): Promise<SilentJobStatus> => ipcRenderer.invoke('mw:get-silent-job-status'),
  onSilentJobStatus: (callback: (status: SilentJobStatus) => void) => {
    const listener = (_event: unknown, status: SilentJobStatus) => callback(status);
    ipcRenderer.on('mw:silent-job-status', listener);
    return () => ipcRenderer.removeListener('mw:silent-job-status', listener);
  },
  onTrayHudVisibility: (callback: (visible: boolean) => void) => {
    const listener = (_event: unknown, visible: boolean) => callback(visible);
    ipcRenderer.on('mw:tray-hud-visibility', listener);
    return () => ipcRenderer.removeListener('mw:tray-hud-visibility', listener);
  },
  openMainWindow: (tab?: NavigableTab): Promise<void> => ipcRenderer.invoke('mw:open-main-window', tab),
  hideTrayHud: (): Promise<void> => ipcRenderer.invoke('mw:hide-tray-hud'),
  quitApp: (): Promise<void> => ipcRenderer.invoke('mw:quit-app'),
  onNavigateTab: (callback: (tab: NavigableTab) => void) => {
    const listener = (_event: unknown, tab: NavigableTab) => callback(tab);
    ipcRenderer.on('mw:navigate-tab', listener);
    return () => ipcRenderer.removeListener('mw:navigate-tab', listener);
  },
  onSilentActionCompleted: (callback: (payload: { action: SilentActionId; completedAt: number }) => void) => {
    const listener = (_event: unknown, payload: { action: SilentActionId; completedAt: number }) => callback(payload);
    ipcRenderer.on('mw:silent-action-completed', listener);
    return () => ipcRenderer.removeListener('mw:silent-action-completed', listener);
  },
  getOverlayConfig: (): Promise<OverlayConfig> => ipcRenderer.invoke('mw:get-overlay-config'),
  setOverlayConfig: (patch: Partial<OverlayConfig>): Promise<OverlayConfig> =>
    ipcRenderer.invoke('mw:set-overlay-config', patch),
  toggleOverlay: (): Promise<OverlayConfig> => ipcRenderer.invoke('mw:toggle-overlay'),
  resetOverlayStats: (): Promise<void> => ipcRenderer.invoke('mw:reset-overlay-stats'),
  setOverlayPreview: (active: boolean): Promise<void> => ipcRenderer.invoke('mw:set-overlay-preview', active),
  onOverlayMetrics: (callback: (metrics: OverlayMetrics) => void) => {
    const listener = (_event: unknown, metrics: OverlayMetrics) => callback(metrics);
    ipcRenderer.on('mw:overlay-metrics', listener);
    return () => ipcRenderer.removeListener('mw:overlay-metrics', listener);
  },
  onOverlayConfig: (callback: (config: OverlayConfig) => void) => {
    const listener = (_event: unknown, config: OverlayConfig) => callback(config);
    ipcRenderer.on('mw:overlay-config', listener);
    return () => ipcRenderer.removeListener('mw:overlay-config', listener);
  },
  scanInstalledApps: (): Promise<InstalledAppItem[]> => ipcRenderer.invoke('mw:scan-installed-apps'),
  uninstallApps: (
    jobId: string,
    apps: InstalledAppItem[],
    cleanLeftovers: boolean
  ): Promise<{ success: boolean; removedFolders: number; freedMB: number }> =>
    ipcRenderer.invoke('mw:uninstall-apps', { jobId, apps, cleanLeftovers }),
  getAutoStart: (): Promise<boolean> => ipcRenderer.invoke('mw:get-auto-start'),
  setAutoStart: (enabled: boolean): Promise<boolean> => ipcRenderer.invoke('mw:set-auto-start', enabled),
  getAppSettings: (): Promise<AppSettings> => ipcRenderer.invoke('mw:get-app-settings'),
  setAppSettings: (
    patch: Partial<Pick<AppSettings, 'autoStartEnabled' | 'autoCheckAppUpdates' | 'notificationsEnabled'>>
  ): Promise<AppSettings> => ipcRenderer.invoke('mw:set-app-settings', patch),
  openLogsDir: (): Promise<void> => ipcRenderer.invoke('mw:open-logs-dir'),
  onAutoStartChanged: (callback: (enabled: boolean) => void) => {
    const listener = (_event: unknown, enabled: boolean) => callback(enabled);
    ipcRenderer.on('mw:auto-start-changed', listener);
    return () => ipcRenderer.removeListener('mw:auto-start-changed', listener);
  }
};

contextBridge.exposeInMainWorld('mwApi', mwApi);
