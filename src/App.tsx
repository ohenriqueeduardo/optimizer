import React, { useEffect, useRef, useState } from 'react';
import { Activity, Download, Flame, Gauge, Monitor, RefreshCw, RotateCcw, Trash2, Wrench } from 'lucide-react';
import {
  AppSettings,
  AppUpdateInfo,
  DriverOperationResult,
  DriverScanResult,
  DriverUpdateProgressEvent,
  InstalledAppItem,
  InstalledDriverItem,
  LiveMetrics,
  OptimizationComparisonState,
  OverlayConfig,
  OverlayMetrics,
  SensorHistoryPoint,
  SensorSnapshot,
  SensorStatEntry,
  StabilityTestConfig,
  StabilityTestStatus,
  SystemInfo,
  TaskProgressEvent,
  ThrottlingEvent,
  UpgradableApp,
  WindowsUpdateStatus
} from './types/ipc';
import { DEEP_OPTIMIZATION_TASKS, INSTALLABLE_APPS, WEEKLY_OPTIMIZATION_TASKS } from './data/catalog';
import { NavItemConfig, Sidebar, TabKey } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { ConsoleDrawer } from './components/ConsoleDrawer';
import { DashboardLastRuns, DashboardView } from './components/DashboardView';
import { UpdaterView, classifyUpgradableApp, formatEstimatedSize } from './components/UpdaterView';
import { InstallerView } from './components/InstallerView';
import { DriversView } from './components/DriversView';
import { OverlayView } from './components/OverlayView';
import { MonitoringView } from './components/MonitoringView';
import { StabilityTestView } from './components/StabilityTestView';
import { UninstallerView } from './components/UninstallerView';
import { SettingsView } from './components/SettingsView';

const SENSOR_HISTORY_LIMIT = 3600;

function toggleId(id: string, setter: React.Dispatch<React.SetStateAction<string[]>>) {
  setter((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('dashboard');
  const [sysInfo, setSysInfo] = useState<SystemInfo | null>(null);
  const [liveMetrics, setLiveMetrics] = useState<LiveMetrics | null>(null);
  const [wuStatus, setWuStatus] = useState<WindowsUpdateStatus | null>(null);
  const [wuLoading, setWuLoading] = useState(false);

  const [driverScan, setDriverScan] = useState<DriverScanResult | null>(null);
  const [driverLoading, setDriverLoading] = useState(false);
  const [driverProgress, setDriverProgress] = useState<DriverUpdateProgressEvent | null>(null);
  const [lastDriverResult, setLastDriverResult] = useState<DriverOperationResult | null>(null);

  const [selectedInstallIds, setSelectedInstallIds] = useState<string[]>([]);

  const [upgradableApps, setUpgradableApps] = useState<UpgradableApp[]>([]);
  const [selectedUpgradeIds, setSelectedUpgradeIds] = useState<string[]>([]);
  const [scanningUpgrades, setScanningUpgrades] = useState(false);

  const [installedApps, setInstalledApps] = useState<InstalledAppItem[]>([]);
  const [selectedUninstallIds, setSelectedUninstallIds] = useState<string[]>([]);
  const [scanningInstalled, setScanningInstalled] = useState(false);

  const [isExecuting, setIsExecuting] = useState(false);
  const [currentProgress, setCurrentProgress] = useState<TaskProgressEvent | null>(null);

  // Persistent OCCT Monitoring & Stability Test state
  const [sensorSnapshot, setSensorSnapshot] = useState<SensorSnapshot | null>(null);
  const [sensorStats, setSensorStats] = useState<Record<string, SensorStatEntry>>({});
  const sensorHistoryRef = useRef<Record<string, SensorHistoryPoint[]>>({});
  const [sensorTickVersion, setSensorTickVersion] = useState(0);
  const [throttlingEvents, setThrottlingEvents] = useState<ThrottlingEvent[]>([]);
  const [stabilityStatus, setStabilityStatus] = useState<StabilityTestStatus | null>(null);
  const [consoleLogs, setConsoleLogs] = useState<string[]>([]);
  const [rebootCountdown, setRebootCountdown] = useState<number | null>(null);
  const [comparison, setComparison] = useState<OptimizationComparisonState | null>(null);
  const [appUpdate, setAppUpdate] = useState<AppUpdateInfo | null>(null);
  const [checkingAppUpdate, setCheckingAppUpdate] = useState(false);
  const [appUpdateStatusText, setAppUpdateStatusText] = useState<string | null>(null);
  const [installingAppUpdate, setInstallingAppUpdate] = useState(false);
  const [appUpdateError, setAppUpdateError] = useState<string | null>(null);
  const [overlayConfig, setOverlayConfig] = useState<OverlayConfig | null>(null);
  const [overlayMetrics, setOverlayMetrics] = useState<OverlayMetrics | null>(null);
  const [appSettings, setAppSettings] = useState<AppSettings>({
    autoStartEnabled: true,
    autoCheckAppUpdates: true,
    notificationsEnabled: true,
    appVersion: '2.8.0'
  });
  const [updatePopupDismissed, setUpdatePopupDismissed] = useState(false);
  const [lastRuns, setLastRuns] = useState<DashboardLastRuns>(() => {
    try {
      const raw = localStorage.getItem('hqtech_last_runs');
      return raw ? (JSON.parse(raw) as DashboardLastRuns) : {};
    } catch {
      return {};
    }
  });
  const trayHandlerRef = useRef<(action: 'upgrade-all' | 'run-weekly' | 'run-deep' | 'check-updates') => void>(() => {});

  function recordLastRun(key: keyof DashboardLastRuns) {
    setLastRuns((prev) => {
      const next = { ...prev, [key]: Date.now() };
      try {
        localStorage.setItem('hqtech_last_runs', JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  }

  async function refreshSystemInfo() {
    const info = await window.mwApi.getSystemInfo();
    setSysInfo(info);
  }

  async function handleCheckWindowsUpdate() {
    setWuLoading(true);
    try {
      setWuStatus(await window.mwApi.checkWindowsUpdate());
    } finally {
      setWuLoading(false);
    }
  }

  async function handleScanDrivers() {
    setDriverLoading(true);
    try {
      setDriverScan(await window.mwApi.scanDrivers());
    } finally {
      setDriverLoading(false);
    }
  }

  async function handleInstallDrivers(deviceIds?: string[]) {
    if (isExecuting) return;

    // If user clicked a single vendor-fallback GPU item, open its official portal directly without triggering restore-point/re-scan overhead
    if (deviceIds && deviceIds.length === 1 && driverScan) {
      const targetDev = driverScan.installedDrivers.find((d) => d.deviceId === deviceIds[0]);
      if (targetDev?.availableUpdate?.source === 'vendor-fallback' && targetDev.availableUpdate.vendorPortalUrl) {
        await window.mwApi.openSystemUri(targetDev.availableUpdate.vendorPortalUrl);
        return;
      }
    }

    setIsExecuting(true);
    setLastDriverResult(null);
    setDriverProgress({
      jobId: 'init',
      stage: 'restore-point',
      currentDeviceIndex: 0,
      totalDevices: deviceIds?.length || 1,
      percent: 4,
      message: 'Iniciando atualização oficial WHQL (Ponto de Restauração → Download → Backup → Instalação)...'
    });
    setConsoleLogs([
      `=== Iniciando Atualização Oficial de Driver(s) WHQL (${deviceIds ? deviceIds.length : 'Todos pendentes'}) ===`
    ]);
    try {
      const res = await window.mwApi.installDrivers(`drv-upd-${Date.now()}`, deviceIds);
      setLastDriverResult(res);
      await handleScanDrivers();
      if (res.updatedCount > 0) {
        await handleCheckWindowsUpdate();
      }
    } finally {
      setIsExecuting(false);
    }
  }

  async function handleRollbackDriver(device: InstalledDriverItem) {
    if (isExecuting || !device.backup) return;
    setIsExecuting(true);
    setLastDriverResult(null);
    setDriverProgress({
      jobId: 'rollback-init',
      deviceId: device.deviceId,
      deviceName: device.deviceName,
      stage: 'rollback',
      currentDeviceIndex: 1,
      totalDevices: 1,
      percent: 25,
      message: `Revertendo driver de ${device.deviceName} para v${device.backup.driverVersion}...`
    });
    setConsoleLogs([
      `=== Revertendo Driver com 1 Clique: ${device.deviceName} -> Backup v${device.backup.driverVersion} ===`
    ]);
    try {
      const res = await window.mwApi.rollbackDriver(`drv-rb-${Date.now()}`, device.deviceId);
      setLastDriverResult(res);
      await handleScanDrivers();
    } finally {
      setIsExecuting(false);
    }
  }

  async function handleScanUpgradableApps() {
    setScanningUpgrades(true);
    try {
      const apps = await window.mwApi.scanUpgradableApps();
      setUpgradableApps(apps);
      setSelectedUpgradeIds(apps.map((a) => a.id));
    } finally {
      setScanningUpgrades(false);
    }
  }

  async function handleScanInstalledApps() {
    setScanningInstalled(true);
    try {
      const apps = await window.mwApi.scanInstalledApps();
      setInstalledApps(apps);
      setSelectedUninstallIds((prev) => prev.filter((id) => apps.some((a) => a.id === id)));
    } finally {
      setScanningInstalled(false);
    }
  }

  async function handleRunUninstaller() {
    if (isExecuting || selectedUninstallIds.length === 0) return;
    const apps = installedApps.filter((a) => selectedUninstallIds.includes(a.id));
    setIsExecuting(true);
    setConsoleLogs([`=== Desinstalando ${apps.length} aplicativo(s) + Limpeza Profunda (Pastas, Registro & Rastros) ===`]);
    try {
      await window.mwApi.uninstallApps(`uninstall-${Date.now()}`, apps, true);
      await handleScanInstalledApps();
      setSelectedUninstallIds([]);
    } finally {
      setIsExecuting(false);
    }
  }

  useEffect(() => {
    window.mwApi
      .getOptimizationComparison()
      .then((res) => {
        if (res && res.after) {
          setComparison(res);
        }
      })
      .catch(() => undefined);

    window.mwApi
      .getAppSettings()
      .then((settings) => {
        setAppSettings(settings);
        if (settings.autoCheckAppUpdates) {
          window.mwApi
            .checkAppUpdate()
            .then((info) => {
              if (info?.available) {
                setAppUpdate(info);
                setUpdatePopupDismissed(false);
              }
            })
            .catch(() => undefined);
        }
      })
      .catch(() => undefined);

    window.mwApi
      .getOverlayConfig()
      .then((cfg) => setOverlayConfig(cfg))
      .catch(() => undefined);

    const unsubOverlayCfg = window.mwApi.onOverlayConfig((cfg) => setOverlayConfig(cfg));
    const unsubOverlayMetrics = window.mwApi.onOverlayMetrics((m) => setOverlayMetrics(m));
    const unsubAutoStart = window.mwApi.onAutoStartChanged((enabled) =>
      setAppSettings((prev) => ({ ...prev, autoStartEnabled: enabled }))
    );
    const unsubUpdate = window.mwApi.onAppUpdateAvailable((info) => {
      if (info?.available) {
        setAppUpdate(info);
        setUpdatePopupDismissed(false);
      }
    });

    window.mwApi
      .getSensorSnapshot()
      .then((snap) => {
        if (snap) setSensorSnapshot(snap);
      })
      .catch(() => undefined);

    window.mwApi
      .getThrottlingEvents()
      .then((events) => {
        if (Array.isArray(events) && events.length > 0) {
          setThrottlingEvents((prev) => {
            const deduped = new Map<string, ThrottlingEvent>();
            for (const ev of events) {
              deduped.set(`${ev.ts}-${ev.kind}-${ev.deviceName}-${ev.sensorId ?? ''}`, ev);
            }
            for (const ev of prev) {
              deduped.set(`${ev.ts}-${ev.kind}-${ev.deviceName}-${ev.sensorId ?? ''}`, ev);
            }
            const sorted = Array.from(deduped.values()).sort((a, b) => a.ts - b.ts);
            return sorted.length > 1000 ? sorted.slice(sorted.length - 1000) : sorted;
          });
        }
      })
      .catch(() => undefined);

    window.mwApi
      .getStabilityStatus()
      .then((status) => setStabilityStatus(status))
      .catch(() => undefined);

    const unsubSensorTick = window.mwApi.onSensorTick((payload) => {
      setSensorSnapshot(payload.snapshot);
      setSensorStats(payload.stats);

      if (payload.throttlingEvents.length > 0) {
        setThrottlingEvents((prev) => {
          const next = [...prev, ...payload.throttlingEvents];
          return next.length > 1000 ? next.slice(next.length - 1000) : next;
        });
      }

      const historyStore = sensorHistoryRef.current;
      const ts = payload.snapshot.ts;
      for (const reading of payload.snapshot.sensors) {
        if (!Number.isFinite(reading.value)) continue;
        let points = historyStore[reading.id];
        if (!points) {
          points = [];
          historyStore[reading.id] = points;
        }
        points.push({ ts, value: reading.value });
        if (points.length > SENSOR_HISTORY_LIMIT) {
          points.shift();
        }
      }
      setSensorTickVersion((v) => v + 1);
    });

    const unsubStabilityTick = window.mwApi.onStabilityTick((progress) => {
      setStabilityStatus((prev) => ({
        running: progress.running,
        config: prev?.config ?? { mode: progress.mode, durationSec: progress.durationSec },
        progress,
      }));
    });

    return () => {
      unsubOverlayCfg();
      unsubOverlayMetrics();
      unsubAutoStart();
      unsubUpdate();
      unsubSensorTick();
      unsubStabilityTick();
    };
  }, []);

  trayHandlerRef.current = (action) => {
    if (action === 'upgrade-all') {
      setActiveTab('updater');
      handleRunUpgradeAll(false);
    } else if (action === 'run-weekly') {
      setActiveTab('dashboard');
      handleRunOptimization('weekly');
    } else if (action === 'run-deep') {
      setActiveTab('dashboard');
      handleRunOptimization('deep');
    } else if (action === 'check-updates') {
      setActiveTab('updater');
      handleScanUpgradableApps();
      handleCheckWindowsUpdate();
    }
  };

  useEffect(() => {
    refreshSystemInfo();

    // Sequence initial WUA-backed scans cleanly so both Microsoft.Update.Session queries do not contend on wuaueng simultaneously
    let cancelled = false;
    const initTimer = setTimeout(async () => {
      await handleScanDrivers();
      if (!cancelled) {
        await handleCheckWindowsUpdate();
      }
    }, 600);

    const unsub = window.mwApi.onTaskProgress((ev) => {
      setCurrentProgress(ev);
      setConsoleLogs((prev) => [...prev, ev.logLine]);
      if (ev.status === 'completed' || ev.status === 'error') {
        setIsExecuting(false);
        refreshSystemInfo();
        if (ev.status === 'completed' && ev.jobId.startsWith('upg-')) {
          handleScanUpgradableApps();
        }
        if (ev.status === 'completed' && (ev.jobId.startsWith('opt-weekly-') || ev.jobId.startsWith('opt-deep-'))) {
          setConsoleLogs((prev) => [...prev, '  ⚠ O seu PC será reiniciado em 10 segundos...']);
          setRebootCountdown(10);
        }
      }
    });

    const unsubDriver = window.mwApi.onDriverProgress((ev) => {
      setDriverProgress(ev);
    });

    const unsubTray = window.mwApi.onTrayAction((action) => {
      trayHandlerRef.current(action);
    });

    return () => {
      cancelled = true;
      clearTimeout(initTimer);
      unsub();
      unsubDriver();
      unsubTray();
    };
  }, []);

  useEffect(() => {
    if (activeTab !== 'dashboard') return;

    window.mwApi.getLiveMetrics().then(setLiveMetrics).catch(() => undefined);
    const metricsInterval = setInterval(() => {
      window.mwApi.getLiveMetrics().then(setLiveMetrics).catch(() => undefined);
    }, 2500);

    return () => {
      clearInterval(metricsInterval);
    };
  }, [activeTab]);

  useEffect(() => {
    if (rebootCountdown === null) return;
    if (rebootCountdown <= 0) {
      setRebootCountdown(null);
      window.mwApi.rebootPc();
      return;
    }
    const timer = setTimeout(() => {
      setRebootCountdown((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => clearTimeout(timer);
  }, [rebootCountdown]);

  async function handleCheckAppUpdate() {
    if (checkingAppUpdate) return;
    setCheckingAppUpdate(true);
    setAppUpdateStatusText(null);
    try {
      const info = await window.mwApi.checkAppUpdate();
      if (info?.available) {
        setAppUpdate(info);
        setUpdatePopupDismissed(false);
        setAppUpdateStatusText(
          info.downloaded ? `Pronta para instalar: v${info.latestVersion}` : `Nova versão: v${info.latestVersion}`
        );
      } else {
        setAppUpdateStatusText(`Atualizado (v${info?.currentVersion || '2.6.0'})`);
        setTimeout(() => setAppUpdateStatusText(null), 4000);
      }
    } catch {
      setAppUpdateStatusText('Erro ao verificar');
      setTimeout(() => setAppUpdateStatusText(null), 4000);
    } finally {
      setCheckingAppUpdate(false);
    }
  }

  async function handleInstallAppUpdate() {
    const target = appUpdate?.localInstallerPath || appUpdate?.downloadUrl;
    if (!target || installingAppUpdate) return;
    setAppUpdateError(null);
    setInstallingAppUpdate(true);
    const res = await window.mwApi.installAppUpdate(target);
    if (!res.success) {
      setInstallingAppUpdate(false);
      setAppUpdateError(res.error || 'Falha ao instalar atualização.');
    }
  }

  async function handleRunOptimization(mode: 'weekly' | 'deep') {
    if (isExecuting) return;
    const chosen = mode === 'weekly' ? WEEKLY_OPTIMIZATION_TASKS : DEEP_OPTIMIZATION_TASKS;
    if (chosen.length === 0) return;

    recordLastRun(mode);
    setIsExecuting(true);
    setConsoleLogs([
      `=== Iniciando ${mode === 'weekly' ? 'Otimização Semanal' : 'Otimização Profunda (Longo Prazo)'} ===`
    ]);
    await window.mwApi.runOptimizationTasks(
      `opt-${mode}-${Date.now()}`,
      chosen.map((c) => ({ id: c.id, title: c.title, commands: c.commands })),
      false
    );
  }

  async function handleRunUpgradeAll(onlySelected = false) {
    if (isExecuting) return;
    recordLastRun('upgrade');
    setIsExecuting(true);
    setConsoleLogs(['=== Iniciando Atualização Universal de Aplicativos (Winget + Microsoft Store) ===']);
    await window.mwApi.upgradeAllApps(`upg-${Date.now()}`, {
      winget: true,
      msStore: true,
      selectedIds: onlySelected && selectedUpgradeIds.length > 0 ? selectedUpgradeIds : undefined
    });
  }

  async function handleUpgradeOneApp(appId: string) {
    if (isExecuting) return;
    recordLastRun('upgrade');
    setIsExecuting(true);
    setConsoleLogs([`=== Atualizando aplicativo individual: ${appId} ===`]);
    await window.mwApi.upgradeAllApps(`upg-${Date.now()}`, {
      winget: true,
      msStore: false,
      selectedIds: [appId]
    });
  }

  async function handleRunInstaller() {
    if (isExecuting) return;
    const apps = INSTALLABLE_APPS.filter((a) => selectedInstallIds.includes(a.id));
    if (apps.length === 0) return;

    setIsExecuting(true);
    setConsoleLogs([`=== Iniciando Instalação Automatizada de ${apps.length} Programa(s) ===`]);
    await window.mwApi.installSelectedApps(
      `inst-${Date.now()}`,
      apps.map((a) => ({
        id: a.id,
        name: a.name,
        wingetId: a.wingetId,
        fallbackUrl: a.fallbackUrl,
        silent: a.silent
      }))
    );
  }

  const pendingOfficialDriverUpdates =
    driverScan?.installedDrivers.filter((d) => d.status === 'update-available').length || 0;
  const hasWindowsUpdates = (wuStatus?.pendingCount || 0) > 0 || !!wuStatus?.rebootRequired;
  const hasDriverAlerts =
    (driverScan?.problemDevices.length || 0) > 0 ||
    pendingOfficialDriverUpdates > 0 ||
    (wuStatus?.driverUpdatesCount || 0) > 0;

  const navItems: NavItemConfig[] = [
    {
      key: 'dashboard',
      label: 'Início',
      icon: <Monitor className="w-5 h-5" />,
      alertDot: hasWindowsUpdates || hasDriverAlerts,
      dotColor: 'bg-amber-400'
    },
    {
      key: 'updater',
      label: 'Atualizador',
      icon: <RefreshCw className="w-5 h-5" />,
      alertDot: upgradableApps.length > 0,
      dotColor: 'bg-emerald-400'
    },
    {
      key: 'installer',
      label: 'Instalar Apps',
      icon: <Download className="w-5 h-5" />
    },
    {
      key: 'uninstaller',
      label: 'Desinstalador',
      icon: <Trash2 className="w-5 h-5" />
    },
    {
      key: 'drivers',
      label: 'Windows Update & Drivers',
      icon: <Wrench className="w-5 h-5" />,
      alertDot: hasWindowsUpdates || hasDriverAlerts,
      dotColor: 'bg-amber-400'
    },
    {
      key: 'overlay',
      label: 'Sobreposição',
      icon: <Gauge className="w-5 h-5" />,
      alertDot: Boolean(overlayConfig?.enabled),
      dotColor: 'bg-emerald-400'
    },
    {
      key: 'monitoring',
      label: 'Monitoramento',
      icon: <Activity className="w-5 h-5" />
    },
    {
      key: 'stability',
      label: 'Teste de Estabilidade',
      icon: <Flame className="w-5 h-5" />,
      alertDot: Boolean(stabilityStatus?.running),
      dotColor: 'bg-cyan-400'
    }
  ];

  const handleSelectTab = (key: TabKey) => {
    setActiveTab(key);
    if (key === 'updater' && upgradableApps.length === 0 && !scanningUpgrades) {
      handleScanUpgradableApps();
    }
    if (key === 'uninstaller' && installedApps.length === 0 && !scanningInstalled) {
      handleScanInstalledApps();
    }
  };

  return (
    <div className="app-shell">
      <Sidebar
        activeTab={activeTab}
        navItems={navItems}
        sysInfo={sysInfo}
        hasAppUpdate={Boolean(appUpdate?.available)}
        onSelectTab={handleSelectTab}
      />

      <main className="main-viewport">
        <TopBar
          pageTitle={
            activeTab === 'updater'
              ? 'HQ_TECH - Atualizador de Aplicativos'
              : activeTab === 'settings'
              ? 'Configurações'
              : navItems.find((n) => n.key === activeTab)?.label || 'Visão Geral'
          }
          showBrand={activeTab === 'updater'}
          sysInfo={sysInfo}
        />

        <div
          className={`flex-1 px-8 ${
            activeTab === 'dashboard' ||
            activeTab === 'overlay' ||
            activeTab === 'updater' ||
            activeTab === 'uninstaller' ||
            activeTab === 'monitoring' ||
            activeTab === 'stability'
              ? 'overflow-hidden py-4'
              : 'overflow-y-auto py-6'
          }`}
        >
          <div
            className={`content-container ${
              activeTab === 'dashboard' ||
              activeTab === 'overlay' ||
              activeTab === 'updater' ||
              activeTab === 'installer' ||
              activeTab === 'uninstaller' ||
              activeTab === 'monitoring' ||
              activeTab === 'stability'
                ? 'h-full'
                : ''
            }`}
          >
            {activeTab === 'dashboard' && (
              <DashboardView
                sysInfo={sysInfo}
                liveMetrics={liveMetrics}
                wuStatus={wuStatus}
                wuLoading={wuLoading}
                driverScan={driverScan}
                hasWindowsUpdates={hasWindowsUpdates}
                upgradableCount={upgradableApps.length}
                isExecuting={isExecuting}
                lastRuns={lastRuns}
                onRunOptimization={handleRunOptimization}
                onRunUpgradeAll={() => handleRunUpgradeAll(false)}
                onCheckWindowsUpdate={handleCheckWindowsUpdate}
              />
            )}

            {activeTab === 'updater' && (
              <UpdaterView
                upgradableApps={upgradableApps}
                selectedUpgradeIds={selectedUpgradeIds}
                scanningUpgrades={scanningUpgrades}
                isExecuting={isExecuting}
                onScanUpgradableApps={handleScanUpgradableApps}
                onToggleId={(id) => toggleId(id, setSelectedUpgradeIds)}
                onSelectAll={() => setSelectedUpgradeIds(upgradableApps.map((a) => a.id))}
                onClearAll={() => setSelectedUpgradeIds([])}
                onUpgradeSelected={() => handleRunUpgradeAll(true)}
                onUpgradeAll={() => handleRunUpgradeAll(false)}
                onUpgradeOne={handleUpgradeOneApp}
              />
            )}

            {activeTab === 'installer' && (
              <InstallerView
                selectedIds={selectedInstallIds}
                isExecuting={isExecuting}
                onToggleId={(id) => toggleId(id, setSelectedInstallIds)}
                onSelectIds={(ids) => setSelectedInstallIds(ids)}
                onSelectAll={() => setSelectedInstallIds(INSTALLABLE_APPS.map((a) => a.id))}
                onClearAll={() => setSelectedInstallIds([])}
                onInstallSelected={handleRunInstaller}
              />
            )}

            {activeTab === 'uninstaller' && (
              <UninstallerView
                installedApps={installedApps}
                selectedIds={selectedUninstallIds}
                scanning={scanningInstalled}
                isExecuting={isExecuting}
                onScanInstalledApps={handleScanInstalledApps}
                onToggleId={(id) => toggleId(id, setSelectedUninstallIds)}
                onSelectIds={(ids) => setSelectedUninstallIds(ids)}
                onClearAll={() => setSelectedUninstallIds([])}
                onUninstallSelected={handleRunUninstaller}
              />
            )}

            {activeTab === 'drivers' && (
              <DriversView
                driverScan={driverScan}
                driverProgress={driverProgress}
                lastDriverResult={lastDriverResult}
                wuStatus={wuStatus}
                wuLoading={wuLoading}
                isScanning={driverLoading}
                isExecuting={isExecuting}
                isAdmin={Boolean(sysInfo?.isAdmin)}
                onScanDrivers={handleScanDrivers}
                onCheckWindowsUpdate={handleCheckWindowsUpdate}
                onInstallDrivers={handleInstallDrivers}
                onRollbackDriver={handleRollbackDriver}
                onRelaunchAdmin={() => window.mwApi.relaunchAsAdmin()}
                onRebootPc={() => setRebootCountdown(10)}
                onInstallPortalApp={async (portal) => {
                  if (isExecuting || !portal.wingetId) return;
                  setIsExecuting(true);
                  setConsoleLogs([`=== Instalando Assistente Oficial: ${portal.portalName} ===`]);
                  await window.mwApi.installSelectedApps(`drv-app-${Date.now()}`, [
                    {
                      id: portal.id,
                      name: portal.portalName,
                      wingetId: portal.wingetId,
                      fallbackUrl: portal.suiteUrl || portal.url,
                      silent: true
                    }
                  ]);
                }}
              />
            )}

            {activeTab === 'overlay' && overlayConfig && (
              <OverlayView
                config={overlayConfig}
                metrics={overlayMetrics}
                onUpdateConfig={(patch) => {
                  window.mwApi.setOverlayConfig(patch).then(setOverlayConfig).catch(() => undefined);
                }}
                onToggleOverlay={() => {
                  window.mwApi.toggleOverlay().then(setOverlayConfig).catch(() => undefined);
                }}
                onResetStats={() => {
                  window.mwApi.resetOverlayStats().catch(() => undefined);
                }}
              />
            )}

            {activeTab === 'monitoring' && (
              <MonitoringView
                snapshot={sensorSnapshot}
                stats={sensorStats}
                historyMap={sensorHistoryRef.current}
                historyVersion={sensorTickVersion}
                throttlingEvents={throttlingEvents}
                onResetStats={async () => {
                  await window.mwApi.resetSensorStats();
                  setSensorStats({});
                  setThrottlingEvents([]);
                }}
              />
            )}

            {activeTab === 'stability' && (
              <StabilityTestView
                snapshot={sensorSnapshot}
                stats={sensorStats}
                historyMap={sensorHistoryRef.current}
                historyVersion={sensorTickVersion}
                throttlingEvents={throttlingEvents}
                stabilityStatus={stabilityStatus}
                onStartTest={async (config: StabilityTestConfig) => {
                  const next = await window.mwApi.startStabilityTest(config);
                  setStabilityStatus(next);
                }}
                onStopTest={async () => {
                  await window.mwApi.stopStabilityTest();
                  const next = await window.mwApi.getStabilityStatus();
                  setStabilityStatus(next);
                }}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                settings={appSettings}
                sysInfo={sysInfo}
                appUpdate={appUpdate}
                checkingAppUpdate={checkingAppUpdate}
                appUpdateStatusText={appUpdateStatusText}
                installingAppUpdate={installingAppUpdate}
                onUpdateSettings={async (patch) => {
                  const next = await window.mwApi.setAppSettings(patch);
                  setAppSettings(next);
                }}
                onCheckAppUpdate={handleCheckAppUpdate}
                onInstallAppUpdate={handleInstallAppUpdate}
                onRelaunchAdmin={() => window.mwApi.relaunchAsAdmin()}
                onOpenLogsDir={() => window.mwApi.openLogsDir()}
              />
            )}
          </div>
        </div>

        <ConsoleDrawer
          currentProgress={currentProgress}
          consoleLogs={consoleLogs}
          isExecuting={isExecuting}
          rightSummary={
            activeTab === 'updater' && upgradableApps.length > 0
              ? `${selectedUpgradeIds.length} selecionados • Total: ${formatEstimatedSize(
                  upgradableApps
                    .filter((a) => selectedUpgradeIds.includes(a.id))
                    .reduce((acc, a) => acc + classifyUpgradableApp(a).estimatedMB, 0)
                )}`
              : undefined
          }
          onClearLogs={() => setConsoleLogs([])}
        />
      </main>

      {appUpdate && appUpdate.available && !updatePopupDismissed && (
        <div className="modal-backdrop">
          <div className="glass-card modal-panel p-6 w-full space-y-4" style={{ maxWidth: '460px' }}>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-300 shrink-0">
                <Download className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[11px] font-mono font-bold text-cyan-300">
                  {appUpdate.downloaded ? 'ATUALIZAÇÃO PRONTA PARA INSTALAR' : 'NOVA VERSÃO DISPONÍVEL'}
                </span>
                <h3 className="text-lg font-bold text-cyan-300 font-display">
                  {appUpdate.releaseName || `HQ Tech Control Center v${appUpdate.latestVersion}`}
                </h3>
              </div>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              {appUpdate.downloaded
                ? 'A nova versão já foi baixada automaticamente. Reinicie o aplicativo para concluir a atualização.'
                : 'Uma nova versão está disponível. Clique abaixo para baixar e atualizar o aplicativo.'}
            </p>

            <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 text-xs font-mono text-slate-300 flex items-center justify-between">
              <span>Versão atual: v{appUpdate.currentVersion}</span>
              <span className="text-cyan-300 font-bold">Nova: v{appUpdate.latestVersion}</span>
            </div>

            {appUpdateError && (
              <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200">
                {appUpdateError}
              </div>
            )}

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={installingAppUpdate}
                onClick={() => setUpdatePopupDismissed(true)}
                className="flex-1 py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
              >
                Depois
              </button>
              <button
                type="button"
                disabled={installingAppUpdate || (!appUpdate.localInstallerPath && !appUpdate.downloadUrl)}
                onClick={handleInstallAppUpdate}
                className="flex-1 py-2.5 px-4 rounded-xl btn-cyan-gradient text-xs font-bold flex items-center justify-center gap-2 shadow-lg"
              >
                <RotateCcw className={`w-3.5 h-3.5 ${installingAppUpdate ? 'animate-spin' : ''}`} />
                {installingAppUpdate
                  ? 'Reiniciando...'
                  : appUpdate.downloaded
                  ? 'Reiniciar e Atualizar'
                  : 'Atualizar Agora'}
              </button>
            </div>
          </div>
        </div>
      )}

      {comparison && comparison.after && (
        <div className="modal-backdrop">
          <div className="glass-card modal-panel p-6 w-full space-y-5" style={{ maxWidth: '580px' }}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-[11px] font-mono font-bold">
                  {comparison.mode === 'deep' ? 'OTIMIZAÇÃO PROFUNDA' : 'MANUTENÇÃO SEMANAL'}
                </span>
                <h3 className="text-xl font-bold text-cyan-300 font-display mt-2">
                  Comparativo Pós-Reinicialização
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Estado do sistema capturado antes da otimização e após reiniciar o PC.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {(() => {
                const b = comparison.before;
                const a = comparison.after!;
                const ramDiff = Math.round((a.freeRamGB - b.freeRamGB) * 100) / 100;
                const ramPctDiff = Math.round((a.usedRamPercent - b.usedRamPercent) * 10) / 10;
                const diskDiff = Math.round((a.diskFreeGB - b.diskFreeGB) * 10) / 10;
                const procDiff = a.processCount - b.processCount;
                const svcDiff = a.runningServicesCount - b.runningServicesCount;

                const rows = [
                  {
                    label: 'RAM Livre',
                    before: `${b.freeRamGB} GB (${b.usedRamPercent}% uso)`,
                    after: `${a.freeRamGB} GB (${a.usedRamPercent}% uso)`,
                    delta: `${ramDiff >= 0 ? '+' : ''}${ramDiff} GB (${ramPctDiff > 0 ? '+' : ''}${ramPctDiff}%)`,
                    improved: ramDiff > 0 || ramPctDiff < 0
                  },
                  {
                    label: 'Disco Livre (C:)',
                    before: `${b.diskFreeGB} GB`,
                    after: `${a.diskFreeGB} GB`,
                    delta: `${diskDiff >= 0 ? '+' : ''}${diskDiff} GB`,
                    improved: diskDiff > 0
                  },
                  {
                    label: 'Processos Ativos',
                    before: `${b.processCount}`,
                    after: `${a.processCount}`,
                    delta: `${procDiff > 0 ? '+' : ''}${procDiff}`,
                    improved: procDiff < 0
                  },
                  {
                    label: 'Serviços em Execução',
                    before: `${b.runningServicesCount}`,
                    after: `${a.runningServicesCount}`,
                    delta: `${svcDiff > 0 ? '+' : ''}${svcDiff}`,
                    improved: svcDiff < 0
                  }
                ];

                return rows.map((row) => (
                  <div
                    key={row.label}
                    className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-300">{row.label}</span>
                      <span
                        className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded-full ${
                          row.improved
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                            : 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                        }`}
                      >
                        {row.delta}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 flex items-center justify-between gap-2">
                      <span>Antes: {row.before}</span>
                      <span className="text-white font-semibold">Depois: {row.after}</span>
                    </div>
                  </div>
                ));
              })()}
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => {
                  setComparison(null);
                  window.mwApi.dismissOptimizationComparison();
                }}
                className="py-2.5 px-5 rounded-xl btn-cyan-gradient text-xs font-bold shadow-lg"
              >
                Concluir & Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {rebootCountdown !== null && (
        <div className="modal-backdrop">
          <div className="glass-card modal-panel p-6 max-w-2xl w-full space-y-4" style={{ maxWidth: '440px' }}>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-300 shrink-0">
                <RotateCcw className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-cyan-300 font-display">O seu PC será reiniciado</h3>
                <p className="text-xs text-slate-400">
                  Reinicialização necessária para concluir a otimização.
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 text-xs text-slate-300 flex items-center justify-between">
              <span>Reiniciando automaticamente em:</span>
              <span className="font-mono font-bold text-base text-cyan-300 tabular-nums">{rebootCountdown}s</span>
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setRebootCountdown(null)}
                className="flex-1 py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  setRebootCountdown(null);
                  window.mwApi.rebootPc();
                }}
                className="flex-1 py-2.5 px-4 rounded-xl btn-cyan-gradient text-xs font-bold flex items-center justify-center gap-2 shadow-lg"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reiniciar Agora
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
