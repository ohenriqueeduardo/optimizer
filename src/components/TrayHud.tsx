import React, { useEffect, useState } from 'react';
import {
  CalendarClock,
  Cpu,
  ExternalLink,
  HardDrive,
  Loader2,
  MemoryStick,
  Monitor,
  Power,
  RefreshCw,
  ShieldCheck,
  Zap
} from 'lucide-react';
import {
  LiveMetrics,
  OverlayConfig,
  SilentActionId,
  SilentJobStatus,
  SystemInfo
} from '../types/ipc';
import { HqTechLogo } from './HqTechLogo';

function getLoadColor(percent: number, isCriticalRam = false): string {
  if (isCriticalRam || percent >= 88) return '#f43f5e';
  if (percent >= 70) return '#f59e0b';
  return '#00E1FF';
}

function cleanCpuName(rawName?: string): string {
  if (!rawName) return 'Processador';
  return rawName
    .replace(/\s+with\s+Radeon.*$/i, '')
    .replace(/\s+Radeon\s+Vega.*$/i, '')
    .replace(/\s+@\s+[\d.]+\s*GHz/i, '')
    .replace(/\(R\)|\(TM\)/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function formatGB(value?: number): string {
  const num = Number.isFinite(value) ? Number(value) : 0;
  return num.toFixed(1).replace('.', ',');
}

interface MiniGaugeProps {
  label: string;
  valueText: string;
  subText: string;
  subTitle?: string;
  percent: number;
  icon: React.ReactNode;
  isCritical?: boolean;
}

function MiniGauge({
  label,
  valueText,
  subText,
  subTitle,
  percent,
  icon,
  isCritical = false
}: MiniGaugeProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const radius = 17;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;
  const strokeColor = getLoadColor(clamped, isCritical);

  return (
    <div
      className="tray-hud-gauge"
      style={{
        borderColor: isCritical ? 'rgba(244, 63, 94, 0.42)' : undefined
      }}
    >
      <div
        style={{
          position: 'relative',
          width: '42px',
          height: '42px',
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        <svg viewBox="0 0 42 42" width="42" height="42" style={{ transform: 'rotate(-90deg)' }}>
          <circle
            cx="21"
            cy="21"
            r={radius}
            fill="none"
            stroke="rgba(148, 163, 184, 0.14)"
            strokeWidth="3.2"
          />
          <circle
            cx="21"
            cy="21"
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{
              filter: `drop-shadow(0 0 4px ${strokeColor}66)`,
              transition: 'stroke-dashoffset 320ms cubic-bezier(0.16, 1, 0.3, 1), stroke 220ms ease'
            }}
          />
        </svg>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: strokeColor,
            pointerEvents: 'none'
          }}
        >
          {icon}
        </div>
      </div>

      <div style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: '2px' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '6px' }}>
          <span
            style={{
              fontSize: '11px',
              fontWeight: 600,
              color: '#CBD5E1',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap'
            }}
          >
            {label}
          </span>
          <span
            className="font-mono tabular-nums"
            style={{
              fontSize: '15px',
              fontWeight: 700,
              lineHeight: 1.1,
              flexShrink: 0,
              color: isCritical ? '#fb7185' : '#F8FAFC'
            }}
          >
            {valueText}
          </span>
        </div>
        <div
          title={subTitle || subText}
          style={{
            fontSize: '10.5px',
            color: '#8B97A8',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap'
          }}
        >
          {subText}
        </div>
      </div>
    </div>
  );
}

interface MiniToggleProps {
  checked: boolean;
  label: string;
  onChange: () => void;
}

function MiniToggle({ checked, label, onChange }: MiniToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      style={{
        width: '36px',
        height: '20px',
        padding: '2px',
        borderRadius: '9999px',
        flexShrink: 0,
        display: 'inline-flex',
        alignItems: 'center',
        backgroundColor: checked ? '#00B8D9' : 'rgba(51, 65, 85, 0.85)',
        boxShadow: checked
          ? '0 0 10px rgba(0, 225, 255, 0.35), inset 0 0 0 1px rgba(255, 255, 255, 0.14)'
          : 'inset 0 1px 2px rgba(0, 0, 0, 0.45), inset 0 0 0 1px rgba(148, 163, 184, 0.2)',
        transition: 'background-color 200ms ease, box-shadow 200ms ease'
      }}
    >
      <span
        style={{
          width: '16px',
          height: '16px',
          borderRadius: '9999px',
          backgroundColor: '#FFFFFF',
          transform: checked ? 'translateX(16px)' : 'translateX(0px)',
          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.4)',
          transition: 'transform 220ms cubic-bezier(0.34, 1.45, 0.64, 1)'
        }}
      />
    </button>
  );
}

const SILENT_ACTIONS: {
  id: SilentActionId;
  label: string;
  subtitle: string;
  icon: React.ReactNode;
}[] = [
  {
    id: 'clean-ram',
    label: 'Limpar RAM',
    subtitle: 'RAM, Temp & DNS',
    icon: <Zap className="w-3.5 h-3.5" />
  },
  {
    id: 'run-weekly',
    label: 'Otim. Semanal',
    subtitle: '8 etapas em 2º pl.',
    icon: <CalendarClock className="w-3.5 h-3.5" />
  },
  {
    id: 'upgrade-all',
    label: 'Atualizar Apps',
    subtitle: 'Winget silencioso',
    icon: <RefreshCw className="w-3.5 h-3.5" />
  },
  {
    id: 'check-updates',
    label: 'Checar Updates',
    subtitle: 'Win, Apps & App',
    icon: <ShieldCheck className="w-3.5 h-3.5" />
  }
];

export function TrayHud() {
  const [visible, setVisible] = useState(false);
  const [sysInfo, setSysInfo] = useState<SystemInfo | null>(null);
  const [liveMetrics, setLiveMetrics] = useState<LiveMetrics | null>(null);
  const [overlayConfig, setOverlayConfig] = useState<OverlayConfig | null>(null);
  const [autoStart, setAutoStart] = useState(false);
  const [jobStatus, setJobStatus] = useState<SilentJobStatus>({ running: {} });

  useEffect(() => {
    document.documentElement.classList.add('tray-hud-mode');

    window.mwApi.getSystemInfo().then(setSysInfo).catch(() => undefined);
    window.mwApi.getLiveMetrics().then(setLiveMetrics).catch(() => undefined);
    window.mwApi.getOverlayConfig().then(setOverlayConfig).catch(() => undefined);
    window.mwApi.getAutoStart().then(setAutoStart).catch(() => undefined);
    window.mwApi.getSilentJobStatus().then(setJobStatus).catch(() => undefined);

    const unsubVis = window.mwApi.onTrayHudVisibility((nextVisible) => {
      setVisible(nextVisible);
      if (nextVisible) {
        window.mwApi.getLiveMetrics().then(setLiveMetrics).catch(() => undefined);
        window.mwApi.getSystemInfo().then(setSysInfo).catch(() => undefined);
      }
    });
    const unsubOverlay = window.mwApi.onOverlayConfig(setOverlayConfig);
    const unsubAutoStart = window.mwApi.onAutoStartChanged(setAutoStart);
    const unsubJobs = window.mwApi.onSilentJobStatus(setJobStatus);

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        window.mwApi.hideTrayHud().catch(() => undefined);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.documentElement.classList.remove('tray-hud-mode');
      window.removeEventListener('keydown', onKeyDown);
      unsubVis();
      unsubOverlay();
      unsubAutoStart();
      unsubJobs();
    };
  }, []);

  useEffect(() => {
    if (!visible) return;
    const timer = setInterval(() => {
      window.mwApi.getLiveMetrics().then(setLiveMetrics).catch(() => undefined);
    }, 2000);
    return () => clearInterval(timer);
  }, [visible]);

  const cpuPercent = Math.round(liveMetrics?.cpuUsagePercent ?? 0);
  const gpuPercent = Math.round(liveMetrics?.gpuUsagePercent ?? 0);
  const ramPercent = Math.round(liveMetrics?.usedRamPercent ?? sysInfo?.usedRamPercent ?? 0);
  const freeRamGB = liveMetrics?.freeRamGB ?? sysInfo?.freeRamGB ?? 0;
  const totalRamGB = liveMetrics?.totalRamGB ?? sysInfo?.totalRamGB ?? 0;
  const isCriticalRam = ramPercent >= 85;

  const diskTotalGB = liveMetrics?.diskTotalGB ?? sysInfo?.diskTotalGB ?? 0;
  const diskFreeGB = liveMetrics?.diskFreeGB ?? sysInfo?.diskFreeGB ?? 0;
  const diskUsedPercent =
    liveMetrics?.diskUsedPercent !== undefined
      ? Math.round(liveMetrics.diskUsedPercent)
      : diskTotalGB > 0
        ? Math.round(((diskTotalGB - diskFreeGB) / diskTotalGB) * 100)
        : 0;

  const cleanedCpu = cleanCpuName(sysInfo?.cpuName);
  const gpuName = sysInfo?.gpuList[0]?.name || 'GPU Integrada';

  const activeJobs = Object.values(jobStatus.running).filter(Boolean) as {
    startedAt: number;
    label: string;
  }[];

  const handleToggleOverlay = () => {
    window.mwApi.toggleOverlay().then(setOverlayConfig).catch(() => undefined);
  };

  const handleToggleAutoStart = () => {
    window.mwApi.setAutoStart(!autoStart).then(setAutoStart).catch(() => undefined);
  };

  const handleRunSilentAction = (id: SilentActionId) => {
    if (jobStatus.running[id]) return;
    window.mwApi.runSilentAction(id).catch(() => undefined);
  };

  const handleOpenDashboard = () => {
    window.mwApi.openMainWindow('dashboard').catch(() => undefined);
  };

  const handleQuit = () => {
    window.mwApi.quitApp().catch(() => undefined);
  };

  return (
    <div
      style={{
        width: '100vw',
        height: '100vh',
        padding: '10px',
        boxSizing: 'border-box',
        backgroundColor: 'transparent',
        display: 'flex'
      }}
    >
      <div className="tray-hud-shell">
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            paddingBottom: '10px',
            borderBottom: '1px solid rgba(148, 163, 184, 0.12)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
            <HqTechLogo compact height={22} />
            <div style={{ minWidth: 0 }}>
              <div
                className="font-display"
                style={{
                  fontSize: '14px',
                  fontWeight: 700,
                  color: '#F8FAFC',
                  letterSpacing: '-0.01em',
                  lineHeight: 1.15
                }}
              >
                HQ Tech
              </div>
              <div style={{ fontSize: '10px', color: '#8B97A8', lineHeight: 1.15 }}>
                Monitor & Ações Rápidas
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
            <span
              className="font-mono"
              style={{
                fontSize: '10px',
                fontWeight: 700,
                padding: '3px 7px',
                borderRadius: '9999px',
                backgroundColor: sysInfo?.isAdmin ? 'rgba(16, 185, 129, 0.12)' : 'rgba(245, 158, 11, 0.12)',
                border: sysInfo?.isAdmin
                  ? '1px solid rgba(16, 185, 129, 0.35)'
                  : '1px solid rgba(245, 158, 11, 0.35)',
                color: sysInfo?.isAdmin ? '#34d399' : '#fbbf24'
              }}
            >
              {sysInfo?.isAdmin ? 'Admin' : 'Padrão'}
            </span>
            <button
              type="button"
              onClick={handleOpenDashboard}
              title="Abrir painel completo"
              className="tray-hud-icon-btn"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* 2x2 Hardware Telemetry Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            gap: '8px'
          }}
        >
          <MiniGauge
            label="CPU"
            valueText={`${cpuPercent}%`}
            subText={cleanedCpu}
            subTitle={sysInfo?.cpuName}
            percent={cpuPercent}
            icon={<Cpu className="w-3.5 h-3.5" />}
          />
          <MiniGauge
            label="GPU"
            valueText={`${gpuPercent}%`}
            subText={gpuName}
            subTitle={gpuName}
            percent={gpuPercent}
            icon={<Monitor className="w-3.5 h-3.5" />}
          />
          <MiniGauge
            label="RAM"
            valueText={`${ramPercent}%`}
            subText={`${formatGB(freeRamGB)}/${formatGB(totalRamGB)} GB livres`}
            percent={ramPercent}
            icon={<MemoryStick className="w-3.5 h-3.5" />}
            isCritical={isCriticalRam}
          />
          <MiniGauge
            label="Disco C:"
            valueText={`${diskUsedPercent}%`}
            subText={`${formatGB(diskFreeGB)} GB livres`}
            subTitle={`${formatGB(diskFreeGB)} GB livres de ${formatGB(diskTotalGB)} GB`}
            percent={diskUsedPercent}
            icon={<HardDrive className="w-3.5 h-3.5" />}
          />
        </div>

        {/* Quick Toggles Strip */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
            padding: '8px 10px',
            borderRadius: '12px',
            backgroundColor: 'rgba(15, 19, 26, 0.72)',
            border: '1px solid rgba(148, 163, 184, 0.12)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '11.5px', fontWeight: 600, color: '#E2E8F0', lineHeight: 1.2 }}>
                Overlay Gamer
              </div>
              <div className="font-mono" style={{ fontSize: '9.5px', color: '#64748B' }}>
                Atalho Ctrl+Shift+O
              </div>
            </div>
            <MiniToggle
              checked={Boolean(overlayConfig?.enabled)}
              label="Alternar Overlay Gamer"
              onChange={handleToggleOverlay}
            />
          </div>

          <div style={{ height: '1px', backgroundColor: 'rgba(148, 163, 184, 0.08)' }} />

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
            <div style={{ fontSize: '11.5px', fontWeight: 600, color: '#E2E8F0', lineHeight: 1.2 }}>
              Iniciar com o Windows
            </div>
            <MiniToggle
              checked={autoStart}
              label="Iniciar com o Windows"
              onChange={handleToggleAutoStart}
            />
          </div>
        </div>

        {/* Silent Background Actions */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '7px', flex: 1, minHeight: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
            <span style={{ fontSize: '11.5px', fontWeight: 600, color: '#CBD5E1' }}>
              Ações Silenciosas
            </span>
            {activeJobs.length > 0 ? (
              <span
                className="font-mono"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '9.5px',
                  color: '#67e8f9',
                  padding: '2px 7px',
                  borderRadius: '9999px',
                  backgroundColor: 'rgba(0, 225, 255, 0.1)',
                  border: '1px solid rgba(0, 225, 255, 0.28)',
                  maxWidth: '175px',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap'
                }}
              >
                <Loader2 className="w-3 h-3 animate-spin" style={{ flexShrink: 0 }} />
                {activeJobs[0].label}
              </span>
            ) : (
              <span style={{ fontSize: '10px', color: '#64748B' }}>
                Notifica ao concluir
              </span>
            )}
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: '7px'
            }}
          >
            {SILENT_ACTIONS.map((item) => {
              const isRunning = Boolean(jobStatus.running[item.id]);
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={isRunning}
                  onClick={() => handleRunSilentAction(item.id)}
                  className={`tray-hud-action-btn${isRunning ? ' is-running' : ''}`}
                >
                  <div
                    style={{
                      width: '28px',
                      height: '28px',
                      borderRadius: '8px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      backgroundColor: isRunning ? 'rgba(0, 225, 255, 0.18)' : 'rgba(0, 225, 255, 0.1)',
                      border: '1px solid rgba(0, 225, 255, 0.28)',
                      color: '#67e8f9'
                    }}
                  >
                    {isRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : item.icon}
                  </div>
                  <div style={{ minWidth: 0, textAlign: 'left' }}>
                    <div
                      style={{
                        fontSize: '11.5px',
                        fontWeight: 700,
                        color: '#F1F5F9',
                        lineHeight: 1.2,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      {item.label}
                    </div>
                    <div
                      style={{
                        fontSize: '9.5px',
                        color: isRunning ? '#67e8f9' : '#8B97A8',
                        lineHeight: 1.2,
                        marginTop: '1px',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      {isRunning ? 'Executando...' : item.subtitle}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            paddingTop: '10px',
            borderTop: '1px solid rgba(148, 163, 184, 0.12)'
          }}
        >
          <button
            type="button"
            onClick={handleOpenDashboard}
            className="tray-hud-footer-primary"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Abrir Painel Completo</span>
          </button>

          <button
            type="button"
            onClick={handleQuit}
            className="tray-hud-footer-quit"
            title="Encerrar HQ Tech Control Center"
          >
            <Power className="w-3.5 h-3.5" />
            <span>Sair</span>
          </button>
        </div>
      </div>
    </div>
  );
}
