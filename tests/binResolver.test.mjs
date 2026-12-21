import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveBinaryPath } from '../electron/binResolver.ts';

test('resolveBinaryPath resolves app.asar.unpacked in packaged build and skips app.asar', () => {
  const existing = new Set([
    'C:\\App\\resources\\app.asar\\public\\bin\\HqSensorDaemon.exe',
    'C:\\App\\resources\\app.asar.unpacked\\public\\bin\\HqSensorDaemon.exe'
  ]);
  const res = resolveBinaryPath('HqSensorDaemon.exe', {
    baseDir: 'C:\\App\\resources\\app.asar\\dist-electron',
    resourcesPath: 'C:\\App\\resources',
    exists: (p) => existing.has(p)
  });
  assert.equal(res, 'C:\\App\\resources\\app.asar.unpacked\\public\\bin\\HqSensorDaemon.exe');
});

test('resolveBinaryPath resolves dev public/bin path', () => {
  const existing = new Set(['C:\\repo\\public\\bin\\smartctl.exe']);
  const res = resolveBinaryPath('smartctl.exe', {
    baseDir: 'C:\\repo\\dist-electron',
    resourcesPath: '',
    exists: (p) => existing.has(p)
  });
  assert.equal(res, 'C:\\repo\\public\\bin\\smartctl.exe');
});

test('resolveBinaryPath returns null when binary only exists inside app.asar', () => {
  const existing = new Set([
    'C:\\App\\resources\\app.asar\\public\\bin\\HqSensorDaemon.exe'
  ]);
  const res = resolveBinaryPath('HqSensorDaemon.exe', {
    baseDir: 'C:\\App\\resources\\app.asar\\dist-electron',
    resourcesPath: 'C:\\App\\resources',
    exists: (p) => existing.has(p)
  });
  assert.equal(res, null);
});

test('resolveBinaryPath returns null when binary is missing or name is empty', () => {
  assert.equal(
    resolveBinaryPath('missing.exe', {
      baseDir: 'C:\\repo\\dist-electron',
      resourcesPath: '',
      exists: () => false
    }),
    null
  );
  assert.equal(
    resolveBinaryPath('', {
      baseDir: 'C:\\repo\\dist-electron',
      resourcesPath: '',
      exists: () => true
    }),
    null
  );
});
