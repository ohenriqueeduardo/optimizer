import React, { useMemo, useState } from 'react';
import { CheckCircle2, ExternalLink, Search, ShieldAlert, Wrench } from 'lucide-react';
import { DriverScanResult } from '../types/ipc';

interface DriversViewProps {
  driverScan: DriverScanResult | null;
}

export function DriversView({ driverScan }: DriversViewProps) {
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
    <div className="space-y-5 tab-page">
      <div className="glass-card p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2.5">
            <Wrench className="w-5 h-5 text-cyan-400" />
            Windows Update & Drivers da Máquina
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Drivers instalados, dispositivos com erro e portais oficiais para o hardware detectado.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => window.mwApi.openSystemUri('ms-settings:windowsupdate')}
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5"
          >
            Windows Update <ExternalLink className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => window.mwApi.openSystemUri('ms-settings:windowsupdate-optionalupdates')}
            className="px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center gap-1.5"
          >
            Drivers Opcionais <ExternalLink className="w-3.5 h-3.5" />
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

      {/* Device Manager PnP Alerts */}
      <div className="glass-card p-5 space-y-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-cyan-400" />
          Dispositivos PnP
        </h3>
        {driverScan && driverScan.problemDevices.length > 0 ? (
          <div className="space-y-2.5">
            {driverScan.problemDevices.map((dev, i) => (
              <div
                key={i}
                className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 flex items-center justify-between"
              >
                <div>
                  <div className="text-xs font-bold text-rose-200">{dev.name || 'Dispositivo Desconhecido'}</div>
                  <div className="text-[11px] text-rose-300/80 font-mono">
                    {dev.deviceId} • Erro PnP: {dev.errorCode}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => window.mwApi.openSystemUri('devmgmt.msc')}
                  className="px-3.5 py-1.5 rounded-lg bg-rose-500 text-white text-xs font-bold"
                >
                  Corrigir
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-3.5 rounded-xl bg-emerald-950/20 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Todos os dispositivos funcionando normalmente (Código 0).</span>
          </div>
        )}
      </div>

      {/* Installed Hardware Drivers Table */}
      <div className="glass-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-bold text-slate-200">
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
              <div key={idx} className="px-5 py-3 flex items-center justify-between gap-4 text-xs">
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

      {/* Dynamic Vendor Portals */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold text-white">
          Portais Oficiais Detectados ({driverScan?.vendorPortals.length || 0})
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {driverScan?.vendorPortals.map((vp) => (
            <div key={vp.id} className="glass-card glass-card-interactive p-5 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-400">{vp.component}</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-200 text-[11px] font-bold">
                    {vp.vendorName}
                  </span>
                </div>
                <h4 className="text-sm font-bold text-white mt-1.5">{vp.portalName}</h4>
                <div className="text-[11px] text-slate-300 mt-1.5 font-mono bg-slate-950/70 px-2.5 py-1.5 rounded-lg border border-slate-800/80 truncate">
                  {vp.detectedHardware}
                </div>
              </div>

              <button
                type="button"
                onClick={() => window.mwApi.openSystemUri(vp.url)}
                className="w-full py-2 px-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5"
              >
                Baixar Driver Oficial <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
