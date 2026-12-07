import React from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Cpu,
  ExternalLink,
  HardDrive,
  MemoryStick,
  Play,
  RefreshCw,
  Sliders,
  Sparkles,
  Wrench
} from 'lucide-react';
import { DriverScanResult, LiveMetrics, SystemInfo, WindowsUpdateStatus } from '../types/ipc';
import { INSTALLABLE_APPS } from '../data/catalog';
import { TabKey } from './Sidebar';

interface DashboardViewProps {
  sysInfo: SystemInfo | null;
  liveMetrics: LiveMetrics | null;
  wuStatus: WindowsUpdateStatus | null;
  wuLoading: boolean;
  driverScan: DriverScanResult | null;
  driverLoading: boolean;
  hasWindowsUpdates: boolean;
  isExecuting: boolean;
  onNavigate: (tab: TabKey) => void;
  onRunOptimization: (mode: 'weekly' | 'deep') => void;
  onRunUpgradeAll: () => void;
  onCheckWindowsUpdate: () => void;
  onScanDrivers: () => void;
}

export function DashboardView({
  sysInfo,
  liveMetrics,
  wuStatus,
  wuLoading,
  driverScan,
  driverLoading,
  hasWindowsUpdates,
  isExecuting,
  onNavigate,
  onRunOptimization,
  onRunUpgradeAll,
  onCheckWindowsUpdate,
  onScanDrivers
}: DashboardViewProps) {
  const cpuPercent = liveMetrics?.cpuUsagePercent ?? 0;
  const gpuPercent = liveMetrics?.gpuUsagePercent ?? 0;
  const ramPercent = liveMetrics?.usedRamPercent ?? sysInfo?.usedRamPercent ?? 0;
  const freeRamGB = liveMetrics?.freeRamGB ?? sysInfo?.freeRamGB ?? 0;
  const totalRamGB = liveMetrics?.totalRamGB ?? sysInfo?.totalRamGB ?? 0;

  const diskUsedPercent =
    sysInfo && sysInfo.diskTotalGB > 0
      ? Math.round(((sysInfo.diskTotalGB - sysInfo.diskFreeGB) / sysInfo.diskTotalGB) * 100)
      : 0;

  return (
    <div className="h-full flex flex-col gap-4 tab-page">
      {/* Compact Hero Bar */}
      <div className="hero-banner px-6 py-4 flex items-center justify-between gap-4 shrink-0">
        <h2 className="text-2xl font-extrabold text-cyan-300 tracking-tight font-display">Control Center</h2>
      </div>

      {/* 4 Live Hardware Sensor Cards (CPU, GPU, RAM, SSD) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 shrink-0">
        {/* CPU Live Sensor */}
        <div className="glass-card glass-card-interactive p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-cyan-300">
              CPU ({sysInfo?.cpuVendor || 'CPU'})
            </span>
            <div className="w-8 h-8 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
              <Cpu className="w-4 h-4" />
            </div>
          </div>
          <div>
            <div className="font-extrabold text-xl text-white tabular-nums">{cpuPercent}%</div>
            <div className="text-xs text-slate-400 truncate mt-0.5" title={sysInfo?.cpuName}>
              {sysInfo?.cpuName || 'Processador'}
            </div>
            <div className="w-full h-2 rounded-full bg-slate-800 mt-2.5 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-cyan-500 to-blue-500 transition-all"
                style={{ width: `${cpuPercent}%` }}
              />
            </div>
          </div>
        </div>

        {/* GPU Live Sensor */}
        <div className="glass-card glass-card-interactive p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-cyan-300">
              GPU ({sysInfo?.gpuList[0]?.vendor || 'GPU'})
            </span>
            <div className="w-8 h-8 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
              <Sparkles className="w-4 h-4" />
            </div>
          </div>
          <div>
            <div className="font-extrabold text-xl text-white tabular-nums">{gpuPercent}%</div>
            <div
              className="text-xs text-slate-400 truncate mt-0.5"
              title={sysInfo?.gpuList[0]?.name}
            >
              {sysInfo?.gpuList[0]?.name || 'GPU Integrada'}
            </div>
            <div className="w-full h-2 rounded-full bg-slate-800 mt-2.5 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-cyan-500 to-blue-500 transition-all"
                style={{ width: `${gpuPercent}%` }}
              />
            </div>
          </div>
        </div>

        {/* RAM Live Sensor */}
        <div className="glass-card glass-card-interactive p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-cyan-300">Memória RAM</span>
            <div className="w-8 h-8 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
              <MemoryStick className="w-4 h-4" />
            </div>
          </div>
          <div>
            <div className="font-extrabold text-xl text-white tabular-nums">{ramPercent}%</div>
            <div className="text-xs text-slate-400 mt-0.5">
              {freeRamGB} / {totalRamGB} GB livres
            </div>
            <div className="w-full h-2 rounded-full bg-slate-800 mt-2.5 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-cyan-500 to-blue-500 transition-all"
                style={{ width: `${ramPercent}%` }}
              />
            </div>
          </div>
        </div>

        {/* SSD Storage Card */}
        <div className="glass-card glass-card-interactive p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-cyan-300">Disco (C:)</span>
            <div className="w-8 h-8 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
              <HardDrive className="w-4 h-4" />
            </div>
          </div>
          <div>
            <div className="font-extrabold text-xl text-white tabular-nums">{sysInfo?.diskFreeGB} GB</div>
            <div className="text-xs text-slate-400 mt-0.5">
              livres de {sysInfo?.diskTotalGB} GB ({diskUsedPercent}%)
            </div>
            <div className="w-full h-2 rounded-full bg-slate-800 mt-2.5 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-cyan-500 to-blue-500 transition-all"
                style={{ width: `${diskUsedPercent}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* 3 Core Action Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 shrink-0">
        <div className="glass-card glass-card-interactive p-5 border-cyan-500/30 hover:border-cyan-500/50 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shrink-0">
                <CalendarClock className="w-4 h-4" />
              </div>
              <h3 className="text-base font-bold text-cyan-300 tracking-tight">Manutenção Semanal</h3>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Limpeza de Temp, Prefetch, Windows Update, Store, DNS, TRIM SSD e RAM.
            </p>
          </div>

          <div className="mt-4 flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onRunOptimization('weekly')}
              disabled={isExecuting}
              className="flex-1 py-2.5 px-4 rounded-xl btn-cyan-gradient font-bold text-xs flex items-center justify-center gap-2 shadow-lg"
            >
              <Play className="w-3.5 h-3.5 fill-current" /> Executar
            </button>
          </div>
        </div>

        <div className="glass-card glass-card-interactive p-5 border-cyan-500/30 hover:border-cyan-500/50 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shrink-0">
                <Sliders className="w-4 h-4" />
              </div>
              <h3 className="text-base font-bold text-cyan-300 tracking-tight">Otimização Profunda</h3>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              24 Políticas GPEdit, IA/Edge em 2º plano, Bloatware, HAGS e Xbox/TCUI protegidos.
            </p>
          </div>

          <div className="mt-4 flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onRunOptimization('deep')}
              disabled={isExecuting}
              className="flex-1 py-2.5 px-4 rounded-xl btn-cyan-gradient font-bold text-xs flex items-center justify-center gap-2 shadow-lg"
            >
              <Play className="w-3.5 h-3.5 fill-current" /> Executar
            </button>
          </div>
        </div>

        <div className="glass-card glass-card-interactive p-5 border-cyan-500/30 hover:border-cyan-500/50 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shrink-0">
                <RefreshCw className="w-4 h-4" />
              </div>
              <h3 className="text-base font-bold text-cyan-300 tracking-tight">Atualizador & Instalador</h3>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Atualiza via Winget + Microsoft Store ou instala sua suíte de {INSTALLABLE_APPS.length} programas.
            </p>
          </div>

          <div className="mt-4 flex items-center gap-2.5">
            <button
              type="button"
              onClick={onRunUpgradeAll}
              disabled={isExecuting}
              className="flex-1 py-2.5 px-4 rounded-xl btn-cyan-gradient font-bold text-xs flex items-center justify-center gap-2 shadow-lg"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Atualizar Tudo
            </button>
            <button
              type="button"
              onClick={() => onNavigate('installer')}
              className="py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
            >
              Instalar
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Row: Windows Update + Machine Drivers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 flex-1 min-h-0">
        <div className="glass-card p-5 flex flex-col gap-3 min-h-0">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  hasWindowsUpdates
                    ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                    : 'bg-cyan-500/15 text-cyan-400 border border-cyan-500/30'
                }`}
              >
                {hasWindowsUpdates ? <AlertTriangle className="w-5 h-5" /> : <CheckCircle2 className="w-5 h-5" />}
              </div>
              <div>
                <h4 className="font-bold text-sm text-cyan-300">Windows Update</h4>
                <p className="text-xs text-slate-400">
                  {hasWindowsUpdates ? `${wuStatus?.pendingCount} atualização(ões) pendente(s)` : 'Sistema atualizado'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onCheckWindowsUpdate}
                disabled={wuLoading}
                className="p-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/30 border border-cyan-500/30 text-cyan-300 flex items-center justify-center"
                title="Procurar Atualizações do Windows Update"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${wuLoading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => window.mwApi.openSystemUri('ms-settings:windowsupdate')}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700/60 flex items-center justify-center shrink-0"
                title="Abrir Windows Update"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {wuLoading ? (
            <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800/80 text-xs text-slate-400 flex items-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin text-cyan-400" />
              <span>Verificando Windows Update...</span>
            </div>
          ) : wuStatus && wuStatus.updates.length > 0 ? (
            <div className="space-y-2 flex-1 min-h-0 overflow-y-auto pr-1">
              {wuStatus.updates.map((u, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-xl bg-slate-950/80 border border-slate-800/80 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="truncate">
                    <span className="font-semibold text-slate-200">{u.title}</span>
                    {u.kb && <span className="ml-2 text-cyan-400 font-mono">({u.kb})</span>}
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                      u.isDriver
                        ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                        : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                    }`}
                  >
                    {u.isDriver ? 'Driver' : 'Update'}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800/80 text-xs text-slate-300 flex items-center justify-between">
              <span className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0" />
                Nenhuma atualização pendente.
              </span>
              <button
                type="button"
                onClick={() => window.mwApi.openSystemUri('ms-settings:windowsupdate-action')}
                className="text-cyan-400 hover:underline font-semibold"
              >
                Buscar agora
              </button>
            </div>
          )}
        </div>

        <div className="glass-card p-5 flex flex-col gap-3 min-h-0">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shrink-0">
                <Wrench className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-bold text-sm text-cyan-300">
                  Drivers ({sysInfo?.cpuVendor} / {sysInfo?.gpuList[0]?.vendor || 'OEM'})
                </h4>
                <p className="text-xs text-slate-400">
                  {driverScan?.installedDrivers.length || 0} driver(s) de hardware detectados
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onScanDrivers}
                disabled={driverLoading}
                className="p-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/30 border border-cyan-500/30 text-cyan-300 flex items-center justify-center"
                title="Procurar Drivers Agora"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${driverLoading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('drivers')}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700/60 flex items-center justify-center shrink-0"
                title="Abrir página de Drivers"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="space-y-2 flex-1 min-h-0 overflow-y-auto pr-1">
            {driverScan?.vendorPortals.map((vp) => (
              <div
                key={vp.id}
                className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800/80 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">
                    {vp.component}: <span className="text-cyan-300">{vp.vendorName}</span>
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">{vp.detectedHardware}</div>
                </div>
                <button
                  type="button"
                  onClick={() => window.mwApi.openSystemUri(vp.url)}
                  className="px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/30 border border-cyan-500/30 text-cyan-300 text-xs font-semibold flex items-center gap-1.5 shrink-0"
                >
                  Portal <ExternalLink className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
