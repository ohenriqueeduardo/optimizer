import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolvePresentMonPath,
  parsePresentMonHeader,
  parsePresentMonSample
} from '../electron/overlayUtils.ts';

test('resolvePresentMonPath skips app.asar paths and resolves app.asar.unpacked in packaged builds', () => {
  const packagedDir = 'C:\\Program Files\\HQ Tech Control Center\\resources\\app.asar\\dist-electron';
  const resourcesPath = 'C:\\Program Files\\HQ Tech Control Center\\resources';

  const existing = new Set([
    'C:\\Program Files\\HQ Tech Control Center\\resources\\app.asar\\public\\bin\\PresentMon.exe',
    'C:\\Program Files\\HQ Tech Control Center\\resources\\app.asar.unpacked\\public\\bin\\PresentMon.exe'
  ]);

  const resolved = resolvePresentMonPath({
    baseDir: packagedDir,
    resourcesPath,
    exists: (p) => existing.has(p)
  });

  assert.equal(
    resolved,
    'C:\\Program Files\\HQ Tech Control Center\\resources\\app.asar.unpacked\\public\\bin\\PresentMon.exe'
  );
});

test('resolvePresentMonPath returns null if PresentMon.exe only exists inside app.asar', () => {
  const packagedDir = 'C:\\Program Files\\HQ Tech Control Center\\resources\\app.asar\\dist-electron';
  const resourcesPath = 'C:\\Program Files\\HQ Tech Control Center\\resources';

  const existing = new Set([
    'C:\\Program Files\\HQ Tech Control Center\\resources\\app.asar\\public\\bin\\PresentMon.exe'
  ]);

  const resolved = resolvePresentMonPath({
    baseDir: packagedDir,
    resourcesPath,
    exists: (p) => existing.has(p)
  });

  assert.equal(resolved, null);
});

test('resolvePresentMonPath resolves local public/bin/PresentMon.exe in dev mode', () => {
  const devDir = 'C:\\repo\\optimizer\\dist-electron';
  const existing = new Set(['C:\\repo\\optimizer\\public\\bin\\PresentMon.exe']);

  const resolved = resolvePresentMonPath({
    baseDir: devDir,
    resourcesPath: '',
    exists: (p) => existing.has(p)
  });

  assert.equal(resolved, 'C:\\repo\\optimizer\\public\\bin\\PresentMon.exe');
});

test('parsePresentMonHeader and parsePresentMonSample parse PresentMon v2 FrameTime for RDR.exe', () => {
  const headerLine =
    'Application,ProcessID,SwapChainAddress,PresentRuntime,SyncInterval,PresentFlags,AllowsTearing,PresentMode,CPUStartTime,FrameTime,CPUBusy,CPUWait';
  const header = parsePresentMonHeader(headerLine);
  assert.deepEqual(header, { appIdx: 0, pidIdx: 1, msIdx: 9 });

  const sampleLine =
    'RDR.exe,14280,0x0000021A,DXGI,0,0,1,Hardware: Independent Flip,123.45,16.67,8.2,1.1';
  const sample = parsePresentMonSample(sampleLine, header);
  assert.deepEqual(sample, { appName: 'RDR.exe', pid: 14280, ms: 16.67 });
});

test('parsePresentMonSample ignores NA frametimes and excluded system processes', () => {
  const header = parsePresentMonHeader('Application,ProcessID,FrameTime');
  assert.ok(header);

  assert.equal(parsePresentMonSample('RDR.exe,14280,NA', header), null);
  assert.equal(parsePresentMonSample('dwm.exe,1200,16.67', header), null);
  assert.equal(parsePresentMonSample('HQ Tech Control Center.exe,5555,16.67', header), null);
});
