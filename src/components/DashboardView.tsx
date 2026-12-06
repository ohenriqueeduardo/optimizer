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
import { DEEP_OPTIMIZATION_TASKS, INSTALLABLE_APPS, WEEKLY_OPTIMIZATION_TASKS } from '../data/catalog';
import { TabKey } from './Sidebar';

interface DashboardViewProps {
  sysInfo: SystemInfo | null;
  liveMetrics: LiveMetrics | null;
  wuStatus: WindowsUpdateStatus | null;
  wuLoading: boolean;
  driverScan: DriverScanResult | null;
  hasWindowsUpdates: boolean;
  selectedWeeklyCount: number;
  selectedDeepCount: number;
  isExecuting: boolean;
  onNavigate: (tab: TabKey) => void;
  onRunOptimization: (mode: 'weekly' | 'deep') => void;
  onRunUpgradeAll: () => void;
}

export function DashboardView({
  sysInfo,
  liveMetrics,
  wuStatus,
  wuLoading,
  driverScan,
  hasWindowsUpdates,
  selectedWeeklyCount,
  selectedDeepCount,
  isExecuting,
  onNavigate,
  onRunOptimization,
  onRunUpgradeAll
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
    <div className="space-y-5 tab-page">
      {/* Compact Hero Bar */}
      <div className="hero-banner p-6 flex flex-col lg:flex-row items-center justify-between gap-4">
        <div className="space-y-1.5 text-center lg:text-left">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              {sysInfo?.computerManufacturer} {sysInfo?.computerModel} • {sysInfo?.motherboard.manufacturer}{' '}
              {sysInfo?.motherboard.product}
            </span>
          </div>
          <h2 className="text-2xl font-extrabold text-white tracking-tight">MW Control Center</h2>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onRunOptimization('weekly')}
            disabled={isExecuting}
            className="px-5 py-3 rounded-2xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center gap-2 shadow-lg"
          >
            <Play className="w-4 h-4 fill-current" />
            Otimização Semanal
          </button>
          <button
            type="button"
            onClick={onRunUpgradeAll}
            disabled={isExecuting}
            className="px-5 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-2 shadow-lg"
          >
            <RefreshCw className="w-4 h-4" />
            Atualizar Todos os Apps
          </button>
        </div>
      </div>

      {/* 4 Live Hardware Sensor Cards (CPU, GPU, RAM, SSD) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* CPU Live Sensor */}
        <div className="glass-card glass-card-interactive p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              CPU ({sysInfo?.cpuVendor || 'CPU'})
            </span>
            <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
              <Cpu className="w-5 h-5" />
            </div>
          </div>
          <div>
            <div className="flex items-end justify-between">
              <span className="font-extrabold text-xl text-white">{cpuPercent}%</span>
              <span className="text-[11px] text-slate-400 truncate max-w-[160px]" title={sysInfo?.cpuName}>
                {sysInfo?.cpuName || 'Processador'}
              </span>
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
        <div className="glass-card glass-card-interactive p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              GPU ({sysInfo?.gpuList[0]?.vendor || 'GPU'})
            </span>
            <div className="w-9 h-9 rounded-xl bg-purple-500/15 border border-purple-500/30 flex items-center justify-center text-purple-400">
              <Sparkles className="w-5 h-5" />
            </div>
          </div>
          <div>
            <div className="flex items-end justify-between">
              <span className="font-extrabold text-xl text-white">{gpuPercent}%</span>
              <span
                className="text-[11px] text-slate-400 truncate max-w-[160px]"
                title={sysInfo?.gpuList[0]?.name}
              >
                {sysInfo?.gpuList[0]?.name || 'GPU Integrada'}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-800 mt-2.5 overflow-hidden">
              <div
                className="h-full transition-all"
                style={{
                  width: `${gpuPercent}%`,
                  background: 'linear-gradient(90deg, #a855f7, #6366f1)'
                }}
              />
            </div>
          </div>
        </div>

        {/* RAM Live Sensor */}
        <div className="glass-card glass-card-interactive p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Memória RAM</span>
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <MemoryStick className="w-5 h-5" />
            </div>
          </div>
          <div>
            <div className="flex items-end justify-between">
              <span className="font-extrabold text-xl text-white">{ramPercent}%</span>
              <span className="text-[11px] text-slate-400">
                {freeRamGB} / {totalRamGB} GB livres
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-800 mt-2.5 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-cyan-500 transition-all"
                style={{ width: `${ramPercent}%` }}
              />
            </div>
          </div>
        </div>

        {/* SSD Storage Card */}
        <div className="glass-card glass-card-interactive p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Disco (C:)</span>
            <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-cyan-500/30 flex items-center justify-center text-blue-400">
              <HardDrive className="w-5 h-5" />
            </div>
          </div>
          <div>
            <div className="flex items-end justify-between">
              <span className="font-extrabold text-xl text-white">{sysInfo?.diskFreeGB} GB</span>
              <span className="text-[11px] text-slate-400">
                livres de {sysInfo?.diskTotalGB} GB ({diskUsedPercent}%)
              </span>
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
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="glass-card glass-card-interactive p-6 border-cyan-500/30 hover:border-cyan-500/50 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-xs font-bold">
                <CalendarClock className="w-3.5 h-3.5" /> Modo 1 • Semanal
              </span>
              <span className="text-xs font-semibold text-slate-400">
                {selectedWeeklyCount}/{WEEKLY_OPTIMIZATION_TASKS.length} ativos
              </span>
            </div>
            <h3 className="text-lg font-bold text-white">Manutenção Semanal</h3>
            <p className="text-xs text-slate-400 mt-1.5">
              Limpeza de Temp, Prefetch, Windows Update, Store, DNS, TRIM SSD e RAM.
            </p>
          </div>

          <div className="mt-5 flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onRunOptimization('weekly')}
              disabled={isExecuting}
              className="flex-1 py-2.5 px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 shadow-lg"
            >
              <Play className="w-3.5 h-3.5 fill-current" /> Executar
            </button>
            <button
              type="button"
              onClick={() => onNavigate('weekly')}
              className="py-2.5 px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
            >
              Opções
            </button>
          </div>
        </div>

        <div className="glass-card glass-card-interactive p-6 border-purple-500/30 hover:border-purple-500/50 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-500/15 border border-purple-500/30 text-purple-300 text-xs font-bold">
                <Sliders className="w-3.5 h-3.5" /> Modo 2 • Longo Prazo
              </span>
              <span className="text-xs font-semibold text-slate-400">
                {selectedDeepCount}/{DEEP_OPTIMIZATION_TASKS.length} ativos
              </span>
            </div>
            <h3 className="text-lg font-bold text-white">Otimização Profunda</h3>
            <p className="text-xs text-slate-400 mt-1.5">
              24 Políticas GPEdit, IA/Edge em 2º plano, Bloatware, HAGS e Xbox/TCUI protegidos.
            </p>
          </div>

          <div className="mt-5 flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onRunOptimization('deep')}
              disabled={isExecuting}
              className="flex-1 py-2.5 px-4 rounded-xl bg-purple-500 hover:bg-purple-400 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg"
            >
              <Play className="w-3.5 h-3.5 fill-current" /> Executar
            </button>
            <button
              type="button"
              onClick={() => onNavigate('deep')}
              className="py-2.5 px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
            >
              Opções
            </button>
          </div>
        </div>

        <div className="glass-card glass-card-interactive p-6 border-emerald-500/30 hover:border-emerald-500/50 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-bold">
                <RefreshCw className="w-3.5 h-3.5" /> Apps & Programas
              </span>
              <span className="text-xs font-semibold text-slate-400">{INSTALLABLE_APPS.length} no catálogo</span>
            </div>
            <h3 className="text-lg font-bold text-white">Atualizador & Instalador</h3>
            <p className="text-xs text-slate-400 mt-1.5">
              Atualiza via Winget + Microsoft Store ou instala sua suíte de {INSTALLABLE_APPS.length} programas.
            </p>
          </div>

          <div className="mt-5 flex items-center gap-2.5">
            <button
              type="button"
              onClick={onRunUpgradeAll}
              disabled={isExecuting}
              className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 shadow-lg"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Atualizar Tudo
            </button>
            <button
              type="button"
              onClick={() => onNavigate('installer')}
              className="py-2.5 px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
            >
              Instalar
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Row: Windows Update + Machine Drivers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="glass-card p-6 space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  hasWindowsUpdates
                    ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                    : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-bold text-sm text-white">Windows Update</h4>
                <p className="text-xs text-slate-400">
                  {hasWindowsUpdates ? `${wuStatus?.pendingCount} atualização(ões) pendente(s)` : 'Sistema atualizado'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => window.mwApi.openSystemUri('ms-settings:windowsupdate')}
              className="px-3.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 text-xs font-bold flex items-center gap-1.5 shrink-0"
            >
              Windows Update <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>

          {wuLoading ? (
            <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800/80 text-xs text-slate-400 flex items-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin text-cyan-400" />
              <span>Verificando Windows Update...</span>
            </div>
          ) : wuStatus && wuStatus.updates.length > 0 ? (
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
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
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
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

        <div className="glass-card p-6 space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shrink-0">
                <Wrench className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-bold text-sm text-white">
                  Drivers ({sysInfo?.cpuVendor} / {sysInfo?.gpuList[0]?.vendor || 'OEM'})
                </h4>
                <p className="text-xs text-slate-400">
                  {driverScan?.installedDrivers.length || 0} driver(s) de hardware detectados
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('drivers')}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold shrink-0"
            >
              Ver Drivers
            </button>
          </div>

          <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
            {driverScan?.vendorPortals.map((vp) => (
              <div
                key={vp.id}
                className="p-3 rounded-xl bg-slate-950/80 border border-slate-800/80 flex items-center justify-between gap-3"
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
