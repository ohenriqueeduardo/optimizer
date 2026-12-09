import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckSquare,
  FolderX,
  RefreshCw,
  Search,
  Square,
  Trash2
} from 'lucide-react';
import { InstalledAppItem } from '../types/ipc';

interface UninstallerViewProps {
  installedApps: InstalledAppItem[];
  selectedIds: string[];
  scanning: boolean;
  isExecuting: boolean;
  onScanInstalledApps: () => void;
  onToggleId: (id: string) => void;
  onSelectIds: (ids: string[]) => void;
  onClearAll: () => void;
  onUninstallSelected: (cleanLeftovers: boolean) => void;
}

type CategoryFilter = 'all' | InstalledAppItem['category'];

function formatSize(sizeMB: number): string {
  if (sizeMB <= 0) return '—';
  if (sizeMB >= 1024) return `${(sizeMB / 1024).toFixed(2)} GB`;
  return `${sizeMB.toFixed(0)} MB`;
}

export function UninstallerView({
  installedApps,
  selectedIds,
  scanning,
  isExecuting,
  onScanInstalledApps,
  onToggleId,
  onSelectIds,
  onClearAll,
  onUninstallSelected
}: UninstallerViewProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [cleanLeftovers, setCleanLeftovers] = useState(true);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const filteredApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    return installedApps
      .filter((app) => {
        if (category !== 'all' && app.category !== category) return false;
        if (!q) return true;
        return (
          app.name.toLowerCase().includes(q) ||
          app.publisher.toLowerCase().includes(q) ||
          app.installLocation.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (b.sizeMB !== a.sizeMB) return b.sizeMB - a.sizeMB;
        return a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' });
      });
  }, [installedApps, category, query]);

  const counts = useMemo(
    () => ({
      all: installedApps.length,
      Programa: installedApps.filter((a) => a.category === 'Programa').length,
      'Jogo / Launcher': installedApps.filter((a) => a.category === 'Jogo / Launcher').length,
      'Microsoft Store': installedApps.filter((a) => a.category === 'Microsoft Store').length
    }),
    [installedApps]
  );

  const selectedApps = useMemo(
    () => installedApps.filter((a) => selectedIds.includes(a.id)),
    [installedApps, selectedIds]
  );

  return (
    <div className="h-full flex flex-col gap-4 tab-page" style={{ minHeight: 0 }}>
      {/* Header Card */}
      <div className="glass-card p-5 flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div>
          <h2 className="text-lg font-bold text-cyan-300 flex items-center gap-2.5">
            <Trash2 className="w-5 h-5 text-rose-400" />
            Desinstalador de Programas & Jogos ({installedApps.length})
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Remove programas Win32, jogos/launchers e apps da Microsoft Store com limpeza de pastas residuais.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setCleanLeftovers((prev) => !prev)}
            className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 transition ${
              cleanLeftovers
                ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-300'
                : 'bg-slate-900/70 border-slate-700 text-slate-400'
            }`}
            title="Apaga pastas residuais em Arquivos de Programas, AppData, ProgramData e Saved Games"
          >
            <FolderX className="w-4 h-4" />
            Limpar Resquícios: {cleanLeftovers ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            onClick={onScanInstalledApps}
            disabled={scanning || isExecuting}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${scanning ? 'animate-spin text-cyan-400' : ''}`} />
            {scanning ? 'Escaneando...' : 'Atualizar Lista'}
          </button>

          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            disabled={isExecuting || selectedIds.length === 0}
            className="px-4 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/50 text-rose-200 text-xs font-bold flex items-center gap-2"
          >
            <Trash2 className="w-4 h-4" />
            Desinstalar Selecionados ({selectedIds.length})
          </button>
        </div>
      </div>

      {/* Main List Card */}
      <div className="glass-card overflow-hidden flex-1 flex flex-col" style={{ minHeight: 0 }}>
        <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: 'all', label: `Todos (${counts.all})` },
                { key: 'Programa', label: `Programas (${counts.Programa})` },
                { key: 'Jogo / Launcher', label: `Jogos (${counts['Jogo / Launcher']})` },
                { key: 'Microsoft Store', label: `Store (${counts['Microsoft Store']})` }
              ] as { key: CategoryFilter; label: string }[]
            ).map((tab) => {
              const active = category === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setCategory(tab.key)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                    active
                      ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-300'
                      : 'bg-slate-950/50 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3">
            <div className="relative w-64">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute" style={{ left: '12px', top: '10px' }} />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filtrar app, jogo ou fabricante..."
                className="search-input"
              />
            </div>

            {filteredApps.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => onSelectIds(filteredApps.map((a) => a.id))}
                  className="text-xs text-cyan-400 hover:underline font-semibold"
                >
                  Marcar Visíveis
                </button>
                <span className="text-slate-600">•</span>
                <button type="button" onClick={onClearAll} className="text-xs text-slate-400 hover:underline">
                  Limpar
                </button>
              </>
            )}
          </div>
        </div>

        {scanning ? (
          <div className="p-10 text-center text-sm text-slate-400 flex-1 flex flex-col items-center justify-center gap-2.5">
            <RefreshCw className="w-6 h-6 animate-spin text-cyan-400" />
            <span>Varrendo registro do Windows e pacotes da Microsoft Store...</span>
          </div>
        ) : filteredApps.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400 flex-1 flex items-center justify-center">
            Nenhum aplicativo encontrado para este filtro.
          </div>
        ) : (
          <div className="divide-y flex-1 overflow-y-auto" style={{ minHeight: 0 }}>
            {filteredApps.map((app) => {
              const isSelected = selectedIds.includes(app.id);
              const catBadge =
                app.category === 'Jogo / Launcher'
                  ? 'bg-purple-500/15 text-purple-300 border-purple-500/30'
                  : app.category === 'Microsoft Store'
                    ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                    : 'bg-slate-800 text-slate-300 border-slate-700';

              return (
                <div
                  key={app.id}
                  onClick={() => onToggleId(app.id)}
                  className={`px-5 py-3 flex items-center justify-between gap-4 cursor-pointer transition ${
                    isSelected ? 'bg-rose-500/10' : 'hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {isSelected ? (
                      <CheckSquare className="w-4 h-4 text-rose-400 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-500 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-white truncate">{app.name}</span>
                        {app.version && (
                          <span className="text-[10px] font-mono text-slate-400 shrink-0">v{app.version}</span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {app.publisher || 'Fabricante não informado'}
                        {app.installLocation ? ` • ${app.installLocation}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0 text-xs">
                    <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                      {formatSize(app.sizeMB)}
                    </span>
                    <span className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${catBadge}`}>
                      {app.category}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Confirmation Modal */}
      {confirmOpen && (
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
          <div className="glass-card p-6 w-full space-y-4" style={{ maxWidth: '480px' }}>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center text-rose-400 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-100">
                  Confirmar Desinstalação ({selectedApps.length})
                </h3>
                <p className="text-xs text-slate-400">
                  {cleanLeftovers
                    ? 'O desinstalador oficial será executado e as pastas residuais serão apagadas.'
                    : 'Apenas o desinstalador oficial será executado (sem apagar pastas residuais).'}
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 max-h-40 overflow-y-auto space-y-1 text-xs text-slate-200">
              {selectedApps.map((a) => (
                <div key={a.id} className="truncate">
                  • {a.name}
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="flex-1 py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmOpen(false);
                  onUninstallSelected(cleanLeftovers);
                }}
                className="flex-1 py-2.5 px-4 rounded-xl bg-rose-500/25 hover:bg-rose-500/35 border border-rose-500/50 text-rose-200 text-xs font-bold flex items-center justify-center gap-2"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Desinstalar Agora
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
