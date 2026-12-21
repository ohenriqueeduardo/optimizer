# Official Driver Updater & Rollback Engine — Design Specification

## 1. Intent & Why
Replace the legacy informational driver view in HQ Tech Control Center with an end-to-end, official-only Windows Driver Discovery, Update, Backup, and 1-Click Rollback Engine that guarantees WHQL-signed drivers without third-party repositories or vendor bloatware.

## 2. Goals, Non-Goals, and Anti-Goals
- **Goals:**
  - Accurate WMI (`Win32_PnPSignedDriver`) discovery with strict category whitelist (`DISPLAY`, `NET`, `MEDIA`, `SYSTEM`, `SCSIADAPTER`, `HDC`) and automatic virtual/generic blacklist.
  - Exclusive official update querying via Windows Update Agent COM (`Microsoft.Update.Session` with `Type='Driver' and IsInstalled=0`), plus optional direct public version check fallback for NVIDIA, AMD, and Intel GPUs.
  - Pre-installation safety: silent System Restore Point creation (`Checkpoint-Computer`) before batch updates and automatic `pnputil /export-driver <oem.inf>` backup per driver with local JSON manifest.
  - Verified silent installation: download official `.cab` payloads from WUA `BundledUpdates` (or WUA COM Downloader fallback), verify digital Authenticode signature / SHA-256 hash, extract and apply `.inf` packages cleanly via `pnputil /add-driver <file.inf> /install` with zero bloatware.
  - Clean 3-state UI (`Atualizado`, `Atualização Oficial Disponível`, `Ignorado`) with real stage progress (`Download → Backup → Instalação`) and 1-click local rollback.
- **Non-Goals:**
  - Installing full vendor `.exe` bloatware suites (GeForce Experience, telemetry panels) silently.
  - Modifying unsigned or third-party driver packs.
- **Anti-Goals:**
  - Duplicating WMI or WUA queries across `electron/system.ts` and `electron/drivers.ts`.
  -Leaving partial temp folders or broken backups if download/signature validation fails.

## 3. Constraints
- Windows 10/11 PowerShell 5.1 compatibility (ASCII-safe scripts, strict parentheses in logical expressions, `-Depth` in `ConvertTo-Json`).
- Electron 33 (`contextIsolation: true`, `nodeIntegration: false`, typed `preload.ts` bridge).
- Administrator privileges required for `Checkpoint-Computer`, `pnputil /export-driver`, and `pnputil /add-driver /install` (graceful error reporting when non-elevated).

## 4. Approaches Considered
1. **Dedicated `electron/drivers.ts` modular engine + pure testable domain core (`electron/driverRules.ts`) + cleaned `electron/system.ts` (Selected):**
   - Separates pure classification, version comparison, hardware ID matching, and manifest rules (`driverRules.ts`) from PowerShell/WUA/pnputil side effects (`drivers.ts`), while removing redundant driver scan code from `system.ts`.
   - Trade-off: Adds two focused backend modules, making every filtering/matching rule 100% unit-testable under Node's built-in `node:test`.
2. **Monolithic expansion inside `electron/system.ts`:**
   - Rejected because `system.ts` already handles hardware telemetry and general OS Windows Update checks; mixing backup manifests, CAB extraction, and `pnputil` transactions violates SRP and impairs testing.
3. **Pure WUA COM `IUpdateInstaller` only (no `.cab` + `pnputil` extraction):**
   - Rejected as primary path because the specification explicitly requires verified download to temp folder, signature/hash validation, and clean `.inf` installation via `pnputil /add-driver <arquivo.inf> /install`, keeping WUA COM `UpdateInstaller` only when an update exposes no direct `.cab` bundle URL.

## 5. Architecture & 5 Sequential Parts
- **Part 1 — Discovery & Filter Layer (`Scanner`):**
  - Query `Win32_PnPSignedDriver` for `DeviceName`, `DeviceID`, `HardWareID`, `CompatID`, `DriverVersion`, `DriverDate`, `DeviceClass`, `Manufacturer`, `InfName`, `IsSigned`, `Signer`.
  - Whitelist classes: `DISPLAY`, `NET`, `MEDIA`, `SYSTEM`, `SCSIADAPTER`, `HDC`.
  - Blacklist rules: virtual devices (`VMware`, `VirtualBox`, `VBOX`, `Hyper-V`, `ROOT\VID`, `Microsoft Virtual`, `WAN Miniport`, `Kernel Debug`, `NDIS Virtual`), generic PnP monitors, standard USB hubs, simple HID peripherals, and Microsoft inbox system placeholders without `oem*.inf` or updatable PCI/ACPI hardware IDs (classified cleanly under the `ignored` status so the user can still inspect ignored devices if toggled, without cluttering actionable hardware).
- **Part 2 — Official Query Engine (`WUA + GPU Fallback`):**
  - WUA COM query: `$searcher.Search("Type='Driver' and IsInstalled=0")` extracting `Identity.UpdateID`, `Title`, `DriverModel`, `DriverVerDate`, `DriverClass`, `DriverHardwareID`, `DriverManufacturer`, `MaxDownloadSize`, and `BundledUpdates` download URLs + hashes.
  - Hardware ID correlation: case-insensitive exact & prefix normalized HardwareID matching (e.g. `PCI\VEN_10DE&DEV_2684&SUBSYS_...` -> `PCI\VEN_10DE&DEV_2684`) to bind pending WUA driver updates to scanned devices and surface `currentVersion` vs `availableVersion` / `availableDate`.
  - Optional GPU Vendor Fallback: read-only official public endpoint lookup for NVIDIA (official GeForce Ajax/PSAPI endpoint), AMD, and Intel graphics versions when WUA has no newer driver for a `DISPLAY` device, surfacing official release availability without auto-installing bloatware `.exe` suites.
- **Part 3 — Security & Rollback (`Backup & Restore Point`):**
  - Silent System Restore Point via `Checkpoint-Computer -Description 'HQ Tech Driver Update' -RestorePointType 'DEVICE_DRIVER_INSTALL'` before batch/update runs (handling Windows 24h frequency limit cleanly).
  - Pre-install backup via `pnputil /export-driver <oemXX.inf> <backup_dir>` into `<userData>/driver-backups/<deviceIdSlug>/<timestamp-version>/` with `backup-meta.json` index tracking `deviceId`, `deviceName`, `infName`, `driverVersion`, `driverDate`, `createdAt`, `backupDir`, and primary `.inf` filename.
  - 1-Click Rollback via `pnputil /add-driver "<backupDir>\*.inf" /install` (and `/subdirs`), restoring the backed-up OEM package cleanly.
- **Part 4 — Silent Executor (`Verified Download & Clean Install`):**
  - Transactional pipeline per selected driver emitting structured `DriverProgressEvent` (`stage`: `'restore-point' | 'download' | 'verify' | 'backup' | 'install' | 'completed' | 'error'`, `percent`, `deviceId`, `deviceName`, `message`):
    1. Create Restore Point (once per batch).
    2. Download official `.cab` package from WUA `DownloadContents` (`*.windowsupdate.com` / `*.microsoft.com` HTTPS/HTTP official CDN) into isolated temp dir; verify file size, SHA-256 hash, and `Get-AuthenticodeSignature` (`Status -eq 'Valid'` on `.cab`/`.cat`).
    3. Export current `oem*.inf` backup via `pnputil /export-driver`.
    4. Extract `.cab` via `expand.exe -F:* <pkg.cab> <extractDir>`, verify `.cat` Authenticode signatures, and apply `.inf` cleanly via `pnputil.exe /add-driver "<extractDir>\*.inf" /subdirs /install` (with fallback to native WUA COM `UpdateDownloader` + `UpdateInstaller` if WUA metadata has no direct `.cab` URL).
    5. Cleanup temp download directory in `finally`.
- **Part 5 — Optimizer UI & Experience (`DriversView.tsx` & `DashboardView.tsx`):**
  - Clean 3-state device badges & filter pills:
    - `Atualizado` (`up-to-date`)
    - `Atualização Oficial Disponível` (`update-available` showing `vAtual → vNova`)
    - `Ignorado` (`ignored` — Dispositivo Genérico/Sistema)
  - Batch "Atualizar Tudo" button + individual "Atualizar" button + real visual stage progress bar (`Download → Backup → Instalação`) + "Reverter Driver" 1-click button for any device with a local backup.
