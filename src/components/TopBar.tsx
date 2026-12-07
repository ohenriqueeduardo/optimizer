import React from 'react';
import { SystemInfo } from '../types/ipc';

interface TopBarProps {
  pageTitle: string;
  sysInfo: SystemInfo | null;
}

export function TopBar({ pageTitle, sysInfo }: TopBarProps) {
  return (
    <header
      className="bg-slate-900/60 border-b border-slate-800/80 px-8 py-2.5"
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
    >
      <div className="content-container flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="text-sm font-bold text-cyan-300 tracking-tight font-display">{pageTitle}</span>
          <span className="text-slate-600">•</span>
          <span className="text-xs text-slate-400 font-mono">
            {sysInfo ? `${sysInfo.osName} (Build ${sysInfo.osBuild})` : 'Carregando sistema...'}
          </span>
        </div>
      </div>
    </header>
  );
}
