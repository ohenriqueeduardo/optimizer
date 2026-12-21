import React, { useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Cpu,
  Download,
  Globe,
  HardDrive,
  Package,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Terminal,
  Wrench
} from 'lucide-react';
import { UpgradableApp } from '../types/ipc';

interface UpdaterViewProps {
  upgradableApps: UpgradableApp[];
  selectedUpgradeIds: string[];
  scanningUpgrades: boolean;
  isExecuting: boolean;
  onScanUpgradableApps: () => void;
  onToggleId: (id: string) => void;
  onSelectAll: () => void;
  onClearAll: () => void;
  onUpgradeSelected: () => void;
  onUpgradeAll: () => void;
  onUpgradeOne: (appId: string) => void;
}

export function classifyUpgradableApp(app: UpgradableApp): {
  estimatedMB: number;
  iconKind: 'security' | 'browser' | 'dev' | 'runtime' | 'system' | 'media' | 'utility';
} {
  const hay = `${app.name} ${app.id}`.toLowerCase();

  if (/(defender|bitwarden|1password|keepass|malware|antivirus|vpn|tailscale|wireguard|anydesk|rustdesk|teamviewer|openssl)/.test(hay)) {
    return { estimatedMB: 52, iconKind: 'security' };
  }
  if (/(chrome|firefox|edge|brave|opera|vivaldi|webview2)/.test(hay)) {
    return { estimatedMB: 118, iconKind: 'browser' };
  }
  if (/(vcredist|dotnet|\.net|java|openjdk|jdk|runtime|directx|python|nodejs|git|vscode|docker|powershell)/.test(hay)) {
    return {
      estimatedMB: /(docker|vscode)/.test(hay) ? 165 : 48,
      iconKind: /(vcredist|dotnet|\.net|runtime|java)/.test(hay) ? 'runtime' : 'dev'
    };
  }
  if (/(nvidia|amd|intel|realtek|driver|windows|terminal|winget|powertoys|sysinternals)/.test(hay)) {
    return { estimatedMB: 84, iconKind: 'system' };
  }
  if (/(vlc|obs|spotify|discord|steam|epic|ffmpeg|gimp|blender|audacity)/.test(hay)) {
    return { estimatedMB: 96, iconKind: 'media' };
  }
  if (/(7zip|winrar|notepad\+\+|everything|rufus|cpuid|hwinfo|qbittorrent|foxit|adobe)/.test(hay)) {
    return { estimatedMB: 36, iconKind: 'utility' };
  }
  return { estimatedMB: 58, iconKind: 'utility' };
}

function renderFallbackIcon(kind: ReturnType<typeof classifyUpgradableApp>['iconKind']) {
  const map: Record<typeof kind, { icon: React.ReactNode; color: string }> = {
    security: { icon: <ShieldAlert className="w-6 h-6" />, color: '#fda4af' },
    browser: { icon: <Globe className="w-6 h-6" />, color: '#22d3ee' },
    dev: { icon: <Code2 className="w-6 h-6" />, color: '#60a5fa' },
    runtime: { icon: <Cpu className="w-6 h-6" />, color: '#2dd4bf' },
    system: { icon: <HardDrive className="w-6 h-6" />, color: '#cbd5e1' },
    media: { icon: <Sparkles className="w-6 h-6" />, color: '#c4b5fd' },
    utility: { icon: <Wrench className="w-6 h-6" />, color: '#22d3ee' }
  };
  const cfg = map[kind];
  return (
    <div className="w-8 h-8 flex items-center justify-center shrink-0" style={{ color: cfg.color }}>
      {cfg.icon}
    </div>
  );
}

export function formatEstimatedSize(totalMB: number): string {
  if (totalMB >= 1024) {
    return `~${(totalMB / 1024).toFixed(2)} GB`;
  }
  return `~${Math.round(totalMB)} MB`;
}

export function UpdaterView({
  upgradableApps,
  selectedUpgradeIds,
  scanningUpgrades,
  isExecuting,
  onScanUpgradableApps,
  onToggleId,
  onSelectAll,
  onClearAll,
  onUpgradeSelected,
  onUpgradeAll,
  onUpgradeOne
}: UpdaterViewProps) {
  const [query, setQuery] = useState('');

  const enrichedApps = useMemo(
    () =>
      upgradableApps.map((app) => ({
        app,
        ...classifyUpgradableApp(app)
      })),
    [upgradableApps]
  );

  const totalEstimatedMB = useMemo(
    () => enrichedApps.reduce((acc, item) => acc + item.estimatedMB, 0),
    [enrichedApps]
  );

  const filteredApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return enrichedApps;
    return enrichedApps.filter(
      (item) =>
        item.app.name.toLowerCase().includes(q) ||
        item.app.id.toLowerCase().includes(q)
    );
  }, [enrichedApps, query]);

  return (
    <div className="h-full flex flex-col gap-4 tab-page" style={{ minHeight: 0 }}>
      {/* Page Header & Summary Chips */}
      <div className="glass-card p-5 flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-white flex items-center gap-2.5 font-display">
            <RefreshCw className="w-5 h-5 text-cyan-400 shrink-0" />
            Atualizador de Aplicativos
          </h2>

          {/* Summary Chips */}
          <div className="flex flex-wrap items-center gap-2 mt-2.5">
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border"
              style={{
                backgroundColor: 'rgba(34, 211, 238, 0.1)',
                color: '#22d3ee',
                borderColor: 'rgba(34, 211, 238, 0.28)'
              }}
            >
              <Package className="w-3 h-3" />
              {enrichedApps.length} atualizações disponíveis
            </span>

            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono text-slate-300 border"
              style={{
                backgroundColor: 'rgba(15, 23, 42, 0.75)',
                borderColor: 'rgba(148, 163, 184, 0.2)'
              }}
            >
              <Download className="w-3 h-3 text-slate-400" />
              {formatEstimatedSize(totalEstimatedMB)} para baixar
            </span>

            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono text-slate-300 border"
              style={{
                backgroundColor: 'rgba(15, 23, 42, 0.75)',
                borderColor: 'rgba(148, 163, 184, 0.2)'
              }}
            >
              <Terminal className="w-3 h-3 text-cyan-400" />
              Fonte: Winget ({enrichedApps.length})
            </span>
          </div>
        </div>

        {/* Action Buttons Hierarchy */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onScanUpgradableApps}
            disabled={scanningUpgrades || isExecuting}
            className="px-3.5 py-2.5 rounded-xl border border-slate-700/80 hover:bg-slate-800/60 text-slate-200 text-xs font-semibold flex items-center gap-2"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${scanningUpgrades ? 'animate-spin text-cyan-400' : ''}`} />
            {scanningUpgrades ? 'Escaneando...' : 'Escanear Atualizações'}
          </button>

          <button
            type="button"
            onClick={onUpgradeSelected}
            disabled={isExecuting || selectedUpgradeIds.length === 0}
            className="px-3.5 py-2.5 rounded-xl border border-cyan-500/40 hover:bg-cyan-500/10 text-cyan-300 text-xs font-bold flex items-center gap-2"
          >
            <Play className="w-3.5 h-3.5" />
            Atualizar Selecionados ({selectedUpgradeIds.length})
          </button>

          <button
            type="button"
            onClick={onUpgradeAll}
            disabled={isExecuting}
            className="px-4 py-2.5 rounded-xl btn-cyan-gradient text-xs font-bold flex items-center gap-2 shadow-lg"
          >
            <Download className="w-4 h-4" />
            Atualizar TUDO
          </button>
        </div>
      </div>

      {/* Filter Bar + Upgradable Apps List */}
      <div className="glass-card overflow-hidden flex-1 flex flex-col" style={{ minHeight: 0 }}>
        <div className="px-5 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          {/* Left: Search */}
          <div className="relative w-64">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute" style={{ left: '12px', top: '10px' }} />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filtrar aplicativo..."
              className="search-input"
            />
          </div>

          {/* Right: Bulk Selection */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onSelectAll}
              disabled={enrichedApps.length === 0}
              className="text-xs text-cyan-400 hover:underline font-semibold"
            >
              Selecionar Todos
            </button>
            <span className="text-slate-600">•</span>
            <button
              type="button"
              onClick={onClearAll}
              disabled={selectedUpgradeIds.length === 0}
              className="text-xs text-slate-400 hover:underline"
            >
              Desmarcar Todos
            </button>
          </div>
        </div>

        {/* Content */}
        {scanningUpgrades ? (
          <div className="p-10 text-center text-sm text-slate-400 flex-1 flex flex-col items-center justify-center gap-3">
            <RefreshCw className="w-6 h-6 animate-spin text-cyan-400" />
            <span>Consultando versões instaladas no sistema via Winget...</span>
            <div className="scan-track w-64">
              <div className="scan-beam" />
            </div>
          </div>
        ) : filteredApps.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400 flex-1 flex items-center justify-center">
            <div>
              Nenhum aplicativo pendente listado ou clique em <strong>"Escanear Atualizações"</strong> para rodar a varredura completa.
            </div>
          </div>
        ) : (
          <div className="divide-y flex-1 overflow-y-auto" style={{ minHeight: 0 }}>
            {filteredApps.map(({ app, iconKind }) => {
              const isSelected = selectedUpgradeIds.includes(app.id);
              return (
                <div
                  key={app.id}
                  onClick={() => onToggleId(app.id)}
                  className={`px-5 py-3 flex items-center justify-between gap-4 cursor-pointer transition ${
                    isSelected ? 'bg-cyan-500/10' : 'hover:bg-slate-800/40'
                  }`}
                >
                  {/* Left: Checkbox + Unboxed App Icon + Name & Package ID */}
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleId(app.id);
                      }}
                      className="w-4 h-4 rounded flex items-center justify-center shrink-0 border transition-colors"
                      style={{
                        backgroundColor: isSelected ? '#00E1FF' : 'transparent',
                        borderColor: isSelected ? '#00E1FF' : 'rgba(148, 163, 184, 0.45)',
                        color: '#07090D'
                      }}
                      aria-label={`Selecionar ${app.name}`}
                    >
                      {isSelected && <Check className="w-3 h-3" strokeWidth={3} />}
                    </button>

                    {app.iconDataUrl ? (
                      <img
                        src={app.iconDataUrl}
                        alt={app.name}
                        className="w-8 h-8 object-contain shrink-0"
                      />
                    ) : (
                      renderFallbackIcon(iconKind)
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-white truncate">{app.name}</div>
                      <div className="text-[11px] text-slate-400 font-mono truncate">{app.id}</div>
                    </div>
                  </div>

                  {/* Right: Version Diff + Individual Action */}
                  <div className="flex items-center gap-3 shrink-0 text-xs">
                    <div className="flex items-center gap-1.5 font-mono">
                      <span className="px-2 py-0.5 rounded-md bg-slate-900/80 border border-slate-700/60 text-slate-300">
                        {app.currentVersion}
                      </span>
                      <span className="text-cyan-400 font-bold">→</span>
                      <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold">
                        {app.availableVersion}
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={isExecuting}
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpgradeOne(app.id);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-cyan-500/40 hover:bg-cyan-500/15 text-cyan-300 text-[11px] font-bold flex items-center gap-1.5 shrink-0"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Atualizar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
