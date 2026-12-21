import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Box,
  Cpu,
  Flame,
  HardDrive,
  MemoryStick,
  Play,
  Square,
  Zap,
} from 'lucide-react';
import { SensorChartCanvas } from './SensorChartCanvas';
import { StorageCrystalView } from './StorageCrystalView';
import { TelemetrySummaryBar } from './TelemetrySummaryBar';
import type {
  GpuAdapterInfo,
  SensorHistoryPoint,
  SensorReading,
  SensorSnapshot,
  SensorStatEntry,
  StabilityMode,
  StabilityTestConfig,
  StabilityTestStatus,
  ThrottlingEvent,
} from '../types/ipc';

export interface StabilityTestViewProps {
  snapshot: SensorSnapshot | null;
  stats: Record<string, SensorStatEntry>;
  historyMap: Record<string, SensorHistoryPoint[]>;
  historyVersion?: number;
  throttlingEvents: ThrottlingEvent[];
  stabilityStatus: StabilityTestStatus | null;
  onStartTest: (config: StabilityTestConfig) => Promise<void>;
  onStopTest: () => Promise<void>;
}

type StabilityModuleId = StabilityMode | 'storage';

interface ModuleOption {
  id: StabilityModuleId;
  label: string;
  description: string;
  icon: React.ReactNode;
}

const STABILITY_MODULES: ModuleOption[] = [
  {
    id: 'cpu',
    label: 'CPU',
    description: 'Estresse AVX2/AVX/SSE com verificação de erros',
    icon: <Cpu className="w-4 h-4" />,
  },
  {
    id: 'ram',
    label: 'Memória (RAM)',
    description: 'Leitura, escrita e integridade de padrões em memória',
    icon: <MemoryStick className="w-4 h-4" />,
  },
  {
    id: '3d-standard',
    label: '3D Padrão',
    description: 'Carga gráfica DirectX 12 contínua',
    icon: <Box className="w-4 h-4" />,
  },
  {
    id: '3d-adaptive',
    label: '3D Adaptativo',
    description: 'Carga gráfica variável para testar transientes de GPU',
    icon: <Activity className="w-4 h-4" />,
  },
  {
    id: 'vram',
    label: 'VRAM',
    description: 'Alocação e verificação de memória de vídeo',
    icon: <Flame className="w-4 h-4" />,
  },
  {
    id: 'power',
    label: 'Energia (Combinado)',
    description: 'CPU + GPU simultâneos para carga máxima na fonte',
    icon: <Zap className="w-4 h-4" />,
  },
  {
    id: 'storage',
    label: 'Armazenamento',
    description: 'Saúde S.M.A.R.T. e Benchmark CrystalDisk',
    icon: <HardDrive className="w-4 h-4" />,
  },
];

const DURATION_OPTIONS: Array<{ value: number | null; label: string }> = [
  { value: null, label: 'Contínuo' },
  { value: 900, label: '15m' },
  { value: 1800, label: '30m' },
  { value: 3600, label: '1h' },
];

function formatElapsed(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

function selectRelevantSensors(
  sensors: SensorReading[],
  moduleId: StabilityModuleId
): SensorReading[] {
  const isCpu = (s: SensorReading) => s.deviceType === 'cpu';
  const isGpu = (s: SensorReading) => s.deviceType === 'gpu';
  const isMem = (s: SensorReading) => s.deviceType === 'memory';

  const pickByOrder = (candidates: SensorReading[], maxCount: number): SensorReading[] => {
    const picked: SensorReading[] = [];
    const seen = new Set<string>();
    for (const s of candidates) {
      if (!seen.has(s.id)) {
        seen.add(s.id);
        picked.push(s);
        if (picked.length >= maxCount) break;
      }
    }
    return picked;
  };

  if (moduleId === 'cpu') {
    const preferred = [
      ...sensors.filter((s) => isCpu(s) && s.category === 'temperature'),
      ...sensors.filter((s) => isCpu(s) && s.category === 'power'),
      ...sensors.filter((s) => isCpu(s) && s.category === 'clock'),
      ...sensors.filter((s) => isCpu(s) && s.category === 'load'),
    ];
    return pickByOrder(preferred, 4);
  }

  if (moduleId === 'ram') {
    const preferred = [
      ...sensors.filter((s) => isMem(s) && s.category === 'load'),
      ...sensors.filter((s) => isMem(s) && s.category === 'temperature'),
      ...sensors.filter((s) => isCpu(s) && s.category === 'temperature'),
      ...sensors.filter((s) => isMem(s)),
    ];
    return pickByOrder(preferred, 4);
  }

  if (moduleId === '3d-standard' || moduleId === '3d-adaptive' || moduleId === 'vram') {
    const preferred = [
      ...sensors.filter((s) => isGpu(s) && s.category === 'temperature'),
      ...sensors.filter((s) => isGpu(s) && s.category === 'power'),
      ...sensors.filter((s) => isGpu(s) && s.category === 'clock'),
      ...sensors.filter((s) => isGpu(s) && s.category === 'load'),
    ];
    return pickByOrder(preferred, 4);
  }

  // power or fallback: combine CPU + GPU key curves
  const preferred = [
    ...sensors.filter((s) => isCpu(s) && s.category === 'temperature'),
    ...sensors.filter((s) => isGpu(s) && s.category === 'temperature'),
    ...sensors.filter((s) => isCpu(s) && s.category === 'power'),
    ...sensors.filter((s) => isGpu(s) && s.category === 'power'),
  ];
  return pickByOrder(preferred, 4);
}

const CATEGORY_ACCENT: Record<string, string> = {
  temperature: '#f43f5e',
  power: '#a855f7',
  clock: '#00E1FF',
  load: '#10b981',
  voltage: '#f59e0b',
};

export const StabilityTestView: React.FC<StabilityTestViewProps> = ({
  snapshot,
  stats,
  historyMap,
  historyVersion,
  throttlingEvents,
  stabilityStatus,
  onStartTest,
  onStopTest,
}) => {
  const [selectedModule, setSelectedModule] = useState<StabilityModuleId>('cpu');
  const [durationSec, setDurationSec] = useState<number | null>(null);

  // CPU options
  const [cpuDataset, setCpuDataset] = useState<'small' | 'medium' | 'large'>('medium');
  const [cpuIntensity, setCpuIntensity] = useState<'normal' | 'extreme'>('normal');
  const [cpuLoad, setCpuLoad] = useState<'steady' | 'variable'>('steady');
  const [cpuIsa, setCpuIsa] = useState<'auto' | 'sse' | 'avx' | 'avx2'>('auto');

  // RAM options
  const [ramPercent, setRamPercent] = useState<number>(80);

  // GPU adapters
  const [gpuAdapters, setGpuAdapters] = useState<GpuAdapterInfo[]>([]);
  const [gpuAdapterIndex, setGpuAdapterIndex] = useState<number>(0);

  const [actionBusy, setActionBusy] = useState<boolean>(false);

  useEffect(() => {
    window.mwApi
      .listGpuAdapters()
      .then((adapters) => {
        setGpuAdapters(adapters);
        if (adapters.length > 0) {
          setGpuAdapterIndex(adapters[0].index);
        }
      })
      .catch(() => undefined);
  }, []);

  const isRunning = Boolean(stabilityStatus?.running);
  const progress = stabilityStatus?.progress ?? null;
  const activeMode = stabilityStatus?.config?.mode ?? progress?.mode ?? null;

  const combinedThrottlingEvents = useMemo(() => {
    const map = new Map<string, ThrottlingEvent>();
    for (const ev of throttlingEvents) {
      map.set(`${ev.ts}-${ev.kind}-${ev.deviceName}-${ev.sensorId ?? ''}`, ev);
    }
    if (progress?.throttlingEvents) {
      for (const ev of progress.throttlingEvents) {
        map.set(`${ev.ts}-${ev.kind}-${ev.deviceName}-${ev.sensorId ?? ''}`, ev);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.ts - a.ts);
  }, [throttlingEvents, progress?.throttlingEvents]);

  const throttlingCount = Math.max(
    progress?.throttlingCount ?? 0,
    combinedThrottlingEvents.length
  );

  const relevantSensors = useMemo(
    () => selectRelevantSensors(snapshot?.sensors ?? [], selectedModule),
    [snapshot?.sensors, selectedModule]
  );

  const handleStart = async () => {
    if (selectedModule === 'storage' || isRunning || actionBusy) return;
    setActionBusy(true);
    try {
      const config: StabilityTestConfig = {
        mode: selectedModule,
        durationSec,
      };
      if (selectedModule === 'cpu' || selectedModule === 'power') {
        config.cpuDataset = cpuDataset;
        config.cpuIntensity = cpuIntensity;
        config.cpuLoad = cpuLoad;
        config.cpuIsa = cpuIsa;
      }
      if (selectedModule === 'ram') {
        config.ramPercent = ramPercent;
      }
      if (
        selectedModule === '3d-standard' ||
        selectedModule === '3d-adaptive' ||
        selectedModule === 'vram' ||
        selectedModule === 'power'
      ) {
        config.gpuAdapterIndex = gpuAdapterIndex;
      }
      await onStartTest(config);
    } finally {
      setActionBusy(false);
    }
  };

  const handleStop = async () => {
    if (!isRunning || actionBusy) return;
    setActionBusy(true);
    try {
      await onStopTest();
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0 gap-3">
      {/* Top Telemetry Summary Bar (Spec 5.2) */}
      <TelemetrySummaryBar
        snapshot={snapshot}
        historyMap={historyMap}
        historyVersion={historyVersion}
      />

      {/* Top Module Selector */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 shrink-0">
        {STABILITY_MODULES.map((mod) => {
          const isSelected = selectedModule === mod.id;
          const isActiveRunning = isRunning && activeMode === mod.id;
          return (
            <button
              key={mod.id}
              type="button"
              onClick={() => setSelectedModule(mod.id)}
              title={mod.description}
              className={`relative flex items-center gap-2 px-3 py-2.5 rounded-xl border text-left transition-all ${
                isSelected
                  ? 'bg-slate-900/95 border-cyan-500/60 text-cyan-300 shadow-[0_0_14px_rgba(0,225,255,0.14)]'
                  : 'bg-slate-900/60 border-slate-800/90 text-slate-300 hover:border-slate-700'
              }`}
            >
              <span className={isSelected ? 'text-cyan-400' : 'text-slate-400'}>{mod.icon}</span>
              <span className="text-xs font-semibold truncate">{mod.label}</span>
              {isActiveRunning && (
                <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse ml-auto shrink-0" />
              )}
            </button>
          );
        })}
      </div>

      {selectedModule === 'storage' ? (
        <div className="flex-1 min-h-0">
          <StorageCrystalView />
        </div>
      ) : (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 overflow-hidden">
          {/* Left Panel: Controls, Live Status & Throttling Log */}
          <aside className="lg:col-span-4 flex flex-col gap-3 min-h-0 overflow-y-auto pr-0.5">
            {/* Control Card */}
            <div className="bg-slate-900/75 border border-slate-800/90 rounded-2xl p-4 space-y-3.5">
              <div>
                <h3 className="text-sm font-bold text-slate-100">
                  {STABILITY_MODULES.find((m) => m.id === selectedModule)?.label}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {STABILITY_MODULES.find((m) => m.id === selectedModule)?.description}
                </p>
              </div>

              {/* Duration selector */}
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-400">Duração</label>
                <div className="grid grid-cols-4 gap-1 bg-slate-950/80 border border-slate-800 rounded-xl p-1">
                  {DURATION_OPTIONS.map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      disabled={isRunning}
                      onClick={() => setDurationSec(opt.value)}
                      className={`py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                        durationSec === opt.value
                          ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      } disabled:opacity-50`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* CPU / Power options */}
              {(selectedModule === 'cpu' || selectedModule === 'power') && (
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-400">Conjunto</label>
                    <select
                      value={cpuDataset}
                      disabled={isRunning}
                      onChange={(e) =>
                        setCpuDataset(e.target.value as 'small' | 'medium' | 'large')
                      }
                      className="w-full bg-slate-950/90 border border-slate-800 rounded-xl px-2.5 py-1.5 text-slate-200 disabled:opacity-50"
                    >
                      <option value="small">Pequeno (L1/L2)</option>
                      <option value="medium">Médio (L3)</option>
                      <option value="large">Grande (RAM)</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-400">Intensidade</label>
                    <select
                      value={cpuIntensity}
                      disabled={isRunning}
                      onChange={(e) => setCpuIntensity(e.target.value as 'normal' | 'extreme')}
                      className="w-full bg-slate-950/90 border border-slate-800 rounded-xl px-2.5 py-1.5 text-slate-200 disabled:opacity-50"
                    >
                      <option value="normal">Normal</option>
                      <option value="extreme">Extrema</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-400">Carga</label>
                    <select
                      value={cpuLoad}
                      disabled={isRunning}
                      onChange={(e) => setCpuLoad(e.target.value as 'steady' | 'variable')}
                      className="w-full bg-slate-950/90 border border-slate-800 rounded-xl px-2.5 py-1.5 text-slate-200 disabled:opacity-50"
                    >
                      <option value="steady">Constante</option>
                      <option value="variable">Variável</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-400">Instruções</label>
                    <select
                      value={cpuIsa}
                      disabled={isRunning}
                      onChange={(e) =>
                        setCpuIsa(e.target.value as 'auto' | 'sse' | 'avx' | 'avx2')
                      }
                      className="w-full bg-slate-950/90 border border-slate-800 rounded-xl px-2.5 py-1.5 text-slate-200 disabled:opacity-50"
                    >
                      <option value="auto">Auto</option>
                      <option value="avx2">AVX2</option>
                      <option value="avx">AVX</option>
                      <option value="sse">SSE</option>
                    </select>
                  </div>
                </div>
              )}

              {/* RAM options */}
              {selectedModule === 'ram' && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-slate-400">Uso de Memória Alvo</span>
                    <span className="font-mono text-cyan-300 font-bold">{ramPercent}%</span>
                  </div>
                  <input
                    type="range"
                    min={25}
                    max={95}
                    step={5}
                    value={ramPercent}
                    disabled={isRunning}
                    onChange={(e) => setRamPercent(Number(e.target.value))}
                    className="w-full accent-cyan-400"
                  />
                </div>
              )}

              {/* GPU Adapter selector */}
              {(selectedModule === '3d-standard' ||
                selectedModule === '3d-adaptive' ||
                selectedModule === 'vram' ||
                selectedModule === 'power') &&
                gpuAdapters.length > 0 && (
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-400">
                      Adaptador GPU
                    </label>
                    <select
                      value={gpuAdapterIndex}
                      disabled={isRunning}
                      onChange={(e) => setGpuAdapterIndex(Number(e.target.value))}
                      className="w-full bg-slate-950/90 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 disabled:opacity-50"
                    >
                      {gpuAdapters.map((g) => (
                        <option key={g.index} value={g.index}>
                          {g.name} ({g.vramMB} MB)
                        </option>
                      ))}
                    </select>
                  </div>
                )}

              {/* Start / Stop Button */}
              {!isRunning ? (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={handleStart}
                  className="w-full py-2.5 px-4 rounded-xl btn-cyan-gradient text-xs font-bold flex items-center justify-center gap-2 shadow-lg disabled:opacity-50"
                >
                  <Play className="w-4 h-4" />
                  Iniciar Teste de Estabilidade
                </button>
              ) : (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={handleStop}
                  className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-lg disabled:opacity-50"
                >
                  <Square className="w-4 h-4" />
                  Parar Teste
                </button>
              )}

              {stabilityStatus?.errorMessage && (
                <div className="p-2.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200">
                  {stabilityStatus.errorMessage}
                </div>
              )}
            </div>

            {/* Live Counters Card */}
            <div className="bg-slate-900/75 border border-slate-800/90 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-300">Status da Execução</span>
                <span
                  className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded-full border ${
                    isRunning
                      ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                      : 'bg-slate-800 text-slate-400 border-slate-700'
                  }`}
                >
                  {isRunning ? 'EM EXECUÇÃO' : 'OCIOSO'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-slate-950/75 border border-slate-800 rounded-xl p-2">
                  <div className="text-[10px] text-slate-400">Tempo</div>
                  <div className="text-sm font-mono font-bold text-slate-100 tabular-nums">
                    {formatElapsed(progress?.elapsedSec ?? 0)}
                  </div>
                </div>
                <div className="bg-slate-950/75 border border-slate-800 rounded-xl p-2">
                  <div className="text-[10px] text-slate-400">Erros</div>
                  <div
                    className={`text-sm font-mono font-bold tabular-nums ${
                      (progress?.errors ?? 0) > 0 ? 'text-rose-400' : 'text-emerald-300'
                    }`}
                  >
                    {progress?.errors ?? 0}
                  </div>
                </div>
                <div className="bg-slate-950/75 border border-slate-800 rounded-xl p-2">
                  <div className="text-[10px] text-slate-400">Throttling</div>
                  <div
                    className={`text-sm font-mono font-bold tabular-nums ${
                      throttlingCount > 0 ? 'text-amber-300' : 'text-slate-200'
                    }`}
                  >
                    {throttlingCount}
                  </div>
                </div>
              </div>

              {progress?.detail && (
                <div className="text-[11px] font-mono text-slate-300 bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-2">
                  {progress.detail}
                </div>
              )}

              {/* Mode-specific live metrics */}
              {(progress?.fps !== null && progress?.fps !== undefined) ||
              (progress?.writeGBs !== null && progress?.writeGBs !== undefined) ||
              (progress?.vramAllocatedMB !== null && progress?.vramAllocatedMB !== undefined) ? (
                <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                  {progress?.fps !== null && progress?.fps !== undefined && (
                    <div className="bg-slate-950/70 border border-slate-800 rounded-lg px-2.5 py-1.5">
                      <span className="text-[10px] text-slate-400 block">FPS</span>
                      <span className="text-cyan-300 font-bold">{progress.fps.toFixed(1)}</span>
                    </div>
                  )}
                  {progress?.frametimeMs !== null && progress?.frametimeMs !== undefined && (
                    <div className="bg-slate-950/70 border border-slate-800 rounded-lg px-2.5 py-1.5">
                      <span className="text-[10px] text-slate-400 block">Frametime</span>
                      <span className="text-slate-200 font-bold">
                        {progress.frametimeMs.toFixed(2)} ms
                      </span>
                    </div>
                  )}
                  {progress?.readGBs !== null && progress?.readGBs !== undefined && (
                    <div className="bg-slate-950/70 border border-slate-800 rounded-lg px-2.5 py-1.5">
                      <span className="text-[10px] text-slate-400 block">Leitura RAM</span>
                      <span className="text-cyan-300 font-bold">{progress.readGBs.toFixed(2)} GB/s</span>
                    </div>
                  )}
                  {progress?.writeGBs !== null && progress?.writeGBs !== undefined && (
                    <div className="bg-slate-950/70 border border-slate-800 rounded-lg px-2.5 py-1.5">
                      <span className="text-[10px] text-slate-400 block">Escrita RAM</span>
                      <span className="text-emerald-300 font-bold">
                        {progress.writeGBs.toFixed(2)} GB/s
                      </span>
                    </div>
                  )}
                  {progress?.vramAllocatedMB !== null && progress?.vramAllocatedMB !== undefined && (
                    <div className="bg-slate-950/70 border border-slate-800 rounded-lg px-2.5 py-1.5 col-span-2">
                      <span className="text-[10px] text-slate-400 block">VRAM Alocada</span>
                      <span className="text-purple-300 font-bold">
                        {Math.round(progress.vramAllocatedMB)} MB
                      </span>
                    </div>
                  )}
                </div>
              ) : null}

              <div className="text-[11px] text-slate-400 leading-relaxed">
                Testes de estabilidade nunca interrompem automaticamente em caso de throttling ou
                erros; todos os eventos são registrados nas curvas ao vivo.
              </div>
            </div>

            {/* Throttling & Errors Event Log */}
            {combinedThrottlingEvents.length > 0 && (
              <div className="bg-slate-900/75 border border-amber-500/30 rounded-2xl p-3.5 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Eventos de Throttling / Erros ({combinedThrottlingEvents.length})
                </div>
                <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                  {combinedThrottlingEvents.slice(0, 30).map((ev, idx) => (
                    <div
                      key={`${ev.ts}-${idx}`}
                      className="text-[11px] bg-slate-950/80 border border-slate-800 rounded-lg px-2.5 py-1.5"
                    >
                      <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                        <span className="text-amber-300 font-semibold">{ev.deviceName}</span>
                        <span>{new Date(ev.ts).toLocaleTimeString('pt-BR')}</span>
                      </div>
                      <div className="text-slate-200 mt-0.5">{ev.message}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>

          {/* Right Panel: Live Sensor Curves */}
          <section className="lg:col-span-8 min-h-0 overflow-y-auto pr-0.5">
            {relevantSensors.length === 0 ? (
              <div className="h-full min-h-[260px] flex flex-col items-center justify-center bg-slate-900/60 border border-slate-800/90 rounded-2xl p-6 text-center">
                <Activity className="w-8 h-8 text-cyan-500/60 mb-2.5" />
                <p className="text-sm font-medium text-slate-200">
                  Aguardando leitura de sensores em tempo real...
                </p>
                <p className="text-xs text-slate-400 mt-1 max-w-md">
                  Os gráficos de curva ao vivo serão exibidos automaticamente assim que o coletor
                  de telemetria reportar sensores para este módulo.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                {relevantSensors.map((sensor) => {
                  const stat = stats[sensor.id];
                  const points = historyMap[sensor.id] ?? [];
                  const sensorThrottling = combinedThrottlingEvents.filter(
                    (ev) =>
                      ev.sensorId === sensor.id ||
                      (!ev.sensorId && ev.deviceName === sensor.deviceName)
                  );
                  return (
                    <SensorChartCanvas
                      key={sensor.id}
                      title={`${sensor.deviceName} • ${sensor.name}`}
                      unit={sensor.unit}
                      points={points}
                      historyVersion={historyVersion}
                      throttlingEvents={sensorThrottling}
                      currentValue={stat?.current ?? sensor.value}
                      minValue={stat?.min ?? sensor.value}
                      maxValue={stat?.max ?? sensor.value}
                      accentColor={CATEGORY_ACCENT[sensor.category] ?? '#00E1FF'}
                    />
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};

export default StabilityTestView;
