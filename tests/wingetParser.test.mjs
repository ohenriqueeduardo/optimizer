import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanWingetVersion, parseWingetUpgradeOutput } from '../electron/wingetParser.ts';

test('cleanWingetVersion strips "ad " and "v" prefixes cleanly', () => {
  assert.equal(cleanWingetVersion('ad 8.0.10'), '8.0.10');
  assert.equal(cleanWingetVersion('v14.42.34433.0'), '14.42.34433.0');
  assert.equal(cleanWingetVersion('  ver. 2.1.0  '), '2.1.0');
  assert.equal(cleanWingetVersion('131.0.6778.205'), '131.0.6778.205');
});

test('parseWingetUpgradeOutput handles AnyDesk "ad " prefix and Visual C++ shifted columns', () => {
  const sampleStdout = [
    'Nome                                      Id                              Versão         Disponível     Origem',
    '----------------------------------------------------------------------------------------------------------------',
    'AnyDesk                                   AnyDeskSoftwareGmbH.AnyDesk     ad 8.0.10      9.0.1          winget',
    'Microsoft Visual C++ v14 Redistributable… Microsoft.VCRedist.2015+.x64    14.40.33810.0  14.42.34433.0  winget',
    'Microsoft Visual C++ 2015-2022 Redistributable (x86) Microsoft.VCRedist.2015+.x86 14.38.33135.0 14.42.34433.0 winget',
    '3 atualizações disponíveis.'
  ].join('\n');

  const parsed = parseWingetUpgradeOutput(sampleStdout);
  assert.equal(parsed.length, 3);

  assert.deepEqual(parsed[0], {
    name: 'AnyDesk',
    id: 'AnyDeskSoftwareGmbH.AnyDesk',
    currentVersion: '8.0.10',
    availableVersion: '9.0.1',
    source: 'winget'
  });

  assert.deepEqual(parsed[1], {
    name: 'Microsoft Visual C++ v14 Redistributable',
    id: 'Microsoft.VCRedist.2015+.x64',
    currentVersion: '14.40.33810.0',
    availableVersion: '14.42.34433.0',
    source: 'winget'
  });

  assert.deepEqual(parsed[2], {
    name: 'Microsoft Visual C++ 2015-2022 Redistributable (x86)',
    id: 'Microsoft.VCRedist.2015+.x86',
    currentVersion: '14.38.33135.0',
    availableVersion: '14.42.34433.0',
    source: 'winget'
  });
});
