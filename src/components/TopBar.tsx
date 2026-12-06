import React from 'react';
import { AlertTriangle, CheckCircle2, ExternalLink, RefreshCw, Wrench } from 'lucide-react';
import { SystemInfo, WindowsUpdateStatus } from '../types/ipc';

interface TopBarProps {
  pageTitle: string;
  sysInfo: SystemInfo | null;
  wuStatus: WindowsUpdateStatus | null;
  wuLoading: boolean;
  driverLoading: boolean;
  hasWindowsUpdates: boolean;
  hasDriverAlerts: boolean;
  onOpenDriversTab: () => void;
  onRefreshAll: () => void;
}

export function TopBar({
  pageTitle,
  sysInfo,
  wuStatus,
  wuLoading,
  driverLoading,
  hasWindowsUpdates,
  hasDriverAlerts,
  onOpenDriversTab,
  onRefreshAll
}: TopBarProps) {
  return (
    <header className="bg-slate-900/60 border-b border-slate-800/80 px-8 py-3">
      <div className="content-container flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="text-sm font-bold text-white tracking-tight">{pageTitle}</span>
          <span className="text-slate-600">•</span>
          <span className="text-xs text-slate-400 font-medium">
            {sysInfo ? `${sysInfo.osName} (Build ${sysInfo.osBuild})` : 'Carregando sistema...'}
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          {wuLoading ? (
            <span className="flex items-center gap-2 text-xs text-slate-400 px-3 py-1.5 rounded-full bg-slate-800/80">
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-cyan-400" />
              Verificando Updates & Drivers...
            </span>
          ) : hasWindowsUpdates ? (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>
                {wuStatus?.pendingCount
                  ? `${wuStatus.pendingCount} Update(s) disponível(is)`
                  : 'Reinicialização pendente'}
              </span>
              <button
                type="button"
                onClick={() => window.mwApi.openSystemUri('ms-settings:windowsupdate')}
                className="ml-1 px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 font-bold hover:bg-amber-300 flex items-center gap-1"
              >
                Abrir <ExternalLink className="w-3 h-3" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-medium">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>Windows Update em dia ({wuStatus?.checkedAt || 'OK'})</span>
            </div>
          )}

          {hasDriverAlerts && (
            <button
              type="button"
              onClick={onOpenDriversTab}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs font-semibold hover:bg-rose-500/25"
            >
              <Wrench className="w-3.5 h-3.5 text-rose-400" />
              <span>Alerta de Drivers</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => window.mwApi.openSystemUri('ms-settings:windowsupdate-optionalupdates')}
            className="px-3 py-1.5 rounded-full bg-slate-800/80 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center gap-1.5 border border-slate-700/60"
          >
            Drivers Opcionais <ExternalLink className="w-3 h-3 text-cyan-400" />
          </button>

          <button
            type="button"
            onClick={onRefreshAll}
            className="p-1.5 rounded-full bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700/60"
            title="Atualizar Diagnóstico do Sistema"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${wuLoading || driverLoading ? 'animate-spin text-cyan-400' : ''}`} />
          </button>
        </div>
      </div>
    </header>
  );
}
