import React, { useEffect, useState } from 'react';
import { OverlayConfig, OverlayMetrics } from '../types/ipc';

const DEFAULT_PREVIEW_CONFIG: OverlayConfig = {
  enabled: true,
  position: 'top-left',
  layout: 'vertical',
  opacity: 0.86,
  scale: 1,
  hotkey: 'CommandOrControl+Shift+O',
  resetHotkey: 'CommandOrControl+Shift+R',
  showFps: true,
  showFpsStats: true,
  showCpu: true,
  showGpu: true,
  showVram: true,
  showRam: true,
  showProcessName: true
};

function formatVram(usedMB: number, totalMB: number): string {
  if (totalMB >= 1024) {
    const usedGB = (usedMB / 1024).toFixed(1);
    const totalGB = (totalMB / 1024).toFixed(1);
    return `${usedGB}/${totalGB} GB`;
  }
  if (totalMB > 0) {
    return `${Math.round(usedMB)}/${Math.round(totalMB)} MB`;
  }
  return `${Math.round(usedMB)} MB`;
}

function getFpsColor(fps: number | null): string {
  if (fps === null || fps <= 0) return 'text-slate-400';
  if (fps >= 60) return 'text-emerald-400';
  if (fps >= 35) return 'text-amber-400';
  return 'text-rose-400';
}

function getUsageColor(percent: number): string {
  if (percent >= 90) return 'text-rose-400';
  if (percent >= 75) return 'text-amber-400';
  return 'text-cyan-300';
}

interface OverlayHudCardProps {
  config: OverlayConfig;
  metrics: OverlayMetrics | null;
  preview?: boolean;
}

export function OverlayHudCard({ config, metrics, preview = false }: OverlayHudCardProps) {
  const fpsVal = metrics?.fps && metrics.fps > 0 ? metrics.fps : null;
  const fpsDisplay = fpsVal !== null ? String(fpsVal) : '--';
  const fpsMin = metrics?.fpsMin ?? null;
  const fpsAvg = metrics?.fpsAvg ?? null;
  const fpsMax = metrics?.fpsMax ?? null;
  const cpu = metrics ? Math.round(metrics.cpuUsagePercent) : 0;
  const gpu = metrics ? Math.round(metrics.gpuUsagePercent) : 0;
  const vramText = metrics ? formatVram(metrics.vramUsedMB, metrics.vramTotalMB) : '0 MB';
  const vramPercent =
    metrics && metrics.vramTotalMB > 0 ? Math.min(100, Math.round((metrics.vramUsedMB / metrics.vramTotalMB) * 100)) : 0;
  const ramText = metrics ? `${metrics.usedRamGB.toFixed(1)}/${metrics.totalRamGB.toFixed(0)} GB` : '0/0 GB';
  const ramPercent = metrics ? Math.round(metrics.usedRamPercent) : 0;

  const clampedOpacity = Math.max(0, Math.min(1, config.opacity));
  const bgStyle: React.CSSProperties = {
    backgroundColor: `rgba(11, 13, 16, ${clampedOpacity})`,
    borderColor: `rgba(0, 225, 255, ${Math.max(0.12, clampedOpacity * 0.38)})`,
    boxShadow: clampedOpacity > 0.05 ? `0 10px 32px rgba(0, 0, 0, ${0.72 * clampedOpacity})` : 'none',
    transform: `scale(${Math.max(0.5, Math.min(1.5, config.scale || 1))})`,
    transformOrigin: config.position.replace('-', ' '),
    transition: 'background-color 180ms ease, border-color 180ms ease, box-shadow 180ms ease, transform 200ms cubic-bezier(0.16, 1, 0.3, 1)'
  };

  if (config.layout === 'horizontal') {
    return (
      <div
        style={bgStyle}
        className="inline-flex items-center gap-4 px-3.5 py-2 rounded-xl border font-mono text-xs select-none"
      >
        <div className="flex items-center gap-2 pr-2.5 border-r border-slate-700/70">
          <span className="w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_8px_#00E1FF]" />
          <div className="leading-tight">
            <div className="text-[10px] font-bold tracking-wider text-cyan-400 uppercase">HQ TECH</div>
            {config.showProcessName && (
              <div className="text-[10px] text-slate-400 max-w-[110px] truncate">
                {metrics?.processName || (metrics?.fpsStatus === 'requires-admin' ? 'Requer Admin' : 'Desktop')}
              </div>
            )}
          </div>
        </div>

        {config.showFps && (
          <div className="flex items-baseline gap-2.5 pr-2.5 border-r border-slate-700/70">
            <div className="flex items-baseline gap-1">
              <span className={`text-lg font-extrabold tabular-nums leading-none ${getFpsColor(fpsVal)}`}>
                {fpsDisplay}
              </span>
              <span className="text-[10px] font-semibold text-slate-400">FPS</span>
            </div>
            {config.showFpsStats && (
              <div className="flex items-center gap-2 text-[10px] tabular-nums text-slate-300">
                <span>
                  <span className="text-slate-500">MIN</span> {fpsMin ?? '--'}
                </span>
                <span>
                  <span className="text-slate-500">AVG</span> {fpsAvg ?? '--'}
                </span>
                <span>
                  <span className="text-slate-500">MAX</span> {fpsMax ?? '--'}
                </span>
              </div>
            )}
          </div>
        )}

        {config.showGpu && (
          <div className="flex items-baseline gap-1.5 tabular-nums">
            <span className="text-[10px] text-slate-400 font-semibold">GPU</span>
            <span className={`text-sm font-bold ${getUsageColor(gpu)}`}>{gpu}%</span>
          </div>
        )}

        {config.showVram && (
          <div className="flex items-baseline gap-1.5 tabular-nums">
            <span className="text-[10px] text-slate-400 font-semibold">VRAM</span>
            <span className="text-xs font-bold text-purple-300">{vramText}</span>
          </div>
        )}

        {config.showCpu && (
          <div className="flex items-baseline gap-1.5 tabular-nums">
            <span className="text-[10px] text-slate-400 font-semibold">CPU</span>
            <span className={`text-sm font-bold ${getUsageColor(cpu)}`}>{cpu}%</span>
          </div>
        )}

        {config.showRam && (
          <div className="flex items-baseline gap-1.5 tabular-nums">
            <span className="text-[10px] text-slate-400 font-semibold">RAM</span>
            <span className="text-xs font-bold text-emerald-300">{ramText}</span>
            <span className="text-[10px] text-slate-500">({ramPercent}%)</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      style={bgStyle}
      className="w-[262px] rounded-xl border px-3.5 py-2.5 font-mono text-xs select-none"
    >
      {/* Compact Brand Header */}
      <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-700/60">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_8px_#00E1FF] shrink-0" />
          <span className="text-[10px] font-bold tracking-widest text-cyan-400 uppercase">HQ TECH HUD</span>
        </div>
        {config.showProcessName && (
          <span className="text-[10px] text-slate-400 truncate max-w-[130px]">
            {metrics?.processName ||
              (metrics?.fpsStatus === 'requires-admin' ? 'Admin p/ FPS' : 'Aguardando jogo')}
          </span>
        )}
      </div>

      {/* FPS Hero Block */}
      {config.showFps && (
        <div className="mb-2.5 pb-2 border-b border-slate-800/80">
          <div className="flex items-baseline justify-between">
            <span className="text-[11px] font-bold tracking-wider text-slate-400">FPS</span>
            <div className="flex items-baseline gap-1.5">
              <span className={`text-2xl font-extrabold tabular-nums leading-none ${getFpsColor(fpsVal)}`}>
                {fpsDisplay}
              </span>
              <span className="text-[10px] font-semibold text-slate-500">FPS</span>
            </div>
          </div>

          {config.showFpsStats && (
            <div className="grid grid-cols-3 gap-1.5 mt-2 pt-1.5 border-t border-slate-800/70 text-[10px] tabular-nums">
              <div className="bg-slate-900/70 rounded px-1.5 py-0.5 flex items-center justify-between">
                <span className="text-slate-500">MIN</span>
                <span className="font-bold text-rose-300">{fpsMin ?? '--'}</span>
              </div>
              <div className="bg-slate-900/70 rounded px-1.5 py-0.5 flex items-center justify-between">
                <span className="text-slate-500">MED</span>
                <span className="font-bold text-cyan-300">{fpsAvg ?? '--'}</span>
              </div>
              <div className="bg-slate-900/70 rounded px-1.5 py-0.5 flex items-center justify-between">
                <span className="text-slate-500">MAX</span>
                <span className="font-bold text-emerald-300">{fpsMax ?? '--'}</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Hardware Rows */}
      <div className="space-y-1.5 tabular-nums">
        {config.showGpu && (
          <div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-400 font-semibold">GPU</span>
              <span className={`font-bold ${getUsageColor(gpu)}`}>{gpu}%</span>
            </div>
            <div className="h-1 w-full bg-slate-800/90 rounded-full overflow-hidden mt-0.5">
              <div className="h-full bg-cyan-400 transition-all duration-300" style={{ width: `${gpu}%` }} />
            </div>
          </div>
        )}

        {config.showVram && (
          <div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-400 font-semibold">VRAM</span>
              <span className="font-bold text-purple-300">{vramText}</span>
            </div>
            {metrics && metrics.vramTotalMB > 0 && (
              <div className="h-1 w-full bg-slate-800/90 rounded-full overflow-hidden mt-0.5">
                <div
                  className="h-full bg-purple-400 transition-all duration-300"
                  style={{ width: `${vramPercent}%` }}
                />
              </div>
            )}
          </div>
        )}

        {config.showCpu && (
          <div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-400 font-semibold">CPU</span>
              <span className={`font-bold ${getUsageColor(cpu)}`}>{cpu}%</span>
            </div>
            <div className="h-1 w-full bg-slate-800/90 rounded-full overflow-hidden mt-0.5">
              <div className="h-full bg-sky-400 transition-all duration-300" style={{ width: `${cpu}%` }} />
            </div>
          </div>
        )}

        {config.showRam && (
          <div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-400 font-semibold">RAM</span>
              <span className="font-bold text-emerald-300">
                {ramText} <span className="text-slate-500 font-normal">({ramPercent}%)</span>
              </span>
            </div>
            <div className="h-1 w-full bg-slate-800/90 rounded-full overflow-hidden mt-0.5">
              <div
                className="h-full bg-emerald-400 transition-all duration-300"
                style={{ width: `${ramPercent}%` }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function OverlayHud() {
  const [config, setConfig] = useState<OverlayConfig>(DEFAULT_PREVIEW_CONFIG);
  const [metrics, setMetrics] = useState<OverlayMetrics | null>(null);

  useEffect(() => {
    document.documentElement.classList.add('overlay-mode');
    window.mwApi.getOverlayConfig().then(setConfig).catch(() => undefined);

    const unsubConfig = window.mwApi.onOverlayConfig((next) => setConfig(next));
    const unsubMetrics = window.mwApi.onOverlayMetrics((next) => setMetrics(next));

    return () => {
      document.documentElement.classList.remove('overlay-mode');
      unsubConfig();
      unsubMetrics();
    };
  }, []);

  const alignItems = config.position.startsWith('bottom') ? 'flex-end' : 'flex-start';
  const justifyContent = config.position.endsWith('right') ? 'flex-end' : 'flex-start';

  return (
    <div
      className="w-screen h-screen bg-transparent overflow-hidden flex p-1"
      style={{ alignItems, justifyContent, backgroundColor: 'transparent' }}
    >
      <OverlayHudCard config={config} metrics={metrics} />
    </div>
  );
}
