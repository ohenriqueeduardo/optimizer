import React, { useState } from 'react';
import {
  Code2,
  Cpu,
  Globe,
  HardDrive,
  ShieldAlert,
  Sparkles,
  Wrench
} from 'lucide-react';

export type AppIconKind =
  | 'security'
  | 'browser'
  | 'dev'
  | 'runtime'
  | 'system'
  | 'media'
  | 'utility';

export function classifyAppIconKind(name: string, identifier = ''): AppIconKind {
  const hay = `${name} ${identifier}`.toLowerCase();

  if (/(defender|bitwarden|1password|keepass|malware|antivirus|vpn|tailscale|wireguard|anydesk|rustdesk|teamviewer|openssl|kaspersky|avast|avg|norton)/.test(hay)) {
    return 'security';
  }
  if (/(chrome|firefox|edge|brave|opera|vivaldi|webview2|zen|tor)/.test(hay)) {
    return 'browser';
  }
  if (/(vcredist|dotnet|\.net|java|openjdk|jdk|runtime|directx|python|nodejs|git|vscode|docker|powershell|cursor|windsurf|antigravity)/.test(hay)) {
    return /(vcredist|dotnet|\.net|runtime|java|directx)/.test(hay) ? 'runtime' : 'dev';
  }
  if (/(nvidia|amd|intel|realtek|driver|windows|terminal|winget|powertoys|sysinternals|microsoft)/.test(hay)) {
    return 'system';
  }
  if (/(vlc|obs|spotify|discord|steam|epic|ffmpeg|gimp|blender|audacity|itunes|k-lite|codec|whatsapp|telegram)/.test(hay)) {
    return 'media';
  }
  return 'utility';
}

const FALLBACK_STYLES: Record<AppIconKind, { icon: (cls: string) => React.ReactNode; color: string }> = {
  security: { icon: (cls) => <ShieldAlert className={cls} />, color: '#fda4af' },
  browser: { icon: (cls) => <Globe className={cls} />, color: '#22d3ee' },
  dev: { icon: (cls) => <Code2 className={cls} />, color: '#60a5fa' },
  runtime: { icon: (cls) => <Cpu className={cls} />, color: '#2dd4bf' },
  system: { icon: (cls) => <HardDrive className={cls} />, color: '#cbd5e1' },
  media: { icon: (cls) => <Sparkles className={cls} />, color: '#c4b5fd' },
  utility: { icon: (cls) => <Wrench className={cls} />, color: '#22d3ee' }
};

export function AppIconFallback({
  kind,
  size = 'md'
}: {
  kind: AppIconKind;
  size?: 'xs' | 'sm' | 'md';
}) {
  const cfg = FALLBACK_STYLES[kind];
  const boxCls =
    size === 'xs'
      ? 'w-3.5 h-3.5'
      : size === 'sm'
        ? 'w-4 h-4'
        : 'w-8 h-8';
  const iconCls =
    size === 'xs'
      ? 'w-3 h-3'
      : size === 'sm'
        ? 'w-3.5 h-3.5'
        : 'w-6 h-6';

  return (
    <div
      className={`${boxCls} flex items-center justify-center shrink-0`}
      style={{ color: cfg.color }}
    >
      {cfg.icon(iconCls)}
    </div>
  );
}

export function StandardizedAppIcon({
  name,
  identifier,
  srcs,
  size = 'md'
}: {
  name: string;
  identifier?: string;
  srcs: string[];
  size?: 'xs' | 'sm' | 'md';
}) {
  const [attempt, setAttempt] = useState(0);
  const src = srcs[attempt];
  const imgCls =
    size === 'xs'
      ? 'w-3.5 h-3.5 object-contain shrink-0'
      : size === 'sm'
        ? 'w-4 h-4 object-contain shrink-0'
        : 'w-8 h-8 object-contain shrink-0';

  if (!src) {
    return <AppIconFallback kind={classifyAppIconKind(name, identifier)} size={size} />;
  }

  return (
    <img
      src={src}
      alt={name}
      loading="lazy"
      onError={() => setAttempt((prev) => prev + 1)}
      className={imgCls}
    />
  );
}
