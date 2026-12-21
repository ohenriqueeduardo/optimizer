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
  RamStressResult,
  DiskSpeedResult,
  StressProgressEvent,
  StressTelemetry,
  MwApi,
  SensorSnapshot,
  SensorHistoryPoint,
  SensorTickPayload,
  StabilityTestConfig,
  StabilityTestProgress,
  StabilityTestStatus,
  GpuAdapterInfo,
  SmartDriveInfo,
  DiskBenchRequest,
  DiskBenchResult
} from '../src/types/ipc';

function subscribeChannel<T>(channel: string, callback: (data: T) => void): () => void {
  const listener = (_event: unknown, data: T) => callback(data);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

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
  runRamStressTest: (mode: '1gb' | 'max', durationSec: number): Promise<RamStressResult> =>
    ipcRenderer.invoke('mw:run-ram-speed', { mode, durationSec }),
  runDiskSpeedTest: (targetGB: 1 | 10 | 100): Promise<DiskSpeedResult> =>
    ipcRenderer.invoke('mw:run-disk-speed', targetGB),
  stopStressTests: (): Promise<void> => ipcRenderer.invoke('mw:stop-stress-tests'),
  onStressProgress: (callback: (event: StressProgressEvent) => void) => {
    const listener = (_event: unknown, data: StressProgressEvent) => callback(data);
    ipcRenderer.on('mw:stress-progress', listener);
    return () => ipcRenderer.removeListener('mw:stress-progress', listener);
  },
  getStressTelemetry: (): Promise<StressTelemetry> => ipcRenderer.invoke('mw:get-stress-telemetry'),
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
  },
  getSensorSnapshot: (): Promise<SensorSnapshot | null> =>
    ipcRenderer.invoke('mw:get-sensor-snapshot'),
  getSensorHistory: (sensorId: string): Promise<SensorHistoryPoint[]> =>
    ipcRenderer.invoke('mw:get-sensor-history', sensorId),
  resetSensorStats: (): Promise<void> => ipcRenderer.invoke('mw:reset-sensor-stats'),
  exportSensorsCsv: (
    sensorIds?: string[]
  ): Promise<{ success: boolean; filePath?: string; canceled?: boolean; error?: string }> =>
    ipcRenderer.invoke('mw:export-sensors-csv', sensorIds),
  installPawnIoDriver: (): Promise<{ success: boolean; message: string }> =>
    ipcRenderer.invoke('mw:install-pawnio'),
  onSensorTick: (callback: (payload: SensorTickPayload) => void) =>
    subscribeChannel('mw:sensor-tick', callback),
  startStabilityTest: (config: StabilityTestConfig): Promise<StabilityTestStatus> =>
    ipcRenderer.invoke('mw:start-stability-test', config),
  stopStabilityTest: (): Promise<void> => ipcRenderer.invoke('mw:stop-stability-test'),
  getStabilityStatus: (): Promise<StabilityTestStatus> =>
    ipcRenderer.invoke('mw:get-stability-status'),
  onStabilityTick: (callback: (progress: StabilityTestProgress) => void) =>
    subscribeChannel('mw:stability-tick', callback),
  listGpuAdapters: (): Promise<GpuAdapterInfo[]> => ipcRenderer.invoke('mw:list-gpu-adapters'),
  getSmartDrives: (): Promise<SmartDriveInfo[]> => ipcRenderer.invoke('mw:get-smart-drives'),
  runDiskBench: (request: DiskBenchRequest): Promise<DiskBenchResult> =>
    ipcRenderer.invoke('mw:run-disk-bench', request)
};

contextBridge.exposeInMainWorld('mwApi', mwApi);
