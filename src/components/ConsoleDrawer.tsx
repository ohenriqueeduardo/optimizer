import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Terminal, Trash2 } from 'lucide-react';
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
  const logContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [consoleLogs]);

  const progressPercent = currentProgress
    ? Math.min(100, Math.round((currentProgress.stepIndex / Math.max(1, currentProgress.totalSteps)) * 100))
    : 0;

  return (
    <footer className="bg-slate-900/90 border-t border-slate-800/90 px-8 py-3">
      <div className="content-container">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-300">
            <Terminal className={`w-4 h-4 ${isExecuting ? 'text-emerald-400 animate-pulse' : 'text-cyan-400'}`} />
            <span>
              {currentProgress
                ? `${currentProgress.currentTitle} (${currentProgress.stepIndex}/${currentProgress.totalSteps} • ${progressPercent}%)`
                : 'Console de Execução em Tempo Real — Pronto'}
            </span>
          </div>

          <div className="flex items-center gap-3">
            {consoleLogs.length > 0 && (
              <button
                type="button"
                onClick={onClearLogs}
                className="text-[11px] text-slate-400 hover:text-slate-200 font-semibold flex items-center gap-1"
              >
                <Trash2 className="w-3 h-3" />
                Limpar
              </button>
            )}
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="text-[11px] text-cyan-400 hover:text-cyan-300 font-semibold flex items-center gap-1"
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
                isExecuting ? 'progress-shimmer' : 'bg-gradient-to-r from-emerald-500 to-cyan-500'
              }`}
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        )}

        <div
          ref={logContainerRef}
          className={`${
            expanded ? 'h-40' : 'h-24'
          } rounded-xl bg-slate-950/90 border border-slate-800/90 p-3 overflow-y-auto font-mono text-[11px] text-slate-300 space-y-1 transition-all`}
        >
          {consoleLogs.length === 0 ? (
            <div className="text-slate-500">Pronto. Aguardando execução de comandos.</div>
          ) : (
            consoleLogs.map((line, i) => (
              <div
                key={i}
                className={
                  line.includes('✔') || line.includes('[OK]')
                    ? 'text-emerald-400'
                    : line.includes('⚠') || line.includes('[AVISO]')
                    ? 'text-amber-300'
                    : line.includes('[SIMULADO]') || line.includes('SIMULAÇÃO')
                    ? 'text-cyan-300'
                    : 'text-slate-300'
                }
              >
                {line}
              </div>
            ))
          )}
        </div>
      </div>
    </footer>
  );
}
