import {
  LiveMetrics,
  SystemInfo,
  WindowsUpdateStatus,
  DriverScanResult,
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
  StressTelemetry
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
      rebootPc: () => Promise<void>;
      getOptimizationComparison: () => Promise<OptimizationComparisonState | null>;
      dismissOptimizationComparison: () => Promise<void>;
      checkAppUpdate: () => Promise<AppUpdateInfo>;
      installAppUpdate: (downloadUrl: string) => Promise<{ success: boolean; error?: string }>;
      onAppUpdateAvailable: (callback: (info: AppUpdateInfo) => void) => () => void;
      onTaskProgress: (callback: (event: TaskProgressEvent) => void) => () => void;
      onTrayAction: (
        callback: (action: 'upgrade-all' | 'run-weekly' | 'run-deep' | 'check-updates') => void
      ) => () => void;
      getOverlayConfig: () => Promise<OverlayConfig>;
      setOverlayConfig: (patch: Partial<OverlayConfig>) => Promise<OverlayConfig>;
      toggleOverlay: () => Promise<OverlayConfig>;
      resetOverlayStats: () => Promise<void>;
      setOverlayPreview: (active: boolean) => Promise<void>;
      onOverlayMetrics: (callback: (metrics: OverlayMetrics) => void) => () => void;
      onOverlayConfig: (callback: (config: OverlayConfig) => void) => () => void;
      scanInstalledApps: () => Promise<InstalledAppItem[]>;
      uninstallApps: (
        jobId: string,
        apps: InstalledAppItem[],
        cleanLeftovers: boolean
      ) => Promise<{ success: boolean; removedFolders: number; freedMB: number }>;
      runRamStressTest: (mode: '1gb' | 'max', durationSec: number) => Promise<RamStressResult>;
      runDiskSpeedTest: (targetGB: 1 | 10 | 100) => Promise<DiskSpeedResult>;
      stopStressTests: () => Promise<void>;
      onStressProgress: (callback: (event: StressProgressEvent) => void) => () => void;
      getStressTelemetry: () => Promise<StressTelemetry>;
      getAutoStart: () => Promise<boolean>;
      setAutoStart: (enabled: boolean) => Promise<boolean>;
      getAppSettings: () => Promise<AppSettings>;
      setAppSettings: (
        patch: Partial<Pick<AppSettings, 'autoStartEnabled' | 'autoCheckAppUpdates' | 'notificationsEnabled'>>
      ) => Promise<AppSettings>;
      openLogsDir: () => Promise<void>;
      onAutoStartChanged: (callback: (enabled: boolean) => void) => () => void;
    };
  }
}
