import React, { useEffect, useState } from 'react';
import { OverlayConfig, OverlayMetrics, OverlayPosition } from '../types/ipc';
import { HqTechLogo } from './HqTechLogo';

const DEFAULT_PREVIEW_CONFIG: OverlayConfig = {
  enabled: true,
  position: 'top-left',
  layout: 'horizontal',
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

function getTransformOrigin(position: OverlayPosition): string {
  const y = position.startsWith('bottom') ? 'bottom' : position.startsWith('middle') ? 'center' : 'top';
  const x = position.endsWith('right') ? 'right' : position.endsWith('center') ? 'center' : 'left';
  return `${y} ${x}`;
}

export function OverlayHudCard({ config, metrics }: OverlayHudCardProps) {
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
    transformOrigin: getTransformOrigin(config.position),
    transition: 'background-color 180ms ease, border-color 180ms ease, box-shadow 180ms ease, transform 200ms cubic-bezier(0.16, 1, 0.3, 1)'
  };

  return (
    <div
      style={{
        ...bgStyle,
        display: 'inline-flex',
        flexWrap: 'nowrap',
        whiteSpace: 'nowrap',
        width: 'max-content',
        alignItems: 'center'
      }}
      className="gap-4 px-3.5 py-2 rounded-xl border font-mono text-xs select-none"
    >
      <div className="flex items-center gap-2 pr-2.5 border-r border-slate-700/70 shrink-0">
        <HqTechLogo compact height={24} />
        {config.showProcessName && metrics?.processName && (
          <div className="text-[10px] text-slate-300 max-w-[115px] truncate">
            {metrics.processName}
          </div>
        )}
      </div>

      {config.showFps && (
        <div className="flex items-center gap-2.5 pr-2.5 border-r border-slate-700/70 shrink-0">
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[10px] font-semibold text-slate-400">FPS</span>
            <span className={`text-lg font-extrabold tabular-nums leading-none ${getFpsColor(fpsVal)}`}>
              {fpsDisplay}
            </span>
          </div>
          {config.showFpsStats && (
            <div className="flex items-center gap-2 text-[10px] tabular-nums text-slate-300 shrink-0">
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
        <div className="flex items-center gap-1.5 tabular-nums shrink-0">
          <span className="text-[10px] text-slate-400 font-semibold">GPU</span>
          <span className={`text-sm font-bold ${getUsageColor(gpu)}`}>{gpu}%</span>
        </div>
      )}

      {config.showVram && (
        <div className="flex items-center gap-1.5 tabular-nums shrink-0">
          <span className="text-[10px] text-slate-400 font-semibold">VRAM</span>
          <span className="text-xs font-bold text-purple-300">{vramText}</span>
        </div>
      )}

      {config.showCpu && (
        <div className="flex items-center gap-1.5 tabular-nums shrink-0">
          <span className="text-[10px] text-slate-400 font-semibold">CPU</span>
          <span className={`text-sm font-bold ${getUsageColor(cpu)}`}>{cpu}%</span>
        </div>
      )}

      {config.showRam && (
        <div className="flex items-center gap-1.5 tabular-nums shrink-0">
          <span className="text-[10px] text-slate-400 font-semibold">RAM</span>
          <span className="text-xs font-bold text-emerald-300">{ramText}</span>
          <span className="text-[10px] text-slate-500">({ramPercent}%)</span>
        </div>
      )}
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

  const alignItems = config.position.startsWith('bottom')
    ? 'flex-end'
    : config.position.startsWith('middle')
      ? 'center'
      : 'flex-start';
  const justifyContent = config.position.endsWith('right')
    ? 'flex-end'
    : config.position.endsWith('center')
      ? 'center'
      : 'flex-start';

  return (
    <div
      className="overflow-hidden flex"
      style={{
        width: '100vw',
        height: '100vh',
        padding: '8px',
        boxSizing: 'border-box',
        alignItems,
        justifyContent,
        backgroundColor: 'transparent'
      }}
    >
      <OverlayHudCard config={config} metrics={metrics} />
    </div>
  );
}
