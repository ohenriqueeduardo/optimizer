import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeHardwareId,
  classifyDriverDevice,
  deduplicateScannedDevices,
  compareDriverVersions,
  extractVersionFromWuaTitle,
  matchWuaOffersToDevices,
  nvidiaBranchFromWddmVersion,
  isValidOemInf,
  sanitizeBackupSlug,
  isTrustedMicrosoftUpdateUrl,
  isValidGuidUpdateId,
  isCabDownloadUrl,
  isGpuEligibleForPublicFallback
} from '../electron/driverRules.ts';

test('Review Fix 1: isGpuEligibleForPublicFallback prevents false-positive updates on legacy NVIDIA/AMD/Intel GPUs', () => {
  // Modern RTX 4090 -> eligible
  assert.equal(
    isGpuEligibleForPublicFallback('NVIDIA', 'NVIDIA GeForce RTX 4090', '32.0.15.6094'),
    true
  );
  // Legacy GT 710 / GTX 750 / Quadro -> NOT eligible for generic Game Ready latest feed
  assert.equal(
    isGpuEligibleForPublicFallback('NVIDIA', 'NVIDIA GeForce GT 710', '30.0.14.7514'),
    false
  );
  // Intel UHD 620 / 630 (8th-10th Gen on 31.0.101.2130) -> NOT eligible for Arc/Iris Xe 32.0.101 feed
  assert.equal(
    isGpuEligibleForPublicFallback('Intel', 'Intel(R) UHD Graphics 630', '31.0.101.2130'),
    false
  );
  // Modern Intel Arc A770 -> eligible
  assert.equal(
    isGpuEligibleForPublicFallback('Intel', 'Intel(R) Arc(TM) A770 Graphics', '32.0.101.5972'),
    true
  );
  // Legacy AMD RX 580 (Polaris on 31.0.219xx) -> NOT eligible for RDNA 32.0 feed
  assert.equal(
    isGpuEligibleForPublicFallback('AMD', 'Radeon RX 580 Series', '31.0.21921.1000'),
    false
  );
  // Modern AMD Radeon RX 7800 XT -> eligible
  assert.equal(
    isGpuEligibleForPublicFallback('AMD', 'AMD Radeon RX 7800 XT', '32.0.12019.1028'),
    true
  );
});

test('Review Fix 2: matchWuaOffersToDevices rejects 1-token bus/vendor prefixes (PCI\\VEN_8086, HDAUDIO\\FUNC_01) and handles HDAUDIO/USB IDs cleanly', () => {
  const devices = [
    {
      deviceId: 'HDAUDIO\\FUNC_01&VEN_10EC&DEV_0897&SUBSYS_1458A194\\4&111',
      deviceName: 'Realtek High Definition Audio',
      hardwareIds: ['HDAUDIO\\FUNC_01&VEN_10EC&DEV_0897&SUBSYS_1458A194&REV_1004', 'HDAUDIO\\FUNC_01&VEN_10EC&DEV_0897'],
      primaryHardwareId: 'HDAUDIO\\FUNC_01&VEN_10EC&DEV_0897&SUBSYS_1458A194&REV_1004',
      deviceClass: 'MEDIA',
      rawDeviceClass: 'MEDIA',
      driverVersion: '6.0.9500.1',
      driverDate: '2024-01-10',
      manufacturer: 'Realtek',
      infName: 'oem11.inf',
      isSigned: true,
      status: 'up-to-date'
    },
    {
      deviceId: 'PCI\\VEN_8086&DEV_7A70\\3&222',
      deviceName: 'PCI Express Root Port',
      hardwareIds: ['PCI\\VEN_8086&DEV_7A70'],
      primaryHardwareId: 'PCI\\VEN_8086&DEV_7A70',
      deviceClass: 'SYSTEM',
      rawDeviceClass: 'System',
      driverVersion: '10.0.26100.1',
      driverDate: '2006-06-21',
      manufacturer: '(Standard system devices)',
      infName: 'pci.inf',
      isSigned: true,
      status: 'ignored',
      ignoreReason: 'Dispositivo Genérico/Sistema (Inbox Microsoft)'
    }
  ];

  // Broad 1-token offers MUST NOT match everything on that bus/vendor
  const overlyBroadOffers = [
    {
      updateId: 'bad-broad-1',
      title: 'Generic Audio - MEDIA - 9.9.9.9',
      driverHardwareId: 'HDAUDIO\\FUNC_01',
      sizeMB: 2,
      downloadUrls: []
    },
    {
      updateId: 'bad-broad-2',
      title: 'Intel - System - 99.0.0.1',
      driverHardwareId: 'PCI\\VEN_8086',
      sizeMB: 1,
      downloadUrls: []
    }
  ];

  const afterBroad = matchWuaOffersToDevices(devices, overlyBroadOffers);
  assert.equal(afterBroad[0].status, 'up-to-date');
  assert.equal(afterBroad[1].status, 'ignored');

  // Specific HDAUDIO VEN+DEV offer MUST match Realtek codec
  const validHdAudioOffer = [
    {
      updateId: 'good-realtek-1',
      title: 'Realtek Semiconductor Corp. - MEDIA - 6.0.9700.1',
      driverHardwareId: 'HDAUDIO\\FUNC_01&VEN_10EC&DEV_0897&SUBSYS_1458A194',
      sizeMB: 18.4,
      downloadUrls: []
    }
  ];
  const afterValid = matchWuaOffersToDevices(devices, validHdAudioOffer);
  assert.equal(afterValid[0].status, 'update-available');
  assert.equal(afterValid[0].availableUpdate?.version, '6.0.9700.1');
});

test('Review Fix 3: isCabDownloadUrl accepts official signed .cab URLs with CDN query tokens', () => {
  assert.equal(
    isCabDownloadUrl('https://tlu.dl.delivery.mp.microsoft.com/filestreamingservice/files/abc/driver.cab?P1=170000&P2=404&P4=sig%3D'),
    true
  );
  assert.equal(
    isCabDownloadUrl('http://download.windowsupdate.com/d/msdownload/update/driver/drvs/2026/09/pkg.cab'),
    true
  );
  assert.equal(
    isCabDownloadUrl('https://download.windowsupdate.com/d/msdownload/update/software/pkg.exe?P1=123'),
    false
  );
});

test('Review Fix 4: classifyDriverDevice preserves real composite USB Audio/Headsets and USB Wi-Fi adapters in MEDIA/NET classes', () => {
  const usbHeadset = classifyDriverDevice({
    deviceId: 'USB\\VID_0951&PID_16A4&MI_00\\7&112233',
    deviceName: 'HyperX Cloud II Wireless',
    hardwareIds: ['USB\\VID_0951&PID_16A4&REV_0001&MI_00', 'USB\\VID_0951&PID_16A4&MI_00'],
    driverVersion: '10.0.26100.1',
    driverDate: '2025-05-01',
    deviceClass: 'MEDIA',
    manufacturer: 'HP Inc.',
    infName: 'oem31.inf',
    isSigned: true
  });
  assert.equal(usbHeadset.discard, false);
  assert.equal(usbHeadset.status, 'up-to-date');
});

test('Part 4: isTrustedMicrosoftUpdateUrl strictly permits official Windows Update / Microsoft CDN hosts and blocks third-party URLs', () => {
  assert.equal(
    isTrustedMicrosoftUpdateUrl('http://download.windowsupdate.com/d/msdownload/update/driver/drvs/2026/09/pkg.cab'),
    true
  );
  assert.equal(
    isTrustedMicrosoftUpdateUrl('https://tlu.dl.delivery.mp.microsoft.com/filestreamingservice/files/1234/pkg.cab'),
    true
  );
  assert.equal(
    isTrustedMicrosoftUpdateUrl('https://evil-windowsupdate.com/pkg.cab'),
    false
  );
  assert.equal(
    isTrustedMicrosoftUpdateUrl('file:///C:/temp/pkg.cab'),
    false
  );
  assert.equal(
    isTrustedMicrosoftUpdateUrl('https://thirdparty-drivers.net/driver.cab'),
    false
  );
});

test('Part 4: isValidGuidUpdateId validates WUA UpdateID GUID format against injection', () => {
  assert.equal(isValidGuidUpdateId('a1b2c3d4-e5f6-7890-abcd-ef1234567890'), true);
  assert.equal(isValidGuidUpdateId('A1B2C3D4-E5F6-7890-ABCD-EF1234567890'), true);
  assert.equal(isValidGuidUpdateId("a1b2c3d4'; Start-Process calc; '"), false);
});

test('Part 3: isValidOemInf strictly accepts oem<N>.inf and rejects inbox infs or path traversal', () => {
  assert.equal(isValidOemInf('oem0.inf'), true);
  assert.equal(isValidOemInf('OEM142.INF'), true);
  assert.equal(isValidOemInf('pci.inf'), false);
  assert.equal(isValidOemInf('..\\oem12.inf'), false);
  assert.equal(isValidOemInf('oem12.inf; calc.exe'), false);
});

test('Part 3: sanitizeBackupSlug creates deterministic filesystem-safe folder names from DeviceID', () => {
  const slug = sanitizeBackupSlug('PCI\\VEN_10DE&DEV_2684&SUBSYS_40C21458\\4&1A2B3C&0&0008');
  assert.match(slug, /^[a-z0-9_-]+$/);
  assert.ok(slug.length <= 64);
  assert.ok(slug.includes('pci_ven_10de'));
});

test('Part 2: compareDriverVersions compares 4-part Windows driver versions accurately', () => {
  assert.equal(compareDriverVersions('32.0.15.6636', '32.0.15.6094'), 1);
  assert.equal(compareDriverVersions('23.80.1.3', '23.80.1.3'), 0);
  assert.equal(compareDriverVersions('10.0.19041.1', '10.0.26100.1'), -1);
});

test('Part 2: extractVersionFromWuaTitle extracts embedded 3/4-part version strings from WUA driver titles', () => {
  assert.equal(
    extractVersionFromWuaTitle('Intel Corporation - Net - 23.90.0.8'),
    '23.90.0.8'
  );
  assert.equal(
    extractVersionFromWuaTitle('Realtek Semiconductor Corp. - MEDIA - 6.0.9700.1'),
    '6.0.9700.1'
  );
  assert.equal(
    extractVersionFromWuaTitle('AMD - System - PCI Bus Controller'),
    ''
  );
});

test('Part 2: nvidiaBranchFromWddmVersion converts WDDM 32.0.15.6094 to public GeForce branch 560.94', () => {
  assert.equal(nvidiaBranchFromWddmVersion('32.0.15.6094'), '560.94');
  assert.equal(nvidiaBranchFromWddmVersion('31.0.15.5222'), '552.22');
  assert.equal(nvidiaBranchFromWddmVersion('10.0.26100.1'), null);
});

test('Part 2: matchWuaOffersToDevices binds official WUA offers by specific or base HardwareID without cross-matching', () => {
  const devices = [
    {
      deviceId: 'PCI\\VEN_8086&DEV_2725\\4&111',
      deviceName: 'Intel(R) Wi-Fi 6E AX210 160MHz',
      hardwareIds: ['PCI\\VEN_8086&DEV_2725&SUBSYS_00248086&REV_1A', 'PCI\\VEN_8086&DEV_2725'],
      primaryHardwareId: 'PCI\\VEN_8086&DEV_2725&SUBSYS_00248086&REV_1A',
      deviceClass: 'NET',
      rawDeviceClass: 'Net',
      driverVersion: '23.80.1.3',
      driverDate: '2026-02-10',
      manufacturer: 'Intel Corporation',
      infName: 'oem18.inf',
      isSigned: true,
      status: 'up-to-date'
    },
    {
      deviceId: 'PCI\\VEN_10EC&DEV_8125\\4&222',
      deviceName: 'Realtek Gaming 2.5GbE Family Controller',
      hardwareIds: ['PCI\\VEN_10EC&DEV_8125&SUBSYS_812510EC'],
      primaryHardwareId: 'PCI\\VEN_10EC&DEV_8125&SUBSYS_812510EC',
      deviceClass: 'NET',
      rawDeviceClass: 'Net',
      driverVersion: '10.71.312.2024',
      driverDate: '2024-03-12',
      manufacturer: 'Realtek',
      infName: 'oem9.inf',
      isSigned: true,
      status: 'up-to-date'
    }
  ];

  const offers = [
    {
      updateId: 'upd-intel-wifi',
      title: 'Intel Corporation - Net - 23.90.0.8',
      driverHardwareId: 'pci\\ven_8086&dev_2725&subsys_00248086',
      driverClass: 'Net',
      driverModel: 'Intel(R) Wi-Fi 6E AX210 160MHz',
      driverManufacturer: 'Intel Corporation',
      driverVerDate: '2026-09-15',
      sizeMB: 4.2,
      downloadUrls: ['http://download.windowsupdate.com/d/msdownload/update/driver/drvs/2026/09/intel_wifi.cab'],
      sha256: 'AABBCC'
    }
  ];

  const matched = matchWuaOffersToDevices(devices, offers);
  assert.equal(matched[0].status, 'update-available');
  assert.equal(matched[0].availableUpdate?.version, '23.90.0.8');
  assert.equal(matched[0].availableUpdate?.source, 'wua');
  assert.equal(matched[1].status, 'up-to-date');
  assert.equal(matched[1].availableUpdate, undefined);
});

test('Part 1: normalizeHardwareId normalizes casing and extracts specific + vendor/device prefixes', () => {
  const norm = normalizeHardwareId('pci\\ven_10de&dev_2684&subsys_40c21458&rev_a1');
  assert.equal(norm.full, 'PCI\\VEN_10DE&DEV_2684&SUBSYS_40C21458&REV_A1');
  assert.equal(norm.base, 'PCI\\VEN_10DE&DEV_2684');
});

test('Part 1: classifyDriverDevice accepts whitelisted critical hardware classes', () => {
  const gpu = classifyDriverDevice({
    deviceId: 'PCI\\VEN_10DE&DEV_2684\\4&1234',
    deviceName: 'NVIDIA GeForce RTX 4090',
    hardwareIds: ['PCI\\VEN_10DE&DEV_2684&SUBSYS_40C21458&REV_A1'],
    driverVersion: '32.0.15.6094',
    driverDate: '2026-08-14',
    deviceClass: 'Display',
    manufacturer: 'NVIDIA',
    infName: 'oem14.inf',
    isSigned: true
  });
  assert.equal(gpu.discard, false);
  assert.equal(gpu.status, 'up-to-date');
  assert.equal(gpu.normalizedClass, 'DISPLAY');

  const nvme = classifyDriverDevice({
    deviceId: 'PCI\\VEN_144D&DEV_A80A\\4&9999',
    deviceName: 'Samsung NVMe Express Controller',
    hardwareIds: ['PCI\\VEN_144D&DEV_A80A'],
    driverVersion: '3.3.0.2003',
    driverDate: '2025-10-01',
    deviceClass: 'SCSIAdapter',
    manufacturer: 'Samsung',
    infName: 'oem22.inf',
    isSigned: true
  });
  assert.equal(nvme.discard, false);
  assert.equal(nvme.status, 'up-to-date');
  assert.equal(nvme.normalizedClass, 'SCSIADAPTER');
});

test('Part 1: classifyDriverDevice automatically blacklists virtual adapters, generic monitors, USB hubs, and simple HID devices', () => {
  const vmware = classifyDriverDevice({
    deviceId: 'ROOT\\VMWARE\\0000',
    deviceName: 'VMware Virtual Ethernet Adapter for VMnet8',
    hardwareIds: ['*VMnetAdapter8'],
    driverVersion: '17.0.0.1',
    driverDate: '2025-01-01',
    deviceClass: 'Net',
    manufacturer: 'VMware, Inc.',
    infName: 'oem5.inf',
    isSigned: true
  });
  assert.equal(vmware.discard, true);

  const hyperv = classifyDriverDevice({
    deviceId: 'VMBUS\\{F8615163}\\1',
    deviceName: 'Hyper-V Virtual Ethernet Adapter',
    hardwareIds: ['VMBUS\\{F8615163}'],
    driverVersion: '10.0.26100.1',
    driverDate: '2025-01-01',
    deviceClass: 'Net',
    manufacturer: 'Microsoft',
    infName: 'wvms_mp.inf',
    isSigned: true
  });
  assert.equal(hyperv.discard, true);

  const monitor = classifyDriverDevice({
    deviceId: 'DISPLAY\\GSM5BBF\\5&111',
    deviceName: 'Generic PnP Monitor',
    hardwareIds: ['MONITOR\\GSM5BBF'],
    driverVersion: '10.0.26100.1',
    driverDate: '2006-06-21',
    deviceClass: 'Monitor',
    manufacturer: '(Standard monitor types)',
    infName: 'monitor.inf',
    isSigned: true
  });
  assert.equal(monitor.discard, true);

  const usbHub = classifyDriverDevice({
    deviceId: 'USB\\ROOT_HUB30\\4&222',
    deviceName: 'USB Root Hub (USB 3.0)',
    hardwareIds: ['USB\\ROOT_HUB30'],
    driverVersion: '10.0.26100.1',
    driverDate: '2025-01-01',
    deviceClass: 'USB',
    manufacturer: '(Standard USB Host Controller)',
    infName: 'usbhub3.inf',
    isSigned: true
  });
  assert.equal(usbHub.discard, true);

  const hid = classifyDriverDevice({
    deviceId: 'HID\\VID_046D&PID_C539\\7&333',
    deviceName: 'HID-compliant mouse',
    hardwareIds: ['HID\\VID_046D&PID_C539'],
    driverVersion: '10.0.26100.1',
    driverDate: '2006-06-21',
    deviceClass: 'HIDClass',
    manufacturer: 'Microsoft',
    infName: 'msmouse.inf',
    isSigned: true
  });
  assert.equal(hid.discard, true);
});

test('Part 1: classifyDriverDevice marks generic Microsoft ACPI/System placeholders in SYSTEM class as ignored instead of actionable clutter', () => {
  const sysTimer = classifyDriverDevice({
    deviceId: 'ACPI\\PNP0100\\4&111',
    deviceName: 'System timer',
    hardwareIds: ['ACPI\\VEN_PNP&DEV_0100', '*PNP0100'],
    driverVersion: '10.0.26100.1',
    driverDate: '2006-06-21',
    deviceClass: 'System',
    manufacturer: '(Standard system devices)',
    infName: 'machine.inf',
    isSigned: true
  });
  assert.equal(sysTimer.discard, false);
  assert.equal(sysTimer.status, 'ignored');
  assert.ok(sysTimer.ignoreReason);
});

test('Part 1: deduplicateScannedDevices removes duplicate WMI rows while keeping real hardware distinct', () => {
  const list = deduplicateScannedDevices([
    {
      deviceId: 'PCI\\VEN_8086&DEV_2725\\1',
      deviceName: 'Intel(R) Wi-Fi 6E AX210 160MHz',
      hardwareIds: ['PCI\\VEN_8086&DEV_2725&SUBSYS_00248086'],
      driverVersion: '23.80.1.3',
      driverDate: '2026-02-10',
      deviceClass: 'Net',
      manufacturer: 'Intel Corporation',
      infName: 'oem18.inf',
      isSigned: true
    },
    {
      deviceId: 'PCI\\VEN_8086&DEV_2725\\1',
      deviceName: 'Intel(R) Wi-Fi 6E AX210 160MHz',
      hardwareIds: ['PCI\\VEN_8086&DEV_2725&SUBSYS_00248086'],
      driverVersion: '23.80.1.3',
      driverDate: '2026-02-10',
      deviceClass: 'Net',
      manufacturer: 'Intel Corporation',
      infName: 'oem18.inf',
      isSigned: true
    }
  ]);
  assert.equal(list.length, 1);
});
