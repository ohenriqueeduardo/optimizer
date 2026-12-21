import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ThrottlingEvent } from '../types/ipc';

export interface SensorChartCanvasProps {
  title: string;
  unit: string;
  points: Array<{ ts: number; value: number }>;
  historyVersion?: number;
  throttlingEvents?: ThrottlingEvent[];
  currentValue?: number | null;
  minValue?: number | null;
  maxValue?: number | null;
  accentColor?: string;
}

interface ChartSize {
  width: number;
  height: number;
}

interface PlotMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

interface HoverPoint {
  pointIndex: number;
  px: number;
  py: number;
  nearbyThrottle: ThrottlingEvent | null;
}

interface MousePosition {
  x: number;
  y: number;
}

const MISSING_VALUE = '—';
const PLOT_MARGINS: PlotMargins = { top: 12, right: 12, bottom: 22, left: 48 };
const DEFAULT_ACCENT = '#00E1FF';

function hexToRgba(color: string, alpha: number): string {
  const trimmed = color.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    const r = parseInt(trimmed.slice(1, 3), 16);
    const g = parseInt(trimmed.slice(3, 5), 16);
    const b = parseInt(trimmed.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = parseInt(trimmed[1] + trimmed[1], 16);
    const g = parseInt(trimmed[2] + trimmed[2], 16);
    const b = parseInt(trimmed[3] + trimmed[3], 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return `rgba(0, 225, 255, ${alpha})`;
}

function getDecimalsForUnit(unit: string, span = 10): number {
  const u = unit.trim().toUpperCase();
  if (u === 'V') return 3;
  if (u === 'MHZ' || u === 'RPM' || u === 'MB') return 0;
  if (span < 2) return 2;
  return 1;
}

function formatPtValue(value: number | null | undefined, unit: string, span = 10): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return MISSING_VALUE;
  }
  const decimals = getDecimalsForUnit(unit, span);
  const formatted = value.toFixed(decimals).replace('.', ',');
  return unit ? `${formatted} ${unit}` : formatted;
}

function formatAxisTick(value: number, unit: string, span: number): string {
  const decimals = unit.trim().toUpperCase() === 'V' ? 2 : span < 4 ? 1 : 0;
  return value.toFixed(decimals).replace('.', ',');
}

function formatTimestampPt(ts: number): string {
  return new Date(ts).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function getThrottleColor(kind: ThrottlingEvent['kind']): string {
  if (kind === 'error') return '#f43f5e';
  if (kind === 'power') return '#fbbf24';
  return '#f59e0b';
}

function getThrottleLabel(kind: ThrottlingEvent['kind']): string {
  if (kind === 'error') return 'Erro';
  if (kind === 'power') return 'Energia';
  return 'Térmico';
}

function computeYRange(
  points: Array<{ ts: number; value: number }>,
  unit: string
): { yMin: number; yMax: number; span: number } {
  if (points.length === 0) {
    return { yMin: 0, yMax: 100, span: 100 };
  }

  let dataMin = Infinity;
  let dataMax = -Infinity;
  for (let i = 0; i < points.length; i += 1) {
    const v = points[i].value;
    if (!Number.isFinite(v)) continue;
    if (v < dataMin) dataMin = v;
    if (v > dataMax) dataMax = v;
  }

  if (!Number.isFinite(dataMin) || !Number.isFinite(dataMax)) {
    return { yMin: 0, yMax: 100, span: 100 };
  }

  const rawSpan = dataMax - dataMin;
  const pad =
    rawSpan < 1e-6
      ? Math.max(Math.abs(dataMax) * 0.1, unit.trim() === '%' ? 5 : 1)
      : rawSpan * 0.12;

  let yMin = dataMin - pad;
  let yMax = dataMax + pad;

  if (unit.trim() === '%') {
    if (dataMin >= 0) yMin = Math.max(0, yMin);
    if (dataMax <= 100) yMax = Math.min(100, yMax);
    if (yMax - yMin < 5) {
      yMax = Math.min(100, yMin + 10);
    }
  } else if (dataMin >= 0 && yMin < 0) {
    yMin = 0;
  }

  const span = Math.max(yMax - yMin, 1e-3);
  return { yMin, yMax, span };
}

function findNearestPointIndex(points: Array<{ ts: number; value: number }>, targetTs: number): number {
  if (points.length <= 1) return 0;

  let lo = 0;
  let hi = points.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].ts < targetTs) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }

  if (lo > 0) {
    const distPrev = Math.abs(points[lo - 1].ts - targetTs);
    const distCurr = Math.abs(points[lo].ts - targetTs);
    if (distPrev <= distCurr) {
      return lo - 1;
    }
  }
  return lo;
}

/**
 * High-DPI 500 ms live telemetry chart rendered on `<canvas>` with auto-scaling Y axis,
 * hover crosshair tooltip (exact value + timestamp), and vertical throttling markers.
 */
export const SensorChartCanvas = React.memo(function SensorChartCanvas({
  title,
  unit,
  points,
  historyVersion,
  throttlingEvents = [],
  currentValue,
  minValue,
  maxValue,
  accentColor = DEFAULT_ACCENT,
}: SensorChartCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);

  const [size, setSize] = useState<ChartSize>({ width: 0, height: 0 });
  const [mousePos, setMousePos] = useState<MousePosition | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const nextWidth = Math.max(0, Math.floor(rect.width));
      const nextHeight = Math.max(0, Math.floor(rect.height));
      setSize((prev) =>
        prev.width === nextWidth && prev.height === nextHeight
          ? prev
          : { width: nextWidth, height: nextHeight }
      );
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const yRange = useMemo(() => computeYRange(points, unit), [points, unit, historyVersion]);

  const timeBounds = useMemo(() => {
    if (points.length === 0) {
      return { tMin: 0, tMax: 0, tSpan: 0 };
    }
    const tMin = points[0].ts;
    const tMax = points[points.length - 1].ts;
    return { tMin, tMax, tSpan: Math.max(tMax - tMin, 0) };
  }, [points, historyVersion]);

  const visibleThrottleEvents = useMemo(() => {
    if (points.length < 2 || throttlingEvents.length === 0) {
      return [];
    }
    const { tMin, tMax } = timeBounds;
    return throttlingEvents.filter((ev) => ev.ts >= tMin && ev.ts <= tMax);
  }, [points.length, throttlingEvents, timeBounds, historyVersion]);

  const hover = useMemo<HoverPoint | null>(() => {
    if (!mousePos || points.length === 0 || size.width <= 0 || size.height <= 0) {
      return null;
    }

    const plotW = Math.max(10, size.width - PLOT_MARGINS.left - PLOT_MARGINS.right);
    const plotH = Math.max(10, size.height - PLOT_MARGINS.top - PLOT_MARGINS.bottom);

    if (
      mousePos.x < PLOT_MARGINS.left ||
      mousePos.x > PLOT_MARGINS.left + plotW ||
      mousePos.y < PLOT_MARGINS.top ||
      mousePos.y > PLOT_MARGINS.top + plotH
    ) {
      return null;
    }

    const ratio = (mousePos.x - PLOT_MARGINS.left) / plotW;
    let pointIndex = 0;

    if (points.length > 1) {
      if (timeBounds.tSpan > 0) {
        const targetTs = timeBounds.tMin + ratio * timeBounds.tSpan;
        pointIndex = findNearestPointIndex(points, targetTs);
      } else {
        pointIndex = Math.max(0, Math.min(points.length - 1, Math.round(ratio * (points.length - 1))));
      }
    }

    const snapped = points[pointIndex];
    const px =
      points.length <= 1
        ? PLOT_MARGINS.left + plotW / 2
        : timeBounds.tSpan > 0
        ? PLOT_MARGINS.left + ((snapped.ts - timeBounds.tMin) / timeBounds.tSpan) * plotW
        : PLOT_MARGINS.left + (pointIndex / (points.length - 1)) * plotW;

    const normY = (snapped.value - yRange.yMin) / yRange.span;
    const py = PLOT_MARGINS.top + plotH - Math.max(0, Math.min(1, normY)) * plotH;

    let nearbyThrottle: ThrottlingEvent | null = null;
    if (visibleThrottleEvents.length > 0 && timeBounds.tSpan > 0) {
      let bestDist = 10;
      for (const ev of visibleThrottleEvents) {
        const mx = PLOT_MARGINS.left + ((ev.ts - timeBounds.tMin) / timeBounds.tSpan) * plotW;
        const dist = Math.abs(mx - mousePos.x);
        if (dist <= bestDist) {
          bestDist = dist;
          nearbyThrottle = ev;
        }
      }
    }

    return { pointIndex, px, py, nearbyThrottle };
  }, [mousePos, points, size, timeBounds, yRange, visibleThrottleEvents, historyVersion]);

  const drawChart = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || size.width <= 0 || size.height <= 0) {
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const targetW = Math.round(size.width * dpr);
    const targetH = Math.round(size.height * dpr);

    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.width, size.height);

    const plotW = Math.max(10, size.width - PLOT_MARGINS.left - PLOT_MARGINS.right);
    const plotH = Math.max(10, size.height - PLOT_MARGINS.top - PLOT_MARGINS.bottom);
    const plotRight = PLOT_MARGINS.left + plotW;
    const plotBottom = PLOT_MARGINS.top + plotH;

    // Subtle horizontal gridlines + Y ticks
    const gridSteps = 3;
    ctx.font = '10px "IBM Plex Mono", "Cascadia Code", Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    for (let i = 0; i <= gridSteps; i += 1) {
      const ratio = i / gridSteps;
      const y = PLOT_MARGINS.top + ratio * plotH;
      const tickValue = yRange.yMax - ratio * yRange.span;

      ctx.strokeStyle = i === gridSteps ? 'rgba(148, 163, 184, 0.22)' : 'rgba(148, 163, 184, 0.1)';
      ctx.lineWidth = 1;
      ctx.setLineDash(i === gridSteps ? [] : [3, 3]);
      ctx.beginPath();
      ctx.moveTo(PLOT_MARGINS.left, y);
      ctx.lineTo(plotRight, y);
      ctx.stroke();

      ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
      ctx.fillText(formatAxisTick(tickValue, unit, yRange.span), PLOT_MARGINS.left - 6, y);
    }
    ctx.setLineDash([]);

    if (points.length === 0) {
      ctx.font = '11px Inter, "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
      ctx.fillText('Aguardando amostras de telemetria...', PLOT_MARGINS.left + plotW / 2, PLOT_MARGINS.top + plotH / 2);
      return;
    }

    const toX = (index: number, ts: number): number => {
      if (points.length <= 1) return PLOT_MARGINS.left + plotW / 2;
      if (timeBounds.tSpan > 0) {
        return PLOT_MARGINS.left + ((ts - timeBounds.tMin) / timeBounds.tSpan) * plotW;
      }
      return PLOT_MARGINS.left + (index / (points.length - 1)) * plotW;
    };

    const toY = (val: number): number => {
      const norm = (val - yRange.yMin) / yRange.span;
      const clamped = Math.max(0, Math.min(1, norm));
      return plotBottom - clamped * plotH;
    };

    // Vertical throttling markers (Thermal, Power, Error)
    if (visibleThrottleEvents.length > 0 && timeBounds.tSpan > 0) {
      for (const ev of visibleThrottleEvents) {
        const mx = PLOT_MARGINS.left + ((ev.ts - timeBounds.tMin) / timeBounds.tSpan) * plotW;
        const color = getThrottleColor(ev.kind);

        ctx.save();
        ctx.strokeStyle = hexToRgba(color, 0.85);
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(mx, PLOT_MARGINS.top);
        ctx.lineTo(mx, plotBottom);
        ctx.stroke();

        // Top warning diamond/triangle marker
        ctx.setLineDash([]);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(mx, PLOT_MARGINS.top + 6);
        ctx.lineTo(mx - 4, PLOT_MARGINS.top);
        ctx.lineTo(mx + 4, PLOT_MARGINS.top);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // Curve area + stroke
    if (points.length >= 2) {
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < points.length; i += 1) {
        const x = toX(i, points[i].ts);
        const y = toY(points[i].value);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }

      const lastX = toX(points.length - 1, points[points.length - 1].ts);
      const firstX = toX(0, points[0].ts);

      const areaGrad = ctx.createLinearGradient(0, PLOT_MARGINS.top, 0, plotBottom);
      areaGrad.addColorStop(0, hexToRgba(accentColor, 0.25));
      areaGrad.addColorStop(1, hexToRgba(accentColor, 0.0));

      ctx.lineTo(lastX, plotBottom);
      ctx.lineTo(firstX, plotBottom);
      ctx.closePath();
      ctx.fillStyle = areaGrad;
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < points.length; i += 1) {
        const x = toX(i, points[i].ts);
        const y = toY(points[i].value);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 1.8;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.shadowColor = hexToRgba(accentColor, 0.45);
      ctx.shadowBlur = 6;
      ctx.stroke();
      ctx.restore();
    }

    // Live endpoint dot
    const lastPt = points[points.length - 1];
    const endX = toX(points.length - 1, lastPt.ts);
    const endY = toY(lastPt.value);
    ctx.beginPath();
    ctx.arc(endX, endY, 3, 0, Math.PI * 2);
    ctx.fillStyle = accentColor;
    ctx.fill();

    // X-axis start & end timestamps
    ctx.font = '10px "IBM Plex Mono", "Cascadia Code", Consolas, monospace';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
    ctx.textBaseline = 'top';
    if (points.length >= 2) {
      ctx.textAlign = 'left';
      ctx.fillText(formatTimestampPt(points[0].ts), PLOT_MARGINS.left, plotBottom + 6);
      ctx.textAlign = 'right';
      ctx.fillText(formatTimestampPt(lastPt.ts), plotRight, plotBottom + 6);
    } else {
      ctx.textAlign = 'center';
      ctx.fillText(formatTimestampPt(lastPt.ts), PLOT_MARGINS.left + plotW / 2, plotBottom + 6);
    }

    // Hover crosshair
    if (hover && hover.pointIndex >= 0 && hover.pointIndex < points.length) {
      const snapped = points[hover.pointIndex];
      const hx = toX(hover.pointIndex, snapped.ts);
      const hy = toY(snapped.value);

      ctx.save();
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);

      ctx.beginPath();
      ctx.moveTo(hx, PLOT_MARGINS.top);
      ctx.lineTo(hx, plotBottom);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(PLOT_MARGINS.left, hy);
      ctx.lineTo(plotRight, hy);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.arc(hx, hy, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = '#0f172a';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = accentColor;
      ctx.stroke();
      ctx.restore();
    }
  }, [size, points, unit, yRange, timeBounds, visibleThrottleEvents, accentColor, hover, historyVersion]);

  useEffect(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
    }
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      drawChart();
    });
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [drawChart]);

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setMousePos({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
  }, []);

  const handleMouseLeave = useCallback(() => {
    setMousePos(null);
  }, []);

  const hoveredPoint = hover && hover.pointIndex < points.length ? points[hover.pointIndex] : null;
  const tooltipAlignLeft = hover ? hover.px > size.width * 0.62 : false;

  return (
    <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3 flex flex-col gap-2 min-w-0">
      {/* Cabeçalho compacto sem rodapé inferior */}
      <div className="flex items-center justify-between gap-3 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: accentColor, boxShadow: `0 0 8px ${hexToRgba(accentColor, 0.7)}` }}
          />
          <h4 className="text-xs font-semibold text-slate-100 truncate" title={title}>
            {title}
          </h4>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 text-[11px] font-mono tabular-nums">
          <span className="text-cyan-400 font-bold">
            {formatPtValue(currentValue, unit, yRange.span)}
          </span>
          <span className="text-slate-400">
            Mín <span className="text-slate-200">{formatPtValue(minValue, unit, yRange.span)}</span>
          </span>
          <span className="text-slate-400">
            Máx <span className="text-slate-200">{formatPtValue(maxValue, unit, yRange.span)}</span>
          </span>
        </div>
      </div>

      {/* Área do gráfico High-DPI */}
      <div ref={containerRef} className="relative w-full h-40 select-none">
        <canvas
          ref={canvasRef}
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
          className="block w-full h-full cursor-crosshair"
        />

        {hover && hoveredPoint && (
          <div
            className="pointer-events-none absolute z-10 rounded-lg bg-slate-950/95 border border-slate-700/90 px-2.5 py-1.5 shadow-xl text-[11px] max-w-[230px]"
            style={{
              top: `${Math.max(6, Math.min(size.height - 56, hover.py - 16))}px`,
              left: tooltipAlignLeft ? undefined : `${Math.min(size.width - 140, hover.px + 12)}px`,
              right: tooltipAlignLeft ? `${Math.max(8, size.width - hover.px + 12)}px` : undefined,
            }}
          >
            <div className="font-mono font-bold text-cyan-300 tabular-nums">
              {formatPtValue(hoveredPoint.value, unit, yRange.span)}
            </div>
            <div className="font-mono text-[10px] text-slate-400 tabular-nums">
              {formatTimestampPt(hoveredPoint.ts)}
            </div>
            {hover.nearbyThrottle && (
              <div
                className="mt-1 pt-1 border-t border-slate-800 text-[10px] font-medium leading-snug"
                style={{ color: getThrottleColor(hover.nearbyThrottle.kind) }}
              >
                {getThrottleLabel(hover.nearbyThrottle.kind)}: {hover.nearbyThrottle.message}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
});
