import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  ExternalLink,
  HardDrive,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Slash
} from 'lucide-react';
import {
  DriverExecutionStage,
  DriverItemStatus,
  DriverOperationResult,
  DriverScanResult,
  DriverUpdateProgressEvent,
  InstalledDriverItem,
  VendorDriverPortal,
  WindowsUpdateStatus
} from '../types/ipc';

interface DriversViewProps {
  driverScan: DriverScanResult | null;
  driverProgress: DriverUpdateProgressEvent | null;
  lastDriverResult: DriverOperationResult | null;
  wuStatus: WindowsUpdateStatus | null;
  wuLoading: boolean;
  isScanning: boolean;
  isExecuting: boolean;
  isAdmin: boolean;
  onScanDrivers: () => void;
  onCheckWindowsUpdate: () => void;
  onInstallDrivers: (deviceIds?: string[]) => void;
  onRollbackDriver: (device: InstalledDriverItem) => void;
  onInstallPortalApp: (portal: VendorDriverPortal) => void;
  onRelaunchAdmin: () => void;
  onRebootPc: () => void;
}

type StatusFilter = 'actionable' | 'all' | DriverItemStatus;

const CLASS_LABELS: Record<string, string> = {
  DISPLAY: 'GPU / Vídeo',
  NET: 'Rede / Wi-Fi',
  MEDIA: 'Áudio',
  SYSTEM: 'Chipset / PCI',
  SCSIADAPTER: 'NVMe / SCSI',
  HDC: 'SATA / Storage',
  OTHER: 'Outro'
};

function getStageOrder(stage: DriverExecutionStage): number {
  switch (stage) {
    case 'download':
    case 'verify':
      return 1;
    case 'restore-point':
    case 'backup':
      return 2;
    case 'install':
      return 3;
    case 'completed':
      return 4;
    default:
      return 0;
  }
}

function matchPortalForDriver(
  drv: InstalledDriverItem,
  portals: VendorDriverPortal[]
): VendorDriverPortal | undefined {
  const mfg = `${drv.manufacturer} ${drv.deviceName}`.toLowerCase();
  if (drv.deviceClass === 'DISPLAY') {
    return (
      portals.find(
        (p) =>
          p.component.toLowerCase().includes('gpu') &&
          (mfg.includes(p.vendorName.toLowerCase()) ||
            p.detectedHardware.toLowerCase().includes(drv.deviceName.toLowerCase()))
      ) || portals.find((p) => p.component.toLowerCase().includes('gpu'))
    );
  }
  if (drv.deviceClass === 'NET') {
    return portals.find(
      (p) =>
        p.component.toLowerCase().includes('rede') ||
        mfg.includes(p.vendorName.toLowerCase())
    );
  }
  if (drv.deviceClass === 'SYSTEM') {
    return portals.find(
      (p) =>
        p.component.toLowerCase().includes('chipset') ||
        p.component.toLowerCase().includes('cpu')
    );
  }
  return portals.find((p) => mfg.includes(p.vendorName.toLowerCase()));
}

export function DriversView({
  driverScan,
  driverProgress,
  lastDriverResult,
  wuStatus,
  wuLoading,
  isScanning,
  isExecuting,
  onScanDrivers,
  onCheckWindowsUpdate,
  onInstallDrivers,
  onRollbackDriver,
  onInstallPortalApp,
  onRebootPc
}: DriversViewProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('actionable');

  const allDrivers = driverScan?.installedDrivers || [];

  const counts = useMemo(() => {
    let upToDate = 0;
    let updateAvailable = 0;
    let ignored = 0;
    let wuaInstallable = 0;
    for (const d of allDrivers) {
      if (d.status === 'update-available') {
        updateAvailable++;
        if (d.availableUpdate?.source === 'wua') {
          wuaInstallable++;
        }
      } else if (d.status === 'up-to-date') {
        upToDate++;
      } else {
        ignored++;
      }
    }
    return { upToDate, updateAvailable, ignored, wuaInstallable };
  }, [allDrivers]);

  const filteredDrivers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allDrivers.filter((d) => {
      if (statusFilter === 'actionable' && d.status === 'ignored') return false;
      if (
        statusFilter !== 'actionable' &&
        statusFilter !== 'all' &&
        d.status !== statusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        d.deviceName.toLowerCase().includes(q) ||
        d.deviceClass.toLowerCase().includes(q) ||
        d.manufacturer.toLowerCase().includes(q) ||
        d.driverVersion.toLowerCase().includes(q) ||
        d.primaryHardwareId.toLowerCase().includes(q)
      );
    });
  }, [allDrivers, query, statusFilter]);

  const activeStageStep = driverProgress ? getStageOrder(driverProgress.stage) : 0;
  const showActivePipeline =
    driverProgress &&
    (isExecuting || driverProgress.stage === 'completed' || driverProgress.stage === 'error');

  const vendorPortals = driverScan?.vendorPortals || [];

  return (
    <div className="space-y-5 tab-page">
      {isScanning && (
        <div className="glass-card p-4 space-y-2.5 text-xs text-cyan-300">
          <div className="flex items-center gap-2 font-semibold">
            <RefreshCw className="w-4 h-4 animate-spin" />
            <span>Consultando WMI local e catálogo oficial WHQL do Windows Update...</span>
          </div>
          <div className="scan-track">
            <div className="scan-beam" />
          </div>
        </div>
      )}

      {/* WUA Query Error Warning Banner */}
      {driverScan?.wuaError ? (
        <div className="p-4 rounded-xl bg-amber-950/40 border border-amber-500/40 flex items-center justify-between gap-3 text-xs text-amber-200">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              Consulta online ao Windows Update Agent indisponível no momento ({driverScan.wuaError}). Exibindo inventário local WMI.
            </span>
          </div>
        </div>
      ) : null}

      {/* Post-Operation Reboot Required or Error Banner */}
      {lastDriverResult && (lastDriverResult.rebootRequired || lastDriverResult.errors.length > 0) ? (
        <div
          className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs ${
            lastDriverResult.errors.length > 0
              ? 'bg-rose-950/40 border-rose-500/40 text-rose-200'
              : 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
          }`}
        >
          <div className="space-y-1">
            {lastDriverResult.rebootRequired ? (
              <div className="font-bold text-cyan-300">
                Reinicialização recomendada pelo Windows (PnPUtil 3010) para ativar o novo driver.
              </div>
            ) : null}
            {lastDriverResult.errors.map((e, i) => (
              <div key={i} className="text-rose-200">
                Falha em <strong>{e.deviceName}</strong>: {e.error}
              </div>
            ))}
          </div>
          {lastDriverResult.rebootRequired ? (
            <button
              type="button"
              onClick={onRebootPc}
              className="px-3.5 py-1.5 rounded-lg btn-cyan-gradient font-bold flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reiniciar PC Agora
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Real-Time Pipeline Progress Bar (Download -> Backup -> Instalação, or 1-Click Rollback) */}
      {showActivePipeline && driverProgress ? (
        <div className="glass-card p-5 space-y-3.5 border-cyan-500/40">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-cyan-300 shrink-0" />
              <span className="text-xs font-bold text-white">{driverProgress.message}</span>
            </div>
            <span className="text-xs font-mono font-bold text-cyan-300 tabular-nums">
              {driverProgress.percent}%
            </span>
          </div>

          <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
            <div
              className={`h-full ${
                driverProgress.stage === 'error'
                  ? 'bg-rose-500'
                  : driverProgress.stage === 'completed'
                  ? 'bg-emerald-500'
                  : 'progress-shimmer'
              }`}
              style={{ width: `${Math.max(4, Math.min(100, driverProgress.percent))}%` }}
            />
          </div>

          {driverProgress.stage !== 'rollback' ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px] font-semibold">
              <div
                className={`px-3 py-2 rounded-lg border flex items-center justify-between ${
                  activeStageStep === 1
                    ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                    : activeStageStep > 1
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                    : 'bg-slate-950/70 border-slate-800 text-slate-400'
                }`}
              >
                <span>1. Download &amp; Assinatura WHQL</span>
                {activeStageStep > 1 ? <CheckCircle2 className="w-3.5 h-3.5" /> : null}
              </div>
              <div
                className={`px-3 py-2 rounded-lg border flex items-center justify-between ${
                  activeStageStep === 2
                    ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                    : activeStageStep > 2
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                    : 'bg-slate-950/70 border-slate-800 text-slate-400'
                }`}
              >
                <span>2. Ponto de Restauração &amp; Backup</span>
                {activeStageStep > 2 ? <CheckCircle2 className="w-3.5 h-3.5" /> : null}
              </div>
              <div
                className={`px-3 py-2 rounded-lg border flex items-center justify-between ${
                  activeStageStep === 3
                    ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                    : activeStageStep > 3
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                    : 'bg-slate-950/70 border-slate-800 text-slate-400'
                }`}
              >
                <span>3. Instalação Limpa (.INF / PnPUtil)</span>
                {activeStageStep > 3 ? <CheckCircle2 className="w-3.5 h-3.5" /> : null}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* 3-State Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() =>
            setStatusFilter((prev) => (prev === 'update-available' ? 'actionable' : 'update-available'))
          }
          className={`glass-card glass-card-interactive p-4 text-left flex items-center justify-between ${
            statusFilter === 'update-available' ? 'glass-card-selected' : ''
          }`}
        >
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
              Atualização Oficial Disponível
            </span>
            <div className="text-2xl font-extrabold text-white tabular-nums mt-1">
              {counts.updateAvailable}
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">Pacotes homologados WUA / WHQL</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300">
            <Download className="w-5 h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            setStatusFilter((prev) => (prev === 'up-to-date' ? 'actionable' : 'up-to-date'))
          }
          className={`glass-card glass-card-interactive p-4 text-left flex items-center justify-between ${
            statusFilter === 'up-to-date' ? 'glass-card-selected' : ''
          }`}
        >
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
              Atualizado
            </span>
            <div className="text-2xl font-extrabold text-white tabular-nums mt-1">
              {counts.upToDate}
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">Drivers críticos verificados</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-300">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            setStatusFilter((prev) => (prev === 'ignored' ? 'actionable' : 'ignored'))
          }
          className={`glass-card glass-card-interactive p-4 text-left flex items-center justify-between ${
            statusFilter === 'ignored' ? 'glass-card-selected' : ''
          }`}
        >
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
              Ignorado
            </span>
            <div className="text-2xl font-extrabold text-white tabular-nums mt-1">
              {counts.ignored}
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">Dispositivo Genérico / Sistema</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700/60 flex items-center justify-center text-slate-400">
            <Slash className="w-5 h-5" />
          </div>
        </button>
      </div>

      {/* Windows Update System Status Card */}
      <div className="glass-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                (wuStatus?.pendingCount || 0) > 0 || wuStatus?.rebootRequired
                  ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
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
              <h3 className="text-sm font-bold text-cyan-300 font-display">
                Atualizações Gerais do Sistema (Windows Update)
              </h3>
              <p className="text-xs text-slate-400">
                {wuLoading
                  ? 'Verificando atualizações pendentes do Windows...'
                  : (wuStatus?.pendingCount || 0) > 0
                  ? `${wuStatus?.pendingCount} atualização(ões) pendente(s) (${wuStatus?.driverUpdatesCount || 0} de driver)`
                  : wuStatus?.rebootRequired
                  ? 'Reinicialização pendente para concluir atualizações'
                  : 'Sistema operacional atualizado'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onCheckWindowsUpdate}
              disabled={wuLoading}
              className="px-3.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 text-xs font-bold flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${wuLoading ? 'animate-spin' : ''}`} />
              {wuLoading ? 'Buscando...' : 'Buscar no WUA'}
            </button>
            <button
              type="button"
              onClick={() => window.mwApi.openSystemUri('ms-settings:windowsupdate')}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/30 text-xs font-bold flex items-center gap-1.5"
            >
              Abrir Windows Update <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {wuLoading && (
          <div className="scan-track">
            <div className="scan-beam" />
          </div>
        )}

        {wuStatus && wuStatus.updates.length > 0 ? (
          <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
            {wuStatus.updates.map((u, idx) => (
              <div
                key={idx}
                className="p-3 rounded-xl bg-slate-950/80 border border-slate-800/80 flex items-center justify-between gap-3 text-xs"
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
                      : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  }`}
                >
                  {u.isDriver ? 'Driver WHQL' : 'Windows'}
                </span>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      {/* Problem Devices Alert (if Device Manager reports ConfigManagerErrorCode != 0) */}
      {driverScan && driverScan.problemDevices.length > 0 ? (
        <div className="glass-card p-5 border-rose-500/40 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-bold text-rose-200">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>
              Dispositivos com Alerta no Windows ({driverScan.problemDevices.length})
            </span>
          </div>
          <div className="space-y-1.5">
            {driverScan.problemDevices.map((issue) => (
              <div
                key={issue.deviceId}
                className="p-2.5 rounded-xl bg-rose-950/40 border border-rose-500/40 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-bold text-white truncate">{issue.name || issue.deviceId}</div>
                  <div className="text-[11px] text-rose-200 font-mono truncate">{issue.deviceId}</div>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-200 border border-rose-500/40 text-[10px] font-mono font-bold shrink-0">
                  Código {issue.errorCode}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Main Hardware Drivers Table (3 Clear States + Update, Official Site & 1-Click Rollback) */}
      <div className="glass-card overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-cyan-300 mr-1">
              Dispositivos Monitorados ({filteredDrivers.length})
            </span>
            {driverScan?.checkedAt ? (
              <span className="text-[11px] font-mono text-slate-400 mr-2">
                • {driverScan.checkedAt}
              </span>
            ) : null}
            <div className="segmented-group">
              <button
                type="button"
                onClick={() => setStatusFilter('actionable')}
                className={`segmented-pill ${statusFilter === 'actionable' ? 'active' : ''}`}
              >
                Essenciais ({counts.updateAvailable + counts.upToDate})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className={`segmented-pill ${statusFilter === 'all' ? 'active' : ''}`}
              >
                Todos ({allDrivers.length})
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-56">
              <Search
                className="w-3.5 h-3.5 text-slate-500 absolute"
                style={{ left: '12px', top: '10px' }}
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filtrar hardware, ID ou versão..."
                className="search-input"
              />
            </div>

            {counts.wuaInstallable > 0 ? (
              <button
                type="button"
                onClick={() => onInstallDrivers()}
                disabled={isExecuting || isScanning}
                className="px-3.5 py-2 rounded-xl btn-cyan-gradient font-bold text-xs flex items-center gap-1.5 shadow-lg"
              >
                <Download className="w-3.5 h-3.5" />
                Atualizar Tudo ({counts.wuaInstallable})
              </button>
            ) : null}

            <button
              type="button"
              onClick={onScanDrivers}
              disabled={isScanning || isExecuting}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/30 font-bold text-xs flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
              {isScanning ? 'Escaneando...' : 'Verificar Drivers'}
            </button>

            <button
              type="button"
              onClick={() => window.mwApi.openSystemUri('devmgmt.msc')}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs"
              title="Abrir Gerenciador de Dispositivos"
            >
              Gerenciador
            </button>
          </div>
        </div>

        {isScanning && allDrivers.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin text-cyan-400" />
            <span>Consultando hardware real via WMI e pacotes WHQL no Windows Update Agent...</span>
          </div>
        ) : filteredDrivers.length === 0 && vendorPortals.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400">
            Nenhum dispositivo encontrado para o filtro selecionado.
          </div>
        ) : (
          <div className="divide-y max-h-80 overflow-y-auto">
            {filteredDrivers.map((drv) => {
              const matchedPortal = matchPortalForDriver(drv, vendorPortals);
              return (
              <div
                key={drv.deviceId}
                className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs hover:bg-slate-800/40"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] uppercase px-2 py-0.5 rounded-full bg-slate-800 text-cyan-300 font-bold border border-slate-700/60">
                      {CLASS_LABELS[drv.deviceClass] || drv.deviceClass}
                    </span>
                    <span className="font-bold text-white truncate">{drv.deviceName}</span>
                    {drv.isSigned ? (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-300 border border-cyan-500/30 font-mono">
                        WHQL
                      </span>
                    ) : null}
                  </div>

                  <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-2">
                    <span>{drv.manufacturer}</span>
                    <span>•</span>
                    <span className="font-mono text-slate-500">{drv.primaryHardwareId}</span>
                    {drv.infName ? (
                      <>
                        <span>•</span>
                        <span className="font-mono text-slate-400">{drv.infName}</span>
                      </>
                    ) : null}
                    {drv.driverDate ? (
                      <>
                        <span>•</span>
                        <span className="font-mono text-slate-400">{drv.driverDate}</span>
                      </>
                    ) : null}
                  </div>

                  {drv.status === 'ignored' && drv.ignoreReason ? (
                    <div className="text-[11px] text-slate-500">{drv.ignoreReason}</div>
                  ) : null}

                  {drv.backup ? (
                    <div className="text-[11px] text-cyan-400 font-mono flex items-center gap-1.5">
                      <HardDrive className="w-3 h-3" />
                      <span>Backup local pronto para reversão: v{drv.backup.driverVersion}</span>
                    </div>
                  ) : null}
                </div>

                {/* Right Side: Version Comparison, 3-State Badge & Action Buttons */}
                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {drv.status === 'update-available' && drv.availableUpdate ? (
                    <div className="px-2.5 py-1 rounded-lg bg-slate-950/80 border border-amber-500/40 font-mono text-[11px] flex items-center gap-1.5">
                      <span className="text-slate-400">v{drv.driverVersion}</span>
                      <ArrowRight className="w-3 h-3 text-amber-400" />
                      <span className="text-amber-300 font-bold">v{drv.availableUpdate.version}</span>
                    </div>
                  ) : (
                    <span className="px-2.5 py-1 rounded-lg bg-slate-950/70 border border-slate-800 text-cyan-300 font-mono text-[11px]">
                      v{drv.driverVersion}
                    </span>
                  )}

                  {/* Strictly 3 States Badge */}
                  {drv.status === 'update-available' ? (
                    <span className="px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] font-bold">
                      Atualização Oficial Disponível
                    </span>
                  ) : drv.status === 'up-to-date' ? (
                    <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">
                      Atualizado
                    </span>
                  ) : (
                    <span className="px-2.5 py-1 rounded-full bg-slate-800 text-slate-400 border border-slate-700/60 text-[10px] font-semibold">
                      Ignorado (Genérico/Sistema)
                    </span>
                  )}

                  {/* Individual Update Action */}
                  {drv.status === 'update-available' && drv.availableUpdate ? (
                    <button
                      type="button"
                      disabled={isExecuting || isScanning}
                      onClick={() => onInstallDrivers([drv.deviceId])}
                      className="px-3 py-1.5 rounded-xl btn-cyan-gradient font-bold text-xs flex items-center gap-1.5 shadow-lg"
                      title={
                        drv.availableUpdate.source === 'wua'
                          ? 'Baixar, criar backup e instalar driver .INF limpo'
                          : 'Abrir download oficial WHQL do fabricante da GPU'
                      }
                    >
                      {drv.availableUpdate.source === 'wua' ? (
                        <>
                          <Download className="w-3.5 h-3.5" /> Atualizar
                        </>
                      ) : (
                        <>
                          Portal GPU <ExternalLink className="w-3 h-3" />
                        </>
                      )}
                    </button>
                  ) : null}

                  {/* Official Vendor Download Site */}
                  {matchedPortal && !(drv.status === 'update-available' && drv.availableUpdate?.source === 'vendor-fallback') ? (
                    <button
                      type="button"
                      onClick={() => window.mwApi.openSystemUri(matchedPortal.url)}
                      className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/30 font-semibold text-xs flex items-center gap-1.5"
                      title={`Abrir site oficial de download (${matchedPortal.portalName})`}
                    >
                      Site Oficial <ExternalLink className="w-3 h-3" />
                    </button>
                  ) : null}

                  {/* 1-Click Rollback Action */}
                  {drv.backup && !drv.backup.isInboxFallback ? (
                    <button
                      type="button"
                      disabled={isExecuting || isScanning}
                      onClick={() => onRollbackDriver(drv)}
                      className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/40 font-bold text-xs flex items-center gap-1.5"
                      title={`Reverter com 1 clique para o backup local v${drv.backup.driverVersion}`}
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Reverter
                    </button>
                  ) : null}
                </div>
              </div>
              );
            })}

            {/* Official Vendor Portals integrated into Monitored Devices */}
            {vendorPortals.map((vp) => (
              <div
                key={`portal-${vp.id}`}
                className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs hover:bg-slate-800/40"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] uppercase px-2 py-0.5 rounded-full bg-slate-800 text-cyan-300 font-bold border border-slate-700/60">
                      {vp.component}
                    </span>
                    <span className="font-bold text-white truncate">{vp.portalName}</span>
                    {vp.suiteInstalled ? (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-bold">
                        App Instalado
                      </span>
                    ) : null}
                  </div>
                  <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-2">
                    <span>{vp.vendorName}</span>
                    <span>•</span>
                    <span className="font-mono text-slate-500 truncate">{vp.detectedHardware}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {vp.suiteInstalled && vp.suiteLaunchPath ? (
                    <button
                      type="button"
                      onClick={() => window.mwApi.openSystemUri(vp.suiteLaunchPath!)}
                      className="px-3 py-1.5 rounded-xl btn-cyan-gradient font-bold text-xs flex items-center gap-1.5"
                    >
                      <Play className="w-3 h-3 fill-current" /> Abrir App
                    </button>
                  ) : vp.wingetId ? (
                    <button
                      type="button"
                      disabled={isExecuting}
                      onClick={() => onInstallPortalApp(vp)}
                      className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/30 font-semibold text-xs flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" /> Assistente
                    </button>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => window.mwApi.openSystemUri(vp.url)}
                    className="px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 font-bold text-xs flex items-center gap-1.5"
                    title={`Baixar driver oficial em ${vp.url}`}
                  >
                    Baixar no Site <ExternalLink className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
