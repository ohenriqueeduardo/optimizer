# OCCT Clean-Room (Monitoramento & Teste de Estabilidade) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Substituir o `StressTestView` por uma suíte completa de **Teste de Estabilidade** (CPU/SSE/AVX/AVX2, RAM, GPU 3D Padrão/Adaptativo, VRAM, Energia e Armazenamento estilo CrystalDiskInfo + CrystalDiskMark) e adicionar a aba **Monitoramento** em tempo real (500 ms contínuo) com dados 100% reais no design **HQ Tech**.

**Architecture:** Um daemon nativo persistente em .NET 8 (`HqSensorDaemon.exe` + `LibreHardwareMonitorLib` + suporte a driver assinado `PawnIO`) coleta sensores reais a cada 500 ms via `stdout` para o processo principal do Electron, que mantém um buffer circular de 30 minutos (3.600 pontos) e detecta *throttling* sem interromper testes. Runners nativos em `public/bin/` executam cargas reais de CPU/RAM (`HqStressRunner.exe` com `System.Runtime.Intrinsics.X86`), GPU/VRAM em DX12/Vulkan (`HqGpuStress.exe`), S.M.A.R.T. (`smartctl.exe`) e benchmark de disco multi-queue (`HqDiskBench.exe`).

**Tech Stack:** Electron 33, React 18, TypeScript, Tailwind CSS, .NET 8 (`LibreHardwareMonitorLib`, `System.Runtime.Intrinsics.X86`), C++ (DirectX 12 / DXGI / Vulkan), `smartctl`, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-21-occt-stability-monitoring-design.md`

## Global Constraints
- Apenas dados reais baseados em sensores; zero valores mockados ou simulados se um sensor não existir.
- Intervalo de atualização de sensores de **500 ms** contínuo durante toda a sessão do app.
- Os testes de estabilidade **nunca param automaticamente** por *thermal/power throttling* ou erro; registram marcadores/erros e mantêm a curva rodando.
- Sem Linpack; manter Armazenamento com S.M.A.R.T. (estilo CrystalDiskInfo) + Benchmark (estilo CrystalDiskMark).
- Design **HQ Tech** (slate escuro + cyan), **sem header/barra inferior**, e todos os labels em **Português (PT-BR)**.
- Todos os binários externos residem em `public/bin/` (desempacotados via `asarUnpack`) e são resolvidos ignorando caminhos `app.asar`.

## Review Focus
- **Daemon de sensores cai ou envia linha JSON truncada/corrompida:** O parser deve ignorar linhas parciais sem quebrar o stream e reiniciar o daemon com backoff exponencial (pinado na Task 2).
- **Windows 11 HVCI / Defender bloqueia ring-0 (`PawnIO` ausente/bloqueado):** `HqSensorDaemon.exe` e `sensorDaemon.ts` devem degradar graciosamente para WMI/PDH/NVML reportando `pawnIoStatus: 'blocked' | 'missing'` sem crashar (pinado na Task 2).
- **Arquivo temporário `.hqbench.tmp` órfão ou espaço insuficiente em `C:`:** `diskBench.ts` deve limpar `.hqbench.tmp` no startup e recusar benchmark quando `freeBytes < testBytes + 2 GiB` (pinado na Task 6).
- **Saturação de IPC / UI com 3.600 pontos × dezenas de sensores a cada 500 ms:** O store de histórico em `sensorHistory.ts` deve limitar exatamente a 3.600 amostras por sensor (buffer circular) e enviar apenas o *tick* incremental via `mw:sensor-tick` (pinado na Task 2).
- **Perda de foco ou troca de aba durante Teste de Estabilidade:** O estado do teste ativo e o histórico de marcadores de throttling/erro vivem no processo principal/contexto persistente, não sendo perdidos ao navegar entre `Monitoramento` e `Teste de Estabilidade` (pinado na Task 7 e Task 9).

---

## File Structure

- `src/types/ipc.ts` — Tipos compartilhados (`SensorCategory`, `SensorReading`, `SensorSnapshot`, `SensorHistoryPoint`, `ThrottlingEvent`, `StabilityTestConfig`, `StabilityTestStatus`, `SmartDriveInfo`, `DiskBenchRequest`, `DiskBenchResult`, atualização de `MwApi`).
- `electron/binResolver.ts` — Helper puro para resolver binários em `public/bin/` (reutilizando padrão `app.asar.unpacked` do `overlayUtils.ts`).
- `native/HqSensorDaemon/` — Projeto .NET 8 console que lê `LibreHardwareMonitorLib` + NVML/WMI a cada 500 ms e emite JSON em `stdout`.
- `native/HqStressRunner/` — Projeto .NET 8 console para CPU (`Auto`/`SSE`/`AVX`/`AVX2`, `Small`/`Medium`/`Large`, `Steady`/`Variable`, `Normal`/`Extreme`, `threads`) e Memória RAM (% livre + validação de padrões), emitindo JSON de progresso/erros sem parar.
- `native/HqGpuStress/` — Projeto C++ (DirectX 12 / DXGI) para `3D Padrão`, `3D Adaptativo` e `VRAM` com seleção de adaptador GPU e leitura/verificação de memória de vídeo.
- `native/HqDiskBench/` — Projeto .NET 8 console com `FileOptions.WriteThrough` / `NO_BUFFERING` multi-thread para `SEQ1M Q8T1`, `SEQ128K Q32T1`, `RND4K Q32T16`, `RND4K Q1T1`.
- `electron/sensorHistory.ts` — Lógica pura (testável em `node:test`) de buffer circular (3.600 pontos), cálculo de `min`/`avg`/`max`, reset, detecção de throttling e exportação CSV.
- `electron/sensorDaemon.ts` — Gerenciador do processo `HqSensorDaemon.exe`, parser de stream JSON, backoff de reinício, instalação/status do `PawnIO` e emissão de `mw:sensor-tick`.
- `electron/diskSmart.ts` — Wrapper + parser puro para `smartctl.exe --scan --json` e `smartctl.exe -a --json <dev>`.
- `electron/diskBench.ts` — Validação de espaço livre (`size + 2 GiB`), limpeza de `.hqbench.tmp` órfãos e execução de `HqDiskBench.exe`.
- `electron/stabilityRunner.ts` — Orquestrador de `HqStressRunner.exe` e `HqGpuStress.exe` (substitui `electron/stressTest.ts`), mantendo estado contínuo sem parada por throttling/erro.
- `electron/preload.ts` & `electron/main.ts` — Novos canais IPC (`mw:get-sensor-snapshot`, `mw:get-sensor-history`, `mw:reset-sensor-stats`, `mw:export-sensors-csv`, `mw:install-pawnio`, `mw:sensor-tick`, `mw:start-stability-test`, `mw:stop-stability-test`, `mw:stability-tick`, `mw:get-smart-drives`, `mw:run-disk-bench`).
- `src/components/TelemetrySummaryBar.tsx` — Barra superior HQ Tech (CPU, Memória, GPU) exibida apenas em `Monitoramento` e `Teste de Estabilidade`.
- `src/components/SensorChartCanvas.tsx` — Gráfico Canvas 2D otimizado para 500 ms com tooltip e marcadores verticais de throttling/erro.
- `src/components/MonitoringView.tsx` — Árvore de sensores expansível com filtros (`Temp`, `Tensão`, `Potência`, `Ventoinha`, `Clock`, `Carga`), checkboxes, `Atual | Mín | Méd | Máx`, reset/CSV e grid de gráficos.
- `src/components/StorageCrystalView.tsx` — Sub-módulo de Armazenamento com visão S.M.A.R.T. (estilo CrystalDiskInfo) + Benchmark (estilo CrystalDiskMark).
- `src/components/StabilityTestView.tsx` — Nova tela substituindo `StressTestView.tsx` com módulos CPU, Memória, 3D Padrão, 3D Adaptativo, VRAM, Energia e Armazenamento.
- `src/components/Sidebar.tsx` & `src/App.tsx` — Substituir aba `stress` por `monitoring` (`Monitoramento`) e `stability` (`Teste de Estabilidade`).

---

### Task 1: Contratos IPC e Resolvedor de Binários (`src/types/ipc.ts` & `electron/binResolver.ts`)

**Files:**
- Modify: `src/types/ipc.ts:325-365`
- Create: `electron/binResolver.ts`
- Test: `tests/binResolver.test.mjs`

**Interfaces:**
- Produces:
  - `resolveBinaryPath(binaryName: string, opts?: { baseDir?: string; resourcesPath?: string; exists?: (p: string) => boolean }): string | null`
  - Tipos em `src/types/ipc.ts`: `SensorCategory`, `SensorReading`, `SensorSnapshot`, `SensorStatEntry`, `ThrottlingEvent`, `PawnIoStatus`, `StabilityMode`, `StabilityTestConfig`, `StabilityTestProgress`, `SmartDriveInfo`, `SmartAttribute`, `DiskBenchProfile`, `DiskBenchRequest`, `DiskBenchResult`.

- [ ] **Step 1: Write the failing test**

Create `tests/binResolver.test.mjs`:
```js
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --experimental-strip-types --test tests/binResolver.test.mjs`
Expected: FAIL with module not found (`electron/binResolver.ts`).

- [ ] **Step 3: Implement `resolveBinaryPath` in `electron/binResolver.ts` and add IPC types in `src/types/ipc.ts`**

Implement `resolveBinaryPath` checking `resourcesPath/app.asar.unpacked/public/bin/<name>` first, then `path.resolve(baseDir, '..', 'public', 'bin', binaryName)`, skipping any path containing `app.asar${path.sep}`. Add all new monitoring, stability, S.M.A.R.T., and disk benchmark interfaces to `src/types/ipc.ts` preserving existing types until old `StressTestView` is removed in Task 9.

- [ ] **Step 4: Run test and typecheck to verify they pass**

Run: `node --experimental-strip-types --test tests/binResolver.test.mjs ; npm run typecheck`
Expected: PASS (2 tests) and `tsc --noEmit` exits 0.

- [ ] **Step 5: Commit**

```bash
git add electron/binResolver.ts tests/binResolver.test.mjs src/types/ipc.ts
git commit -m "feat: add binary resolver and OCCT monitoring/stability IPC types"
```

---

### Task 2: Histórico Circular, Estatísticas, Throttling e Exportação CSV (`electron/sensorHistory.ts`)

**Files:**
- Create: `electron/sensorHistory.ts`
- Test: `tests/sensorHistory.test.mjs`

**Interfaces:**
- Consumes: `SensorSnapshot`, `SensorStatEntry`, `ThrottlingEvent` from `src/types/ipc.ts`.
- Produces:
  - `class SensorHistoryStore` with:
    - `constructor(maxPoints = 3600)`
    - `ingest(snapshot: SensorSnapshot): { stats: Record<string, SensorStatEntry>; throttlingEvents: ThrottlingEvent[] }`
    - `getHistory(sensorId: string): Array<{ ts: number; value: number }>`
    - `getAllStats(): Record<string, SensorStatEntry>`
    - `getThrottlingEvents(): ThrottlingEvent[]`
    - `resetStats(): void`
    - `exportCsv(sensorIds?: string[]): string`
  - `parseDaemonLine(line: string): SensorSnapshot | null`

- [ ] **Step 1: Write the failing test**

Create `tests/sensorHistory.test.mjs` covering:
- Ring buffer cap at `maxPoints` (e.g., `maxPoints = 3`, ingest 4 points -> length stays 3, oldest evicted).
- `min`, `avg`, `max` calculation and `resetStats()` resetting `min/avg/max` to next ingested sample while preserving ring buffer or clearing cleanly.
- `parseDaemonLine` returning `null` on truncated/invalid JSON and valid `SensorSnapshot` on valid JSON.
- Throttling detection when CPU/GPU flag `throttled === true` or clock drops >= 20% under load >= 90% and temp >= 85°C.
- `exportCsv` formatting header `Timestamp;SensorId;Name;Unit;Value` and rows.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --experimental-strip-types --test tests/sensorHistory.test.mjs`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `SensorHistoryStore` and `parseDaemonLine` in `electron/sensorHistory.ts`**

Implement pure TypeScript store with O(1) running `sum/count/min/max` per sensor, 3600-point cap, throttling detector, and semicolon-delimited UTF-8 CSV exporter.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --experimental-strip-types --test tests/sensorHistory.test.mjs`
Expected: PASS (all 5 test cases).

- [ ] **Step 5: Commit**

```bash
git add electron/sensorHistory.ts tests/sensorHistory.test.mjs
git commit -m "feat: add 3600-point sensor history store, throttling detector, and CSV export"
```

---

### Task 3: Daemon Nativo de Sensores (`native/HqSensorDaemon` + `electron/sensorDaemon.ts`)

**Files:**
- Create: `native/HqSensorDaemon/HqSensorDaemon.csproj`
- Create: `native/HqSensorDaemon/Program.cs`
- Create: `electron/sensorDaemon.ts`
- Modify: `scripts/build-electron.mjs` (or add build helper script `scripts/build-native.mjs` to copy compiled binaries to `public/bin/`)

**Interfaces:**
- Consumes: `resolveBinaryPath` (`electron/binResolver.ts`), `SensorHistoryStore` & `parseDaemonLine` (`electron/sensorHistory.ts`).
- Produces:
  - `startSensorDaemon(mainWindow: BrowserWindow | null): void`
  - `stopSensorDaemon(): void`
  - `getSensorSnapshot(): SensorSnapshot | null`
  - `getSensorHistory(sensorId: string): Array<{ ts: number; value: number }>`
  - `getSensorStats(): Record<string, SensorStatEntry>`
  - `resetSensorStats(): void`
  - `exportSensorsCsv(sensorIds?: string[]): string`
  - `installPawnIoDriver(): Promise<{ success: boolean; message: string }>`

- [ ] **Step 1: Verify .NET 8 SDK availability and install if missing**

Run: `dotnet --version` (if missing, install via `winget install Microsoft.DotNet.SDK.8 --silent --accept-package-agreements --accept-source-agreements`).
Expected: `8.x.x` printed.

- [ ] **Step 2: Create `native/HqSensorDaemon/HqSensorDaemon.csproj` and `Program.cs`**

Reference `LibreHardwareMonitorLib` NuGet package. On startup, open `Computer` (`IsCpuEnabled = true`, `IsGpuEnabled = true`, `IsMemoryEnabled = true`, `IsMotherboardEnabled = true`, `IsControllerEnabled = true`, `IsStorageEnabled = true`). Detect PawnIO/ring-0 availability; if blocked by HVCI/Defender, fall back to WMI/PDH + `nvidia-smi`/NVML and emit `"pawnIoStatus":"blocked"` (or `"missing"`). Every 500 ms (`Stopwatch` compensated), emit one-line JSON matching `SensorSnapshot` to `Console.Out` with `Flush()`.

- [ ] **Step 3: Build `HqSensorDaemon.exe` to `public/bin/`**

Run: `dotnet publish native/HqSensorDaemon/HqSensorDaemon.csproj -c Release -r win-x64 --self-contained false -o public/bin`
Expected: `public/bin/HqSensorDaemon.exe` and `LibreHardwareMonitorLib.dll` created.

- [ ] **Step 4: Implement `electron/sensorDaemon.ts`**

Spawn `HqSensorDaemon.exe` via `resolveBinaryPath`, buffer `stdout` by newline, parse with `parseDaemonLine`, feed `SensorHistoryStore`, emit `mw:sensor-tick` to `mainWindow`, and restart with exponential backoff (1s -> 2s -> 5s) on unexpected exit. Implement `installPawnIoDriver()` invoking official PawnIO installer or bundled `PawnIO_setup.exe` silently with elevation.

- [ ] **Step 5: Smoke-test `HqSensorDaemon.exe` output**

Run a 2-second capture of `public/bin/HqSensorDaemon.exe` and verify valid JSON lines arrive at ~500 ms intervals with real hardware sensors.

- [ ] **Step 6: Commit**

```bash
git add native/HqSensorDaemon/ electron/sensorDaemon.ts
git commit -m "feat: add persistent 500ms LibreHardwareMonitor sensor daemon with PawnIO detection"
```

---

### Task 4: Runners Nativos de Estabilidade CPU/RAM (`native/HqStressRunner`) e GPU/VRAM (`native/HqGpuStress`)

**Files:**
- Create: `native/HqStressRunner/HqStressRunner.csproj`
- Create: `native/HqStressRunner/Program.cs`
- Create: `native/HqGpuStress/CMakeLists.txt` (or `build.ps1`)
- Create: `native/HqGpuStress/main.cpp`
- Create: `electron/stabilityRunner.ts`

**Interfaces:**
- Consumes: `resolveBinaryPath` (`electron/binResolver.ts`), `StabilityTestConfig` (`src/types/ipc.ts`).
- Produces:
  - `startStabilityTest(config: StabilityTestConfig, mainWindow: BrowserWindow | null): Promise<void>`
  - `stopStabilityTest(): Promise<void>`
  - `getStabilityStatus(): StabilityTestStatus`
  - `listGpuAdapters(): Promise<Array<{ index: number; name: string; vramMB: number }>>`

- [ ] **Step 1: Create and publish `native/HqStressRunner` (.NET 8)**

Implement CLI flags: `--mode cpu|ram`, `--dataset small|medium|large`, `--intensity normal|extreme`, `--load steady|variable`, `--isa auto|sse|avx|avx2`, `--threads <n>`, `--ram-percent <n>`.
- CPU mode uses `System.Runtime.Intrinsics.X86` (`Sse2`, `Avx`, `Avx2`/`Fma`) with deterministic checksum verification per pass; increments `errors` on mismatch **without stopping**.
- RAM mode allocates `(freeMB * ramPercent / 100)` in 256 MB blocks, writes/verifies alternating bit patterns, reports `writeGBs`, `readGBs`, `errors` every 500 ms to `stdout`.

- [ ] **Step 2: Create and compile `native/HqGpuStress` (C++ DirectX 12 / DXGI)**

Verify C++ compiler (`cl.exe` or `g++` via `winget` MinGW-w64 / LLVM if needed). Implement DX12 headless compute/render runner with CLI flags: `--list-adapters`, `--adapter <idx>`, `--mode 3d-standard|3d-adaptive|vram`.
- `3d-standard`: continuous heavy compute/pixel shader dispatch loop reporting FPS / frametime.
- `3d-adaptive`: steps workload 20% -> 40% -> 60% -> 80% -> 100% -> 20% every 3 seconds.
- `vram`: allocates dedicated GPU memory (`D3D12_HEAP_TYPE_DEFAULT`) up to 85% of adapter dedicated VRAM, runs write+readback verification shaders, logs errors **without stopping**.

- [ ] **Step 3: Implement `electron/stabilityRunner.ts`**

Orchestrate `HqStressRunner.exe` and `HqGpuStress.exe` (for `power` mode, spawn both simultaneously). Emit `mw:stability-tick` every 500 ms. Enforce continuous execution (never stop on error or throttling; only stop on `stopStabilityTest()` or optional `durationSec` timer expiry).

- [ ] **Step 4: Smoke-test both native runners**

Run `HqStressRunner.exe --mode cpu --isa avx2 --threads 2` for 2s and `HqGpuStress.exe --list-adapters` and verify JSON output.

- [ ] **Step 5: Commit**

```bash
git add native/HqStressRunner/ native/HqGpuStress/ electron/stabilityRunner.ts
git commit -m "feat: add native .NET 8 AVX2 CPU/RAM stress runner and DX12 GPU/VRAM runner"
```

---

### Task 5: Armazenamento S.M.A.R.T. estilo CrystalDiskInfo (`electron/diskSmart.ts`)

**Files:**
- Create: `electron/diskSmart.ts`
- Test: `tests/diskSmart.test.mjs`

**Interfaces:**
- Consumes: `resolveBinaryPath` (`electron/binResolver.ts`), `SmartDriveInfo`, `SmartAttribute` (`src/types/ipc.ts`).
- Produces:
  - `parseSmartCtlJson(rawJson: string, driveLetterMap?: Record<string, string>): SmartDriveInfo | null`
  - `scanSmartDrives(): Promise<SmartDriveInfo[]>`

- [ ] **Step 1: Write the failing test**

Create `tests/diskSmart.test.mjs` with sample `smartctl -a --json` payloads (one SATA SSD with `Reallocated_Sector_Ct`, `Power_On_Hours`, `Temperature_Celsius`, and one NVMe drive with `percentage_used`, `data_units_written`, `temperature`) asserting health classification (`Saudável` / `Atenção` / `Crítico`), firmware, serial, interface, rotation rate, and attribute table mapping.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --experimental-strip-types --test tests/diskSmart.test.mjs`
Expected: FAIL with module not found.

- [ ] **Step 3: Bundle `smartctl.exe` in `public/bin/` and implement `electron/diskSmart.ts`**

Place `smartctl.exe` (from smartmontools) in `public/bin/`. Implement `parseSmartCtlJson` and `scanSmartDrives()` (`smartctl.exe --scan --json` -> `smartctl.exe -a --json <device>` + PowerShell/WMI volume-to-physical-disk letter mapping).

- [ ] **Step 4: Run test to verify it passes**

Run: `node --experimental-strip-types --test tests/diskSmart.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add electron/diskSmart.ts tests/diskSmart.test.mjs
git commit -m "feat: add CrystalDiskInfo-style S.M.A.R.T. scanner and parser"
```

---

### Task 6: Benchmark de Disco estilo CrystalDiskMark (`native/HqDiskBench` + `electron/diskBench.ts`)

**Files:**
- Create: `native/HqDiskBench/HqDiskBench.csproj`
- Create: `native/HqDiskBench/Program.cs`
- Create: `electron/diskBench.ts`
- Test: `tests/diskBench.test.mjs`

**Interfaces:**
- Consumes: `resolveBinaryPath` (`electron/binResolver.ts`), `DiskBenchRequest`, `DiskBenchResult` (`src/types/ipc.ts`).
- Produces:
  - `validateDiskBenchSpace(freeBytes: number, sizeMB: number): { ok: boolean; requiredBytes: number; reason?: string }`
  - `cleanupOrphanBenchFiles(driveRoots: string[]): number`
  - `runDiskBench(req: DiskBenchRequest, mainWindow: BrowserWindow | null): Promise<DiskBenchResult>`

- [ ] **Step 1: Write the failing test**

Create `tests/diskBench.test.mjs` testing:
- `validateDiskBenchSpace` rejects when `freeBytes < sizeMB * 1024 * 1024 + 2 * 1024 ** 3` (2 GiB safety margin) and accepts when sufficient.
- `cleanupOrphanBenchFiles` removes `.hqbench.tmp` files and ignores unrelated files.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --experimental-strip-types --test tests/diskBench.test.mjs`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `native/HqDiskBench` (.NET 8) and `electron/diskBench.ts`**

`HqDiskBench.exe` accepts `--drive <X:> --size-mb <256|1024|4096> --passes <1|3|5> --profile <all|seq1m_q8t1|seq128k_q32t1|rnd4k_q32t16|rnd4k_q1t1>`, uses `FILE_FLAG_NO_BUFFERING` / `WriteThrough` + async overlapped I/O across `Q` depth and `T` threads on `<drive>\.hqbench.tmp`, emits JSON progress per profile (`readMBs`, `writeMBs`), and deletes `.hqbench.tmp` in `finally`. `diskBench.ts` enforces `validateDiskBenchSpace` and calls `cleanupOrphanBenchFiles` on app startup.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --experimental-strip-types --test tests/diskBench.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add native/HqDiskBench/ electron/diskBench.ts tests/diskBench.test.mjs
git commit -m "feat: add CrystalDiskMark-style multi-queue disk benchmark with safety guards"
```

---

### Task 7: Integração IPC no Processo Principal e Preload (`electron/main.ts` & `electron/preload.ts`)

**Files:**
- Modify: `electron/main.ts:1-40,970-1010`
- Modify: `electron/preload.ts:1-130`

**Interfaces:**
- Consumes: `sensorDaemon.ts`, `stabilityRunner.ts`, `diskSmart.ts`, `diskBench.ts`.
- Produces: Todos os métodos em `window.mwApi` listados em `src/types/ipc.ts`.

- [ ] **Step 1: Register lifecycle hooks in `electron/main.ts`**

Call `startSensorDaemon(mainWindow)` and `cleanupOrphanBenchFiles` in `app.whenReady()`, and `stopSensorDaemon()` + `stopStabilityTest()` in `before-quit`.

- [ ] **Step 2: Register all new `ipcMain.handle` routes and expose them in `electron/preload.ts`**

Add `mw:get-sensor-snapshot`, `mw:get-sensor-history`, `mw:reset-sensor-stats`, `mw:export-sensors-csv`, `mw:install-pawnio`, `mw:start-stability-test`, `mw:stop-stability-test`, `mw:get-stability-status`, `mw:list-gpu-adapters`, `mw:get-smart-drives`, `mw:run-disk-bench`, plus `onSensorTick` and `onStabilityTick` listeners.

- [ ] **Step 3: Verify TypeScript compilation**

Run: `npm run typecheck`
Expected: exits 0.

- [ ] **Step 4: Commit**

```bash
git add electron/main.ts electron/preload.ts
git commit -m "feat: wire monitoring, stability, S.M.A.R.T., and disk benchmark IPC channels"
```

---

### Task 8: Componentes Compartilhados de UI — Barra de Resumo e Gráfico 500 ms (`TelemetrySummaryBar.tsx` & `SensorChartCanvas.tsx`)

**Files:**
- Create: `src/components/TelemetrySummaryBar.tsx`
- Create: `src/components/SensorChartCanvas.tsx`

**Interfaces:**
- Consumes: `SensorSnapshot`, `ThrottlingEvent` (`src/types/ipc.ts`).
- Produces: `<TelemetrySummaryBar snapshot={...} historyMap={...} />` and `<SensorChartCanvas title={...} unit={...} points={...} throttlingEvents={...} />`.

- [ ] **Step 1: Build `TelemetrySummaryBar.tsx`**

HQ Tech dark slate/cyan top bar (sem header inferior) with 3 summary cards: **Processador** (Temp, VCore, Potência, Uso, Clock + mini sparkline), **Memória** (Uso %, MB/GB), **Placa de Vídeo** (Temp, Tensão, Potência, Uso, Clock, VRAM MB). Display `—` for any sensor not present on the system (never fake numbers).

- [ ] **Step 2: Build `SensorChartCanvas.tsx`**

High-DPI `<canvas>` chart rendering 500 ms live curves with auto-scaling Y axis, hover crosshair tooltip (exact value + timestamp), and vertical amber/red markers for `ThrottlingEvent` (`thermal`, `power`, `error`).

- [ ] **Step 3: Verify TypeScript compilation**

Run: `npm run typecheck`
Expected: exits 0.

- [ ] **Step 4: Commit**

```bash
git add src/components/TelemetrySummaryBar.tsx src/components/SensorChartCanvas.tsx
git commit -m "feat: add HQ Tech top telemetry summary bar and 500ms canvas chart component"
```

---

### Task 9: Tela de Monitoramento (`src/components/MonitoringView.tsx`)

**Files:**
- Create: `src/components/MonitoringView.tsx`

**Interfaces:**
- Consumes: `TelemetrySummaryBar`, `SensorChartCanvas`, `window.mwApi` sensor methods.
- Produces: `<MonitoringView snapshot={...} stats={...} throttlingEvents={...} onResetStats={...} />`.

- [ ] **Step 1: Implement `MonitoringView.tsx`**

Two-column layout below `TelemetrySummaryBar`:
- Banner discreto se `snapshot.pawnIoStatus === 'blocked' | 'missing'` com botão `Instalar / Reparar PawnIO`.
- **Painel Esquerdo:** Campo `Filtrar sensores...`, botões de categoria (`Todos`, `Temperatura`, `Tensão`, `Potência`, `Ventoinha`, `Clock`, `Carga`), botões `Resetar Mín/Méd/Máx` e `Exportar CSV`, e árvore expansível por dispositivo com checkboxes e colunas `Nome | Atual | Mín | Méd | Máx`.
- **Painel Direito:** Grid responsivo de `SensorChartCanvas` para todos os sensores marcados.

- [ ] **Step 2: Verify TypeScript compilation**

Run: `npm run typecheck`
Expected: exits 0.

- [ ] **Step 3: Commit**

```bash
git add src/components/MonitoringView.tsx
git commit -m "feat: add OCCT-style Monitoring view in Portuguese with HQ Tech design"
```

---

### Task 10: Tela de Teste de Estabilidade & Armazenamento CrystalDisk (`StorageCrystalView.tsx`, `StabilityTestView.tsx`, `Sidebar.tsx`, `App.tsx`)

**Files:**
- Create: `src/components/StorageCrystalView.tsx`
- Create: `src/components/StabilityTestView.tsx`
- Modify: `src/components/Sidebar.tsx:6-20`
- Modify: `src/App.tsx:1-30,100-220,750-920`
- Delete: `src/components/StressTestView.tsx` & `electron/stressTest.ts` (após migração)

**Interfaces:**
- Consumes: `TelemetrySummaryBar`, `SensorChartCanvas`, `window.mwApi` stability/SMART/diskBench methods.
- Produces: `<StabilityTestView />` and `<StorageCrystalView />` wired into `Sidebar.tsx` (`monitoring`: `Monitoramento`, `stability`: `Teste de Estabilidade`).

- [ ] **Step 1: Implement `StorageCrystalView.tsx`**

Two sub-tabs inside Armazenamento:
- **Saúde e S.M.A.R.T. (CrystalDiskInfo):** Seletor de discos no topo com badge (`Saudável` / `Atenção` / `Crítico`), % vida útil e Temperatura; painel de especificações (Firmware, Serial, Interface, Modo de Transferência, Letra, Padrão, Recursos, Total de Escritas, Rotação, Contagem/Horas Ligado); tabela S.M.A.R.T. (`ID | Atributo | Atual | Pior | Limite | Valores Brutos`).
- **Benchmark de Disco (CrystalDiskMark):** Controles (`Passagens: 1/3/5`, `Tamanho: 256 MiB / 1 GiB / 4 GiB`, `Unidade`, `MB/s`), aviso não bloqueante se unidade `C:`, botão `Todos` + botões `SEQ1M Q8T1`, `SEQ128K Q32T1`, `RND4K Q32T16`, `RND4K Q1T1` com barras comparativas de Leitura e Escrita.

- [ ] **Step 2: Implement `StabilityTestView.tsx`**

Módulos selecionáveis: `CPU`, `Memória (RAM)`, `3D Padrão`, `3D Adaptativo`, `VRAM`, `Energia (Combinado)`, `Armazenamento` (renderizando `StorageCrystalView`). Controles de duração (`Contínuo`, `15m`, `30m`, `1h`), `Iniciar / Parar`, contador de erros e eventos de *throttling* sem nunca parar automaticamente, e gráficos de curva ao vivo (CPU Temp/Clock/Power ou GPU Temp/Clock/VRAM) com marcadores de throttling.

- [ ] **Step 3: Wire `monitoring` and `stability` in `Sidebar.tsx` and `App.tsx`, remove `StressTestView.tsx` & `electron/stressTest.ts`**

Maintain persistent `sensorSnapshot`, `sensorStats`, `throttlingEvents`, and `stabilityStatus` state in `App.tsx` (subscribing once at session start to `onSensorTick` and `onStabilityTick` so navigating tabs never loses curves or active tests).

- [ ] **Step 4: Run full validation (`typecheck`, unit tests, Electron build)**

Run: `npm run typecheck ; npm test ; node --experimental-strip-types --test tests/binResolver.test.mjs tests/sensorHistory.test.mjs tests/diskSmart.test.mjs tests/diskBench.test.mjs ; npm run build`
Expected: `tsc --noEmit` exits 0, all unit tests PASS, and `npm run build` produces `dist/` and `dist-electron/` without errors.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat: replace StressTestView with OCCT Stability Test, Monitoring, and CrystalDisk views"
```
