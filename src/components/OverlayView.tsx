import React, { useEffect, useState } from 'react';
import { Activity, Eye, Gauge, Monitor, Power, RotateCcw, ShieldAlert } from 'lucide-react';
import { OverlayConfig, OverlayLayout, OverlayMetrics, OverlayPosition } from '../types/ipc';
import { OverlayHudCard } from './OverlayHud';

interface OverlayViewProps {
  config: OverlayConfig;
  metrics: OverlayMetrics | null;
  isAdmin: boolean;
  onUpdateConfig: (patch: Partial<OverlayConfig>) => void;
  onToggleOverlay: () => void;
  onResetStats: () => void;
  onRelaunchAdmin: () => void;
}

const POSITION_OPTIONS: { value: OverlayPosition; label: string }[] = [
  { value: 'top-left', label: 'Superior Esquerdo' },
  { value: 'top-right', label: 'Superior Direito' },
  { value: 'bottom-left', label: 'Inferior Esquerdo' },
  { value: 'bottom-right', label: 'Inferior Direito' }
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
      className="block space-y-2"
      style={{ userSelect: 'none' }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-400 font-medium">{label}</span>
        <span className="text-cyan-300 font-mono font-semibold tabular-nums">{valueLabel}</span>
      </div>

      <div style={{ position: 'relative', height: '24px', display: 'flex', alignItems: 'center' }}>
        {/* Transparent track */}
        <div
          style={{
            width: '100%',
            height: '8px',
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
            width: '16px',
            height: '16px',
            borderRadius: '9999px',
            backgroundColor: '#67e8f9',
            border: '2px solid #020617',
            boxShadow: hovered ? '0 0 16px rgba(0, 225, 255, 0.95)' : '0 0 10px rgba(0, 225, 255, 0.75)',
            transform: `translate(-50%, -50%) scale(${hovered ? 1.15 : 1})`,
            transition: 'left 160ms cubic-bezier(0.16, 1, 0.3, 1), transform 150ms ease, box-shadow 150ms ease'
          }}
        />

        {/* Native accessible range input */}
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
  isAdmin,
  onUpdateConfig,
  onToggleOverlay,
  onResetStats,
  onRelaunchAdmin
}: OverlayViewProps) {
  useEffect(() => {
    window.mwApi.setOverlayPreview(true).catch(() => undefined);
    return () => {
      window.mwApi.setOverlayPreview(false).catch(() => undefined);
    };
  }, []);

  const previewAlignItems = config.position.startsWith('bottom') ? 'flex-end' : 'flex-start';
  const previewJustifyContent = config.position.endsWith('right') ? 'flex-end' : 'flex-start';

  return (
    <div className="space-y-5 pb-8">
      {/* Header Card */}
      <div className="rounded-2xl bg-slate-900/75 border border-slate-800/90 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
            <Gauge className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-100">Overlay de Desempenho para Jogos</h2>
            <p className="text-xs text-slate-400">
              HUD flutuante click-through com FPS (ETW / PresentMon, seguro para anti-cheat), GPU, VRAM, CPU e RAM.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onResetStats}
            className="h-10 px-3.5 rounded-xl bg-slate-800/80 border border-slate-700/80 text-xs font-semibold text-slate-200 hover:border-cyan-500/40 flex items-center gap-2"
            title="Zera FPS Mínimo, Médio e Máximo (Ctrl+Shift+R)"
          >
            <RotateCcw className="w-4 h-4 text-cyan-400" />
            Zerar Mín/Méd/Máx
          </button>

          <button
            type="button"
            onClick={onToggleOverlay}
            className={`h-10 px-4 rounded-xl text-xs font-bold flex items-center gap-2 border transition ${
              config.enabled
                ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300 hover:bg-emerald-500/30'
                : 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300 hover:bg-cyan-500/30'
            }`}
          >
            <Power className="w-4 h-4" />
            {config.enabled ? 'Overlay Ativo (Desligar)' : 'Ativar Overlay'}
          </button>
        </div>
      </div>

      {/* Admin / FPS notice if not elevated */}
      {(!isAdmin || metrics?.fpsStatus === 'requires-admin') && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-amber-200">
            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              A captura de <strong>FPS via ETW (PresentMon)</strong> exige privilégios de Administrador. CPU, GPU, VRAM e
              RAM continuam funcionando normalmente.
            </span>
          </div>
          {!isAdmin && (
            <button
              type="button"
              onClick={onRelaunchAdmin}
              className="px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-400/50 text-xs font-semibold text-amber-200 hover:bg-amber-500/30"
            >
              Reiniciar como Admin
            </button>
          )}
        </div>
      )}

      {/* Two Columns: Left = Live Preview | Right = Position & Format */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5" style={{ alignItems: 'stretch' }}>
        {/* Left Column: Live Preview */}
        <div className="rounded-2xl bg-slate-900/70 border border-slate-800/80 p-5 flex flex-col space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
              <Eye className="w-4 h-4 text-cyan-400" />
              Pré-visualização em Tempo Real
            </div>
            <span className="text-[11px] text-slate-500 font-mono">
              {config.enabled ? 'ATIVO NA TELA' : 'PREVIEW'}
            </span>
          </div>

          <div
            className="flex-1 rounded-xl border border-slate-800/90 p-4 flex overflow-hidden"
            style={{
              minHeight: '360px',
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

        {/* Right Column: Position, Layout & Sliders */}
        <div className="rounded-2xl bg-slate-900/70 border border-slate-800/80 p-5 space-y-4 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
              <Monitor className="w-4 h-4 text-cyan-400" />
              Posição & Formato
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {POSITION_OPTIONS.map((opt) => {
                const active = config.position === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onUpdateConfig({ position: opt.value })}
                    className={`px-3 py-2.5 rounded-xl border text-xs font-semibold text-left transition ${
                      active
                        ? 'bg-cyan-500/15 border-cyan-500/60 text-cyan-300'
                        : 'bg-slate-950/50 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {(['vertical', 'horizontal'] as OverlayLayout[]).map((layout) => {
                const active = config.layout === layout;
                return (
                  <button
                    key={layout}
                    type="button"
                    onClick={() => onUpdateConfig({ layout })}
                    className={`px-3 py-2.5 rounded-xl border text-xs font-semibold transition ${
                      active
                        ? 'bg-cyan-500/15 border-cyan-500/60 text-cyan-300'
                        : 'bg-slate-950/50 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                    }`}
                  >
                    {layout === 'vertical' ? 'Coluna (Estilo Afterburner)' : 'Barra Horizontal Compacta'}
                  </button>
                );
              })}
            </div>

            {/* Animated Transparent Sliders */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
              <AnimatedSlider
                label="Opacidade do Fundo"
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

          <div className="rounded-xl bg-slate-950/60 border border-slate-800/80 p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Atalho Ligar / Desligar</span>
              <kbd className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-[11px] text-cyan-300">
                Ctrl + Shift + O
              </kbd>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Zerar FPS Mín / Méd / Máx</span>
              <kbd className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-[11px] text-cyan-300">
                Ctrl + Shift + R
              </kbd>
            </div>
            <p className="text-[11px] text-slate-500 pt-1">
              Dica: Para aparecer por cima do jogo, use o modo <strong>Janela sem Bordas (Borderless)</strong> nas
              configurações de vídeo do jogo.
            </p>
          </div>
        </div>
      </div>

      {/* Bottom Row: Metrics Selection */}
      <div className="rounded-2xl bg-slate-900/70 border border-slate-800/80 p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
          <Activity className="w-4 h-4 text-cyan-400" />
          Métricas Exibidas
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {METRIC_TOGGLES.map((item) => {
            const checked = Boolean(config[item.key]);
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onUpdateConfig({ [item.key]: !checked } as Partial<OverlayConfig>)}
                className={`p-3 rounded-xl border text-left transition flex items-start justify-between gap-2 ${
                  checked
                    ? 'bg-slate-950/70 border-cyan-500/45'
                    : 'bg-slate-950/35 border-slate-800/80 opacity-65 hover:opacity-90'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-200">{item.label}</div>
                  <div className="text-[11px] text-slate-500 truncate">{item.hint}</div>
                </div>
                <span
                  className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center text-[10px] font-bold shrink-0 ${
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
  );
}
