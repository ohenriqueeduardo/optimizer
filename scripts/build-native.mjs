import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const binDir = path.join(rootDir, 'public', 'bin');

function resolveDotnetPath() {
  if (process.env.DOTNET_ROOT) {
    const candidate = path.join(process.env.DOTNET_ROOT, 'dotnet.exe');
    if (fs.existsSync(candidate)) return candidate;
  }

  const programFilesCandidate = path.join(
    process.env.ProgramFiles || 'C:\\Program Files',
    'dotnet',
    'dotnet.exe'
  );
  if (fs.existsSync(programFilesCandidate)) return programFilesCandidate;

  if (process.env.LOCALAPPDATA) {
    const localCandidate = path.join(
      process.env.LOCALAPPDATA,
      'Microsoft',
      'dotnet',
      'dotnet.exe'
    );
    if (fs.existsSync(localCandidate)) return localCandidate;
  }

  return 'dotnet';
}

function runCommand(command, args, label) {
  console.log(`[HQ Tech Native Build] ${label}...`);
  const res = spawnSync(command, args, {
    cwd: rootDir,
    stdio: 'inherit',
    windowsHide: true,
  });
  if (res.error) {
    throw res.error;
  }
  if (res.status !== 0) {
    throw new Error(`${label} falhou com código ${res.status}`);
  }
}

export function ensureNativeBinaries({ force = false } = {}) {
  fs.mkdirSync(binDir, { recursive: true });

  const dotnetTargets = [
    {
      exe: 'HqSensorDaemon.exe',
      csproj: path.join(rootDir, 'native', 'HqSensorDaemon', 'HqSensorDaemon.csproj'),
    },
    {
      exe: 'HqStressRunner.exe',
      csproj: path.join(rootDir, 'native', 'HqStressRunner', 'HqStressRunner.csproj'),
    },
    {
      exe: 'HqDiskBench.exe',
      csproj: path.join(rootDir, 'native', 'HqDiskBench', 'HqDiskBench.csproj'),
    },
  ];

  const dotnetBin = resolveDotnetPath();

  for (const target of dotnetTargets) {
    const exePath = path.join(binDir, target.exe);
    if (force || !fs.existsSync(exePath)) {
      runCommand(
        dotnetBin,
        ['publish', target.csproj, '-c', 'Release', '-o', binDir],
        `Publicando ${target.exe}`
      );
      if (!fs.existsSync(exePath)) {
        throw new Error(`Binário esperado não encontrado após publish: ${exePath}`);
      }
    }
  }

  const gpuExePath = path.join(binDir, 'HqGpuStress.exe');
  if (force || !fs.existsSync(gpuExePath)) {
    const buildScript = path.join(rootDir, 'native', 'HqGpuStress', 'build.ps1');
    runCommand(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', buildScript],
      'Compilando HqGpuStress.exe'
    );
    if (!fs.existsSync(gpuExePath)) {
      throw new Error(`Binário esperado não encontrado após build: ${gpuExePath}`);
    }
  }
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMainModule) {
  const force = process.argv.includes('--force');
  try {
    ensureNativeBinaries({ force });
    console.log('[HQ Tech Native Build] Todos os binários nativos estão prontos em public/bin.');
  } catch (err) {
    console.error('[HQ Tech Native Build] Erro:', err);
    process.exit(1);
  }
}
