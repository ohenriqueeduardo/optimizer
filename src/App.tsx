import React, { useEffect, useRef, useState } from 'react';
import { Download, Flame, Gauge, Monitor, RefreshCw, RotateCcw, Trash2, Wrench } from 'lucide-react';
import {
  AppSettings,
  AppUpdateInfo,
  DriverScanResult,
  InstalledAppItem,
  LiveMetrics,
  OptimizationComparisonState,
  OverlayConfig,
  OverlayMetrics,
  SystemInfo,
  TaskProgressEvent,
  UpgradableApp,
  WindowsUpdateStatus
} from './types/ipc';
import { DEEP_OPTIMIZATION_TASKS, INSTALLABLE_APPS, WEEKLY_OPTIMIZATION_TASKS } from './data/catalog';
import { NavItemConfig, Sidebar, TabKey } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { ConsoleDrawer } from './components/ConsoleDrawer';
import { DashboardView } from './components/DashboardView';
import { UpdaterView } from './components/UpdaterView';
import { InstallerView } from './components/InstallerView';
import { DriversView } from './components/DriversView';
import { OverlayView } from './components/OverlayView';
import { StressTestView } from './components/StressTestView';
import { UninstallerView } from './components/UninstallerView';
import { SettingsView } from './components/SettingsView';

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

  const [selectedInstallIds, setSelectedInstallIds] = useState<string[]>([]);

  const [upgradableApps, setUpgradableApps] = useState<UpgradableApp[]>([]);
  const [selectedUpgradeIds, setSelectedUpgradeIds] = useState<string[]>([]);
  const [scanningUpgrades, setScanningUpgrades] = useState(false);

  const [installedApps, setInstalledApps] = useState<InstalledAppItem[]>([]);
  const [selectedUninstallIds, setSelectedUninstallIds] = useState<string[]>([]);
  const [scanningInstalled, setScanningInstalled] = useState(false);

  const [isExecuting, setIsExecuting] = useState(false);
  const [currentProgress, setCurrentProgress] = useState<TaskProgressEvent | null>(null);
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
  const trayHandlerRef = useRef<(action: 'upgrade-all' | 'run-weekly' | 'run-deep' | 'check-updates') => void>(() => {});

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

  async function handleRunUninstaller(cleanLeftovers: boolean) {
    if (isExecuting || selectedUninstallIds.length === 0) return;
    const apps = installedApps.filter((a) => selectedUninstallIds.includes(a.id));
    setIsExecuting(true);
    setConsoleLogs([`=== Desinstalando ${apps.length} aplicativo(s)${cleanLeftovers ? ' + Limpeza de Resquícios' : ''} ===`]);
    try {
      await window.mwApi.uninstallApps(`uninstall-${Date.now()}`, apps, cleanLeftovers);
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

    return () => {
      unsubOverlayCfg();
      unsubOverlayMetrics();
      unsubAutoStart();
      unsubUpdate();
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

    // Stagger heavy initial PowerShell scans so the UI opens smoothly without stuttering
    const driversTimer = setTimeout(() => {
      handleScanDrivers();
    }, 600);
    const wuTimer = setTimeout(() => {
      handleCheckWindowsUpdate();
    }, 1500);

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

    const unsubTray = window.mwApi.onTrayAction((action) => {
      trayHandlerRef.current(action);
    });

    return () => {
      clearTimeout(driversTimer);
      clearTimeout(wuTimer);
      unsub();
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
    setIsExecuting(true);
    setConsoleLogs(['=== Iniciando Atualização Universal de Aplicativos (Winget + Microsoft Store) ===']);
    await window.mwApi.upgradeAllApps(`upg-${Date.now()}`, {
      winget: true,
      msStore: true,
      selectedIds: onlySelected && selectedUpgradeIds.length > 0 ? selectedUpgradeIds : undefined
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

  const hasWindowsUpdates = (wuStatus?.pendingCount || 0) > 0 || !!wuStatus?.rebootRequired;
  const hasDriverAlerts =
    (driverScan?.problemDevices.length || 0) > 0 || (wuStatus?.driverUpdatesCount || 0) > 0;

  const navItems: NavItemConfig[] = [
    {
      key: 'dashboard',
      label: 'Home Page',
      icon: <Monitor className="w-5 h-5" />,
      alertDot: hasWindowsUpdates || hasDriverAlerts
    },
    {
      key: 'updater',
      label: 'Atualizador de Apps',
      icon: <RefreshCw className="w-5 h-5" />,
      badge: upgradableApps.length > 0 ? upgradableApps.length : undefined,
      badgeColor: 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
    },
    {
      key: 'installer',
      label: 'Instalador de Programas',
      icon: <Download className="w-5 h-5" />
    },
    {
      key: 'uninstaller',
      label: 'Desinstalador de Apps',
      icon: <Trash2 className="w-5 h-5" />
    },
    {
      key: 'drivers',
      label: 'Windows Update & Drivers',
      icon: <Wrench className="w-5 h-5" />,
      badge: hasWindowsUpdates || hasDriverAlerts ? 'Alerta' : undefined,
      badgeColor: 'bg-amber-500/20 text-amber-300 border border-amber-500/40',
      alertDot: hasWindowsUpdates || hasDriverAlerts
    },
    {
      key: 'overlay',
      label: 'Overlay',
      icon: <Gauge className="w-5 h-5" />,
      badge: overlayConfig?.enabled ? 'ON' : undefined,
      badgeColor: 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
    },
    {
      key: 'stress',
      label: 'Stress Test',
      icon: <Flame className="w-5 h-5" />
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
            activeTab === 'settings'
              ? 'Configurações'
              : navItems.find((n) => n.key === activeTab)?.label || 'Visão Geral'
          }
          sysInfo={sysInfo}
        />

        <div
          className={`flex-1 px-8 ${
            activeTab === 'dashboard' ||
            activeTab === 'overlay' ||
            activeTab === 'updater' ||
            activeTab === 'uninstaller' ||
            activeTab === 'stress'
              ? 'overflow-hidden py-4'
              : 'overflow-y-auto py-6'
          }`}
        >
          <div
            className={`content-container ${
              activeTab === 'dashboard' ||
              activeTab === 'overlay' ||
              activeTab === 'updater' ||
              activeTab === 'uninstaller' ||
              activeTab === 'stress'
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
                driverLoading={driverLoading}
                hasWindowsUpdates={hasWindowsUpdates}
                isExecuting={isExecuting}
                onNavigate={handleSelectTab}
                onRunOptimization={handleRunOptimization}
                onRunUpgradeAll={() => handleRunUpgradeAll(false)}
                onCheckWindowsUpdate={handleCheckWindowsUpdate}
                onScanDrivers={handleScanDrivers}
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
              />
            )}

            {activeTab === 'installer' && (
              <InstallerView
                selectedIds={selectedInstallIds}
                isExecuting={isExecuting}
                onToggleId={(id) => toggleId(id, setSelectedInstallIds)}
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
                wuStatus={wuStatus}
                wuLoading={wuLoading}
                isScanning={driverLoading}
                isExecuting={isExecuting}
                onScanDrivers={handleScanDrivers}
                onCheckWindowsUpdate={handleCheckWindowsUpdate}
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

            {activeTab === 'stress' && <StressTestView />}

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
          onClearLogs={() => setConsoleLogs([])}
        />
      </main>

      {appUpdate && appUpdate.available && !updatePopupDismissed && (
        <div
          className="fixed inset-0 flex items-center justify-center p-4"
          style={{
            position: 'fixed',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            backgroundColor: 'rgba(11, 13, 16, 0.86)',
            backdropFilter: 'blur(8px)',
            zIndex: 1000
          }}
        >
          <div className="glass-card p-6 w-full space-y-4" style={{ maxWidth: '460px' }}>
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
        <div
          className="fixed inset-0 flex items-center justify-center p-4"
          style={{
            position: 'fixed',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            backgroundColor: 'rgba(11, 13, 16, 0.86)',
            backdropFilter: 'blur(8px)',
            zIndex: 1000
          }}
        >
          <div className="glass-card p-6 w-full space-y-5" style={{ maxWidth: '580px' }}>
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
        <div
          className="fixed inset-0 flex items-center justify-center p-4"
          style={{
            position: 'fixed',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            backgroundColor: 'rgba(11, 13, 16, 0.86)',
            backdropFilter: 'blur(8px)',
            zIndex: 1000
          }}
        >
          <div className="glass-card p-6 max-w-2xl w-full space-y-4" style={{ maxWidth: '440px' }}>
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
