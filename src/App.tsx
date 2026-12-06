import React, { useEffect, useState } from 'react';
import { CalendarClock, Download, Monitor, RefreshCw, Sliders, Wrench } from 'lucide-react';
import {
  DriverScanResult,
  LiveMetrics,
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
import { OptimizationView } from './components/OptimizationView';
import { UpdaterView } from './components/UpdaterView';
import { InstallerView } from './components/InstallerView';
import { DriversView } from './components/DriversView';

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

  const [selectedWeeklyIds, setSelectedWeeklyIds] = useState<string[]>(
    WEEKLY_OPTIMIZATION_TASKS.filter((t) => t.recommended).map((t) => t.id)
  );
  const [selectedDeepIds, setSelectedDeepIds] = useState<string[]>(
    DEEP_OPTIMIZATION_TASKS.filter((t) => t.recommended).map((t) => t.id)
  );
  const [simulateMode, setSimulateMode] = useState(false);

  const [selectedInstallIds, setSelectedInstallIds] = useState<string[]>([
    'chrome',
    'vscode',
    'winrar',
    'vlc',
    'cpuz',
    'gpuz',
    'hwmonitor',
    'crystaldiskinfo'
  ]);

  const [upgradableApps, setUpgradableApps] = useState<UpgradableApp[]>([]);
  const [selectedUpgradeIds, setSelectedUpgradeIds] = useState<string[]>([]);
  const [scanningUpgrades, setScanningUpgrades] = useState(false);
  const [includeMsStoreTrigger, setIncludeMsStoreTrigger] = useState(true);

  const [isExecuting, setIsExecuting] = useState(false);
  const [currentProgress, setCurrentProgress] = useState<TaskProgressEvent | null>(null);
  const [consoleLogs, setConsoleLogs] = useState<string[]>([]);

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

  useEffect(() => {
    refreshSystemInfo();
    window.mwApi.getLiveMetrics().then(setLiveMetrics).catch(() => undefined);
    handleCheckWindowsUpdate();
    handleScanDrivers();

    const metricsInterval = setInterval(() => {
      if (activeTab === 'dashboard') {
        window.mwApi.getLiveMetrics().then(setLiveMetrics).catch(() => undefined);
      }
    }, 2500);

    const unsub = window.mwApi.onTaskProgress((ev) => {
      setCurrentProgress(ev);
      setConsoleLogs((prev) => [...prev, ev.logLine]);
      if (ev.status === 'completed' || ev.status === 'error') {
        setIsExecuting(false);
        refreshSystemInfo();
      }
    });
    return () => {
      clearInterval(metricsInterval);
      unsub();
    };
  }, [activeTab]);

  async function handleRunOptimization(mode: 'weekly' | 'deep') {
    if (isExecuting) return;
    const sourceList = mode === 'weekly' ? WEEKLY_OPTIMIZATION_TASKS : DEEP_OPTIMIZATION_TASKS;
    const selectedIds = mode === 'weekly' ? selectedWeeklyIds : selectedDeepIds;
    const chosen = sourceList.filter((t) => selectedIds.includes(t.id));
    if (chosen.length === 0) return;

    setIsExecuting(true);
    setConsoleLogs([
      `=== Iniciando ${mode === 'weekly' ? 'Otimização Semanal' : 'Otimização Profunda (Longo Prazo)'} (${
        simulateMode ? 'MODO SIMULAÇÃO' : 'EXECUÇÃO REAL'
      }) ===`
    ]);
    await window.mwApi.runOptimizationTasks(
      `opt-${mode}-${Date.now()}`,
      chosen.map((c) => ({ id: c.id, title: c.title, commands: c.commands })),
      simulateMode
    );
  }

  async function handleRunUpgradeAll(onlySelected = false) {
    if (isExecuting) return;
    setIsExecuting(true);
    setConsoleLogs(['=== Iniciando Atualização Universal de Aplicativos (Winget + Microsoft Store) ===']);
    await window.mwApi.upgradeAllApps(`upg-${Date.now()}`, {
      winget: true,
      msStore: includeMsStoreTrigger,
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
      label: 'Visão Geral & Dashboard',
      icon: <Monitor className="w-5 h-5" />,
      alertDot: hasWindowsUpdates || hasDriverAlerts
    },
    {
      key: 'weekly',
      label: 'Otimização Semanal',
      icon: <CalendarClock className="w-5 h-5" />,
      badge: `${selectedWeeklyIds.length}/${WEEKLY_OPTIMIZATION_TASKS.length}`
    },
    {
      key: 'deep',
      label: 'Otimização Longo Prazo',
      icon: <Sliders className="w-5 h-5" />,
      badge: `${selectedDeepIds.length}/${DEEP_OPTIMIZATION_TASKS.length}`
    },
    {
      key: 'updater',
      label: 'Atualizar Todos os Apps',
      icon: <RefreshCw className="w-5 h-5" />,
      badge: upgradableApps.length > 0 ? upgradableApps.length : undefined,
      badgeColor: 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
    },
    {
      key: 'installer',
      label: 'Instalador de Programas',
      icon: <Download className="w-5 h-5" />,
      badge: selectedInstallIds.length
    },
    {
      key: 'drivers',
      label: 'Windows Update & Drivers',
      icon: <Wrench className="w-5 h-5" />,
      badge: hasWindowsUpdates || hasDriverAlerts ? 'Alerta' : undefined,
      badgeColor: 'bg-amber-500/20 text-amber-300 border border-amber-500/40',
      alertDot: hasWindowsUpdates || hasDriverAlerts
    }
  ];

  const handleSelectTab = (key: TabKey) => {
    setActiveTab(key);
    if (key === 'updater' && upgradableApps.length === 0 && !scanningUpgrades) {
      handleScanUpgradableApps();
    }
  };

  return (
    <div className="app-shell">
      <Sidebar
        activeTab={activeTab}
        navItems={navItems}
        sysInfo={sysInfo}
        simulateMode={simulateMode}
        onSelectTab={handleSelectTab}
        onToggleSimulate={() => setSimulateMode((v) => !v)}
        onRelaunchAdmin={() => window.mwApi.relaunchAsAdmin()}
      />

      <main className="main-viewport">
        <TopBar
          pageTitle={navItems.find((n) => n.key === activeTab)?.label || 'Visão Geral'}
          sysInfo={sysInfo}
          wuStatus={wuStatus}
          wuLoading={wuLoading}
          driverLoading={driverLoading}
          hasWindowsUpdates={hasWindowsUpdates}
          hasDriverAlerts={hasDriverAlerts}
          onOpenDriversTab={() => setActiveTab('drivers')}
          onRefreshAll={() => {
            handleCheckWindowsUpdate();
            handleScanDrivers();
            refreshSystemInfo();
          }}
        />

        <div className="flex-1 overflow-y-auto px-8 py-6">
          <div className="content-container">
            {activeTab === 'dashboard' && (
              <DashboardView
                sysInfo={sysInfo}
                liveMetrics={liveMetrics}
                wuStatus={wuStatus}
                wuLoading={wuLoading}
                driverScan={driverScan}
                hasWindowsUpdates={hasWindowsUpdates}
                selectedWeeklyCount={selectedWeeklyIds.length}
                selectedDeepCount={selectedDeepIds.length}
                isExecuting={isExecuting}
                onNavigate={handleSelectTab}
                onRunOptimization={handleRunOptimization}
                onRunUpgradeAll={() => handleRunUpgradeAll(false)}
              />
            )}

            {(activeTab === 'weekly' || activeTab === 'deep') && (
              <OptimizationView
                key={activeTab}
                mode={activeTab}
                tasks={activeTab === 'weekly' ? WEEKLY_OPTIMIZATION_TASKS : DEEP_OPTIMIZATION_TASKS}
                selectedIds={activeTab === 'weekly' ? selectedWeeklyIds : selectedDeepIds}
                isExecuting={isExecuting}
                simulateMode={simulateMode}
                onToggle={(id) =>
                  toggleId(id, activeTab === 'weekly' ? setSelectedWeeklyIds : setSelectedDeepIds)
                }
                onSelectAll={() =>
                  activeTab === 'weekly'
                    ? setSelectedWeeklyIds(WEEKLY_OPTIMIZATION_TASKS.map((t) => t.id))
                    : setSelectedDeepIds(DEEP_OPTIMIZATION_TASKS.map((t) => t.id))
                }
                onSelectRecommended={() =>
                  activeTab === 'weekly'
                    ? setSelectedWeeklyIds(WEEKLY_OPTIMIZATION_TASKS.filter((t) => t.recommended).map((t) => t.id))
                    : setSelectedDeepIds(DEEP_OPTIMIZATION_TASKS.filter((t) => t.recommended).map((t) => t.id))
                }
                onClearAll={() => (activeTab === 'weekly' ? setSelectedWeeklyIds([]) : setSelectedDeepIds([]))}
                onExecute={() => handleRunOptimization(activeTab)}
              />
            )}

            {activeTab === 'updater' && (
              <UpdaterView
                upgradableApps={upgradableApps}
                selectedUpgradeIds={selectedUpgradeIds}
                scanningUpgrades={scanningUpgrades}
                isExecuting={isExecuting}
                includeMsStoreTrigger={includeMsStoreTrigger}
                onToggleMsStore={setIncludeMsStoreTrigger}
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

            {activeTab === 'drivers' && <DriversView driverScan={driverScan} />}
          </div>
        </div>

        <ConsoleDrawer
          currentProgress={currentProgress}
          consoleLogs={consoleLogs}
          isExecuting={isExecuting}
          onClearLogs={() => setConsoleLogs([])}
        />
      </main>
    </div>
  );
}
