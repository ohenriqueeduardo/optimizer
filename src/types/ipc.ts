export interface SystemInfo {
  isAdmin: boolean;
  osName: string;
  osVersion: string;
  osBuild: number;
  computerManufacturer: string;
  computerModel: string;
  cpuName: string;
  cpuVendor: 'AMD' | 'Intel' | 'Other';
  gpuList: {
    name: string;
    driverVersion: string;
    driverDate: string;
    vendor: 'NVIDIA' | 'AMD' | 'Intel' | 'Other';
  }[];
  motherboard: {
    manufacturer: string;
    product: string;
  };
  totalRamGB: number;
  freeRamGB: number;
  usedRamPercent: number;
  diskTotalGB: number;
  diskFreeGB: number;
}

export interface WindowsUpdateItem {
  title: string;
  kb: string;
  isDriver: boolean;
  isMandatory: boolean;
  sizeMB: number;
}

export interface WindowsUpdateStatus {
  checkedAt: string;
  pendingCount: number;
  driverUpdatesCount: number;
  rebootRequired: boolean;
  updates: WindowsUpdateItem[];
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

export interface InstalledDriverItem {
  deviceName: string;
  deviceClass: string;
  driverVersion: string;
  driverDate: string;
  manufacturer: string;
}

export interface DriverScanResult {
  checkedAt: string;
  problemDevices: DriverDeviceIssue[];
  installedDrivers: InstalledDriverItem[];
  pendingWindowsUpdateDrivers: WindowsUpdateItem[];
  vendorPortals: VendorDriverPortal[];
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
}

export type OverlayPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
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
