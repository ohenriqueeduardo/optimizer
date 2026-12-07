import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, Terminal, Trash2 } from 'lucide-react';
import { TaskProgressEvent } from '../types/ipc';

interface ConsoleDrawerProps {
  currentProgress: TaskProgressEvent | null;
  consoleLogs: string[];
  isExecuting: boolean;
  onClearLogs: () => void;
}

export function ConsoleDrawer({
  currentProgress,
  consoleLogs,
  isExecuting,
  onClearLogs
}: ConsoleDrawerProps) {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const logContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [consoleLogs]);

  const progressPercent = currentProgress
    ? Math.min(100, Math.round((currentProgress.stepIndex / Math.max(1, currentProgress.totalSteps)) * 100))
    : 0;

  const statusBadge = isExecuting
    ? { label: 'EXECUTANDO', cls: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40', dot: 'bg-cyan-500 animate-pulse' }
    : currentProgress?.status === 'error'
    ? { label: 'ERRO', cls: 'bg-rose-500/15 text-rose-200 border-rose-500/40', dot: 'bg-rose-500' }
    : currentProgress?.status === 'completed'
    ? { label: 'CONCLUÍDO', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30', dot: 'bg-emerald-500' }
    : { label: 'STANDBY', cls: 'bg-slate-800/80 text-slate-400 border-slate-700/60', dot: 'bg-slate-500' };

  async function handleCopyLogs() {
    if (consoleLogs.length === 0) return;
    try {
      await navigator.clipboard.writeText(consoleLogs.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  }

  return (
    <footer
      className="border-t px-8 py-3"
      style={{
        background: 'linear-gradient(180deg, rgba(16, 19, 24, 0.96) 0%, rgba(11, 13, 16, 0.99) 100%)',
        borderColor: 'rgba(0, 200, 232, 0.2)'
      }}
    >
      <div className="content-container">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-300 shrink-0">
              <Terminal className="w-3.5 h-3.5" />
            </div>
            <span
              className={`px-2 py-0.5 rounded-full border text-[10px] font-mono font-bold flex items-center gap-1.5 shrink-0 ${statusBadge.cls}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${statusBadge.dot}`} />
              {statusBadge.label}
            </span>
            <span className="text-xs font-bold text-white truncate font-display">
              {currentProgress ? currentProgress.currentTitle : 'Terminal de Execução em Tempo Real'}
            </span>
            {currentProgress && (
              <span className="text-[11px] font-mono text-cyan-300 shrink-0 tabular-nums">
                [{currentProgress.stepIndex}/{currentProgress.totalSteps} • {progressPercent}%]
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {consoleLogs.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleCopyLogs}
                  className="px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 text-[11px] font-semibold flex items-center gap-1 border border-slate-700/60"
                >
                  {copied ? <Check className="w-3 h-3 text-cyan-300" /> : <Copy className="w-3 h-3" />}
                  {copied ? 'Copiado' : 'Copiar'}
                </button>
                <button
                  type="button"
                  onClick={onClearLogs}
                  className="px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 text-[11px] font-semibold flex items-center gap-1 border border-slate-700/60"
                >
                  <Trash2 className="w-3 h-3" />
                  Limpar
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 text-[11px] font-semibold flex items-center gap-1"
            >
              {expanded ? (
                <>
                  Recolher <ChevronDown className="w-3.5 h-3.5" />
                </>
              ) : (
                <>
                  Expandir <ChevronUp className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
        </div>

        {currentProgress && (
          <div className="w-full h-1.5 rounded-full bg-slate-800 mb-2 overflow-hidden">
            <div
              className={`h-full transition-all ${
                isExecuting ? 'progress-shimmer' : 'bg-gradient-to-r from-cyan-500 to-blue-500'
              }`}
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        )}

        <div
          ref={logContainerRef}
          className="rounded-xl p-3 overflow-y-auto font-mono text-[11px] space-y-1 transition-all"
          style={{
            height: expanded ? '216px' : '92px',
            backgroundColor: '#07090C',
            border: '1px solid rgba(52, 56, 61, 0.85)',
            boxShadow: 'inset 0 2px 10px rgba(0, 0, 0, 0.6)'
          }}
        >
          {consoleLogs.length === 0 ? (
            <div className="text-slate-500 flex items-center gap-2">
              <span className="text-cyan-400 font-bold">HQ_TECH &gt;</span>
              <span>Pronto. Aguardando execução de comandos...</span>
            </div>
          ) : (
            consoleLogs.map((line, i) => {
              const isHeader = line.startsWith('===') && line.endsWith('===');
              const isSuccess = line.includes('✔') || line.includes('[OK]');
              const isWarning = line.includes('⚠') || line.includes('[AVISO]') || line.includes('Fallback');
              const isError = line.includes('✖') || line.includes('Erro:');
              const lineCls = isHeader
                ? 'text-cyan-300 font-bold'
                : isSuccess
                ? 'text-emerald-400'
                : isWarning
                ? 'text-amber-300'
                : isError
                ? 'text-rose-400'
                : 'text-slate-300';

              return (
                <div key={i} className={`flex items-start gap-2.5 leading-relaxed ${lineCls}`}>
                  <span className="text-slate-600 select-none shrink-0" style={{ minWidth: '24px' }}>
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span className="break-all">{line}</span>
                </div>
              );
            })
          )}
        </div>
      </div>
    </footer>
  );
}
