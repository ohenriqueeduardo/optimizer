export interface SystemInfo {
  isAdmin: boolean;
  osName: string;
  osVersion: string;
  osBuild: number;
  computerManufacturer: string;
  computerModel: string;
  cpuName: string;
  cpuVendor: 'AMD' | 'Intel' | 'Other';
  cpuCores?: number;
  cpuThreads?: number;
  gpuList: {
    name: string;
    driverVersion: string;
    driverDate: string;
    vendor: 'NVIDIA' | 'AMD' | 'Intel' | 'Other';
  }[];
  gpuVramMB?: number;
  motherboard: {
    manufacturer: string;
    product: string;
  };
  totalRamGB: number;
  freeRamGB: number;
  usedRamPercent: number;
  diskTotalGB: number;
  diskFreeGB: number;
  storageType?: 'NVMe' | 'SSD' | 'HDD' | 'Unknown';
}

export interface WindowsUpdateItem {
  title: string;
  kb: string;
  isDriver: boolean;
  isMandatory: boolean;
  sizeMB: number;
}

export interface WindowsUpdateHistoryItem {
  title: string;
  kb: string;
  installedAt: string;
  isDriver: boolean;
}

export interface WindowsUpdateStatus {
  checkedAt: string;
  pendingCount: number;
  driverUpdatesCount: number;
  rebootRequired: boolean;
  updates: WindowsUpdateItem[];
  recentUpdates?: WindowsUpdateHistoryItem[];
  error?: string;
}

export interface DriverDeviceIssue {
  name: string;
  deviceId: string;
  status: string;
  errorCode: number;
  className: string;
}

export interface VendorDriverPortal {
  id: string;
  component: string;
  detectedHardware: string;
  vendorName: string;
  portalName: string;
  url: string;
  wingetId?: string;
  suiteInstalled?: boolean;
  suiteLaunchPath?: string;
  suiteUrl?: string;
  recommendation: string;
}

export interface LiveMetrics {
  cpuUsagePercent: number;
  gpuUsagePercent: number;
  usedRamPercent: number;
  freeRamGB: number;
  totalRamGB: number;
  diskUsedPercent?: number;
  diskFreeGB?: number;
  diskTotalGB?: number;
}

export type DriverDeviceClass = 'DISPLAY' | 'NET' | 'MEDIA' | 'SYSTEM' | 'SCSIADAPTER' | 'HDC' | 'OTHER';

export type DriverItemStatus = 'up-to-date' | 'update-available' | 'ignored';

export interface DriverAvailableUpdate {
  source: 'wua' | 'vendor-fallback';
  updateId?: string;
  title: string;
  version: string;
  driverDate?: string;
  matchedHardwareId?: string;
  sizeMB: number;
  downloadUrls?: string[];
  sha256?: string;
  vendorPortalUrl?: string;
  whqlSigned: boolean;
}

export interface DriverBackupEntry {
  backupId: string;
  deviceId: string;
  deviceName: string;
  infName: string;
  driverVersion: string;
  driverDate: string;
  backupDir: string;
  primaryInfFile?: string;
  isInboxFallback?: boolean;
  createdAt: string;
}

export interface InstalledDriverItem {
  deviceId: string;
  deviceName: string;
  hardwareIds: string[];
  primaryHardwareId: string;
  deviceClass: DriverDeviceClass;
  rawDeviceClass: string;
  driverVersion: string;
  driverDate: string;
  manufacturer: string;
  infName: string;
  isSigned: boolean;
  status: DriverItemStatus;
  ignoreReason?: string;
  availableUpdate?: DriverAvailableUpdate;
  backup?: DriverBackupEntry;
}

export type DriverExecutionStage =
  | 'restore-point'
  | 'download'
  | 'verify'
  | 'backup'
  | 'install'
  | 'rollback'
  | 'completed'
  | 'error';

export interface DriverUpdateProgressEvent {
  jobId: string;
  deviceId?: string;
  deviceName?: string;
  stage: DriverExecutionStage;
  currentDeviceIndex: number;
  totalDevices: number;
  percent: number;
  message: string;
}

export interface DriverOperationResult {
  success: boolean;
  updatedCount: number;
  failedCount: number;
  rebootRequired: boolean;
  restorePointCreated?: boolean;
  errors: { deviceId: string; deviceName: string; error: string }[];
}

export interface DriverScanResult {
  checkedAt: string;
  problemDevices: DriverDeviceIssue[];
  installedDrivers: InstalledDriverItem[];
  pendingWindowsUpdateDrivers: WindowsUpdateItem[];
  vendorPortals: VendorDriverPortal[];
  wuaError?: string;
}

export interface OptimizationTask {
  id: string;
  mode: 'weekly' | 'deep';
  category: string;
  title: string;
  description: string;
  impact: 'Alto' | 'Médio' | 'Crítico' | 'Segurança';
  recommended: boolean;
  requiresAdmin: boolean;
  commands: string[];
}

export interface InstallAppItem {
  id: string;
  name: string;
  wingetId: string;
  category:
    | 'Navegadores & Comunicação'
    | 'Desenvolvimento'
    | 'Runtimes (.NET / Java / VC++)'
    | 'Monitoramento de Hardware'
    | 'Produtividade & Office'
    | 'Utilitários & Downloads'
    | 'Segurança & Senhas'
    | 'Mídia & Codecs'
    | 'Design & Edição'
    | 'Impressão 3D'
    | 'Jogos'
    | 'IA & Outros';
  fallbackUrl: string;
  description: string;
  silent: boolean;
  note?: string;
}

export interface UpgradableApp {
  name: string;
  id: string;
  currentVersion: string;
  availableVersion: string;
  source: string;
  iconDataUrl?: string;
}

export interface TaskProgressEvent {
  jobId: string;
  stepIndex: number;
  totalSteps: number;
  currentTitle: string;
  logLine: string;
  status: 'running' | 'success' | 'error' | 'completed';
}

export interface OptimizationSnapshot {
  capturedAt: string;
  usedRamPercent: number;
  freeRamGB: number;
  totalRamGB: number;
  diskFreeGB: number;
  diskTotalGB: number;
  processCount: number;
  runningServicesCount: number;
}

export interface OptimizationComparisonState {
  pending: boolean;
  mode: 'weekly' | 'deep';
  startedAt: string;
  before: OptimizationSnapshot;
  after?: OptimizationSnapshot;
  dismissed?: boolean;
}

export interface AppUpdateInfo {
  available: boolean;
  currentVersion: string;
  latestVersion?: string;
  releaseName?: string;
  downloadUrl?: string;
  releaseUrl?: string;
  downloaded?: boolean;
  localInstallerPath?: string;
}

export interface AppSettings {
  autoStartEnabled: boolean;
  autoCheckAppUpdates: boolean;
  notificationsEnabled: boolean;
  appVersion: string;
}

export type OverlayPosition =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'middle-left'
  | 'middle-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';
export type OverlayLayout = 'vertical' | 'horizontal';

export interface OverlayConfig {
  enabled: boolean;
  position: OverlayPosition;
  layout: OverlayLayout;
  opacity: number;
  scale: number;
  hotkey: string;
  resetHotkey: string;
  showFps: boolean;
  showFpsStats: boolean;
  showCpu: boolean;
  showGpu: boolean;
  showVram: boolean;
  showRam: boolean;
  showProcessName: boolean;
}

export interface OverlayMetrics {
  fps: number | null;
  fpsMin: number | null;
  fpsAvg: number | null;
  fpsMax: number | null;
  fpsStatus: 'active' | 'idle' | 'requires-admin' | 'unavailable';
  processName: string | null;
  cpuUsagePercent: number;
  gpuUsagePercent: number;
  vramUsedMB: number;
  vramTotalMB: number;
  usedRamGB: number;
  totalRamGB: number;
  usedRamPercent: number;
  updatedAt: number;
}

export interface InstalledAppItem {
  id: string;
  name: string;
  version: string;
  publisher: string;
  source: 'win32' | 'store';
  category: 'Aplicativos da Máquina' | 'Store & Microsoft';
  sizeMB: number;
  installLocation: string;
  uninstallString: string;
  quietUninstallString: string;
  registryPath?: string;
  packageFullName?: string;
  iconDataUrl?: string;
}

export type SilentActionId = 'clean-ram' | 'run-weekly' | 'run-deep' | 'upgrade-all' | 'check-updates';
export type NavigableTab = 'dashboard' | 'updater' | 'overlay' | 'settings';

export interface SilentJobStatus {
  running: Partial<Record<SilentActionId, { startedAt: number; label: string }>>;
}

export interface MwApi {
  getSystemInfo: () => Promise<SystemInfo>;
  getLiveMetrics: () => Promise<LiveMetrics>;
  checkWindowsUpdate: () => Promise<WindowsUpdateStatus>;
  scanDrivers: () => Promise<DriverScanResult>;
  installDrivers: (jobId: string, deviceIds?: string[]) => Promise<DriverOperationResult>;
  rollbackDriver: (jobId: string, deviceId: string) => Promise<DriverOperationResult>;
  onDriverProgress: (callback: (event: DriverUpdateProgressEvent) => void) => () => void;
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
  runSilentAction: (action: SilentActionId) => Promise<{ started: boolean; alreadyRunning?: boolean }>;
  getSilentJobStatus: () => Promise<SilentJobStatus>;
  onSilentJobStatus: (callback: (status: SilentJobStatus) => void) => () => void;
  onTrayHudVisibility: (callback: (visible: boolean) => void) => () => void;
  openMainWindow: (tab?: NavigableTab) => Promise<void>;
  hideTrayHud: () => Promise<void>;
  quitApp: () => Promise<void>;
  onNavigateTab: (callback: (tab: NavigableTab) => void) => () => void;
  onSilentActionCompleted: (
    callback: (payload: { action: SilentActionId; completedAt: number }) => void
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
  getAutoStart: () => Promise<boolean>;
  setAutoStart: (enabled: boolean) => Promise<boolean>;
  getAppSettings: () => Promise<AppSettings>;
  setAppSettings: (
    patch: Partial<Pick<AppSettings, 'autoStartEnabled' | 'autoCheckAppUpdates' | 'notificationsEnabled'>>
  ) => Promise<AppSettings>;
  openLogsDir: () => Promise<void>;
  onAutoStartChanged: (callback: (enabled: boolean) => void) => () => void;
}
