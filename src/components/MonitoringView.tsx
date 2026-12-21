import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  RotateCcw,
  Search,
  Wrench,
} from 'lucide-react';
import { TelemetrySummaryBar } from './TelemetrySummaryBar';
import { SensorChartCanvas } from './SensorChartCanvas';
import type {
  SensorCategory,
  SensorDeviceType,
  SensorReading,
  SensorSnapshot,
  SensorStatEntry,
  ThrottlingEvent,
} from '../types/ipc';

export interface MonitoringViewProps {
  snapshot: SensorSnapshot | null;
  stats: Record<string, SensorStatEntry>;
  historyMap: Record<string, Array<{ ts: number; value: number }>>;
  historyVersion?: number;
  throttlingEvents: ThrottlingEvent[];
  onResetStats: () => void | Promise<void>;
}

type CategoryFilter = 'all' | 'temperature' | 'voltage' | 'power' | 'fan' | 'clock' | 'load';

const CATEGORY_FILTERS: Array<{ id: CategoryFilter; label: string }> = [
  { id: 'all', label: 'Todos' },
  { id: 'temperature', label: 'Temperatura' },
  { id: 'voltage', label: 'Tensão' },
  { id: 'power', label: 'Potência' },
  { id: 'fan', label: 'Ventoinha' },
  { id: 'clock', label: 'Clock' },
  { id: 'load', label: 'Carga' },
];

const DEVICE_TYPE_ORDER: SensorDeviceType[] = [
  'cpu',
  'motherboard',
  'memory',
  'gpu',
  'storage',
  'controller',
  'other',
];

const DEVICE_TYPE_LABELS: Record<SensorDeviceType, string> = {
  cpu: 'CPU',
  motherboard: 'Placa-Mãe',
  memory: 'Memória',
  gpu: 'GPU',
  storage: 'Armazenamento',
  controller: 'Controlador',
  other: 'Outros',
};

const CATEGORY_ACCENT_COLORS: Record<SensorCategory, string> = {
  temperature: '#00E1FF',
  voltage: '#38BDF8',
  power: '#F59E0B',
  fan: '#10B981',
  clock: '#A855F7',
  load: '#22D3EE',
  data: '#34D399',
  throughput: '#60A5FA',
  other: '#00E1FF',
};

const MISSING_VALUE = '—';

function getDecimalsForSensor(unit: string, category: SensorCategory): number {
  const normalized = unit.trim().toLowerCase();
  if (category === 'voltage' || normalized === 'v' || normalized === 'mv') {
    return normalized === 'mv' ? 0 : 3;
  }
  if (category === 'clock' || normalized === 'mhz' || normalized === 'rpm') {
    return 0;
  }
  if (normalized === 'ghz') {
    return 2;
  }
  if (normalized === '%') {
    return 1;
  }
  return 1;
}

function formatSensorValue(
  value: number | null | undefined,
  unit: string,
  category: SensorCategory
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return MISSING_VALUE;
  }
  const decimals = getDecimalsForSensor(unit, category);
  const formatted = value.toFixed(decimals).replace('.', ',');
  return unit ? `${formatted} ${unit}` : formatted;
}

function pickPreferredSensor(
  sensors: SensorReading[],
  predicate: (sensor: SensorReading) => boolean,
  preferredPatterns: RegExp[]
): SensorReading | null {
  const matches = sensors.filter((s) => Number.isFinite(s.value) && predicate(s));
  if (matches.length === 0) return null;

  for (const pattern of preferredPatterns) {
    const found = matches.find((s) => pattern.test(s.name));
    if (found) return found;
  }
  return matches[0];
}

function selectDefaultSensorIds(sensors: SensorReading[]): string[] {
  const picked: SensorReading[] = [];

  const cpuTemp = pickPreferredSensor(
    sensors,
    (s) => s.deviceType === 'cpu' && s.category === 'temperature',
    [/package/i, /tctl|tdie/i, /core\s*max/i, /^cpu/i]
  );
  if (cpuTemp) picked.push(cpuTemp);

  const cpuClock = pickPreferredSensor(
    sensors,
    (s) => s.deviceType === 'cpu' && s.category === 'clock',
    [/core\s*#?0/i, /p-core/i, /effective/i, /core/i, /^cpu/i]
  );
  if (cpuClock) picked.push(cpuClock);

  const cpuPower = pickPreferredSensor(
    sensors,
    (s) => s.deviceType === 'cpu' && s.category === 'power',
    [/package/i, /total/i, /^cpu/i]
  );
  if (cpuPower) picked.push(cpuPower);

  const gpuTemp = pickPreferredSensor(
    sensors,
    (s) =>
      s.deviceType === 'gpu' &&
      s.category === 'temperature' &&
      !/hot\s*spot|hotspot|junction|memory|memória/i.test(s.name),
    [/core/i, /gpu\s*temp/i, /edge/i, /^gpu/i]
  );
  if (gpuTemp) picked.push(gpuTemp);

  const gpuHotSpot = pickPreferredSensor(
    sensors,
    (s) =>
      s.deviceType === 'gpu' &&
      s.category === 'temperature' &&
      /hot\s*spot|hotspot|junction/i.test(s.name),
    [/hot\s*spot|hotspot/i, /junction/i]
  );
  if (gpuHotSpot) picked.push(gpuHotSpot);

  const gpuPower = pickPreferredSensor(
    sensors,
    (s) => s.deviceType === 'gpu' && s.category === 'power',
    [/board/i, /total/i, /package/i, /gpu/i]
  );
  if (gpuPower) picked.push(gpuPower);

  const gpuClock = pickPreferredSensor(
    sensors,
    (s) =>
      s.deviceType === 'gpu' &&
      s.category === 'clock' &&
      !/memory|vram|memória/i.test(s.name),
    [/core/i, /graphics/i, /gpu/i]
  );
  if (gpuClock) picked.push(gpuClock);

  const ramUsage = pickPreferredSensor(
    sensors,
    (s) =>
      s.deviceType === 'memory' &&
      (s.category === 'load' || (s.category === 'data' && s.unit.trim() === '%')),
    [/load|usage|uso|utiliza/i, /memory/i]
  );
  if (ramUsage) picked.push(ramUsage);

  return Array.from(new Set(picked.map((s) => s.id)));
}

interface DeviceGroup {
  deviceKey: string;
  deviceType: SensorDeviceType;
  typeLabel: string;
  deviceName: string;
  sensors: SensorReading[];
}

export const MonitoringView: React.FC<MonitoringViewProps> = ({
  snapshot,
  stats,
  historyMap,
  historyVersion,
  throttlingEvents,
  onResetStats,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<CategoryFilter>('all');
  const [selectedSensorIds, setSelectedSensorIds] = useState<Set<string>>(() => new Set());
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [driverBusy, setDriverBusy] = useState(false);
  const [driverStatus, setDriverStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  const defaultsInitializedRef = useRef(false);

  const sensors = snapshot?.sensors ?? [];

  useEffect(() => {
    if (defaultsInitializedRef.current || sensors.length === 0) {
      return;
    }
    const defaults = selectDefaultSensorIds(sensors);
    setSelectedSensorIds(new Set(defaults));
    defaultsInitializedRef.current = true;
  }, [sensors]);

  const filteredSensors = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return sensors.filter((sensor) => {
      if (activeCategory !== 'all' && sensor.category !== activeCategory) {
        return false;
      }
      if (!query) return true;
      return (
        sensor.name.toLowerCase().includes(query) ||
        sensor.deviceName.toLowerCase().includes(query) ||
        DEVICE_TYPE_LABELS[sensor.deviceType].toLowerCase().includes(query)
      );
    });
  }, [sensors, activeCategory, searchQuery]);

  const deviceGroups = useMemo<DeviceGroup[]>(() => {
    const map = new Map<string, DeviceGroup>();

    for (const sensor of filteredSensors) {
      const deviceKey = `${sensor.deviceType}::${sensor.deviceId || sensor.deviceName}`;
      let group = map.get(deviceKey);
      if (!group) {
        group = {
          deviceKey,
          deviceType: sensor.deviceType,
          typeLabel: DEVICE_TYPE_LABELS[sensor.deviceType] ?? 'Outros',
          deviceName: sensor.deviceName || DEVICE_TYPE_LABELS[sensor.deviceType] || 'Dispositivo',
          sensors: [],
        };
        map.set(deviceKey, group);
      }
      group.sensors.push(sensor);
    }

    const groups = Array.from(map.values());
    groups.sort((a, b) => {
      const orderA = DEVICE_TYPE_ORDER.indexOf(a.deviceType);
      const orderB = DEVICE_TYPE_ORDER.indexOf(b.deviceType);
      if (orderA !== orderB) {
        return (orderA === -1 ? 99 : orderA) - (orderB === -1 ? 99 : orderB);
      }
      return a.deviceName.localeCompare(b.deviceName, 'pt-BR');
    });

    return groups;
  }, [filteredSensors]);

  const selectedSensors = useMemo(() => {
    if (selectedSensorIds.size === 0) return [];
    return sensors.filter((s) => selectedSensorIds.has(s.id));
  }, [sensors, selectedSensorIds]);

  const toggleSensor = useCallback((sensorId: string) => {
    setSelectedSensorIds((prev) => {
      const next = new Set(prev);
      if (next.has(sensorId)) {
        next.delete(sensorId);
      } else {
        next.add(sensorId);
      }
      return next;
    });
  }, []);

  const toggleGroupCollapsed = useCallback((deviceKey: string) => {
    setCollapsedGroups((prev) => ({
      ...prev,
      [deviceKey]: !prev[deviceKey],
    }));
  }, []);

  const handleInstallPawnIo = useCallback(async () => {
    if (driverBusy) return;
    setDriverBusy(true);
    setDriverStatus(null);
    try {
      const result = await window.mwApi.installPawnIoDriver();
      setDriverStatus({
        ok: result.success,
        message:
          result.message ||
          (result.success
            ? 'Driver PawnIO instalado/reparado com sucesso.'
            : 'Falha ao instalar/reparar o driver PawnIO.'),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setDriverStatus({
        ok: false,
        message: `Erro ao acionar instalador do PawnIO: ${msg}`,
      });
    } finally {
      setDriverBusy(false);
    }
  }, [driverBusy]);

  const handleExportCsv = useCallback(async () => {
    setExportStatus(null);
    try {
      const ids = selectedSensorIds.size > 0 ? Array.from(selectedSensorIds) : undefined;
      const result = await window.mwApi.exportSensorsCsv(ids);
      if (result.canceled) {
        return;
      }
      if (result.success) {
        setExportStatus('CSV exportado');
      } else {
        setExportStatus(result.error || 'Falha ao exportar');
      }
    } catch {
      setExportStatus('Erro ao exportar CSV');
    }
  }, [selectedSensorIds]);

  const showPawnIoBanner =
    snapshot?.pawnIoStatus === 'blocked' || snapshot?.pawnIoStatus === 'missing';

  return (
    <div className="flex flex-col h-full min-h-0 gap-3 select-none">
      {/* Barra superior de resumo de telemetria */}
      <TelemetrySummaryBar
        snapshot={snapshot}
        historyMap={historyMap}
        historyVersion={historyVersion}
      />

      {/* Banner discreto de status do driver PawnIO */}
      {showPawnIoBanner && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-950/35 border border-amber-500/35 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="text-amber-100/90 truncate">
              {snapshot?.pawnIoStatus === 'blocked'
                ? 'Driver PawnIO bloqueado pelo sistema. Alguns sensores de hardware podem não estar disponíveis.'
                : 'Driver PawnIO ausente. Instale ou repare o driver para leitura completa dos sensores.'}
            </span>
            {driverStatus && (
              <span
                className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${
                  driverStatus.ok
                    ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                    : 'bg-rose-950/60 border-rose-500/40 text-rose-300'
                }`}
              >
                {driverStatus.message}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={handleInstallPawnIo}
            disabled={driverBusy}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 font-medium text-[11px] shrink-0"
          >
            <Wrench className="w-3.5 h-3.5" />
            {driverBusy ? 'Instalando...' : 'Instalar / Reparar PawnIO'}
          </button>
        </div>
      )}

      {/* Layout de duas colunas sem rodapé inferior */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* Painel Esquerdo: Árvore de Sensores */}
        <section className="lg:col-span-5 xl:col-span-4 flex flex-col min-h-0 bg-slate-900/80 border border-slate-800 rounded-2xl overflow-hidden">
          {/* Controles de busca, categorias e ações */}
          <div className="p-3 border-b border-slate-800/90 flex flex-col gap-2.5 shrink-0">
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filtrar sensores..."
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-slate-800 focus:border-cyan-500/60 focus:outline-none text-xs text-slate-100 placeholder:text-slate-500"
                />
              </div>

              <button
                type="button"
                onClick={onResetStats}
                title="Resetar Mín/Méd/Máx"
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-950/80 hover:bg-slate-800/90 border border-slate-800 hover:border-cyan-500/40 text-[11px] font-medium text-slate-200 shrink-0"
              >
                <RotateCcw className="w-3 h-3 text-cyan-400" />
                <span>Resetar Mín/Méd/Máx</span>
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                disabled={sensors.length === 0}
                title="Exportar CSV"
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/35 text-[11px] font-medium text-cyan-300 shrink-0"
              >
                <Download className="w-3 h-3" />
                <span>Exportar CSV</span>
              </button>
            </div>

            {/* Filtros rápidos por categoria */}
            <div className="flex flex-wrap items-center gap-1">
              {CATEGORY_FILTERS.map((cat) => {
                const isActive = activeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveCategory(cat.id)}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                      isActive
                        ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                        : 'bg-slate-950/60 border-slate-800/90 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}

              {exportStatus && (
                <span className="ml-auto text-[10px] font-mono text-cyan-300/90 px-1.5">
                  {exportStatus}
                </span>
              )}
            </div>
          </div>

          {/* Cabeçalho da tabela de sensores */}
          <div className="grid grid-cols-[minmax(0,1fr)_64px_56px_56px_56px] gap-1 px-3 py-1.5 bg-slate-950/70 border-b border-slate-800/90 text-[10px] font-semibold uppercase tracking-wider text-slate-400 shrink-0">
            <div>Nome</div>
            <div className="text-right">Atual</div>
            <div className="text-right">Mín</div>
            <div className="text-right">Méd</div>
            <div className="text-right">Máx</div>
          </div>

          {/* Lista expansível agrupada por dispositivo */}
          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-800/50">
            {deviceGroups.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center p-6 text-center text-xs text-slate-500">
                <Activity className="w-6 h-6 text-slate-600 mb-2" />
                {sensors.length === 0
                  ? 'Aguardando leitura inicial dos sensores...'
                  : 'Nenhum sensor corresponde ao filtro aplicado.'}
              </div>
            ) : (
              deviceGroups.map((group) => {
                const isCollapsed = Boolean(collapsedGroups[group.deviceKey]);
                return (
                  <div key={group.deviceKey} className="bg-slate-900/40">
                    {/* Cabeçalho do dispositivo */}
                    <button
                      type="button"
                      onClick={() => toggleGroupCollapsed(group.deviceKey)}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 bg-slate-950/45 hover:bg-slate-800/60 text-left border-b border-slate-800/50"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        {isCollapsed ? (
                          <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        )}
                        <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-cyan-500/10 border border-cyan-500/25 text-cyan-300 shrink-0">
                          {group.typeLabel}
                        </span>
                        <span className="text-xs font-semibold text-slate-200 truncate">
                          {group.deviceName}
                        </span>
                      </div>
                      <span className="text-[10px] font-mono text-slate-500 tabular-nums shrink-0">
                        {group.sensors.length}
                      </span>
                    </button>

                    {/* Linhas dos sensores */}
                    {!isCollapsed && (
                      <div className="divide-y divide-slate-800/35">
                        {group.sensors.map((sensor) => {
                          const checked = selectedSensorIds.has(sensor.id);
                          const stat = stats[sensor.id];
                          const currentVal = stat?.current ?? sensor.value;
                          const minVal = stat?.min ?? sensor.value;
                          const avgVal = stat?.avg ?? sensor.value;
                          const maxVal = stat?.max ?? sensor.value;

                          return (
                            <label
                              key={sensor.id}
                              className={`grid grid-cols-[minmax(0,1fr)_64px_56px_56px_56px] gap-1 items-center px-3 py-1.5 cursor-pointer transition-colors text-[11px] ${
                                checked
                                  ? 'bg-cyan-500/10 hover:bg-cyan-500/15'
                                  : 'hover:bg-slate-800/45'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleSensor(sensor.id)}
                                  className="sr-only"
                                />
                                <span
                                  className={`w-3.5 h-3.5 rounded flex items-center justify-center border shrink-0 transition-colors ${
                                    checked
                                      ? 'bg-cyan-500 border-cyan-400 text-slate-950'
                                      : 'bg-slate-950 border-slate-700 text-transparent'
                                  }`}
                                >
                                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                                </span>
                                <span
                                  className={`truncate ${
                                    sensor.throttled
                                      ? 'text-rose-300 font-medium'
                                      : 'text-slate-200'
                                  }`}
                                  title={sensor.name}
                                >
                                  {sensor.name}
                                </span>
                              </div>

                              <div
                                className={`text-right font-mono tabular-nums truncate ${
                                  sensor.throttled
                                    ? 'text-rose-400 font-semibold'
                                    : 'text-cyan-300 font-semibold'
                                }`}
                              >
                                {formatSensorValue(currentVal, sensor.unit, sensor.category)}
                              </div>
                              <div className="text-right font-mono tabular-nums text-slate-400 truncate">
                                {formatSensorValue(minVal, sensor.unit, sensor.category)}
                              </div>
                              <div className="text-right font-mono tabular-nums text-slate-300 truncate">
                                {formatSensorValue(avgVal, sensor.unit, sensor.category)}
                              </div>
                              <div className="text-right font-mono tabular-nums text-slate-200 truncate">
                                {formatSensorValue(maxVal, sensor.unit, sensor.category)}
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Painel Direito: Grid de Gráficos */}
        <section className="lg:col-span-7 xl:col-span-8 min-h-0 overflow-y-auto pr-0.5">
          {selectedSensors.length === 0 ? (
            <div className="h-full min-h-[260px] flex flex-col items-center justify-center bg-slate-900/60 border border-slate-800/90 rounded-2xl p-6 text-center">
              <Activity className="w-8 h-8 text-cyan-500/60 mb-2.5" />
              <p className="text-sm font-medium text-slate-200">
                Nenhum sensor selecionado para exibição gráfica
              </p>
              <p className="text-xs text-slate-400 mt-1 max-w-md">
                Marque os sensores desejados na árvore à esquerda para acompanhar os gráficos em
                tempo real.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
              {selectedSensors.map((sensor) => {
                const stat = stats[sensor.id];
                const points = historyMap[sensor.id] ?? [];
                const sensorThrottling = throttlingEvents.filter(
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
                    accentColor={CATEGORY_ACCENT_COLORS[sensor.category] ?? '#00E1FF'}
                  />
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export default MonitoringView;
