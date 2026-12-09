import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Play,
  RefreshCw,
  Search,
  Wrench
} from 'lucide-react';
import { DriverScanResult, VendorDriverPortal, WindowsUpdateStatus } from '../types/ipc';

interface DriversViewProps {
  driverScan: DriverScanResult | null;
  wuStatus: WindowsUpdateStatus | null;
  wuLoading: boolean;
  isScanning: boolean;
  isExecuting: boolean;
  onScanDrivers: () => void;
  onCheckWindowsUpdate: () => void;
  onInstallPortalApp: (portal: VendorDriverPortal) => void;
}

export function DriversView({
  driverScan,
  wuStatus,
  wuLoading,
  isScanning,
  isExecuting,
  onScanDrivers,
  onCheckWindowsUpdate,
  onInstallPortalApp
}: DriversViewProps) {
  const [query, setQuery] = useState('');

  const filteredDrivers = useMemo(() => {
    const list = driverScan?.installedDrivers || [];
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (d) =>
        d.deviceName.toLowerCase().includes(q) ||
        d.deviceClass.toLowerCase().includes(q) ||
        d.manufacturer.toLowerCase().includes(q) ||
        d.driverVersion.toLowerCase().includes(q)
    );
  }, [driverScan, query]);

  return (
    <div className="space-y-6 tab-page">
      <div className="glass-card p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-cyan-300 flex items-center gap-2.5">
            <Wrench className="w-5 h-5 text-cyan-400" />
            Windows Update & Drivers da Máquina
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Drivers instalados, dispositivos com erro e portais oficiais para o hardware detectado.
            {driverScan?.checkedAt && (
              <span className="ml-2 text-cyan-400 font-medium">
                • Última busca: {driverScan.checkedAt}
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onScanDrivers}
            disabled={isScanning}
            className="px-4 py-2.5 rounded-xl btn-cyan-gradient font-bold text-xs flex items-center gap-1.5 shadow-lg"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
            {isScanning ? 'Procurando Drivers...' : 'Procurar Drivers'}
          </button>
          <button
            type="button"
            onClick={() => window.mwApi.openSystemUri('ms-settings:windowsupdate')}
            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/30 font-bold text-xs flex items-center gap-1.5"
          >
            Windows Update <ExternalLink className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => window.mwApi.openSystemUri('devmgmt.msc')}
            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs"
          >
            Gerenciador de Dispositivos
          </button>
        </div>
      </div>

      {/* Windows Update Status Card */}
      <div className="glass-card p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                (wuStatus?.pendingCount || 0) > 0 || wuStatus?.rebootRequired
                  ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                  : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
              }`}
            >
              {(wuStatus?.pendingCount || 0) > 0 || wuStatus?.rebootRequired ? (
                <AlertTriangle className="w-5 h-5" />
              ) : (
                <CheckCircle2 className="w-5 h-5" />
              )}
            </div>
            <div>
              <h3 className="text-sm font-bold text-cyan-300">Atualizações do Windows (Windows Update)</h3>
              <p className="text-xs text-slate-400">
                {wuLoading
                  ? 'Verificando atualizações pendentes...'
                  : (wuStatus?.pendingCount || 0) > 0
                  ? `${wuStatus?.pendingCount} atualização(ões) pendente(s)`
                  : wuStatus?.rebootRequired
                  ? 'Reinicialização pendente para concluir atualizações'
                  : 'Sistema atualizado'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onCheckWindowsUpdate}
              disabled={wuLoading}
              className="px-3.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 text-xs font-bold flex items-center gap-1.5"
              title="Procurar Atualizações do Windows Update"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${wuLoading ? 'animate-spin' : ''}`} />
              {wuLoading ? 'Buscando...' : 'Buscar Atualizações'}
            </button>
            <button
              type="button"
              onClick={() => window.mwApi.openSystemUri('ms-settings:windowsupdate')}
              className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-bold flex items-center gap-1.5"
            >
              Abrir Windows Update <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {wuLoading ? (
          <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800/80 text-xs text-slate-400 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin text-cyan-400" />
            <span>Buscando atualizações do Windows...</span>
          </div>
        ) : wuStatus && wuStatus.updates.length > 0 ? (
          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {wuStatus.updates.map((u, idx) => (
              <div
                key={idx}
                className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800/80 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-100 truncate">{u.title}</div>
                  <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                    {u.kb || 'Windows Update'}
                    {u.sizeMB > 0 ? ` • ${u.sizeMB} MB` : ''}
                    {u.isMandatory ? ' • Obrigatória' : ''}
                  </div>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                    u.isDriver
                      ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                      : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                  }`}
                >
                  {u.isDriver ? 'Driver' : 'Windows'}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-3.5 rounded-xl bg-emerald-950/20 border border-emerald-500/30 text-emerald-300 text-xs flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              Nenhuma atualização do Windows pendente no momento.
            </span>
            <button
              type="button"
              onClick={() => window.mwApi.openSystemUri('ms-settings:windowsupdate-action')}
              className="text-cyan-400 hover:underline font-semibold shrink-0"
            >
              Buscar no Windows
            </button>
          </div>
        )}
      </div>

      {/* Main Official Driver Suites & Portals (NVIDIA App, AMD Adrenalin, Intel DSA, OEM) */}
      <div className="space-y-4">
        <h3 className="text-sm font-bold text-cyan-300">
          Drivers Principais & Portais Oficiais ({driverScan?.vendorPortals.length || 0})
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {driverScan?.vendorPortals.map((vp) => (
            <div key={vp.id} className="glass-card glass-card-interactive p-6 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-400">{vp.component}</span>
                  <div className="flex items-center gap-1.5">
                    {vp.suiteInstalled && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">
                        App Instalado
                      </span>
                    )}
                    <span className="px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-200 text-[11px] font-bold">
                      {vp.vendorName}
                    </span>
                  </div>
                </div>
                <h4 className="text-sm font-bold text-cyan-300">{vp.portalName}</h4>
                <div className="text-[11px] text-slate-300 font-mono bg-slate-950/70 px-3 py-2 rounded-lg border border-slate-800/80 truncate">
                  {vp.detectedHardware}
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">{vp.recommendation}</p>
              </div>

              <div className="flex items-center gap-2.5 pt-2">
                {vp.suiteInstalled && vp.suiteLaunchPath ? (
                  <button
                    type="button"
                    onClick={() => window.mwApi.openSystemUri(vp.suiteLaunchPath!)}
                    className="flex-1 py-2.5 px-3.5 rounded-xl btn-cyan-gradient font-bold text-xs flex items-center justify-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" /> Abrir App
                  </button>
                ) : vp.wingetId ? (
                  <button
                    type="button"
                    disabled={isExecuting}
                    onClick={() => onInstallPortalApp(vp)}
                    className="flex-1 py-2.5 px-3.5 rounded-xl btn-cyan-gradient font-bold text-xs flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" /> Instalar App
                  </button>
                ) : vp.suiteUrl ? (
                  <button
                    type="button"
                    onClick={() => window.mwApi.openSystemUri(vp.suiteUrl!)}
                    className="flex-1 py-2.5 px-3.5 rounded-xl btn-cyan-gradient font-bold text-xs flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" /> Baixar App
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={() => window.mwApi.openSystemUri(vp.url)}
                  className={`${
                    vp.suiteInstalled || vp.wingetId || vp.suiteUrl ? 'px-3.5' : 'w-full px-3.5'
                  } py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/30 font-bold text-xs flex items-center justify-center gap-1.5 shrink-0`}
                >
                  Site Oficial <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Installed Hardware Drivers Table */}
      <div className="glass-card overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-bold text-cyan-300">
            Drivers de Hardware Instalados ({filteredDrivers.length})
          </span>
          <div className="relative w-64">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute" style={{ left: '12px', top: '10px' }} />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filtrar driver, classe ou fabricante..."
              className="search-input"
            />
          </div>
        </div>

        {filteredDrivers.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400">Nenhum driver encontrado.</div>
        ) : (
          <div className="divide-y max-h-80 overflow-y-auto">
            {filteredDrivers.map((drv, idx) => (
              <div key={idx} className="px-6 py-3.5 flex items-center justify-between gap-4 text-xs">
                <div className="min-w-0">
                  <div className="font-bold text-white truncate">{drv.deviceName}</div>
                  <div className="text-[11px] text-slate-400">{drv.manufacturer}</div>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="px-2 py-0.5 rounded bg-slate-800 text-cyan-300 font-mono text-[11px]">
                    v{drv.driverVersion}
                  </span>
                  {drv.driverDate && (
                    <span className="text-[11px] text-slate-400 font-mono">{drv.driverDate}</span>
                  )}
                  <span className="text-[10px] uppercase px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-semibold">
                    {drv.deviceClass}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
