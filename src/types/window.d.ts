import {
  LiveMetrics,
  SystemInfo,
  WindowsUpdateStatus,
  DriverScanResult,
  UpgradableApp,
  TaskProgressEvent
} from '../types/ipc';

declare global {
  interface Window {
    mwApi: {
      getSystemInfo: () => Promise<SystemInfo>;
      getLiveMetrics: () => Promise<LiveMetrics>;
      checkWindowsUpdate: () => Promise<WindowsUpdateStatus>;
      scanDrivers: () => Promise<DriverScanResult>;
      openSystemUri: (uri: string) => Promise<void>;
      runOptimizationTasks: (
        jobId: string,
        tasks: { id: string; title: string; commands: string[] }[],
        simulateOnly: boolean
      ) => Promise<{ success: boolean; logPath: string }>;
      scanUpgradableApps: () => Promise<UpgradableApp[]>;
      upgradeAllApps: (
        jobId: string,
        options: { winget: boolean; msStore: boolean; selectedIds?: string[] }
      ) => Promise<{ success: boolean }>;
      installSelectedApps: (
        jobId: string,
        apps: { id: string; name: string; wingetId: string; fallbackUrl: string; silent: boolean }[]
      ) => Promise<{ success: boolean }>;
      relaunchAsAdmin: () => Promise<void>;
      onTaskProgress: (callback: (event: TaskProgressEvent) => void) => () => void;
    };
  }
}
