# Official Driver Updater & Rollback Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a 5-part official WHQL driver discovery, WUA + GPU fallback query, backup/restore-point safety, clean `pnputil` silent installer, and 3-state UI with 1-click rollback in HQ Tech Control Center while eliminating redundant legacy driver code.

**Architecture:** Extract pure, unit-tested driver classification, HardwareID normalization/matching, version comparison, and URL safety rules into `electron/driverRules.ts`; implement Windows WMI/WUA/pnputil orchestration and backup persistence in `electron/drivers.ts`; clean duplicate scan logic from `electron/system.ts`; wire typed IPC channels through `electron/main.ts` and `electron/preload.ts`; refactor `src/components/DriversView.tsx` and `src/App.tsx` for the 3-state workflow, batch/single progress bar, and 1-click rollback.

**Tech Stack:** Electron 33, TypeScript 5.6, React 18, TailwindCSS, Windows PowerShell 5.1 (`Get-CimInstance`, `Microsoft.Update.Session`, `Checkpoint-Computer`, `pnputil.exe`, `expand.exe`, `Get-AuthenticodeSignature`), Node.js built-in test runner (`node --test`).

**Spec:** `docs/superpowers/specs/2026-12-16-official-driver-updater-design.md`

## Global Constraints

- Only process whitelisted critical classes as actionable: `DISPLAY`, `NET`, `MEDIA`, `SYSTEM`, `SCSIADAPTER`, `HDC`.
- Automatically blacklist virtual devices (`VMware`, `VirtualBox`, `Hyper-V`, `WAN Miniport`, `Kernel Debug`), generic PnP monitors, standard USB hubs, and simple HID peripherals (classify non-virtual system placeholders as `ignored`, discard virtual/noise duplicates).
- Official WUA query must filter exclusively by `Type='Driver' and IsInstalled=0`.
- Download URLs for silent installation must belong exclusively to official Microsoft/Windows Update domains (`*.windowsupdate.com`, `*.dl.delivery.mp.microsoft.com`, `*.microsoft.com`) and pass Authenticode/hash verification before `pnputil /add-driver /install`.
- Every PowerShell script must obey `powershell-windows` rules: ASCII-only inside script source, explicit parentheses around logical expressions, null checks before `.Count`, and `-Depth` on `ConvertTo-Json`.
- UI must display only 3 device states: `Atualizado`, `Atualização Oficial Disponível`, or `Ignorado`.

## Review Focus

- HardwareID specificity matching: a generic 2-part PCI ID (`PCI\VEN_8086&DEV_15F3`) vs a 4-part subsystem ID (`PCI\VEN_8086&DEV_15F3&SUBSYS_...&REV_03`) must match accurately without cross-matching unrelated devices.
- Non-OEM inbox driver backup (`InfName` like `pci.inf` instead of `oem12.inf`): `pnputil /export-driver` only exports third-party `oem*.inf` packages; inbox Microsoft drivers being upgraded for the first time must record an explicit "inbox-driver (no OEM export required)" state rather than crashing the pre-install backup step.
- Windows Restore Point 24-hour cooldown or disabled System Protection: `Checkpoint-Computer` failure or cooldown skip must log a clear warning and continue safely rather than aborting driver updates.
- Malicious or corrupted `.cab` URL / path traversal in `oem*.inf`: `infName` must strictly match `/^oem\d+\.inf$/i` before invoking `pnputil`, and download URLs must strictly match trusted Microsoft/Windows Update hosts.
- Duplicate WMI entries for multi-interface devices: deduplicate cleanly by normalized `deviceId` / `infName + deviceName` so no device appears twice in the list.

---

### Task 1: Part 1 — Discovery & Filter Layer (Scanner + Pure Classification Rules + Cleanup)

**Files:**
- Create: `electron/driverRules.ts`
- Create: `tests/driverRules.test.mjs`
- Modify: `src/types/ipc.ts`
- Create: `electron/drivers.ts`
- Modify: `electron/system.ts`

**Interfaces:**
- Produces:
  - `DriverItemStatus = 'up-to-date' | 'update-available' | 'ignored'`
  - `ScannedDriverDevice` in `src/types/ipc.ts`
  - `classifyDriverDevice(raw)` / `normalizeHardwareId(id)` / `deduplicateScannedDevices(rawList)` in `electron/driverRules.ts`
  - `scanDrivers(): Promise<DriverScanResult>` in `electron/drivers.ts` (re-exported or replacing `scanDrivers` in `electron/system.ts` without duplication)

- [ ] **Step 1: Write failing unit tests in `tests/driverRules.test.mjs` for Part 1 whitelist, blacklist, HardwareID normalization, and deduplication**
- [ ] **Step 2: Run test runner to confirm RED failure**
  Run: `node --experimental-strip-types --test tests/driverRules.test.mjs` (or compiled esbuild test runner)
  Expected: FAIL (`Cannot find module '../electron/driverRules.ts'`)
- [ ] **Step 3: Update `src/types/ipc.ts` and implement pure Part 1 rules in `electron/driverRules.ts` plus WMI `Win32_PnPSignedDriver` scanner in `electron/drivers.ts` (cleaning redundant scan code from `electron/system.ts`)**
- [ ] **Step 4: Run unit tests and `tsc --noEmit` to confirm GREEN**
  Expected: PASS (0 failures, `tsc` exit 0)

---

### Task 2: Part 2 — Official Query Engine (WUA `Type='Driver'` + HardwareID Matcher + GPU Public Fallback)

**Files:**
- Modify: `tests/driverRules.test.mjs`
- Modify: `electron/driverRules.ts`
- Modify: `electron/drivers.ts`

**Interfaces:**
- Consumes: `ScannedDriverDevice`, `normalizeHardwareId` from Task 1
- Produces:
  - `WuaDriverOffer` & `matchWuaOffersToDevices(devices, offers)` & `compareDriverVersions(a, b)` in `electron/driverRules.ts`
  - `queryWuaDriverUpdates()` and `checkGpuVendorFallback(gpus)` integrated into `scanDrivers()` in `electron/drivers.ts`

- [ ] **Step 1: Add failing unit tests for HardwareID matching (`matchWuaOffersToDevices`) and driver version comparison (`compareDriverVersions`)**
- [ ] **Step 2: Run tests to verify RED**
- [ ] **Step 3: Implement `matchWuaOffersToDevices`, `compareDriverVersions`, WUA COM `Type='Driver' and IsInstalled=0` query (capturing `UpdateID`, `DriverHardwareID`, `DriverVerDate`, `BundledUpdates` `.cab` URLs & hashes), and optional GPU public endpoint version lookup (NVIDIA PSAPI/Ajax, AMD/Intel fallback metadata)**
- [ ] **Step 4: Run unit tests and `tsc --noEmit` to verify GREEN**

---

### Task 3: Part 3 — Security & Rollback (System Restore Point, `pnputil /export-driver` Backup, 1-Click Rollback)

**Files:**
- Modify: `tests/driverRules.test.mjs`
- Modify: `electron/driverRules.ts`
- Modify: `electron/drivers.ts`

**Interfaces:**
- Consumes: `ScannedDriverDevice` from Task 1-2
- Produces:
  - `isValidOemInf(infName)` and `sanitizeBackupSlug(input)` in `electron/driverRules.ts`
  - `DriverBackupEntry` in `src/types/ipc.ts`
  - `createDriverRestorePoint()`, `backupDeviceDriver(device)`, `listDriverBackups()`, `rollbackDeviceDriver(win, jobId, deviceId)` in `electron/drivers.ts`

- [ ] **Step 1: Add failing unit tests for strict `oem*.inf` validation (`isValidOemInf`), inbox INF handling, and backup slug sanitization**
- [ ] **Step 2: Run tests to verify RED**
- [ ] **Step 3: Implement `isValidOemInf`, `sanitizeBackupSlug`, `createDriverRestorePoint`, `backupDeviceDriver` (`pnputil /export-driver` + `backup-meta.json` manifest in `userData/driver-backups`), and `rollbackDeviceDriver` (`pnputil /add-driver ... /install`)**
- [ ] **Step 4: Run unit tests and `tsc --noEmit` to verify GREEN**

---

### Task 4: Part 4 — Silent Executor (Verified Download + Authenticode/Hash Validation + Clean `.inf` Install + IPC Bridge)

**Files:**
- Modify: `tests/driverRules.test.mjs`
- Modify: `electron/driverRules.ts`
- Modify: `electron/drivers.ts`
- Modify: `electron/main.ts`
- Modify: `electron/preload.ts`
- Modify: `src/types/window.d.ts`

**Interfaces:**
- Consumes: `createDriverRestorePoint`, `backupDeviceDriver`, `WuaDriverOffer` from Tasks 2-3
- Produces:
  - `isTrustedMicrosoftUpdateUrl(url)` in `electron/driverRules.ts`
  - `DriverUpdateProgressEvent`, `DriverUpdateResult` in `src/types/ipc.ts`
  - `installDriverUpdates(win, jobId, deviceIds)` in `electron/drivers.ts`
  - IPC channels: `mw:scan-drivers`, `mw:install-drivers`, `mw:rollback-driver`, `mw:driver-progress`

- [ ] **Step 1: Add failing unit tests for `isTrustedMicrosoftUpdateUrl` (accepting official `windowsupdate.com` / `delivery.mp.microsoft.com` URLs, rejecting third-party domains and non-http protocols)**
- [ ] **Step 2: Run tests to verify RED**
- [ ] **Step 3: Implement verified `.cab` downloader (SHA-256 + `Get-AuthenticodeSignature`), `expand.exe` extraction, clean `pnputil /add-driver *.inf /subdirs /install` installer (with WUA COM `UpdateInstaller` fallback when direct `.cab` URL is absent), temp cleanup, and wire IPC channels in `main.ts`, `preload.ts`, and `window.d.ts`**
- [ ] **Step 4: Run unit tests and `tsc --noEmit` to verify GREEN**

---

### Task 5: Part 5 — Optimizer UI & Experience (3-State `DriversView.tsx`, Batch/Individual Progress Bar, 1-Click Rollback, Full Build Verification)

**Files:**
- Modify: `src/components/DriversView.tsx`
- Modify: `src/components/DashboardView.tsx`
- Modify: `src/App.tsx`

**Interfaces:**
- Consumes: `DriverScanResult`, `DriverUpdateProgressEvent`, `window.mwApi.installDrivers`, `window.mwApi.rollbackDriver`, `window.mwApi.onDriverProgress` from Task 4
- Produces: Complete 3-state UI (`Atualizado`, `Atualização Oficial Disponível`, `Ignorado`), real stage progress bar (`Download → Backup → Instalação`), batch "Atualizar Tudo", single-device "Atualizar", and 1-click "Reverter Driver".

- [ ] **Step 1: Refactor `src/components/DriversView.tsx`, `src/components/DashboardView.tsx`, and `src/App.tsx` to use the unified `DriverScanResult`, 3-state filters/badges, real-time stage progress bar, batch/individual update triggers, and 1-click rollback**
- [ ] **Step 2: Run full test suite (`node --experimental-strip-types --test tests/driverRules.test.mjs`), full TypeScript check (`.\node_modules\.bin\tsc.cmd --noEmit`), and full production build (`npm run build`)**
- [ ] **Step 3: Dispatch final code review / audit against all 5 user requirements and verify zero regressions or redundancies**
