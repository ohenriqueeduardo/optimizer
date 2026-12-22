import type { SilentActionId } from '../src/types/ipc';

export const TRAY_HUD_WIDTH = 384;
export const TRAY_HUD_HEIGHT = 568;

const VALID_SILENT_ACTIONS: ReadonlySet<string> = new Set<SilentActionId>([
  'clean-ram',
  'run-weekly',
  'run-deep',
  'upgrade-all',
  'check-updates'
]);

export function parseTrayActionArg(argv: string[]): SilentActionId | null {
  for (const arg of argv) {
    if (!arg.startsWith('--tray-action=')) continue;
    const value = arg.slice('--tray-action='.length).trim();
    if (VALID_SILENT_ACTIONS.has(value)) {
      return value as SilentActionId;
    }
  }
  return null;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function computeTrayHudBounds(
  trayBounds: Rect,
  workArea: Rect,
  hudSize: { width: number; height: number } = { width: TRAY_HUD_WIDTH, height: TRAY_HUD_HEIGHT },
  margin = 10
): Rect {
  const maxWidth = Math.max(200, workArea.width - margin * 2);
  const maxHeight = Math.max(200, workArea.height - margin * 2);
  const width = Math.min(hudSize.width, maxWidth);
  const height = Math.min(hudSize.height, maxHeight);

  const minX = workArea.x + margin;
  const maxX = workArea.x + workArea.width - width - margin;
  const minY = workArea.y + margin;
  const maxY = workArea.y + workArea.height - height - margin;

  const hasTrayRect = trayBounds.width > 0 && trayBounds.height > 0;
  if (!hasTrayRect) {
    return { x: Math.round(maxX), y: Math.round(maxY), width: Math.round(width), height: Math.round(height) };
  }

  const centerX = trayBounds.x + trayBounds.width / 2 - width / 2;
  const x = Math.max(minX, Math.min(maxX, centerX));

  let y: number;
  if (trayBounds.y >= workArea.y + workArea.height) {
    // Bottom taskbar
    y = maxY;
  } else if (trayBounds.y + trayBounds.height <= workArea.y) {
    // Top taskbar
    y = minY;
  } else {
    y = Math.max(minY, Math.min(maxY, trayBounds.y - height - margin));
  }

  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
}

export function formatDeltaMB(deltaGB: number): string {
  if (!Number.isFinite(deltaGB) || deltaGB <= 0) return '+0 MB';
  if (deltaGB >= 1) {
    return `+${deltaGB.toFixed(1).replace('.', ',')} GB`;
  }
  return `+${Math.round(deltaGB * 1024)} MB`;
}

export type SilentNotificationPayload =
  | {
      action: 'clean-ram';
      ramBeforeFreeGB: number;
      ramAfterFreeGB: number;
      ramBeforePercent: number;
      ramAfterPercent: number;
      diskBeforeFreeGB?: number;
      diskAfterFreeGB?: number;
      succeededSteps: number;
      failedSteps: number;
    }
  | {
      action: 'run-weekly';
      totalSteps: number;
      succeededSteps: number;
      failedSteps: number;
      ramBeforeFreeGB: number;
      ramAfterFreeGB: number;
      diskBeforeFreeGB?: number;
      diskAfterFreeGB?: number;
    }
  | {
      action: 'run-deep';
      totalSteps: number;
      succeededSteps: number;
      failedSteps: number;
    }
  | {
      action: 'upgrade-all';
      beforeCount: number;
      afterCount: number;
      updatedCount: number;
    }
  | {
      action: 'check-updates';
      wuCount: number;
      appsCount: number;
      driverCount: number;
      appUpdateVersion?: string;
    };

export function formatSilentActionNotification(
  payload: SilentNotificationPayload
): { title: string; body: string } {
  switch (payload.action) {
    case 'clean-ram': {
      const ramFreedGB = Math.max(0, payload.ramAfterFreeGB - payload.ramBeforeFreeGB);
      const diskFreedGB =
        payload.diskBeforeFreeGB !== undefined && payload.diskAfterFreeGB !== undefined
          ? Math.max(0, payload.diskAfterFreeGB - payload.diskBeforeFreeGB)
          : 0;
      const parts: string[] = [];
      if (ramFreedGB >= 0.05) {
        parts.push(`RAM liberada: ${formatDeltaMB(ramFreedGB)} (${Math.round(payload.ramBeforePercent)}% → ${Math.round(payload.ramAfterPercent)}%)`);
      } else {
        parts.push(`RAM otimizada (${Math.round(payload.ramAfterPercent)}% em uso)`);
      }
      if (diskFreedGB >= 0.05) {
        parts.push(`Disco: ${formatDeltaMB(diskFreedGB)}`);
      }
      parts.push('Temp e DNS limpos em 2º plano.');
      if (payload.failedSteps > 0) {
        parts.push(`(${payload.failedSteps} aviso(s))`);
      }
      return {
        title: 'RAM & Cache Otimizados • HQ Tech',
        body: parts.join(' • ')
      };
    }

    case 'run-weekly': {
      const ramFreedGB = Math.max(0, payload.ramAfterFreeGB - payload.ramBeforeFreeGB);
      const diskFreedGB =
        payload.diskBeforeFreeGB !== undefined && payload.diskAfterFreeGB !== undefined
          ? Math.max(0, payload.diskAfterFreeGB - payload.diskBeforeFreeGB)
          : 0;
      const parts = [`${payload.succeededSteps}/${payload.totalSteps} etapas aplicadas em 2º plano`];
      if (ramFreedGB >= 0.05) parts.push(`RAM ${formatDeltaMB(ramFreedGB)}`);
      if (diskFreedGB >= 0.05) parts.push(`Disco ${formatDeltaMB(diskFreedGB)}`);
      if (payload.failedSteps > 0) parts.push(`${payload.failedSteps} aviso(s)`);
      return {
        title: 'Otimização Semanal Concluída • HQ Tech',
        body: parts.join(' • ')
      };
    }

    case 'run-deep': {
      const warnText = payload.failedSteps > 0 ? ` (${payload.failedSteps} aviso(s))` : '';
      return {
        title: 'Otimização Profunda Concluída • HQ Tech',
        body: `${payload.succeededSteps}/${payload.totalSteps} etapas aplicadas em 2º plano${warnText}. Reinicie o PC quando puder para concluir.`
      };
    }

    case 'upgrade-all': {
      if (payload.beforeCount === 0) {
        return {
          title: 'Apps Atualizados • HQ Tech',
          body: 'Todos os aplicativos instalados via Winget já estão na versão mais recente.'
        };
      }
      if (payload.afterCount === 0) {
        return {
          title: 'Apps Atualizados • HQ Tech',
          body: `${payload.updatedCount} aplicativo(s) atualizado(s) silenciosamente via Winget.`
        };
      }
      return {
        title: 'Atualização Concluída • HQ Tech',
        body: `${payload.updatedCount} app(s) atualizado(s) em 2º plano. ${payload.afterCount} ainda precisa(m) de atenção.`
      };
    }

    case 'check-updates': {
      const parts: string[] = [];
      if (payload.wuCount > 0) parts.push(`${payload.wuCount} do Windows`);
      if (payload.appsCount > 0) parts.push(`${payload.appsCount} app(s) Winget`);
      if (payload.driverCount > 0) parts.push(`${payload.driverCount} driver(s)`);
      if (payload.appUpdateVersion) parts.push(`HQ Tech v${payload.appUpdateVersion}`);
      if (parts.length === 0) {
        return {
          title: 'Sistema 100% Atualizado • HQ Tech',
          body: 'Nenhuma atualização pendente encontrada para Windows, aplicativos ou drivers.'
        };
      }
      return {
        title: 'Atualizações Disponíveis • HQ Tech',
        body: `Pendências: ${parts.join(' • ')}. Clique para revisar no painel.`
      };
    }
  }
}
