import { contextBridge, ipcRenderer } from 'electron';
import {
  SystemInfo,
  WindowsUpdateStatus,
  DriverScanResult,
  UpgradableApp,
  TaskProgressEvent
} from '../src/types/ipc';

contextBridge.exposeInMainWorld('mwApi', {
  getSystemInfo: (): Promise<SystemInfo> => ipcRenderer.invoke('mw:get-system-info'),
  getLiveMetrics: (): Promise<import('../src/types/ipc').LiveMetrics> => ipcRenderer.invoke('mw:get-live-metrics'),
  checkWindowsUpdate: (): Promise<WindowsUpdateStatus> => ipcRenderer.invoke('mw:check-windows-update'),
  scanDrivers: (): Promise<DriverScanResult> => ipcRenderer.invoke('mw:scan-drivers'),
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
  onTaskProgress: (callback: (event: TaskProgressEvent) => void) => {
    const listener = (_event: unknown, data: TaskProgressEvent) => callback(data);
    ipcRenderer.on('mw:task-progress', listener);
    return () => ipcRenderer.removeListener('mw:task-progress', listener);
  }
});
