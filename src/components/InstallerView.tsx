import React, { useMemo, useState } from 'react';
import { CheckSquare, Download, ExternalLink, Search, Square } from 'lucide-react';
import { INSTALLABLE_APPS } from '../data/catalog';

interface InstallerViewProps {
  selectedIds: string[];
  isExecuting: boolean;
  onToggleId: (id: string) => void;
  onSelectAll: () => void;
  onClearAll: () => void;
  onInstallSelected: () => void;
}

const CATEGORIES = [
  'Todas',
  'Navegadores & Comunicação',
  'Desenvolvimento',
  'Monitoramento de Hardware',
  'Produtividade & Office',
  'Design & Edição',
  'Jogos'
];

export function InstallerView({
  selectedIds,
  isExecuting,
  onToggleId,
  onSelectAll,
  onClearAll,
  onInstallSelected
}: InstallerViewProps) {
  const [categoryFilter, setCategoryFilter] = useState('Todas');
  const [query, setQuery] = useState('');

  const filteredApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    return INSTALLABLE_APPS.filter((a) => {
      const catMatch = categoryFilter === 'Todas' || a.category === categoryFilter;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q) ||
        a.wingetId.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, query]);

  return (
    <div className="space-y-5 tab-page">
      <div className="glass-card p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2.5">
            <Download className="w-5 h-5 text-cyan-400" />
            Instalador de Programas ({INSTALLABLE_APPS.length} Apps)
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Instalação silenciosa via Winget com fallback automático para o site oficial.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-64">
            <Search className="w-4 h-4 text-slate-500 absolute" style={{ left: '12px', top: '10px' }} />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar programa..."
              className="search-input"
            />
          </div>

          <button
            type="button"
            onClick={onSelectAll}
            className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
          >
            Selecionar Todos ({INSTALLABLE_APPS.length})
          </button>
          <button
            type="button"
            onClick={onClearAll}
            className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 text-xs font-semibold"
          >
            Limpar
          </button>
          <button
            type="button"
            onClick={onInstallSelected}
            disabled={isExecuting || selectedIds.length === 0}
            className="px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center gap-2 shadow-lg"
          >
            <Download className="w-4 h-4" />
            Instalar Selecionados ({selectedIds.length})
          </button>
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold ${
              categoryFilter === cat
                ? 'bg-cyan-500 text-slate-950 shadow-lg'
                : 'bg-slate-900/80 border border-slate-800 text-slate-300 hover:bg-slate-800'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Grid of Apps */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredApps.map((app) => {
          const isSelected = selectedIds.includes(app.id);
          return (
            <div
              key={app.id}
              onClick={() => onToggleId(app.id)}
              className={`glass-card glass-card-interactive p-5 flex flex-col justify-between ${
                isSelected ? 'glass-card-selected' : ''
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    {isSelected ? (
                      <CheckSquare className="w-4 h-4 text-cyan-400 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-500 shrink-0" />
                    )}
                    <h3 className="font-bold text-sm text-white">{app.name}</h3>
                  </div>
                  <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 font-semibold shrink-0">
                    {app.category}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-2 leading-relaxed">{app.description}</p>
                {app.note && (
                  <p className="text-[11px] text-amber-300 mt-1.5 font-medium">Nota: {app.note}</p>
                )}
              </div>

              <div className="mt-4 pt-3 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-500">
                <span className="font-mono truncate">{app.wingetId}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    window.mwApi.openSystemUri(app.fallbackUrl);
                  }}
                  className="text-cyan-400 hover:underline font-semibold flex items-center gap-1 shrink-0"
                >
                  Site Oficial <ExternalLink className="w-3 h-3" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
