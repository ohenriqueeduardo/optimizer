import test from 'node:test';
import assert from 'node:assert/strict';
import { SensorHistoryStore, parseDaemonLine } from '../electron/sensorHistory.ts';

function makeSnapshot(ts, sensors, pawnIoStatus = 'active') {
  return { ts, pawnIoStatus, sensors };
}

function makeSensor(overrides) {
  return {
    id: 'cpu-temp',
    deviceId: 'cpu-0',
    deviceName: 'AMD Ryzen 7 7800X3D',
    deviceType: 'cpu',
    name: 'CPU Package',
    category: 'temperature',
    value: 60,
    unit: '°C',
    ...overrides,
  };
}

test('ring buffer caps history at maxPoints and evicts oldest entries', () => {
  const store = new SensorHistoryStore(3);

  store.ingest(makeSnapshot(1000, [makeSensor({ value: 50 })]));
  store.ingest(makeSnapshot(2000, [makeSensor({ value: 60 })]));
  store.ingest(makeSnapshot(3000, [makeSensor({ value: 70 })]));
  store.ingest(makeSnapshot(4000, [makeSensor({ value: 80 })]));

  const history = store.getHistory('cpu-temp');
  assert.equal(history.length, 3);
  assert.deepEqual(history, [
    { ts: 2000, value: 60 },
    { ts: 3000, value: 70 },
    { ts: 4000, value: 80 },
  ]);
  assert.deepEqual(store.getHistory('missing-sensor'), []);
});

test('calculates min, avg, max in O(1) and resetStats resets them to the next ingested sample', () => {
  const store = new SensorHistoryStore(10);

  store.ingest(makeSnapshot(1000, [makeSensor({ value: 50 })]));
  store.ingest(makeSnapshot(2000, [makeSensor({ value: 70 })]));
  const result = store.ingest(makeSnapshot(3000, [makeSensor({ value: 90 })]));

  const stat = result.stats['cpu-temp'];
  assert.equal(stat.current, 90);
  assert.equal(stat.min, 50);
  assert.equal(stat.max, 90);
  assert.equal(stat.avg, 70);
  assert.equal(stat.sampleCount, 3);

  store.resetStats();

  // History must still be preserved after resetStats()
  assert.equal(store.getHistory('cpu-temp').length, 3);

  // Immediately after resetStats(), stats should be cleanly reset without Infinity/NaN
  const afterReset = store.getAllStats()['cpu-temp'];
  assert.equal(afterReset.sampleCount, 0);
  assert.equal(Number.isFinite(afterReset.min), true);
  assert.equal(Number.isFinite(afterReset.max), true);
  assert.equal(Number.isFinite(afterReset.avg), true);

  // Next ingested sample becomes the new min/avg/max baseline
  const next = store.ingest(makeSnapshot(4000, [makeSensor({ value: 64 })]));
  const nextStat = next.stats['cpu-temp'];
  assert.equal(nextStat.current, 64);
  assert.equal(nextStat.min, 64);
  assert.equal(nextStat.max, 64);
  assert.equal(nextStat.avg, 64);
  assert.equal(nextStat.sampleCount, 1);
});

test('parseDaemonLine handles valid, empty, truncated, and invalid JSON lines', () => {
  assert.equal(parseDaemonLine(''), null);
  assert.equal(parseDaemonLine('   \r\n'), null);
  assert.equal(parseDaemonLine('{"ts":1000,"sensors":[{"id":"cpu"'), null);
  assert.equal(parseDaemonLine('not json at all'), null);
  assert.equal(parseDaemonLine('{"foo":"bar"}'), null);
  assert.equal(parseDaemonLine('[1,2,3]'), null);

  const validLine = JSON.stringify({
    ts: 1700000000000,
    pawnIoStatus: 'active',
    sensors: [
      makeSensor({ id: 'cpu-temp', value: 68.5 }),
    ],
  });

  const parsed = parseDaemonLine(validLine + '\n');
  assert.ok(parsed);
  assert.equal(parsed.ts, 1700000000000);
  assert.equal(parsed.pawnIoStatus, 'active');
  assert.equal(parsed.sensors.length, 1);
  assert.equal(parsed.sensors[0].id, 'cpu-temp');
  assert.equal(parsed.sensors[0].value, 68.5);

  const missingDeviceName = parseDaemonLine(
    JSON.stringify({
      ts: 1700000001000,
      pawnIoStatus: 'active',
      sensors: [{ id: 's1', value: 42 }],
    })
  );
  assert.ok(missingDeviceName);
  assert.equal(missingDeviceName.sensors[0].deviceName, 'Desconhecido');
});

test('detects throttling via throttled flag and >=20% clock drop under high load and high temp', () => {
  const store = new SensorHistoryStore(100);

  // Tick 1: Establish peak boost clock (5000 MHz), idle temp/load -> no throttling
  const tick1 = store.ingest(
    makeSnapshot(1000, [
      makeSensor({ id: 'cpu-clock', name: 'Core Clock', category: 'clock', value: 5000, unit: 'MHz' }),
      makeSensor({ id: 'cpu-load', name: 'CPU Total', category: 'load', value: 25, unit: '%' }),
      makeSensor({ id: 'cpu-temp', name: 'CPU Package', category: 'temperature', value: 48, unit: '°C' }),
    ])
  );
  assert.equal(tick1.throttlingEvents.length, 0);

  // Tick 2: Clock drops 50% while idle (low load & low temp) -> NOT throttling
  const tick2 = store.ingest(
    makeSnapshot(2000, [
      makeSensor({ id: 'cpu-clock', name: 'Core Clock', category: 'clock', value: 2500, unit: 'MHz' }),
      makeSensor({ id: 'cpu-load', name: 'CPU Total', category: 'load', value: 15, unit: '%' }),
      makeSensor({ id: 'cpu-temp', name: 'CPU Package', category: 'temperature', value: 42, unit: '°C' }),
    ])
  );
  assert.equal(tick2.throttlingEvents.length, 0);

  // Tick 3: Clock drops >= 20% (5000 -> 4000 MHz) with load >= 90% and temp >= 85°C -> throttling!
  const tick3 = store.ingest(
    makeSnapshot(3000, [
      makeSensor({ id: 'cpu-clock', name: 'Core Clock', category: 'clock', value: 4000, unit: 'MHz' }),
      makeSensor({ id: 'cpu-load', name: 'CPU Total', category: 'load', value: 95, unit: '%' }),
      makeSensor({ id: 'cpu-temp', name: 'CPU Package', category: 'temperature', value: 88, unit: '°C' }),
    ])
  );
  assert.equal(tick3.throttlingEvents.length, 1);
  assert.equal(tick3.throttlingEvents[0].kind, 'thermal');
  assert.equal(tick3.throttlingEvents[0].sensorId, 'cpu-clock');
  assert.match(tick3.throttlingEvents[0].message, /caiu 20%.*de carga/);

  // Tick 4: Explicit throttled === true on GPU sensor
  const tick4 = store.ingest(
    makeSnapshot(4000, [
      makeSensor({
        id: 'gpu-power',
        deviceId: 'gpu-0',
        deviceName: 'NVIDIA GeForce RTX 4080',
        deviceType: 'gpu',
        name: 'GPU Power',
        category: 'power',
        value: 320,
        unit: 'W',
        throttled: true,
      }),
    ])
  );
  assert.equal(tick4.throttlingEvents.length, 1);
  assert.equal(tick4.throttlingEvents[0].kind, 'power');
  assert.equal(tick4.throttlingEvents[0].sensorId, 'gpu-power');
  assert.match(tick4.throttlingEvents[0].message, /throttling ativo/);

  // Tick 5: Normal tick returns empty per-tick throttlingEvents, while session log keeps both
  const tick5 = store.ingest(
    makeSnapshot(5000, [
      makeSensor({ id: 'cpu-clock', name: 'Core Clock', category: 'clock', value: 4950, unit: 'MHz' }),
      makeSensor({ id: 'cpu-load', name: 'CPU Total', category: 'load', value: 95, unit: '%' }),
      makeSensor({ id: 'cpu-temp', name: 'CPU Package', category: 'temperature', value: 75, unit: '°C' }),
    ])
  );
  assert.equal(tick5.throttlingEvents.length, 0);
  assert.equal(store.getThrottlingEvents().length, 2);
});

test('exportCsv formats semicolon-delimited UTF-8 CSV with header and optional sensor filter', () => {
  const store = new SensorHistoryStore(10);
  const ts1 = Date.UTC(2026, 0, 1, 12, 0, 0);
  const ts2 = Date.UTC(2026, 0, 1, 12, 0, 1);

  store.ingest(
    makeSnapshot(ts1, [
      makeSensor({ id: 'cpu-temp', name: 'CPU Package', unit: '°C', value: 65.5 }),
      makeSensor({ id: 'gpu-temp', deviceId: 'gpu-0', deviceType: 'gpu', name: 'GPU;Core', unit: '°C', value: 71 }),
    ])
  );
  store.ingest(
    makeSnapshot(ts2, [
      makeSensor({ id: 'cpu-temp', name: 'CPU Package', unit: '°C', value: 67 }),
    ])
  );

  const allCsv = store.exportCsv();
  const allLines = allCsv.split('\n');
  assert.equal(allLines[0], 'Timestamp;SensorId;Name;Unit;Value');
  assert.equal(allLines.length, 4);
  assert.equal(allLines[1], `${new Date(ts1).toISOString()};cpu-temp;CPU Package;°C;65.5`);
  assert.equal(allLines[2], `${new Date(ts1).toISOString()};gpu-temp;"GPU;Core";°C;71`);
  assert.equal(allLines[3], `${new Date(ts2).toISOString()};cpu-temp;CPU Package;°C;67`);

  const filteredCsv = store.exportCsv(['cpu-temp']);
  const filteredLines = filteredCsv.split('\n');
  assert.equal(filteredLines.length, 3);
  assert.equal(filteredLines[0], 'Timestamp;SensorId;Name;Unit;Value');
  assert.ok(filteredLines.slice(1).every((line) => line.includes(';cpu-temp;')));
});

test('coalesces clock-drop throttling emissions per sensorId to once per 5s and clears events on resetStats', () => {
  const store = new SensorHistoryStore(100);

  // Peak boost clock
  store.ingest(
    makeSnapshot(1000, [
      makeSensor({ id: 'core-0', name: 'Core #0', category: 'clock', value: 5000, unit: 'MHz' }),
      makeSensor({ id: 'core-1', name: 'Core #1', category: 'clock', value: 5000, unit: 'MHz' }),
      makeSensor({ id: 'cpu-load', name: 'CPU Total', category: 'load', value: 96, unit: '%' }),
      makeSensor({ id: 'cpu-temp', name: 'CPU Package', category: 'temperature', value: 90, unit: '°C' }),
    ])
  );

  // Continuous throttling every 500 ms for 4.5s -> only first emission per sensor
  for (const ts of [1500, 2000, 2500, 3000, 3500, 4000, 4500, 5000, 5500, 6000]) {
    store.ingest(
      makeSnapshot(ts, [
        makeSensor({ id: 'core-0', name: 'Core #0', category: 'clock', value: 3800, unit: 'MHz' }),
        makeSensor({ id: 'core-1', name: 'Core #1', category: 'clock', value: 3800, unit: 'MHz' }),
        makeSensor({ id: 'cpu-load', name: 'CPU Total', category: 'load', value: 96, unit: '%' }),
        makeSensor({ id: 'cpu-temp', name: 'CPU Package', category: 'temperature', value: 90, unit: '°C' }),
      ])
    );
  }

  assert.equal(store.getThrottlingEvents().length, 2);

  // After >= 5000 ms (ts=6500), emits again once per sensor
  const afterCooldown = store.ingest(
    makeSnapshot(6500, [
      makeSensor({ id: 'core-0', name: 'Core #0', category: 'clock', value: 3800, unit: 'MHz' }),
      makeSensor({ id: 'core-1', name: 'Core #1', category: 'clock', value: 3800, unit: 'MHz' }),
      makeSensor({ id: 'cpu-load', name: 'CPU Total', category: 'load', value: 96, unit: '%' }),
      makeSensor({ id: 'cpu-temp', name: 'CPU Package', category: 'temperature', value: 90, unit: '°C' }),
    ])
  );
  assert.equal(afterCooldown.throttlingEvents.length, 2);
  assert.equal(store.getThrottlingEvents().length, 4);

  // resetStats clears throttlingEvents while preserving history
  store.resetStats();
  assert.equal(store.getThrottlingEvents().length, 0);
  assert.ok(store.getHistory('core-0').length > 0);
});
