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

export interface RamStressResult {
  writeGBs: number;
  readGBs: number;
  testedMB: number;
  errors: number;
  passed: boolean;
  cancelled?: boolean;
}

export interface DiskSpeedResult {
  writeMBs: number;
  readMBs: number;
  testedMB: number;
  processedGB: number;
  targetGB: number;
  cancelled?: boolean;
}

export interface StressProgressEvent {
  kind: 'ram' | 'disk';
  percent: number;
  detail: string;
  writeSpeed: number;
  readSpeed: number;
  errors?: number;
}

export interface StressTelemetry {
  cpuUsagePercent: number;
  gpuUsagePercent: number;
  usedRamPercent: number;
  usedRamGB: number;
  totalRamGB: number;
  cpuTempC: number | null;
  gpuTempC: number | null;
}

export type SensorCategory =
  | 'temperature'
  | 'voltage'
  | 'power'
  | 'fan'
  | 'clock'
  | 'load'
  | 'data'
  | 'throughput'
  | 'other';

export type SensorDeviceType =
  | 'cpu'
  | 'gpu'
  | 'memory'
  | 'motherboard'
  | 'storage'
  | 'controller'
  | 'other';

export type PawnIoStatus = 'active' | 'missing' | 'blocked' | 'unknown';

export interface SensorReading {
  id: string;
  deviceId: string;
  deviceName: string;
  deviceType: SensorDeviceType;
  name: string;
  category: SensorCategory;
  value: number;
  unit: string;
  throttled?: boolean;
}

export interface SensorSnapshot {
  ts: number;
  pawnIoStatus: PawnIoStatus;
  sensors: SensorReading[];
}

export interface SensorHistoryPoint {
  ts: number;
  value: number;
}

export interface SensorStatEntry {
  sensorId: string;
  name: string;
  deviceName: string;
  category: SensorCategory;
  unit: string;
  current: number;
  min: number;
  avg: number;
  max: number;
  sampleCount: number;
}

export interface ThrottlingEvent {
  ts: number;
  kind: 'thermal' | 'power' | 'error';
  sensorId?: string;
  deviceName: string;
  message: string;
}

export interface SensorTickPayload {
  snapshot: SensorSnapshot;
  stats: Record<string, SensorStatEntry>;
  throttlingEvents: ThrottlingEvent[];
}

export type StabilityMode =
  | 'cpu'
  | 'ram'
  | '3d-standard'
  | '3d-adaptive'
  | 'vram'
  | 'power';

export interface StabilityTestConfig {
  mode: StabilityMode;
  durationSec?: number | null;
  cpuDataset?: 'small' | 'medium' | 'large';
  cpuIntensity?: 'normal' | 'extreme';
  cpuLoad?: 'steady' | 'variable';
  cpuIsa?: 'auto' | 'sse' | 'avx' | 'avx2';
  cpuThreads?: number;
  ramPercent?: number;
  gpuAdapterIndex?: number;
}

export interface StabilityTestProgress {
  running: boolean;
  mode: StabilityMode;
  startedAt: number;
  elapsedSec: number;
  durationSec: number | null;
  errors: number;
  throttlingCount: number;
  detail: string;
  fps?: number | null;
  frametimeMs?: number | null;
  writeGBs?: number | null;
  readGBs?: number | null;
  vramAllocatedMB?: number | null;
  cpuLoadPercent?: number | null;
  gpuLoadPercent?: number | null;
  throttlingEvents?: ThrottlingEvent[];
}

export interface StabilityTestStatus {
  running: boolean;
  config: StabilityTestConfig | null;
  progress: StabilityTestProgress | null;
  errorMessage?: string;
}

export interface GpuAdapterInfo {
  index: number;
  name: string;
  vramMB: number;
  vendor?: string;
  driverVersion?: string;
}

export interface SmartAttribute {
  id: number;
  idHex: string;
  name: string;
  current: number;
  worst: number;
  threshold: number;
  rawValue: number;
  rawString: string;
  status: 'ok' | 'warning' | 'critical';
}

export interface SmartDriveInfo {
  device: string;
  model: string;
  firmware: string;
  serial: string;
  interfaceType: string;
  transferMode: string;
  driveLetters: string[];
  standard: string;
  features: string[];
  healthStatus: 'Saudável' | 'Atenção' | 'Crítico';
  healthPercent: number | null;
  temperatureC: number | null;
  totalWritesGB: number | null;
  totalReadsGB: number | null;
  rotationRate: string;
  powerOnCount: number | null;
  powerOnHours: number | null;
  capacityGB: number | null;
  attributes: SmartAttribute[];
}

export type DiskBenchProfile =
  | 'all'
  | 'seq1m_q8t1'
  | 'seq128k_q32t1'
  | 'rnd4k_q32t16'
  | 'rnd4k_q1t1';

export interface DiskBenchRequest {
  drive: string;
  sizeMB: 256 | 1024 | 4096;
  passes: 1 | 3 | 5;
  profile: DiskBenchProfile;
}

export interface DiskBenchProfileResult {
  profile: Exclude<DiskBenchProfile, 'all'>;
  label: string;
  readMBs: number;
  writeMBs: number;
}

export interface DiskBenchResult {
  drive: string;
  sizeMB: number;
  passes: number;
  results: DiskBenchProfileResult[];
  completedAt: number;
  error?: string;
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
  // OCCT Monitoring & Stability Test IPC
  getSensorSnapshot: () => Promise<SensorSnapshot | null>;
  getSensorHistory: (sensorId: string) => Promise<SensorHistoryPoint[]>;
  resetSensorStats: () => Promise<void>;
  exportSensorsCsv: (
    sensorIds?: string[]
  ) => Promise<{ success: boolean; filePath?: string; canceled?: boolean; error?: string }>;
  installPawnIoDriver: () => Promise<{ success: boolean; message: string }>;
  onSensorTick: (callback: (payload: SensorTickPayload) => void) => () => void;
  startStabilityTest: (config: StabilityTestConfig) => Promise<StabilityTestStatus>;
  stopStabilityTest: () => Promise<void>;
  getStabilityStatus: () => Promise<StabilityTestStatus>;
  onStabilityTick: (callback: (progress: StabilityTestProgress) => void) => () => void;
  listGpuAdapters: () => Promise<GpuAdapterInfo[]>;
  getSmartDrives: () => Promise<SmartDriveInfo[]>;
  runDiskBench: (request: DiskBenchRequest) => Promise<DiskBenchResult>;
}
