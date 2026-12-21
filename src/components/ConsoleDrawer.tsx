import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, Trash2 } from 'lucide-react';
import { TaskProgressEvent } from '../types/ipc';

interface ConsoleDrawerProps {
  currentProgress: TaskProgressEvent | null;
  consoleLogs: string[];
  isExecuting: boolean;
  rightSummary?: string;
  onClearLogs: () => void;
}

type LogLevel = 'INFO' | 'OK' | 'WARN' | 'ERR';
type LogFilter = 'all' | 'warn' | 'err';

interface TimedLogEntry {
  id: number;
  time: string;
  level: LogLevel;
  message: string;
}

function classifyLog(line: string): LogLevel {
  if (line.includes('✖') || line.includes('Erro:') || line.includes('[ERR]') || line.includes('[ERRO]')) {
    return 'ERR';
  }
  if (line.includes('⚠') || line.includes('[AVISO]') || line.includes('Fallback') || line.includes('[WARN]')) {
    return 'WARN';
  }
  if (line.includes('✔') || line.includes('[OK]')) {
    return 'OK';
  }
  return 'INFO';
}

function formatNowTime(): string {
  const now = new Date();
  return now.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  });
}

const LEVEL_BADGE_CLASS: Record<LogLevel, string> = {
  INFO: 'text-cyan-300 bg-cyan-500/10 border-cyan-500/25',
  OK: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30',
  WARN: 'text-amber-300 bg-amber-500/15 border-amber-500/30',
  ERR: 'text-rose-400 bg-rose-500/15 border-rose-500/30'
};

export function ConsoleDrawer({
  currentProgress,
  consoleLogs,
  isExecuting,
  rightSummary,
  onClearLogs
}: ConsoleDrawerProps) {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const [filter, setFilter] = useState<LogFilter>('all');
  const [entries, setEntries] = useState<TimedLogEntry[]>([]);
  const logContainerRef = useRef<HTMLDivElement | null>(null);
  const prevExecutingRef = useRef(isExecuting);

  // Auto-expand when a task starts executing
  useEffect(() => {
    if (!prevExecutingRef.current && isExecuting) {
      setExpanded(true);
    }
    prevExecutingRef.current = isExecuting;
  }, [isExecuting]);

  // Synchronize incoming consoleLogs with timestamps
  useEffect(() => {
    if (consoleLogs.length === 0) {
      setEntries([]);
      return;
    }

    setEntries((prev) => {
      if (consoleLogs.length <= prev.length) {
        return consoleLogs.map((line, idx) => ({
          id: idx,
          time: prev[idx]?.time || formatNowTime(),
          level: classifyLog(line),
          message: line
        }));
      }
      const next = [...prev];
      const nowStr = formatNowTime();
      for (let i = prev.length; i < consoleLogs.length; i++) {
        next.push({
          id: i,
          time: nowStr,
          level: classifyLog(consoleLogs[i]),
          message: consoleLogs[i]
        });
      }
      return next;
    });
  }, [consoleLogs]);

  useEffect(() => {
    if (expanded && logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [entries, expanded, filter]);

  const progressPercent = currentProgress
    ? Math.min(100, Math.round((currentProgress.stepIndex / Math.max(1, currentProgress.totalSteps)) * 100))
    : 0;

  const hasError =
    currentProgress?.status === 'error' || entries.some((entry) => entry.level === 'ERR');

  const warnCount = useMemo(() => entries.filter((e) => e.level === 'WARN').length, [entries]);
  const errCount = useMemo(() => entries.filter((e) => e.level === 'ERR').length, [entries]);

  const filteredEntries = useMemo(() => {
    if (filter === 'warn') return entries.filter((e) => e.level === 'WARN');
    if (filter === 'err') return entries.filter((e) => e.level === 'ERR');
    return entries;
  }, [entries, filter]);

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

  const statusSummary = isExecuting && currentProgress
    ? `${currentProgress.currentTitle}... ${progressPercent}%`
    : currentProgress?.status === 'error'
    ? `HQ_TECH > Erro na etapa: ${currentProgress.currentTitle}`
    : consoleLogs.length > 0 && currentProgress?.status === 'completed'
    ? `HQ_TECH > Concluído (${consoleLogs.length} registros).`
    : 'HQ_TECH > Pronto. Aguardando comandos...';

  const statusDotColor = isExecuting ? '#00E1FF' : hasError ? '#f43f5e' : '#10b981';

  return (
    <footer
      className="relative shrink-0 transition-all"
      style={{
        backgroundColor: '#0A0F14',
        borderTop: `1px solid ${isExecuting ? 'rgba(0, 225, 255, 0.35)' : 'rgba(148, 163, 184, 0.14)'}`
      }}
    >
      {/* Ultra-thin top progress bar during execution */}
      {isExecuting && (
        <div
          className="absolute top-0 left-0 right-0 overflow-hidden"
          style={{ height: '2px', backgroundColor: 'rgba(148, 163, 184, 0.12)' }}
        >
          <div
            className="h-full progress-shimmer transition-all"
            style={{ width: `${Math.max(6, progressPercent)}%` }}
          />
        </div>
      )}

      {/* Expanded Drawer */}
      {expanded && (
        <div
          className="border-b flex flex-col"
          style={{
            height: '220px',
            borderColor: 'rgba(148, 163, 184, 0.12)',
            backgroundColor: '#070B0F'
          }}
        >
          {/* Mini Toolbar */}
          <div
            className="px-8 py-2 flex items-center justify-between gap-3 border-b shrink-0"
            style={{ borderColor: 'rgba(148, 163, 184, 0.1)', backgroundColor: '#0A0F14' }}
          >
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFilter('all')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                  filter === 'all'
                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                Tudo ({entries.length})
              </button>
              <button
                type="button"
                onClick={() => setFilter('warn')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                  filter === 'warn'
                    ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                Avisos {warnCount > 0 ? `(${warnCount})` : ''}
              </button>
              <button
                type="button"
                onClick={() => setFilter('err')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                  filter === 'err'
                    ? 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                Erros {errCount > 0 ? `(${errCount})` : ''}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={consoleLogs.length === 0}
                onClick={handleCopyLogs}
                className="px-2.5 py-1 rounded-md text-[11px] font-semibold text-slate-300 hover:text-white hover:bg-slate-800/70 flex items-center gap-1.5 border border-slate-700/50"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                {copied ? 'Copiado' : 'Copiar'}
              </button>
              <button
                type="button"
                disabled={consoleLogs.length === 0}
                onClick={onClearLogs}
                className="px-2.5 py-1 rounded-md text-[11px] font-semibold text-slate-300 hover:text-white hover:bg-slate-800/70 flex items-center gap-1.5 border border-slate-700/50"
              >
                <Trash2 className="w-3 h-3" />
                Limpar
              </button>
            </div>
          </div>

          {/* Log Lines */}
          <div
            ref={logContainerRef}
            className="flex-1 px-8 py-2.5 overflow-y-auto space-y-1 text-[11px]"
            style={{
              fontFamily: "'JetBrains Mono', 'Cascadia Code', 'IBM Plex Mono', Consolas, monospace"
            }}
          >
            {filteredEntries.length === 0 ? (
              <div className="text-slate-400 py-2">
                {entries.length === 0
                  ? 'Nenhum comando executado nesta sessão.'
                  : 'Nenhum registro corresponde ao filtro selecionado.'}
              </div>
            ) : (
              filteredEntries.map((entry) => (
                <div key={entry.id} className="flex items-start gap-2.5 leading-relaxed">
                  <span className="text-slate-500 shrink-0 select-none">[{entry.time}]</span>
                  <span
                    className={`px-1.5 py-0 rounded text-[10px] font-bold border shrink-0 select-none ${LEVEL_BADGE_CLASS[entry.level]}`}
                  >
                    {entry.level}
                  </span>
                  <span className="text-slate-200 break-all" style={{ color: '#E2E8F0' }}>
                    {entry.message}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Collapsed / Status Bar */}
      <div className="px-8 flex items-center justify-between gap-4" style={{ height: '40px' }}>
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${isExecuting ? 'animate-pulse' : ''}`}
            style={{
              backgroundColor: statusDotColor,
              boxShadow: `0 0 8px ${statusDotColor}88`
            }}
          />
          <span
            className="text-xs truncate"
            style={{
              fontFamily: "'JetBrains Mono', 'Cascadia Code', 'IBM Plex Mono', Consolas, monospace",
              color: isExecuting ? '#00E1FF' : '#CBD5E1'
            }}
          >
            {statusSummary}
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {rightSummary && (
            <span className="text-[11px] font-mono text-slate-400">
              {rightSummary}
            </span>
          )}
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="px-2 py-1 rounded-md text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-800/50 flex items-center gap-1 shrink-0"
          >
            Console
            {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    </footer>
  );
}
