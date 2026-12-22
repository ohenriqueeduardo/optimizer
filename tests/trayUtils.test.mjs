import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TRAY_HUD_WIDTH,
  TRAY_HUD_HEIGHT,
  parseTrayActionArg,
  computeTrayHudBounds,
  formatDeltaMB,
  formatSilentActionNotification
} from '../electron/trayUtils.ts';

test('parseTrayActionArg parses valid silent tray action flags and ignores unknown or missing flags', () => {
  assert.equal(parseTrayActionArg(['app.exe', '--tray-action=clean-ram']), 'clean-ram');
  assert.equal(parseTrayActionArg(['app.exe', '--tray-action=run-weekly']), 'run-weekly');
  assert.equal(parseTrayActionArg(['app.exe', '--tray-action=run-deep']), 'run-deep');
  assert.equal(parseTrayActionArg(['app.exe', '--tray-action=upgrade-all']), 'upgrade-all');
  assert.equal(parseTrayActionArg(['app.exe', '--tray-action=check-updates']), 'check-updates');

  assert.equal(parseTrayActionArg(['app.exe', '--tray-action=unknown']), null);
  assert.equal(parseTrayActionArg(['app.exe', '--autostart']), null);
  assert.equal(parseTrayActionArg([]), null);
});

test('computeTrayHudBounds anchors above bottom taskbar and clamps to right edge', () => {
  const workArea = { x: 0, y: 0, width: 1920, height: 1032 };
  const trayNearRight = { x: 1850, y: 1032, width: 24, height: 48 };
  const bounds = computeTrayHudBounds(trayNearRight, workArea);

  assert.equal(bounds.width, TRAY_HUD_WIDTH);
  assert.equal(bounds.height, TRAY_HUD_HEIGHT);
  assert.equal(bounds.x, 1920 - TRAY_HUD_WIDTH - 10);
  assert.equal(bounds.y, 1032 - TRAY_HUD_HEIGHT - 10);

  const trayMiddle = { x: 960, y: 1032, width: 24, height: 48 };
  const centered = computeTrayHudBounds(trayMiddle, workArea);
  assert.equal(centered.x, Math.round(960 + 12 - TRAY_HUD_WIDTH / 2));
  assert.equal(centered.y, 1032 - TRAY_HUD_HEIGHT - 10);
});

test('computeTrayHudBounds handles top taskbar and zero-size overflow tray fallback', () => {
  const workAreaTopBar = { x: 0, y: 48, width: 1920, height: 1032 };
  const trayTop = { x: 1500, y: 0, width: 24, height: 48 };
  const topBounds = computeTrayHudBounds(trayTop, workAreaTopBar);
  assert.equal(topBounds.y, 48 + 10);

  const overflowBounds = computeTrayHudBounds({ x: 0, y: 0, width: 0, height: 0 }, { x: 0, y: 0, width: 1920, height: 1032 });
  assert.equal(overflowBounds.x, 1920 - TRAY_HUD_WIDTH - 10);
  assert.equal(overflowBounds.y, 1032 - TRAY_HUD_HEIGHT - 10);
});

test('formatDeltaMB formats positive GB and MB deltas in pt-BR', () => {
  assert.equal(formatDeltaMB(0), '+0 MB');
  assert.equal(formatDeltaMB(-0.5), '+0 MB');
  assert.equal(formatDeltaMB(0.5), '+512 MB');
  assert.equal(formatDeltaMB(1.45), '+1,4 GB');
});

test('formatSilentActionNotification formats clean-ram, run-weekly, and run-deep summaries', () => {
  const ramMsg = formatSilentActionNotification({
    action: 'clean-ram',
    ramBeforeFreeGB: 4.0,
    ramAfterFreeGB: 5.5,
    ramBeforePercent: 75,
    ramAfterPercent: 65,
    diskBeforeFreeGB: 100.0,
    diskAfterFreeGB: 100.8,
    succeededSteps: 3,
    failedSteps: 0
  });
  assert.match(ramMsg.title, /RAM & Cache Otimizados/);
  assert.match(ramMsg.body, /\+1,5 GB/);
  assert.match(ramMsg.body, /75% → 65%/);
  assert.match(ramMsg.body, /Disco: \+819 MB/);

  const weeklyMsg = formatSilentActionNotification({
    action: 'run-weekly',
    totalSteps: 8,
    succeededSteps: 7,
    failedSteps: 1,
    ramBeforeFreeGB: 6.0,
    ramAfterFreeGB: 6.4,
    diskBeforeFreeGB: 50,
    diskAfterFreeGB: 51.2
  });
  assert.match(weeklyMsg.title, /Otimização Semanal Concluída/);
  assert.match(weeklyMsg.body, /7\/8 etapas/);
  assert.match(weeklyMsg.body, /1 aviso\(s\)/);

  const deepMsg = formatSilentActionNotification({
    action: 'run-deep',
    totalSteps: 12,
    succeededSteps: 12,
    failedSteps: 0
  });
  assert.match(deepMsg.title, /Otimização Profunda Concluída/);
  assert.match(deepMsg.body, /12\/12 etapas/);
  assert.match(deepMsg.body, /Reinicie o PC/);
});

test('formatSilentActionNotification formats upgrade-all and check-updates states', () => {
  const upgNone = formatSilentActionNotification({
    action: 'upgrade-all',
    beforeCount: 0,
    afterCount: 0,
    updatedCount: 0
  });
  assert.match(upgNone.body, /já estão na versão mais recente/);

  const upgAll = formatSilentActionNotification({
    action: 'upgrade-all',
    beforeCount: 3,
    afterCount: 0,
    updatedCount: 3
  });
  assert.match(upgAll.body, /3 aplicativo\(s\) atualizado\(s\)/);

  const upgPartial = formatSilentActionNotification({
    action: 'upgrade-all',
    beforeCount: 4,
    afterCount: 1,
    updatedCount: 3
  });
  assert.match(upgPartial.body, /3 app\(s\) atualizado\(s\)/);
  assert.match(upgPartial.body, /1 ainda precisa\(m\) de atenção/);

  const checkClean = formatSilentActionNotification({
    action: 'check-updates',
    wuCount: 0,
    appsCount: 0,
    driverCount: 0
  });
  assert.match(checkClean.title, /100% Atualizado/);

  const checkPending = formatSilentActionNotification({
    action: 'check-updates',
    wuCount: 2,
    appsCount: 3,
    driverCount: 1,
    appUpdateVersion: '2.9.0'
  });
  assert.match(checkPending.body, /2 do Windows/);
  assert.match(checkPending.body, /3 app\(s\) Winget/);
  assert.match(checkPending.body, /1 driver\(s\)/);
  assert.match(checkPending.body, /HQ Tech v2\.9\.0/);
});
