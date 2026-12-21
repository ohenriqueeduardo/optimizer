import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSmartCtlJson } from '../electron/diskSmart.ts';

function makeSataSsdJson(overrides = {}) {
  return JSON.stringify({
    device: {
      name: '/dev/sda',
      info_name: '/dev/sda',
      type: 'sat',
      protocol: 'ATA',
    },
    model_name: 'Samsung SSD 870 EVO 1TB',
    serial_number: 'S6PTNX0T123456',
    firmware_version: 'SVT02B6Q',
    user_capacity: {
      blocks: 1953525168,
      bytes: 1000204886016,
    },
    rotation_rate: 0,
    sata_version: { string: 'SATA 3.3' },
    ata_version: { string: 'ACS-4 T13/BSR INCITS 529 revision 5' },
    interface_speed: {
      max: { string: '6.0 Gb/s' },
      current: { string: '6.0 Gb/s' },
    },
    smart_support: { available: true, enabled: true },
    trim: { supported: true },
    write_cache: { enabled: true },
    smart_status: { passed: true },
    temperature: { current: 34 },
    power_cycle_count: 180,
    power_on_time: { hours: 1250 },
    ata_smart_attributes: {
      table: [
        {
          id: 5,
          name: 'Reallocated_Sector_Ct',
          value: 100,
          worst: 100,
          thresh: 10,
          when_failed: '',
          raw: { value: 0, string: '0' },
        },
        {
          id: 9,
          name: 'Power_On_Hours',
          value: 99,
          worst: 99,
          thresh: 0,
          when_failed: '',
          raw: { value: 1250, string: '1250' },
        },
        {
          id: 12,
          name: 'Power_Cycle_Count',
          value: 99,
          worst: 99,
          thresh: 0,
          when_failed: '',
          raw: { value: 180, string: '180' },
        },
        {
          id: 177,
          name: 'Wear_Leveling_Count',
          value: 98,
          worst: 98,
          thresh: 0,
          when_failed: '',
          raw: { value: 24, string: '24' },
        },
        {
          id: 194,
          name: 'Temperature_Celsius',
          value: 66,
          worst: 54,
          thresh: 0,
          when_failed: '',
          raw: { value: 34, string: '34 (Min/Max 21/46)' },
        },
        {
          id: 241,
          name: 'Total_LBAs_Written',
          value: 99,
          worst: 99,
          thresh: 0,
          when_failed: '',
          raw: { value: 20000000000, string: '20000000000' },
        },
      ],
    },
    ...overrides,
  });
}

function makeNvmeJson(overrides = {}) {
  return JSON.stringify({
    device: {
      name: '/dev/nvme0',
      info_name: '/dev/nvme0',
      type: 'nvme',
      protocol: 'NVMe',
    },
    model_name: 'WD_BLACK SN850X 2000GB',
    serial_number: 'WDS200T2X0E-00BCA0',
    firmware_version: '620361WD',
    user_capacity: {
      blocks: 3907029168,
      bytes: 2000398934016,
    },
    nvme_version: { string: '1.4' },
    smart_support: { available: true, enabled: true },
    smart_status: { passed: true },
    temperature: { current: 41 },
    power_cycle_count: 95,
    power_on_time: { hours: 820 },
    nvme_smart_health_information_log: {
      critical_warning: 0,
      temperature: 41,
      available_spare: 100,
      available_spare_threshold: 10,
      percentage_used: 4,
      data_units_read: 20000000,
      data_units_written: 10000000,
      host_reads: 150000000,
      host_writes: 90000000,
      controller_busy_time: 640,
      power_cycles: 95,
      power_on_hours: 820,
      unsafe_shutdowns: 6,
      media_errors: 0,
      num_err_log_entries: 0,
    },
    ...overrides,
  });
}

test('parseSmartCtlJson parses healthy SATA SSD with PT-BR status, metadata, and attributes', () => {
  const result = parseSmartCtlJson(makeSataSsdJson(), {
    '/dev/sda': 'D:, E:',
  });

  assert.ok(result);
  assert.equal(result.device, '/dev/sda');
  assert.equal(result.model, 'Samsung SSD 870 EVO 1TB');
  assert.equal(result.firmware, 'SVT02B6Q');
  assert.equal(result.serial, 'S6PTNX0T123456');
  assert.equal(result.interfaceType, 'SATA');
  assert.equal(result.transferMode, '6.0 Gb/s | 6.0 Gb/s');
  assert.deepEqual(result.driveLetters, ['D:', 'E:']);
  assert.equal(result.standard, 'ACS-4 T13/BSR INCITS 529 revision 5');
  assert.ok(result.features.includes('S.M.A.R.T.'));
  assert.ok(result.features.includes('TRIM'));
  assert.equal(result.healthStatus, 'Saudável');
  assert.equal(result.healthPercent, 98);
  assert.equal(result.temperatureC, 34);
  assert.equal(result.rotationRate, 'SSD');
  assert.equal(result.powerOnCount, 180);
  assert.equal(result.powerOnHours, 1250);
  assert.equal(result.capacityGB, 1000.2);
  assert.equal(result.totalWritesGB, 10240);

  assert.equal(result.attributes.length, 6);
  const realloc = result.attributes.find((a) => a.id === 5);
  assert.ok(realloc);
  assert.equal(realloc.idHex, '0x05');
  assert.equal(realloc.name, 'Reallocated_Sector_Ct');
  assert.equal(realloc.current, 100);
  assert.equal(realloc.worst, 100);
  assert.equal(realloc.threshold, 10);
  assert.equal(realloc.rawValue, 0);
  assert.equal(realloc.rawString, '0');
  assert.equal(realloc.status, 'ok');

  const tempAttr = result.attributes.find((a) => a.id === 194);
  assert.ok(tempAttr);
  assert.equal(tempAttr.idHex, '0xC2');
  assert.equal(tempAttr.name, 'Temperature_Celsius');
});

test('parseSmartCtlJson classifies SATA drive with reallocated sectors as Atenção', () => {
  const payload = JSON.parse(makeSataSsdJson());
  payload.ata_smart_attributes.table[0].raw = { value: 4, string: '4' };
  payload.rotation_rate = 7200;

  const result = parseSmartCtlJson(JSON.stringify(payload));
  assert.ok(result);
  assert.equal(result.healthStatus, 'Atenção');
  assert.equal(result.rotationRate, '7200 RPM');
  const realloc = result.attributes.find((a) => a.id === 5);
  assert.equal(realloc?.status, 'warning');
});

test('parseSmartCtlJson classifies failed SATA SMART status or threshold breach as Crítico', () => {
  const payload = JSON.parse(makeSataSsdJson());
  payload.smart_status = { passed: false };
  payload.ata_smart_attributes.table[0].value = 5;
  payload.ata_smart_attributes.table[0].when_failed = 'now';
  payload.ata_smart_attributes.table[0].raw = { value: 512, string: '512' };

  const result = parseSmartCtlJson(JSON.stringify(payload));
  assert.ok(result);
  assert.equal(result.healthStatus, 'Crítico');
  const realloc = result.attributes.find((a) => a.id === 5);
  assert.equal(realloc?.status, 'critical');
});

test('parseSmartCtlJson parses healthy NVMe drive with percentage_used, data_units_written, and temperature', () => {
  const result = parseSmartCtlJson(makeNvmeJson(), {
    'WDS200T2X0E-00BCA0': 'C:',
  });

  assert.ok(result);
  assert.equal(result.device, '/dev/nvme0');
  assert.equal(result.model, 'WD_BLACK SN850X 2000GB');
  assert.equal(result.firmware, '620361WD');
  assert.equal(result.serial, 'WDS200T2X0E-00BCA0');
  assert.equal(result.interfaceType, 'NVMe');
  assert.deepEqual(result.driveLetters, ['C:']);
  assert.equal(result.healthStatus, 'Saudável');
  assert.equal(result.healthPercent, 96);
  assert.equal(result.temperatureC, 41);
  assert.equal(result.rotationRate, 'SSD');
  assert.equal(result.powerOnCount, 95);
  assert.equal(result.powerOnHours, 820);
  assert.equal(result.capacityGB, 2000.4);
  assert.equal(result.totalWritesGB, 5120);
  assert.equal(result.totalReadsGB, 10240);
  assert.ok(result.attributes.length >= 10);

  const pctUsed = result.attributes.find((a) => a.name === 'Percentage Used');
  assert.ok(pctUsed);
  assert.equal(pctUsed.rawValue, 4);
  assert.equal(pctUsed.status, 'ok');
});

test('parseSmartCtlJson classifies high-wear NVMe as Atenção and media errors as Crítico', () => {
  const warnPayload = JSON.parse(makeNvmeJson());
  warnPayload.nvme_smart_health_information_log.percentage_used = 85;
  const warnRes = parseSmartCtlJson(JSON.stringify(warnPayload));
  assert.ok(warnRes);
  assert.equal(warnRes.healthStatus, 'Atenção');
  assert.equal(warnRes.healthPercent, 15);

  const critPayload = JSON.parse(makeNvmeJson());
  critPayload.nvme_smart_health_information_log.media_errors = 3;
  const critRes = parseSmartCtlJson(JSON.stringify(critPayload));
  assert.ok(critRes);
  assert.equal(critRes.healthStatus, 'Crítico');
});

test('parseSmartCtlJson returns null on malformed, empty, or unreadable device payloads', () => {
  assert.equal(parseSmartCtlJson(''), null);
  assert.equal(parseSmartCtlJson('{invalid'), null);
  assert.equal(parseSmartCtlJson('{}'), null);
  assert.equal(
    parseSmartCtlJson(
      JSON.stringify({
        device: { name: '/dev/sdb', info_name: '/dev/sdb [SAT]', type: 'sat' },
        smartctl: {
          exit_status: 2,
          messages: [{ severity: 'error', string: 'Read Device Identity failed: scsi error' }],
        },
      })
    ),
    null
  );
});

test('parseSmartCtlJson prioritizes normalized serial and EUI-64 over device path heuristics', () => {
  const nvmeJson = makeNvmeJson({
    device: { name: '/dev/nvme0', info_name: '/dev/nvme0', type: 'nvme', protocol: 'NVMe' },
    serial_number: 'ABCD-1234 5678',
    nvme_namespaces: [{ eui64: { oui: 0x38f601, ext_id: 0x56318a6523 } }],
  });

  // Even when /dev/nvme0 collides with another disk's letter in the map,
  // serial (with hyphen/space stripped) must win.
  const bySerial = parseSmartCtlJson(nvmeJson, {
    '/dev/nvme0': 'C:',
    ABCD12345678: 'D:',
  });
  assert.ok(bySerial);
  assert.deepEqual(bySerial.driveLetters, ['D:']);

  // When serial is not in map, EUI-64 must win over /dev/nvme0 collision.
  const byEui = parseSmartCtlJson(nvmeJson, {
    '/dev/nvme0': 'C:',
    '38F60156318A6523': 'E:',
  });
  assert.ok(byEui);
  assert.deepEqual(byEui.driveLetters, ['E:']);
});

test('parseSmartCtlJson handles SMART ID 241 Host_Writes_GiB and ID 242 Host_Reads_GiB as GiB instead of 512B LBAs', () => {
  const payload = JSON.parse(makeSataSsdJson());
  payload.ata_smart_attributes.table = payload.ata_smart_attributes.table.filter(
    (attr) => attr.id !== 241
  );
  payload.ata_smart_attributes.table.push(
    {
      id: 241,
      name: 'Host_Writes_GiB',
      value: 100,
      worst: 100,
      thresh: 0,
      when_failed: '',
      raw: { value: 1000, string: '1000' },
    },
    {
      id: 242,
      name: 'Host_Reads_GiB',
      value: 100,
      worst: 100,
      thresh: 0,
      when_failed: '',
      raw: { value: 2000, string: '2000' },
    }
  );

  const result = parseSmartCtlJson(JSON.stringify(payload));
  assert.ok(result);
  assert.equal(result.totalWritesGB, 1073.7);
  assert.equal(result.totalReadsGB, 2147.5);
});
