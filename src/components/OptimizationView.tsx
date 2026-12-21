import React, { useMemo, useState } from 'react';
import { CheckSquare, Play, Search, Square } from 'lucide-react';
import { OptimizationTask } from '../types/ipc';

interface OptimizationViewProps {
  mode: 'weekly' | 'deep';
  tasks: OptimizationTask[];
  selectedIds: string[];
  isExecuting: boolean;
  simulateMode: boolean;
  onToggle: (id: string) => void;
  onSelectAll: () => void;
  onSelectRecommended: () => void;
  onClearAll: () => void;
  onExecute: () => void;
}

export function OptimizationView({
  mode,
  tasks,
  selectedIds,
  isExecuting,
  simulateMode,
  onToggle,
  onSelectAll,
  onSelectRecommended,
  onClearAll,
  onExecute
}: OptimizationViewProps) {
  const [query, setQuery] = useState('');

  const filteredTasks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tasks;
    return tasks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q)
    );
  }, [tasks, query]);

  return (
    <div className="space-y-5 tab-page">
      <div className="glass-card p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-lg font-bold text-white">
              {mode === 'weekly'
                ? 'Modo 1: Otimização e Manutenção Semanal'
                : 'Modo 2: Otimização Profunda (Período Maior / Pós-Formatação)'}
            </h2>
            <span
              className={`text-xs px-3 py-0.5 rounded-full font-bold ${
                mode === 'weekly'
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                  : 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
              }`}
            >
              {selectedIds.length} de {tasks.length} selecionados
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            {mode === 'weekly'
              ? 'Selecione os itens de limpeza e manutenção semanal.'
              : 'Selecione os ajustes de RAM, Serviços, GPEdit, IA, Edge, Gaming e Xbox/TCUI.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-64">
            <Search className="w-4 h-4 text-slate-500 absolute" style={{ left: '12px', top: '10px' }} />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filtrar otimizações..."
              className="search-input"
            />
          </div>

          <button
            type="button"
            onClick={onSelectRecommended}
            className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-bold"
          >
            Mais Úteis
          </button>
          <button
            type="button"
            onClick={onSelectAll}
            className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
          >
            Marcar Todos
          </button>
          <button
            type="button"
            onClick={onClearAll}
            className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 text-xs font-semibold"
          >
            Desmarcar
          </button>
          <button
            type="button"
            onClick={onExecute}
            disabled={isExecuting || selectedIds.length === 0}
            className={`px-5 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 shadow-lg ${
              mode === 'weekly'
                ? 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
                : 'bg-purple-500 hover:bg-purple-400 text-white'
            }`}
          >
            <Play className="w-4 h-4 fill-current" />
            {simulateMode ? 'Simular Selecionados' : 'Aplicar Selecionados'} ({selectedIds.length})
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredTasks.map((task, idx) => {
          const isSelected = selectedIds.includes(task.id);
          return (
            <div
              key={task.id}
              onClick={() => onToggle(task.id)}
              className={`glass-card glass-card-interactive stagger-in p-5 flex flex-col justify-between ${
                isSelected ? 'glass-card-selected' : ''
              }`}
              style={{ '--stagger': Math.min(idx, 6) } as React.CSSProperties}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[11px] font-semibold text-cyan-400">
                    {task.category}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {task.recommended && (
                      <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-bold">
                        Recomendado
                      </span>
                    )}
                    <span
                      className={`text-[10px] px-2.5 py-0.5 rounded-full font-bold ${
                        task.impact === 'Crítico'
                          ? 'bg-purple-500/20 text-purple-300'
                          : task.impact === 'Alto'
                          ? 'bg-cyan-500/20 text-cyan-300'
                          : task.impact === 'Segurança'
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      Impacto: {task.impact}
                    </span>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  {isSelected ? (
                    <CheckSquare className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                  ) : (
                    <Square className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <h3 className="font-bold text-sm text-white">{task.title}</h3>
                    <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{task.description}</p>
                  </div>
                </div>
              </div>

              <div className="mt-4 pt-2.5 border-t border-slate-800/70 flex items-center justify-between text-[11px] text-slate-500">
                <span>{task.commands.length} comando(s) em lote</span>
                <span>{task.requiresAdmin ? 'Requer Administrador' : 'Privilégio Padrão'}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
