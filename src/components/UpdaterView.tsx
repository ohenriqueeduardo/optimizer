import React, { useMemo, useState } from 'react';
import { CheckSquare, ExternalLink, Play, RefreshCw, Search, Square, Store, Zap } from 'lucide-react';
import { UpgradableApp } from '../types/ipc';

interface UpdaterViewProps {
  upgradableApps: UpgradableApp[];
  selectedUpgradeIds: string[];
  scanningUpgrades: boolean;
  isExecuting: boolean;
  includeMsStoreTrigger: boolean;
  onToggleMsStore: (checked: boolean) => void;
  onScanUpgradableApps: () => void;
  onToggleId: (id: string) => void;
  onSelectAll: () => void;
  onClearAll: () => void;
  onUpgradeSelected: () => void;
  onUpgradeAll: () => void;
}

export function UpdaterView({
  upgradableApps,
  selectedUpgradeIds,
  scanningUpgrades,
  isExecuting,
  includeMsStoreTrigger,
  onToggleMsStore,
  onScanUpgradableApps,
  onToggleId,
  onSelectAll,
  onClearAll,
  onUpgradeSelected,
  onUpgradeAll
}: UpdaterViewProps) {
  const [query, setQuery] = useState('');

  const filteredApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return upgradableApps;
    return upgradableApps.filter(
      (a) => a.name.toLowerCase().includes(q) || a.id.toLowerCase().includes(q)
    );
  }, [upgradableApps, query]);

  return (
    <div className="space-y-5 tab-page">
      <div className="glass-card p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2.5">
            <RefreshCw className="w-5 h-5 text-emerald-400" />
            Atualizador Universal de Aplicativos
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Atualiza programas via Winget (<code>--include-unknown</code>) e Microsoft Store.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onScanUpgradableApps}
            disabled={scanningUpgrades || isExecuting}
            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${scanningUpgrades ? 'animate-spin text-cyan-400' : ''}`} />
            {scanningUpgrades ? 'Escaneando PC...' : 'Escanear Atualizações'}
          </button>
          <button
            type="button"
            onClick={onUpgradeSelected}
            disabled={isExecuting || selectedUpgradeIds.length === 0}
            className="px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold flex items-center gap-2"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Atualizar Selecionados ({selectedUpgradeIds.length})
          </button>
          <button
            type="button"
            onClick={onUpgradeAll}
            disabled={isExecuting}
            className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold flex items-center gap-2 shadow-lg"
          >
            <Zap className="w-4 h-4" />
            Atualizar TUDO Automaticamente
          </button>
        </div>
      </div>

      {/* Multi-channel triggers */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="glass-card p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-bold text-white">1. Repositório Winget & MSStore</div>
            <div className="text-[11px] text-slate-400">
              Atualiza todos os apps Win32, .MSI, .EXE e Store listados
            </div>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold">
            Ativo
          </span>
        </div>

        <div className="glass-card p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-bold text-white">2. Motor Nativo Microsoft Store (MDM CIM)</div>
            <div className="text-[11px] text-slate-400">
              Força a Microsoft Store a buscar e baixar updates de apps UWP
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.mwApi.openSystemUri('ms-windows-store://downloadsandupdates')}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-semibold flex items-center gap-1"
            >
              Loja <Store className="w-3 h-3" />
            </button>
            <input
              type="checkbox"
              checked={includeMsStoreTrigger}
              onChange={(e) => onToggleMsStore(e.target.checked)}
              className="w-4 h-4 accent-cyan-500 cursor-pointer"
            />
          </div>
        </div>

        <div className="glass-card p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-bold text-white">3. Windows Update & Runtimes (.NET/VC++)</div>
            <div className="text-[11px] text-slate-400">
              Verifica pacotes da Microsoft e componentes do sistema
            </div>
          </div>
          <button
            type="button"
            onClick={() => window.mwApi.openSystemUri('ms-settings:windowsupdate')}
            className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-semibold flex items-center gap-1"
          >
            Abrir <ExternalLink className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Upgradable Apps Table */}
      <div className="glass-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-bold text-slate-200">
            Aplicativos com Nova Versão Disponível ({filteredApps.length})
          </span>

          <div className="flex items-center gap-3">
            {upgradableApps.length > 0 && (
              <>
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
                <button
                  type="button"
                  onClick={onSelectAll}
                  className="text-xs text-cyan-400 hover:underline font-semibold"
                >
                  Marcar Todos
                </button>
                <span className="text-slate-600">•</span>
                <button type="button" onClick={onClearAll} className="text-xs text-slate-400 hover:underline">
                  Desmarcar Todos
                </button>
              </>
            )}
          </div>
        </div>

        {scanningUpgrades ? (
          <div className="p-10 text-center text-sm text-slate-400 flex flex-col items-center gap-2.5">
            <RefreshCw className="w-6 h-6 animate-spin text-cyan-400" />
            <span>Consultando versões instaladas no sistema via Winget...</span>
          </div>
        ) : filteredApps.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            Nenhum aplicativo pendente listado ou clique em <strong>"Escanear Atualizações"</strong> /{' '}
            <strong>"Atualizar TUDO Automaticamente"</strong> para rodar a varredura completa.
          </div>
        ) : (
          <div className="divide-y max-h-80 overflow-y-auto">
            {filteredApps.map((app) => {
              const isSelected = selectedUpgradeIds.includes(app.id);
              return (
                <div
                  key={app.id}
                  onClick={() => onToggleId(app.id)}
                  className={`px-5 py-3.5 flex items-center justify-between gap-4 cursor-pointer transition ${
                    isSelected ? 'bg-cyan-500/10' : 'hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {isSelected ? (
                      <CheckSquare className="w-4 h-4 text-cyan-400 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-500 shrink-0" />
                    )}
                    <div className="truncate">
                      <div className="text-xs font-bold text-white truncate">{app.name}</div>
                      <div className="text-[11px] text-slate-400 font-mono">{app.id}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 text-xs">
                    <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-400 font-mono">
                      {app.currentVersion}
                    </span>
                    <span className="text-cyan-400 font-bold">→</span>
                    <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-mono font-semibold">
                      {app.availableVersion}
                    </span>
                    <span className="text-[10px] uppercase px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-semibold">
                      {app.source}
                    </span>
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
