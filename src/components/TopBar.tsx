import React from 'react';
import { SystemInfo } from '../types/ipc';
import { HqTechLogo } from './HqTechLogo';

interface TopBarProps {
  pageTitle: string;
  showBrand?: boolean;
  sysInfo: SystemInfo | null;
}

export function TopBar({ pageTitle, showBrand = false, sysInfo }: TopBarProps) {
  return (
    <header
      className="px-8 py-2.5 border-b"
      style={{
        WebkitAppRegion: 'drag',
        background: 'rgba(9, 12, 17, 0.85)',
        backdropFilter: 'blur(14px)',
        borderColor: 'rgba(148, 163, 184, 0.12)'
      } as React.CSSProperties}
    >
      <div
        className="content-container flex items-center justify-between gap-4"
        style={{ paddingRight: '136px' }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {showBrand ? (
            <HqTechLogo compact height={22} />
          ) : (
            <span
              className="telemetry-dot shrink-0"
              style={{ backgroundColor: sysInfo ? '#00E1FF' : '#64748b' }}
            />
          )}
          <span className="text-sm font-bold text-white tracking-tight font-display truncate">
            {pageTitle}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
          <span
            className="text-[11px] font-mono text-slate-300 px-3 py-0.5 rounded-full border"
            style={{
              backgroundColor: 'rgba(15, 23, 42, 0.72)',
              borderColor: 'rgba(148, 163, 184, 0.2)'
            }}
          >
            {sysInfo ? `${sysInfo.osName} • Build ${sysInfo.osBuild}` : 'Carregando sistema...'}
          </span>

          {sysInfo && (
            <span
              className={`text-[11px] font-mono font-semibold px-2.5 py-0.5 rounded-full border ${
                sysInfo.isAdmin
                  ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                  : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
              }`}
            >
              {sysInfo.isAdmin ? 'Privilégio: Admin' : 'Modo Padrão'}
            </span>
          )}
        </div>
      </div>
    </header>
  );
}
