import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  validateDiskBenchSpace,
  cleanupOrphanBenchFiles,
  runDiskBench,
} from '../electron/diskBench.ts';

const GIB = 1024 ** 3;
const MIB = 1024 ** 2;

test('validateDiskBenchSpace rejects when freeBytes is below sizeMB + 2 GiB safety margin with PT-BR reason', () => {
  const sizeMB = 1024;
  const requiredBytes = sizeMB * MIB + 2 * GIB;

  const res = validateDiskBenchSpace(requiredBytes - 1, sizeMB);
  assert.equal(res.ok, false);
  assert.equal(res.requiredBytes, requiredBytes);
  assert.ok(typeof res.reason === 'string' && res.reason.length > 0);
  assert.match(res.reason, /espaço|insuficiente|margem/i);
});

test('validateDiskBenchSpace accepts when freeBytes meets or exceeds sizeMB + 2 GiB safety margin', () => {
  const sizeMB = 256;
  const requiredBytes = sizeMB * MIB + 2 * GIB;

  const exactRes = validateDiskBenchSpace(requiredBytes, sizeMB);
  assert.equal(exactRes.ok, true);
  assert.equal(exactRes.requiredBytes, requiredBytes);
  assert.equal(exactRes.reason, undefined);

  const plentyRes = validateDiskBenchSpace(requiredBytes + 10 * GIB, sizeMB);
  assert.equal(plentyRes.ok, true);
  assert.equal(plentyRes.requiredBytes, requiredBytes);
  assert.equal(plentyRes.reason, undefined);
});

test('validateDiskBenchSpace rejects invalid or negative freeBytes or sizeMB in PT-BR', () => {
  const negRes = validateDiskBenchSpace(-100, 256);
  assert.equal(negRes.ok, false);
  assert.ok(typeof negRes.reason === 'string' && negRes.reason.length > 0);

  const nanRes = validateDiskBenchSpace(Number.NaN, 256);
  assert.equal(nanRes.ok, false);
  assert.ok(typeof nanRes.reason === 'string' && nanRes.reason.length > 0);

  const zeroSize = validateDiskBenchSpace(10 * GIB, 0);
  assert.equal(zeroSize.ok, false);
  assert.ok(typeof zeroSize.reason === 'string' && zeroSize.reason.length > 0);
});

test('cleanupOrphanBenchFiles removes .hqbench.tmp files and ignores unrelated files', () => {
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'hqdiskbench-test-'));
  const dirA = path.join(tmpBase, 'driveA');
  const dirB = path.join(tmpBase, 'driveB');
  const dirEmpty = path.join(tmpBase, 'driveEmpty');
  fs.mkdirSync(dirA, { recursive: true });
  fs.mkdirSync(dirB, { recursive: true });
  fs.mkdirSync(dirEmpty, { recursive: true });

  const orphanA = path.join(dirA, '.hqbench.tmp');
  const orphanB = path.join(dirB, '.hqbench.tmp');
  const unrelatedA = path.join(dirA, 'keep-me.txt');
  const unrelatedB = path.join(dirB, 'other.tmp');
  const nestedSubdir = path.join(dirB, 'sub');
  fs.mkdirSync(nestedSubdir, { recursive: true });
  const nestedFile = path.join(nestedSubdir, '.hqbench.tmp');

  fs.writeFileSync(orphanA, 'temp-a');
  fs.writeFileSync(orphanB, 'temp-b');
  fs.writeFileSync(unrelatedA, 'important');
  fs.writeFileSync(unrelatedB, 'other');
  fs.writeFileSync(nestedFile, 'nested-keep');

  try {
    const removed = cleanupOrphanBenchFiles([dirA, dirA, dirB, dirEmpty, path.join(tmpBase, 'missing')]);
    assert.equal(removed, 2);
    assert.equal(fs.existsSync(orphanA), false);
    assert.equal(fs.existsSync(orphanB), false);
    assert.equal(fs.existsSync(unrelatedA), true);
    assert.equal(fs.existsSync(unrelatedB), true);
    assert.equal(fs.existsSync(nestedFile), true);
  } finally {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
});

test('runDiskBench rejects invalid drive format with PT-BR error without spawning', async () => {
  const result = await runDiskBench(
    {
      drive: 'invalid-drive',
      sizeMB: 256,
      passes: 1,
      profile: 'seq1m_q8t1',
    },
    null
  );

  assert.equal(result.results.length, 0);
  assert.ok(typeof result.error === 'string' && result.error.length > 0);
  assert.match(result.error, /unidade|drive|inválid/i);
});

test('runDiskBench enforces 2 GiB safety margin before spawning native binary', async () => {
  const result = await runDiskBench(
    {
      drive: 'C:',
      sizeMB: 1024,
      passes: 1,
      profile: 'all',
    },
    null,
    {
      getFreeBytes: () => 2 * GIB + 512 * MIB,
      binaryPath: 'C:\\nonexistent\\HqDiskBench.exe',
    }
  );

  assert.equal(result.drive, 'C:');
  assert.equal(result.results.length, 0);
  assert.ok(typeof result.error === 'string' && result.error.length > 0);
  assert.match(result.error, /espaço|insuficiente|margem/i);
});

test('runDiskBench returns PT-BR error when HqDiskBench.exe binary is missing', async () => {
  const result = await runDiskBench(
    {
      drive: 'C:',
      sizeMB: 256,
      passes: 1,
      profile: 'seq1m_q8t1',
    },
    null,
    {
      getFreeBytes: () => 20 * GIB,
      binaryPath: null,
    }
  );

  assert.equal(result.drive, 'C:');
  assert.equal(result.results.length, 0);
  assert.ok(typeof result.error === 'string' && result.error.length > 0);
  assert.match(result.error, /HqDiskBench\.exe|não encontrado/i);
});
