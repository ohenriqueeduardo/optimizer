import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowDownLeft,
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpLeft,
  ArrowUpRight,
  Eye,
  Gauge,
  Monitor,
  Power,
  RotateCcw
} from 'lucide-react';
import { OverlayConfig, OverlayMetrics, OverlayPosition } from '../types/ipc';
import { OverlayHudCard } from './OverlayHud';

interface OverlayViewProps {
  config: OverlayConfig;
  metrics: OverlayMetrics | null;
  onUpdateConfig: (patch: Partial<OverlayConfig>) => void;
  onToggleOverlay: () => void;
  onResetStats: () => void;
}

const DPAD_CELLS: (
  | { position: OverlayPosition; label: string; icon: React.ReactNode }
  | null
)[] = [
  { position: 'top-left', label: 'Superior Esquerdo', icon: <ArrowUpLeft className="w-5 h-5" /> },
  { position: 'top-center', label: 'Cima', icon: <ArrowUp className="w-5 h-5" /> },
  { position: 'top-right', label: 'Superior Direito', icon: <ArrowUpRight className="w-5 h-5" /> },
  { position: 'middle-left', label: 'Esquerda', icon: <ArrowLeft className="w-5 h-5" /> },
  null,
  { position: 'middle-right', label: 'Direita', icon: <ArrowRight className="w-5 h-5" /> },
  { position: 'bottom-left', label: 'Inferior Esquerdo', icon: <ArrowDownLeft className="w-5 h-5" /> },
  { position: 'bottom-center', label: 'Baixo', icon: <ArrowDown className="w-5 h-5" /> },
  { position: 'bottom-right', label: 'Inferior Direito', icon: <ArrowDownRight className="w-5 h-5" /> }
];

const METRIC_TOGGLES: { key: keyof OverlayConfig; label: string; hint: string }[] = [
  { key: 'showFps', label: 'FPS Atual', hint: 'Taxa de quadros em tempo real (ETW)' },
  { key: 'showFpsStats', label: 'FPS Mín / Méd / Máx', hint: 'Estatísticas da sessão do jogo ativo' },
  { key: 'showGpu', label: 'Uso de GPU (%)', hint: 'Carga do motor 3D da placa de vídeo' },
  { key: 'showVram', label: 'Uso de VRAM', hint: 'Memória dedicada de vídeo usada / total' },
  { key: 'showCpu', label: 'Uso de CPU (%)', hint: 'Utilização total do processador' },
  { key: 'showRam', label: 'Uso de RAM', hint: 'Memória principal usada / total e %' },
  { key: 'showProcessName', label: 'Nome do Jogo', hint: 'Executável em foco detectado pelo HUD' }
];

interface AnimatedSliderProps {
  label: string;
  valueLabel: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
}

function AnimatedSlider({ label, valueLabel, min, max, step, value, onChange }: AnimatedSliderProps) {
  const [hovered, setHovered] = useState(false);
  const ratio = Math.max(0, Math.min(1, (value - min) / (max - min)));
  const percent = ratio * 100;

  return (
    <label
      className="block space-y-1.5"
      style={{ userSelect: 'none' }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-400 font-medium">{label}</span>
        <span className="text-cyan-300 font-mono font-semibold tabular-nums">{valueLabel}</span>
      </div>

      <div style={{ position: 'relative', height: '20px', display: 'flex', alignItems: 'center' }}>
        {/* Transparent track */}
        <div
          style={{
            width: '100%',
            height: '7px',
            borderRadius: '9999px',
            backgroundColor: 'transparent',
            border: '1px solid rgba(51, 65, 85, 0.85)',
            overflow: 'hidden'
          }}
        >
          <div
            style={{
              width: `${percent}%`,
              height: '100%',
              borderRadius: '9999px',
              background: 'linear-gradient(90deg, rgba(6, 182, 212, 0.85), #00E1FF)',
              boxShadow: '0 0 12px rgba(0, 225, 255, 0.55)',
              transition: 'width 160ms cubic-bezier(0.16, 1, 0.3, 1)'
            }}
          />
        </div>

        {/* Animated glowing thumb */}
        <div
          style={{
            pointerEvents: 'none',
            position: 'absolute',
            top: '50%',
            left: `${percent}%`,
            width: '15px',
            height: '15px',
            borderRadius: '9999px',
            backgroundColor: '#67e8f9',
            border: '2px solid #020617',
            boxShadow: hovered ? '0 0 16px rgba(0, 225, 255, 0.95)' : '0 0 10px rgba(0, 225, 255, 0.75)',
            transform: `translate(-50%, -50%) scale(${hovered ? 1.15 : 1})`,
            transition: 'left 160ms cubic-bezier(0.16, 1, 0.3, 1), transform 150ms ease, box-shadow 150ms ease'
          }}
        />

        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number.parseFloat(e.target.value))}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            opacity: 0,
            cursor: 'pointer',
            margin: 0
          }}
        />
      </div>
    </label>
  );
}

export function OverlayView({
  config,
  metrics,
  onUpdateConfig,
  onToggleOverlay,
  onResetStats
}: OverlayViewProps) {
  useEffect(() => {
    window.mwApi.setOverlayPreview(true).catch(() => undefined);
    return () => {
      window.mwApi.setOverlayPreview(false).catch(() => undefined);
    };
  }, []);

  const previewAlignItems = config.position.startsWith('bottom')
    ? 'flex-end'
    : config.position.startsWith('middle')
      ? 'center'
      : 'flex-start';
  const previewJustifyContent = config.position.endsWith('right')
    ? 'flex-end'
    : config.position.endsWith('center')
      ? 'center'
      : 'flex-start';

  return (
    <div className="h-full flex flex-col gap-3" style={{ minHeight: 0 }}>
      {/* Compact Header Bar */}
      <div className="rounded-2xl bg-slate-900/75 border border-slate-800/90 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
            <Gauge className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-100 leading-tight">Overlay de Desempenho para Jogos</h2>
            <p className="text-[11px] text-slate-400">
              HUD click-through com FPS (ETW / PresentMon), GPU, VRAM, CPU e RAM.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onResetStats}
            className="h-9 px-3 rounded-xl bg-slate-800/80 border border-slate-700/80 text-xs font-semibold text-slate-200 hover:border-cyan-500/40 flex items-center gap-1.5"
            title="Zera FPS Mínimo, Médio e Máximo (Ctrl+Shift+R)"
          >
            <RotateCcw className="w-3.5 h-3.5 text-cyan-400" />
            Zerar Mín/Méd/Máx
          </button>

          <button
            type="button"
            onClick={onToggleOverlay}
            className={`h-9 px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition ${
              config.enabled
                ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300 hover:bg-emerald-500/30'
                : 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300 hover:bg-cyan-500/30'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            {config.enabled ? 'Overlay Ativo (Desligar)' : 'Ativar Overlay'}
          </button>
        </div>
      </div>

      {/* Top: Full-width Live Preview */}
      <div
        className="rounded-2xl bg-slate-900/70 border border-slate-800/80 p-3.5 flex flex-col gap-2 shrink-0"
        style={{ height: '185px' }}
      >
        <div className="flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
            <Eye className="w-3.5 h-3.5 text-cyan-400" />
            Pré-visualização em Tempo Real
          </div>
          <span className="text-[10px] text-slate-500 font-mono">
            {config.enabled ? 'ATIVO NA TELA' : 'PREVIEW'}
          </span>
        </div>

        <div
          className="flex-1 rounded-xl border border-slate-800/90 p-3 flex overflow-hidden"
          style={{
            minHeight: 0,
            alignItems: previewAlignItems,
            justifyContent: previewJustifyContent,
            backgroundImage:
              'radial-gradient(circle at 25% 20%, rgba(0, 225, 255, 0.14), transparent 45%), radial-gradient(circle at 80% 75%, rgba(168, 85, 247, 0.12), transparent 45%), linear-gradient(135deg, #0b101b 0%, #151a24 55%, #0c131d 100%)',
            transition: 'all 200ms ease'
          }}
        >
          <OverlayHudCard config={config} metrics={metrics} preview />
        </div>
      </div>

      {/* Bottom 50/50 Split: Left = Position & Format | Right = Scrollable Metrics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 flex-1" style={{ minHeight: 0 }}>
        {/* Left Half: Position & Format */}
        <div
          className="rounded-2xl bg-slate-900/70 border border-slate-800/80 p-4 flex flex-col justify-between gap-2.5"
          style={{ minHeight: 0 }}
        >
          <div className="flex-1 flex flex-col gap-2.5" style={{ minHeight: 0 }}>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200 shrink-0">
              <Monitor className="w-3.5 h-3.5 text-cyan-400" />
              Posição & Formato
            </div>

            <div className="flex-1 grid grid-cols-2 gap-4 items-stretch" style={{ minHeight: 0 }}>
              {/* Left Half (edge to center): Full-size 8-way D-Pad */}
              <div
                className="p-2.5 rounded-2xl bg-slate-950/70 border border-slate-800/90 h-full w-full"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                  gridTemplateRows: 'repeat(3, minmax(0, 1fr))',
                  gap: '8px',
                  minHeight: '150px'
                }}
              >
                {DPAD_CELLS.map((cell, idx) => {
                  if (!cell) {
                    return (
                      <div
                        key={`center-${idx}`}
                        className="rounded-xl bg-slate-900/80 border border-slate-800/80 flex items-center justify-center text-slate-500"
                        title="Tela"
                      >
                        <Monitor className="w-4 h-4" />
                      </div>
                    );
                  }
                  const active = config.position === cell.position;
                  return (
                    <button
                      key={cell.position}
                      type="button"
                      onClick={() => onUpdateConfig({ position: cell.position })}
                      title={cell.label}
                      aria-label={cell.label}
                      className={`rounded-xl border flex items-center justify-center transition ${
                        active
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300 shadow-[0_0_14px_rgba(0,225,255,0.32)]'
                          : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-100 hover:border-slate-700'
                      }`}
                    >
                      {cell.icon}
                    </button>
                  );
                })}
              </div>

              {/* Right Half: Opacity & Scale sliders */}
              <div className="flex flex-col justify-center gap-5 px-1">
                <AnimatedSlider
                  label="Opacidade"
                  valueLabel={`${Math.round(config.opacity * 100)}%`}
                  min={0}
                  max={1}
                  step={0.01}
                  value={config.opacity}
                  onChange={(val) => onUpdateConfig({ opacity: val })}
                />

                <AnimatedSlider
                  label="Escala do HUD"
                  valueLabel={`${config.scale.toFixed(2)}x`}
                  min={0.5}
                  max={1.5}
                  step={0.05}
                  value={config.scale}
                  onChange={(val) => onUpdateConfig({ scale: val })}
                />
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-slate-950/75 border border-slate-700/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-1.5">
                <span className="text-slate-200 font-medium">Alternar</span>
                <kbd className="px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-500/40 font-mono text-[11px] font-semibold text-cyan-200">
                  Ctrl+Shift+O
                </kbd>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-slate-200 font-medium">Zerar</span>
                <kbd className="px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-500/40 font-mono text-[11px] font-semibold text-cyan-200">
                  Ctrl+Shift+R
                </kbd>
              </div>
            </div>
            <span className="text-[11px] text-slate-300 font-medium">Janela sem Bordas recomendada</span>
          </div>
        </div>

        {/* Right Half: Scrollable Metrics */}
        <div
          className="rounded-2xl bg-slate-900/70 border border-slate-800/80 p-4 flex flex-col gap-2.5"
          style={{ minHeight: 0 }}
        >
          <div className="flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
              <Activity className="w-3.5 h-3.5 text-cyan-400" />
              Métricas Exibidas
            </div>
            <span className="text-[10px] text-slate-500 font-mono">
              {METRIC_TOGGLES.filter((m) => Boolean(config[m.key])).length}/{METRIC_TOGGLES.length} ativas
            </span>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 pr-1" style={{ minHeight: 0 }}>
            {METRIC_TOGGLES.map((item) => {
              const checked = Boolean(config[item.key]);
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onUpdateConfig({ [item.key]: !checked } as Partial<OverlayConfig>)}
                  className={`w-full px-3 py-2 rounded-xl border text-left transition flex items-center justify-between gap-2 ${
                    checked
                      ? 'bg-slate-950/70 border-cyan-500/45'
                      : 'bg-slate-950/35 border-slate-800/80 opacity-65 hover:opacity-90'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-200 leading-tight">{item.label}</div>
                    <div className="text-[11px] text-slate-500 truncate">{item.hint}</div>
                  </div>
                  <span
                    className={`w-4 h-4 rounded flex items-center justify-center text-[10px] font-bold shrink-0 ${
                      checked ? 'bg-cyan-500 text-slate-950' : 'bg-slate-800 text-slate-500'
                    }`}
                  >
                    {checked ? '✓' : ''}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
