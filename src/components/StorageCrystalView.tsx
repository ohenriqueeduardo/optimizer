import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  HardDrive,
  Play,
  RefreshCw,
  ShieldAlert,
  Thermometer,
} from 'lucide-react';
import type {
  DiskBenchProfile,
  DiskBenchProfileResult,
  DiskBenchResult,
  SmartDriveInfo,
} from '../types/ipc';

type StorageSubTab = 'smart' | 'bench';

const BENCH_PROFILES: Array<{
  id: Exclude<DiskBenchProfile, 'all'>;
  label: string;
  subtitle: string;
}> = [
  { id: 'seq1m_q8t1', label: 'SEQ1M Q8T1', subtitle: 'Leitura/Escrita Sequencial 1 MiB' },
  { id: 'seq128k_q32t1', label: 'SEQ128K Q32T1', subtitle: 'Sequencial 128 KiB (Fila 32)' },
  { id: 'rnd4k_q32t16', label: 'RND4K Q32T16', subtitle: 'Aleatório 4 KiB Multi-Thread' },
  { id: 'rnd4k_q1t1', label: 'RND4K Q1T1', subtitle: 'Aleatório 4 KiB Single-Thread' },
];

const PASS_OPTIONS: Array<1 | 3 | 5> = [1, 3, 5];
const SIZE_OPTIONS: Array<{ value: 256 | 1024 | 4096; label: string }> = [
  { value: 256, label: '256 MiB' },
  { value: 1024, label: '1 GiB' },
  { value: 4096, label: '4 GiB' },
];

function formatSpeed(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) {
    return '—';
  }
  return value >= 1000
    ? value.toFixed(1).replace('.', ',')
    : value.toFixed(2).replace('.', ',');
}

function getHealthBadgeClasses(status: SmartDriveInfo['healthStatus']): string {
  if (status === 'Crítico') {
    return 'bg-rose-500/15 text-rose-300 border-rose-500/40';
  }
  if (status === 'Atenção') {
    return 'bg-amber-500/15 text-amber-300 border-amber-500/40';
  }
  return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
}

function getHealthIcon(status: SmartDriveInfo['healthStatus']) {
  if (status === 'Crítico') {
    return <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />;
  }
  if (status === 'Atenção') {
    return <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />;
  }
  return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />;
}

export const StorageCrystalView: React.FC = () => {
  const [subTab, setSubTab] = useState<StorageSubTab>('smart');

  // S.M.A.R.T. state
  const [drives, setDrives] = useState<SmartDriveInfo[]>([]);
  const [selectedDriveDevice, setSelectedDriveDevice] = useState<string>('');
  const [loadingSmart, setLoadingSmart] = useState<boolean>(true);
  const [smartError, setSmartError] = useState<string | null>(null);

  // Benchmark state
  const [benchDrive, setBenchDrive] = useState<string>('C:');
  const [benchPasses, setBenchPasses] = useState<1 | 3 | 5>(3);
  const [benchSizeMB, setBenchSizeMB] = useState<256 | 1024 | 4096>(1024);
  const [benchRunning, setBenchRunning] = useState<boolean>(false);
  const [activeProfileRunning, setActiveProfileRunning] = useState<DiskBenchProfile | null>(null);
  const [benchError, setBenchError] = useState<string | null>(null);
  const [benchResultsByProfile, setBenchResultsByProfile] = useState<
    Partial<Record<Exclude<DiskBenchProfile, 'all'>, DiskBenchProfileResult>>
  >({});
  const [lastBenchTimestamp, setLastBenchTimestamp] = useState<number | null>(null);

  const loadSmartDrives = useCallback(async () => {
    setLoadingSmart(true);
    setSmartError(null);
    try {
      const list = await window.mwApi.getSmartDrives();
      setDrives(list);
      if (list.length > 0) {
        setSelectedDriveDevice((prev) =>
          prev && list.some((d) => d.device === prev) ? prev : list[0].device
        );
      }
    } catch (err) {
      setSmartError(err instanceof Error ? err.message : 'Falha ao consultar dados S.M.A.R.T.');
    } finally {
      setLoadingSmart(false);
    }
  }, []);

  useEffect(() => {
    loadSmartDrives();
  }, [loadSmartDrives]);

  const selectedDrive = useMemo(
    () => drives.find((d) => d.device === selectedDriveDevice) ?? drives[0] ?? null,
    [drives, selectedDriveDevice]
  );

  const availableDriveLetters = useMemo(() => {
    const letters = new Set<string>();
    for (const d of drives) {
      for (const l of d.driveLetters) {
        const normalized = l.trim().toUpperCase().replace(/\\+$/, '');
        if (/^[A-Z]:$/.test(normalized)) {
          letters.add(normalized);
        }
      }
    }
    if (letters.size === 0) {
      letters.add('C:');
    }
    return Array.from(letters).sort();
  }, [drives]);

  useEffect(() => {
    if (!availableDriveLetters.includes(benchDrive) && availableDriveLetters.length > 0) {
      setBenchDrive(availableDriveLetters[0]);
    }
  }, [availableDriveLetters, benchDrive]);

  const handleRunBench = useCallback(
    async (profile: DiskBenchProfile) => {
      if (benchRunning) return;
      setBenchRunning(true);
      setActiveProfileRunning(profile);
      setBenchError(null);
      try {
        const res: DiskBenchResult = await window.mwApi.runDiskBench({
          drive: benchDrive,
          sizeMB: benchSizeMB,
          passes: benchPasses,
          profile,
        });
        if (res.error) {
          setBenchError(res.error);
        }
        if (res.results && res.results.length > 0) {
          setBenchResultsByProfile((prev) => {
            const next = { ...prev };
            for (const item of res.results) {
              next[item.profile] = item;
            }
            return next;
          });
          setLastBenchTimestamp(res.completedAt || Date.now());
        }
      } catch (err) {
        setBenchError(err instanceof Error ? err.message : 'Erro ao executar benchmark de disco.');
      } finally {
        setBenchRunning(false);
        setActiveProfileRunning(null);
      }
    },
    [benchRunning, benchDrive, benchSizeMB, benchPasses]
  );

  const maxSpeedMBs = useMemo(() => {
    let maxVal = 100;
    for (const p of BENCH_PROFILES) {
      const r = benchResultsByProfile[p.id];
      if (r) {
        if (r.readMBs > maxVal) maxVal = r.readMBs;
        if (r.writeMBs > maxVal) maxVal = r.writeMBs;
      }
    }
    return maxVal;
  }, [benchResultsByProfile]);

  return (
    <div className="flex flex-col h-full min-h-0 gap-3">
      {/* Sub-tabs header */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/75 border border-slate-800/90 rounded-2xl px-4 py-2.5">
        <div className="flex items-center gap-2">
          <HardDrive className="w-4 h-4 text-cyan-400" />
          <span className="text-sm font-semibold text-slate-100">
            Armazenamento & Diagnóstico CrystalDisk
          </span>
        </div>

        <div className="flex items-center gap-1.5 bg-slate-950/80 border border-slate-800 rounded-xl p-1">
          <button
            type="button"
            onClick={() => setSubTab('smart')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              subTab === 'smart'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            Saúde e S.M.A.R.T.
          </button>
          <button
            type="button"
            onClick={() => setSubTab('bench')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              subTab === 'bench'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            Benchmark de Disco
          </button>
        </div>
      </div>

      {subTab === 'smart' ? (
        <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-y-auto pr-0.5">
          {/* Drive Selector Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
              {loadingSmart && drives.length === 0 ? (
                <div className="text-xs text-slate-400 py-2">
                  Lendo atributos S.M.A.R.T. dos discos físicos...
                </div>
              ) : drives.length === 0 ? (
                <div className="text-xs text-amber-300 bg-amber-950/30 border border-amber-500/30 rounded-xl px-3 py-2">
                  Nenhum disco S.M.A.R.T. detectado ou smartctl.exe indisponível.
                </div>
              ) : (
                drives.map((drive) => {
                  const isSelected = selectedDrive?.device === drive.device;
                  return (
                    <button
                      key={drive.device}
                      type="button"
                      onClick={() => setSelectedDriveDevice(drive.device)}
                      className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl border text-left transition-all ${
                        isSelected
                          ? 'bg-slate-900/95 border-cyan-500/50 shadow-[0_0_16px_rgba(0,225,255,0.12)]'
                          : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-100 truncate max-w-[200px]">
                            {drive.model || drive.device}
                          </span>
                          {drive.driveLetters.length > 0 && (
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300">
                              {drive.driveLetters.join(' ')}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-1">
                          <span
                            className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${getHealthBadgeClasses(
                              drive.healthStatus
                            )}`}
                          >
                            {getHealthIcon(drive.healthStatus)}
                            {drive.healthStatus}
                            {drive.healthPercent !== null ? ` • ${drive.healthPercent}%` : ''}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-300">
                            <Thermometer className="w-3 h-3 text-cyan-400" />
                            {drive.temperatureC !== null ? `${drive.temperatureC} °C` : '—'}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <button
              type="button"
              disabled={loadingSmart}
              onClick={loadSmartDrives}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900/90 border border-slate-700/80 hover:border-cyan-500/50 text-xs font-semibold text-slate-200 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${loadingSmart ? 'animate-spin' : ''}`} />
              Atualizar S.M.A.R.T.
            </button>
          </div>

          {smartError && (
            <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200">
              {smartError}
            </div>
          )}

          {selectedDrive && (
            <>
              {/* Specifications Panel (CrystalDiskInfo style) */}
              <div className="bg-slate-900/75 border border-slate-800/90 rounded-2xl p-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-3 border-b border-slate-800/80">
                  <div className="flex items-center gap-3">
                    <div
                      className={`px-3 py-2 rounded-xl border text-center min-w-[96px] ${getHealthBadgeClasses(
                        selectedDrive.healthStatus
                      )}`}
                    >
                      <div className="text-[10px] uppercase tracking-wider opacity-80">Saúde</div>
                      <div className="text-sm font-bold">{selectedDrive.healthStatus}</div>
                      <div className="text-xs font-mono">
                        {selectedDrive.healthPercent !== null
                          ? `${selectedDrive.healthPercent}% vida útil`
                          : '—'}
                      </div>
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-slate-100">
                        {selectedDrive.model}
                      </h3>
                      <p className="text-xs font-mono text-slate-400">
                        {selectedDrive.capacityGB !== null
                          ? `${selectedDrive.capacityGB} GB`
                          : 'Capacidade N/D'}{' '}
                        • {selectedDrive.device}
                      </p>
                    </div>
                  </div>

                  <div className="px-3.5 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-right">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">
                      Temperatura
                    </div>
                    <div className="text-lg font-mono font-bold text-cyan-300">
                      {selectedDrive.temperatureC !== null
                        ? `${selectedDrive.temperatureC} °C`
                        : '—'}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-2 text-xs">
                  {[
                    { label: 'Modelo', value: selectedDrive.model || '—' },
                    { label: 'Firmware', value: selectedDrive.firmware || '—' },
                    { label: 'Número de Série', value: selectedDrive.serial || '—' },
                    { label: 'Interface', value: selectedDrive.interfaceType || '—' },
                    { label: 'Modo de Transferência', value: selectedDrive.transferMode || '—' },
                    {
                      label: 'Letra(s)',
                      value: selectedDrive.driveLetters.length
                        ? selectedDrive.driveLetters.join(', ')
                        : '—',
                    },
                    { label: 'Padrão', value: selectedDrive.standard || '—' },
                    {
                      label: 'Recursos',
                      value: selectedDrive.features.length
                        ? selectedDrive.features.join(', ')
                        : '—',
                    },
                    {
                      label: 'Total de Escritas',
                      value:
                        selectedDrive.totalWritesGB !== null
                          ? `${selectedDrive.totalWritesGB} GB`
                          : '—',
                    },
                    { label: 'Rotação', value: selectedDrive.rotationRate || '—' },
                    {
                      label: 'Contagem de Inicializações',
                      value:
                        selectedDrive.powerOnCount !== null
                          ? `${selectedDrive.powerOnCount}x`
                          : '—',
                    },
                    {
                      label: 'Horas Ligado',
                      value:
                        selectedDrive.powerOnHours !== null
                          ? `${selectedDrive.powerOnHours} h`
                          : '—',
                    },
                  ].map((spec) => (
                    <div
                      key={spec.label}
                      className="bg-slate-950/60 border border-slate-800/70 rounded-lg px-2.5 py-1.5 min-w-0"
                    >
                      <div className="text-[10px] text-slate-400 truncate">{spec.label}</div>
                      <div
                        className="text-xs font-mono text-slate-200 truncate"
                        title={spec.value}
                      >
                        {spec.value}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* S.M.A.R.T. Attributes Table */}
              <div className="bg-slate-900/75 border border-slate-800/90 rounded-2xl overflow-hidden flex-1 min-h-[220px] flex flex-col">
                <div className="px-4 py-2.5 border-b border-slate-800/80 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-200">
                    Tabela de Atributos S.M.A.R.T.
                  </span>
                  <span className="text-[11px] font-mono text-slate-400">
                    {selectedDrive.attributes.length} atributos
                  </span>
                </div>

                <div className="overflow-auto flex-1">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-950/90 text-[11px] uppercase tracking-wider text-slate-400 sticky top-0">
                      <tr>
                        <th className="py-2 px-3 font-semibold">ID</th>
                        <th className="py-2 px-3 font-semibold">Atributo</th>
                        <th className="py-2 px-3 font-semibold text-right">Atual</th>
                        <th className="py-2 px-3 font-semibold text-right">Pior</th>
                        <th className="py-2 px-3 font-semibold text-right">Limite</th>
                        <th className="py-2 px-3 font-semibold text-right">Valores Brutos</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 font-mono">
                      {selectedDrive.attributes.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-slate-400 font-sans">
                            Nenhum atributo S.M.A.R.T. detalhado reportado por este controlador.
                          </td>
                        </tr>
                      ) : (
                        selectedDrive.attributes.map((attr) => {
                          const rowTone =
                            attr.status === 'critical'
                              ? 'bg-rose-950/30 text-rose-200'
                              : attr.status === 'warning'
                              ? 'bg-amber-950/25 text-amber-200'
                              : 'text-slate-300 hover:bg-slate-800/40';
                          return (
                            <tr key={`${attr.idHex}-${attr.name}`} className={rowTone}>
                              <td className="py-1.5 px-3 text-cyan-300">{attr.idHex}</td>
                              <td className="py-1.5 px-3 font-sans text-slate-200">{attr.name}</td>
                              <td className="py-1.5 px-3 text-right tabular-nums">{attr.current}</td>
                              <td className="py-1.5 px-3 text-right tabular-nums">{attr.worst}</td>
                              <td className="py-1.5 px-3 text-right tabular-nums">
                                {attr.threshold}
                              </td>
                              <td className="py-1.5 px-3 text-right tabular-nums text-slate-200">
                                {attr.rawString || String(attr.rawValue)}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      ) : (
        /* Benchmark de Disco (CrystalDiskMark style) */
        <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-y-auto pr-0.5">
          {/* Controls Bar */}
          <div className="bg-slate-900/75 border border-slate-800/90 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              {/* Passagens */}
              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-semibold text-slate-400">Passagens</label>
                <div className="flex items-center gap-1 bg-slate-950/80 border border-slate-800 rounded-xl p-1">
                  {PASS_OPTIONS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      disabled={benchRunning}
                      onClick={() => setBenchPasses(p)}
                      className={`px-3 py-1 rounded-lg text-xs font-mono font-semibold transition-colors ${
                        benchPasses === p
                          ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              {/* Tamanho */}
              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-semibold text-slate-400">Tamanho</label>
                <div className="flex items-center gap-1 bg-slate-950/80 border border-slate-800 rounded-xl p-1">
                  {SIZE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={benchRunning}
                      onClick={() => setBenchSizeMB(opt.value)}
                      className={`px-3 py-1 rounded-lg text-xs font-mono font-semibold transition-colors ${
                        benchSizeMB === opt.value
                          ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Unidade */}
              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-semibold text-slate-400">Unidade</label>
                <select
                  value={benchDrive}
                  disabled={benchRunning}
                  onChange={(e) => setBenchDrive(e.target.value)}
                  className="bg-slate-950/90 border border-slate-800 rounded-xl px-3 py-1.5 text-xs font-mono text-cyan-300 focus:outline-none focus:border-cyan-500/60"
                >
                  {availableDriveLetters.map((letter) => (
                    <option key={letter} value={letter}>
                      {letter}
                    </option>
                  ))}
                </select>
              </div>

              {/* Métrica */}
              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-semibold text-slate-400">Unidade de Medida</label>
                <div className="px-3 py-1.5 rounded-xl bg-slate-950/70 border border-slate-800 text-xs font-mono text-slate-300">
                  MB/s
                </div>
              </div>

              {/* Botão Todos */}
              <div className="ml-auto flex items-end">
                <button
                  type="button"
                  disabled={benchRunning}
                  onClick={() => handleRunBench('all')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl btn-cyan-gradient text-xs font-bold shadow-lg disabled:opacity-50"
                >
                  {benchRunning && activeProfileRunning === 'all' ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Play className="w-4 h-4" />
                  )}
                  {benchRunning && activeProfileRunning === 'all'
                    ? 'Executando Todos...'
                    : 'Todos'}
                </button>
              </div>
            </div>

            {/* Non-blocking C: warning */}
            {benchDrive.toUpperCase().startsWith('C:') && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-950/30 border border-amber-500/30 text-xs text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  Aviso: a unidade <strong>C:</strong> é a unidade do sistema operacional. Leituras e
                  escritas em segundo plano do Windows podem influenciar os resultados.
                </span>
              </div>
            )}

            {benchError && (
              <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200">
                {benchError}
              </div>
            )}
          </div>

          {/* Benchmark Profiles Grid (CrystalDiskMark layout) */}
          <div className="bg-slate-900/75 border border-slate-800/90 rounded-2xl p-4 space-y-3">
            <div className="grid grid-cols-12 gap-3 text-[11px] uppercase tracking-wider text-slate-400 font-semibold px-2">
              <div className="col-span-4 sm:col-span-3">Perfil</div>
              <div className="col-span-4 sm:col-span-4 text-right text-cyan-300">
                Leitura (MB/s)
              </div>
              <div className="col-span-4 sm:col-span-5 text-right text-emerald-300">
                Escrita (MB/s)
              </div>
            </div>

            <div className="space-y-2.5">
              {BENCH_PROFILES.map((profile) => {
                const res = benchResultsByProfile[profile.id];
                const isThisRunning =
                  benchRunning &&
                  (activeProfileRunning === profile.id || activeProfileRunning === 'all');
                const readPct = res ? Math.min(100, (res.readMBs / maxSpeedMBs) * 100) : 0;
                const writePct = res ? Math.min(100, (res.writeMBs / maxSpeedMBs) * 100) : 0;

                return (
                  <div
                    key={profile.id}
                    className="grid grid-cols-12 gap-3 items-center bg-slate-950/70 border border-slate-800/80 rounded-xl p-3"
                  >
                    {/* Profile Button */}
                    <div className="col-span-12 sm:col-span-3 flex items-center gap-2">
                      <button
                        type="button"
                        disabled={benchRunning}
                        onClick={() => handleRunBench(profile.id)}
                        className="w-full text-left px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 hover:border-cyan-500/50 transition-colors disabled:opacity-50"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-mono font-bold text-slate-100">
                            {profile.label}
                          </span>
                          {isThisRunning && (
                            <RefreshCw className="w-3.5 h-3.5 text-cyan-400 animate-spin shrink-0" />
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate mt-0.5">
                          {profile.subtitle}
                        </div>
                      </button>
                    </div>

                    {/* Leitura Bar */}
                    <div className="col-span-6 sm:col-span-4 space-y-1">
                      <div className="flex items-center justify-between text-xs font-mono">
                        <span className="text-[10px] text-slate-400">Leitura</span>
                        <span className="font-bold text-cyan-300 tabular-nums">
                          {formatSpeed(res?.readMBs)} MB/s
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-slate-900 overflow-hidden border border-slate-800">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-cyan-300 transition-all duration-300"
                          style={{ width: `${readPct}%` }}
                        />
                      </div>
                    </div>

                    {/* Escrita Bar */}
                    <div className="col-span-6 sm:col-span-5 space-y-1">
                      <div className="flex items-center justify-between text-xs font-mono">
                        <span className="text-[10px] text-slate-400">Escrita</span>
                        <span className="font-bold text-emerald-300 tabular-nums">
                          {formatSpeed(res?.writeMBs)} MB/s
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-slate-900 overflow-hidden border border-slate-800">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-300 transition-all duration-300"
                          style={{ width: `${writePct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {lastBenchTimestamp && (
              <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                <span className="inline-flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-cyan-400" />
                  Unidade testada: <strong className="text-slate-200">{benchDrive}</strong> •{' '}
                  {benchPasses} passagen(s) •{' '}
                  {SIZE_OPTIONS.find((s) => s.value === benchSizeMB)?.label}
                </span>
                <span className="font-mono">
                  Último teste: {new Date(lastBenchTimestamp).toLocaleTimeString('pt-BR')}
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default StorageCrystalView;
