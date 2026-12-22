import React from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Cpu,
  ExternalLink,
  HardDrive,
  MemoryStick,
  Monitor,
  Play,
  RefreshCw,
  Sliders
} from 'lucide-react';
import { DriverScanResult, LiveMetrics, SystemInfo, WindowsUpdateStatus } from '../types/ipc';

export interface DashboardLastRuns {
  weekly?: number;
  deep?: number;
  upgrade?: number;
}

interface DashboardViewProps {
  sysInfo: SystemInfo | null;
  liveMetrics: LiveMetrics | null;
  wuStatus: WindowsUpdateStatus | null;
  wuLoading: boolean;
  driverScan: DriverScanResult | null;
  hasWindowsUpdates: boolean;
  upgradableCount: number;
  isExecuting: boolean;
  lastRuns: DashboardLastRuns;
  onRunOptimization: (mode: 'weekly' | 'deep') => void;
  onRunUpgradeAll: () => void;
  onCheckWindowsUpdate: () => void;
}

function getLoadColor(percent: number, isCriticalRam = false): string {
  if (isCriticalRam || percent >= 88) return '#f43f5e';
  if (percent >= 70) return '#f59e0b';
  return '#00E1FF';
}

function cleanCpuName(rawName?: string): string {
  if (!rawName) return 'Processador';
  return rawName
    .replace(/\s+with\s+Radeon.*$/i, '')
    .replace(/\s+Radeon\s+Vega.*$/i, '')
    .replace(/\s+@\s+[\d.]+\s*GHz/i, '')
    .replace(/\(R\)|\(TM\)/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function formatGB(value?: number): string {
  const num = Number.isFinite(value) ? Number(value) : 0;
  return num.toFixed(1).replace('.', ',');
}

function formatLastRun(timestamp?: number): string {
  if (!timestamp) return 'Última: nunca';
  const diffMs = Math.max(0, Date.now() - timestamp);
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return 'Última: agora';
  if (diffMins < 60) return `Última: há ${diffMins} min`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `Última: há ${diffHours}h`;
  const diffDays = Math.floor(diffHours / 24);
  return `Última: há ${diffDays} ${diffDays === 1 ? 'dia' : 'dias'}`;
}

interface TelemetryGaugeProps {
  label: string;
  valueText: string;
  subText: string;
  subTitle?: string;
  percent: number;
  icon: React.ReactNode;
  staggerIndex: number;
  isCritical?: boolean;
}

function TelemetryGauge({
  label,
  valueText,
  subText,
  subTitle,
  percent,
  icon,
  staggerIndex,
  isCritical = false
}: TelemetryGaugeProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const radius = 23;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;
  const strokeColor = getLoadColor(clamped, isCritical);

  return (
    <div
      className="glass-card glass-card-interactive stagger-in p-4 flex items-center gap-3.5 min-w-0"
      style={{
        '--stagger': staggerIndex,
        height: '104px',
        borderColor: isCritical ? 'rgba(244, 63, 94, 0.45)' : undefined
      } as React.CSSProperties}
    >
      {/* Clean thin donut ring with centered minimalist icon */}
      <div className="relative shrink-0 flex items-center justify-center" style={{ width: '54px', height: '54px' }}>
        <svg viewBox="0 0 56 56" width="54" height="54" style={{ transform: 'rotate(-90deg)' }}>
          <circle
            cx="28"
            cy="28"
            r={radius}
            fill="none"
            stroke="rgba(148, 163, 184, 0.14)"
            strokeWidth="4"
          />
          <circle
            cx="28"
            cy="28"
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="svg-gauge-arc"
            style={{ filter: `drop-shadow(0 0 5px ${strokeColor}66)` }}
          />
        </svg>
        <div
          className="absolute inset-0 flex items-center justify-center pointer-events-none"
          style={{ color: strokeColor }}
        >
          {icon}
        </div>
      </div>

      {/* Hardware details (percentage shown once, top-right) */}
      <div className="min-w-0 flex-1 flex flex-col justify-center gap-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-300 truncate">{label}</span>
          <span
            className="font-mono font-bold text-xl tabular-nums leading-tight shrink-0"
            style={{ color: isCritical ? '#fb7185' : '#FFFFFF' }}
          >
            {valueText}
          </span>
        </div>

        <div className="text-xs text-slate-400 truncate" title={subTitle || subText}>
          {subText}
        </div>
      </div>
    </div>
  );
}

interface ActionCardProps {
  title: string;
  icon: React.ReactNode;
  lastRun?: number;
  tags: string[];
  disabled: boolean;
  onExecute: () => void;
}

function ActionCard({
  title,
  icon,
  lastRun,
  tags,
  disabled,
  onExecute
}: ActionCardProps) {
  return (
    <div className="glass-card glass-card-interactive flex-1 flex flex-col min-w-0 overflow-hidden">
      {/* Header Band separating icon + title from the card body */}
      <div
        className="px-3.5 py-2.5 flex items-center justify-between gap-2 border-b shrink-0"
        style={{
          backgroundColor: 'rgba(11, 15, 22, 0.72)',
          borderColor: 'rgba(148, 163, 184, 0.12)'
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-300 shrink-0">
            {icon}
          </div>
          <h3 className="text-sm font-bold text-white tracking-tight truncate">{title}</h3>
        </div>
        <span className="text-[11px] font-mono text-slate-400 shrink-0">
          {formatLastRun(lastRun)}
        </span>
      </div>

      {/* Body: Fit-content pill tags wrapping cleanly on the left + full-height vertical button on the right */}
      <div className="p-3.5 flex-1 flex items-stretch gap-3 min-h-0">
        <div className="flex-1 min-w-0 flex flex-wrap items-center content-center gap-1.5">
          {tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-mono text-slate-300"
              style={{
                width: 'fit-content',
                backgroundColor: 'rgba(15, 23, 42, 0.7)',
                border: '1px solid rgba(148, 163, 184, 0.16)'
              }}
              title={tag}
            >
              {tag}
            </span>
          ))}
        </div>

        <button
          type="button"
          onClick={onExecute}
          disabled={disabled}
          className="px-3 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 font-bold text-xs flex flex-col items-center justify-center gap-1.5 shrink-0 transition-all"
          style={{
            width: '78px',
            boxShadow: 'inset 0 1px 0 rgba(0, 225, 255, 0.12)'
          }}
        >
          <Play className="w-4 h-4" />
          <span>Executar</span>
        </button>
      </div>
    </div>
  );
}

export function DashboardView({
  sysInfo,
  liveMetrics,
  wuStatus,
  wuLoading,
  driverScan,
  hasWindowsUpdates,
  upgradableCount,
  isExecuting,
  lastRuns,
  onRunOptimization,
  onRunUpgradeAll,
  onCheckWindowsUpdate
}: DashboardViewProps) {
  const cpuPercent = Math.round(liveMetrics?.cpuUsagePercent ?? 0);
  const gpuPercent = Math.round(liveMetrics?.gpuUsagePercent ?? 0);
  const ramPercent = Math.round(liveMetrics?.usedRamPercent ?? sysInfo?.usedRamPercent ?? 0);
  const freeRamGB = liveMetrics?.freeRamGB ?? sysInfo?.freeRamGB ?? 0;
  const totalRamGB = liveMetrics?.totalRamGB ?? sysInfo?.totalRamGB ?? 0;
  const isCriticalRam = ramPercent >= 85;

  const diskTotalGB = liveMetrics?.diskTotalGB ?? sysInfo?.diskTotalGB ?? 0;
  const diskFreeGB = liveMetrics?.diskFreeGB ?? sysInfo?.diskFreeGB ?? 0;
  const diskUsedPercent =
    liveMetrics?.diskUsedPercent !== undefined
      ? Math.round(liveMetrics.diskUsedPercent)
      : diskTotalGB > 0
        ? Math.round(((diskTotalGB - diskFreeGB) / diskTotalGB) * 100)
        : 0;

  const cleanedCpu = cleanCpuName(sysInfo?.cpuName);

  const pendingDriverCount =
    (driverScan?.installedDrivers.filter((d) => d.status === 'update-available').length || 0) +
    (wuStatus?.driverUpdatesCount || 0);

  const recentInstalledItems = React.useMemo(() => {
    if (wuStatus?.recentUpdates && wuStatus.recentUpdates.length > 0) {
      return wuStatus.recentUpdates.slice(0, 3).map((item) => {
        const isSecurity =
          item.kb === 'KB2267602' ||
          /defender|inteligência de segurança|security intelligence/i.test(item.title);
        const kbFromTitle = item.title.match(/KB\d{6,8}/i)?.[0]?.toUpperCase();
        const label = isSecurity
          ? item.kb || kbFromTitle || 'Segurança'
          : item.kb || kbFromTitle || (item.isDriver ? 'Driver' : 'Windows Update');

        return {
          title: item.title,
          meta: label,
          date: item.installedAt || 'Recente'
        };
      });
    }
    if (driverScan?.installedDrivers && driverScan.installedDrivers.length > 0) {
      return driverScan.installedDrivers
        .filter((d) => d.driverDate)
        .slice(0, 3)
        .map((d) => ({
          title: d.deviceName,
          meta: `v${d.driverVersion}`,
          date: d.driverDate
        }));
    }
    return [];
  }, [wuStatus?.recentUpdates, driverScan?.installedDrivers]);

  return (
    <div className="h-full flex flex-col gap-4 tab-page">
      {/* 4 Hardware Cards (Top 4-Column Grid) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 shrink-0">
        <TelemetryGauge
          label={`CPU • ${sysInfo?.cpuVendor || 'CPU'}`}
          valueText={`${cpuPercent}%`}
          subText={cleanedCpu}
          subTitle={sysInfo?.cpuName}
          percent={cpuPercent}
          icon={<Cpu className="w-4 h-4" />}
          staggerIndex={0}
        />

        <TelemetryGauge
          label={`GPU • ${sysInfo?.gpuList[0]?.vendor || 'GPU'}`}
          valueText={`${gpuPercent}%`}
          subText={sysInfo?.gpuList[0]?.name || 'GPU Integrada'}
          subTitle={sysInfo?.gpuList[0]?.name}
          percent={gpuPercent}
          icon={<Monitor className="w-4 h-4" />}
          staggerIndex={1}
        />

        <TelemetryGauge
          label="Memória RAM"
          valueText={`${ramPercent}%`}
          subText={`${formatGB(freeRamGB)} / ${formatGB(totalRamGB)} GB livres`}
          percent={ramPercent}
          icon={<MemoryStick className="w-4 h-4" />}
          staggerIndex={2}
          isCritical={isCriticalRam}
        />

        <TelemetryGauge
          label="Disco (C:)"
          valueText={`${diskUsedPercent}%`}
          subText={`${formatGB(diskFreeGB)} GB livres de ${formatGB(diskTotalGB)} GB`}
          percent={diskUsedPercent}
          icon={<HardDrive className="w-4 h-4" />}
          staggerIndex={3}
        />
      </div>

      {/* Main Area: Asymmetric 35% Left / 65% Right Grid */}
      <div className="grid grid-cols-1 dashboard-asymmetric-grid gap-4 flex-1 min-h-0">
        {/* Left Column (35%): 3 Compact Quick Action Cards Stacked Vertically */}
        <div className="flex flex-col gap-3 min-h-0">
          <ActionCard
            title="Manutenção Semanal"
            icon={<CalendarClock className="w-4 h-4" />}
            lastRun={lastRuns.weekly}
            tags={[
              'Temp & Prefetch',
              'Lixeira',
              'Cache WU',
              'RAM Working Set',
              'Cache DNS',
              'TRIM SSD',
              'Microsoft Store',
              'Event Viewer'
            ]}
            disabled={isExecuting}
            onExecute={() => onRunOptimization('weekly')}
          />

          <ActionCard
            title="Otimização Profunda"
            icon={<Sliders className="w-4 h-4" />}
            lastRun={lastRuns.deep}
            tags={[
              '24 GPEdit',
              'IA & Copilot Off',
              'Edge 2º Plano',
              'Bloatware',
              'HAGS Ativado',
              'Xbox/TCUI OK',
              'Telemetria Off',
              'Energia & Rede'
            ]}
            disabled={isExecuting}
            onExecute={() => onRunOptimization('deep')}
          />

          <ActionCard
            title="Atualizador de Apps"
            icon={<RefreshCw className="w-4 h-4" />}
            lastRun={lastRuns.upgrade}
            tags={[
              'Winget CLI',
              'Microsoft Store',
              `${upgradableCount} Pendentes`,
              'Apps & Runtimes',
              'Modo Silencioso',
              'Auto-Verificação'
            ]}
            disabled={isExecuting}
            onExecute={onRunUpgradeAll}
          />
        </div>

        {/* Right Column (65%): Windows Update Panel */}
        <div className="glass-card p-5 flex flex-col gap-4 h-full min-h-0">
          <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  hasWindowsUpdates
                    ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                    : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                }`}
              >
                {hasWindowsUpdates ? (
                  <AlertTriangle className="w-5 h-5" />
                ) : (
                  <CheckCircle2 className="w-5 h-5" />
                )}
              </div>
              <div>
                <h4 className="font-bold text-base text-white font-display">Windows Update</h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  {hasWindowsUpdates
                    ? `${wuStatus?.pendingCount} atualização(ões) pendente(s) pronta(s) para revisão`
                    : 'Sistema operacional atualizado e sem pendências críticas'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onCheckWindowsUpdate}
                disabled={wuLoading}
                className="px-3.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 text-xs font-bold flex items-center gap-1.5"
                title="Procurar Atualizações do Windows Update"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${wuLoading ? 'animate-spin' : ''}`} />
                {wuLoading ? 'Verificando...' : 'Verificar Atualizações'}
              </button>
              <button
                type="button"
                onClick={() => window.mwApi.openSystemUri('ms-settings:windowsupdate')}
                className="px-3.5 py-2 rounded-xl border border-slate-700/80 hover:bg-slate-800/60 text-slate-200 text-xs font-semibold flex items-center gap-1.5 shrink-0"
                title="Abrir Windows Update"
              >
                Abrir Configurações <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {wuLoading ? (
            <div className="instrument-well p-4 space-y-2.5 text-xs text-slate-300 flex-1 flex flex-col justify-center">
              <div className="flex items-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin text-cyan-400" />
                <span>Consultando Windows Update Agent...</span>
              </div>
              <div className="scan-track">
                <div className="scan-beam" />
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col gap-3 min-h-0">
              {/* Section 1: Summary Strip */}
              <div className="instrument-well p-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5">
                  {hasWindowsUpdates ? (
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  )}
                  <span className="text-xs font-semibold text-slate-100">
                    {hasWindowsUpdates
                      ? `${wuStatus?.pendingCount} atualização(ões) pendente(s)`
                      : 'Nenhuma atualização pendente'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-300">
                  <span>
                    Verificado: <strong className="text-white">{wuStatus?.checkedAt || '—'}</strong>
                  </span>
                  <span className="text-slate-600">•</span>
                  <span>
                    Drivers:{' '}
                    <strong className={pendingDriverCount > 0 ? 'text-amber-300' : 'text-emerald-300'}>
                      {pendingDriverCount > 0 ? `${pendingDriverCount} pendente(s)` : 'Atualizados'}
                    </strong>
                  </span>
                  <span className="text-slate-600">•</span>
                  <span>
                    Build: <strong className="text-cyan-300">{sysInfo?.osBuild ?? '—'}</strong>
                  </span>
                </div>
              </div>

              {/* Pending Updates List (compact, never stretched) */}
              {wuStatus && wuStatus.updates.length > 0 && (
                <div
                  className={`grid grid-cols-1 ${
                    wuStatus.updates.length > 1 ? 'md:grid-cols-2' : ''
                  } gap-2.5 shrink-0 overflow-y-auto pr-1`}
                  style={{ maxHeight: '140px', alignContent: 'start' }}
                >
                  {wuStatus.updates.map((u, idx) => {
                    const isSecurity =
                      u.kb === 'KB2267602' ||
                      /defender|inteligência de segurança|security intelligence/i.test(u.title);
                    const categoryLabel = isSecurity
                      ? 'Segurança'
                      : u.isDriver
                      ? 'Driver'
                      : 'Update';
                    const categoryStyle = isSecurity
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : u.isDriver
                      ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                      : 'bg-amber-500/20 text-amber-300 border border-amber-500/30';

                    return (
                      <div
                        key={idx}
                        className="instrument-well p-3 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-100 truncate">{u.title}</div>
                          <div className="text-[11px] text-cyan-400 font-mono mt-0.5 flex items-center gap-2">
                            <span>{u.kb || 'Windows Update'}</span>
                            {u.sizeMB > 0 && (
                              <>
                                <span className="text-slate-600">•</span>
                                <span className="text-slate-400">{u.sizeMB} MB</span>
                              </>
                            )}
                          </div>
                        </div>
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${categoryStyle}`}>
                          {categoryLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Section 2: Compact List of Last 3 Installed Updates / Drivers */}
              <div className="instrument-well p-4 flex-1 flex flex-col min-h-0">
                <div className="text-xs font-semibold text-slate-300 mb-2.5 shrink-0">
                  Últimas atualizações e drivers instalados
                </div>

                {recentInstalledItems.length > 0 ? (
                  <div className="space-y-2 overflow-y-auto pr-1 flex-1">
                    {recentInstalledItems.map((item, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-900/60 border border-slate-800/80"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-slate-100 truncate">
                            {item.title}
                          </div>
                          <div className="text-[11px] font-mono text-slate-400 mt-0.5 flex items-center gap-2">
                            <span>{item.meta}</span>
                            <span className="text-slate-600">•</span>
                            <span>{item.date}</span>
                          </div>
                        </div>
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shrink-0">
                          OK
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
                    Histórico recente indisponível no momento.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
