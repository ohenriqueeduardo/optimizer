import { BrowserWindow, shell } from 'electron';
import { spawn } from 'child_process';
import { runPowerShell, sendProgress } from './ps';
import { UpgradableApp } from '../src/types/ipc';

function runWingetCommand(
  args: string[],
  timeoutMs: number,
  onOutput?: (line: string) => void
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const proc = spawn('winget.exe', args, { windowsHide: true });
    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        proc.kill('SIGKILL');
      } catch {
        // Ignore kill error
      }
      resolve({ code: -1, stdout, stderr: `${stderr}\nTimeout after ${Math.round(timeoutMs / 1000)}s`.trim() });
    }, timeoutMs);

    const emitLines = (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      stdout += text;
      if (!onOutput) return;
      for (const rawLine of text.split(/[\r\n]+/)) {
        const clean = rawLine.trim();
        if (clean.length > 2 && !/^[-\\|/]+$/.test(clean)) {
          onOutput(clean);
        }
      }
    };

    proc.stdout.on('data', emitLines);
    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    proc.on('error', (err: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: err.message });
    });

    proc.on('close', (code: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

export async function scanUpgradableApps(): Promise<UpgradableApp[]> {
  try {
    const { stdout } = await runWingetCommand(
      ['upgrade', '--accept-source-agreements'],
      45000
    );

    const lines = stdout
      .split(/\r?\n/)
      .map((l) => l.replace(/^.*?\r/, '').trim())
      .filter((l) => l.length > 5);

    const separatorIdx = lines.findIndex((l) => /^-{10,}/.test(l));
    if (separatorIdx === -1) return [];

    const apps: UpgradableApp[] = [];
    for (let i = separatorIdx + 1; i < lines.length; i++) {
      const line = lines[i];
      if (
        line.includes('atualizações disponíveis') ||
        line.includes('upgrades available') ||
        line.includes('não podem ser determinados') ||
        line.includes('cannot be determined') ||
        line.includes('--include-unknown') ||
        line.startsWith('-')
      ) {
        continue;
      }

      const parts = line.split(/\s{2,}/);
      if (parts.length >= 4) {
        const currentVersion = parts[2];
        const availableVersion = parts[3];
        const source = parts[4] || 'winget';
        if (
          currentVersion !== 'Unknown' &&
          availableVersion !== 'Unknown' &&
          currentVersion !== availableVersion &&
          source !== 'msstore'
        ) {
          apps.push({
            name: parts[0],
            id: parts[1],
            currentVersion,
            availableVersion,
            source
          });
        }
        continue;
      }

      const tokens = line.split(/\s+/);
      if (tokens.length >= 4) {
        const source = tokens[tokens.length - 1];
        const availableVersion = tokens[tokens.length - 2];
        const currentVersion = tokens[tokens.length - 3];
        const id = tokens[tokens.length - 4];
        const name = tokens.slice(0, tokens.length - 4).join(' ') || id;
        if (
          id.includes('.') &&
          source === 'winget' &&
          currentVersion !== 'Unknown' &&
          availableVersion !== 'Unknown' &&
          currentVersion !== availableVersion
        ) {
          apps.push({ name, id, currentVersion, availableVersion, source });
        }
      }
    }
    return apps;
  } catch (err) {
    console.error('[Winget] scanUpgradableApps error:', err);
    return [];
  }
}

export async function upgradeApps(
  win: BrowserWindow | null,
  jobId: string,
  options: { winget: boolean; msStore: boolean; selectedIds?: string[] }
): Promise<{ success: boolean }> {
  interface UpgradeStep {
    title: string;
    run: (stepIndex: number, totalSteps: number) => Promise<void>;
  }

  const steps: UpgradeStep[] = [];

  if (options.selectedIds && options.selectedIds.length > 0) {
    for (const appId of options.selectedIds) {
      steps.push({
        title: `Atualizando ${appId} via Winget...`,
        run: async (stepIndex, totalSteps) => {
          await runWingetCommand(
            [
              'upgrade',
              '--id',
              appId,
              '-e',
              '--accept-package-agreements',
              '--accept-source-agreements',
              '--silent'
            ],
            180000,
            (line) =>
              sendProgress(win, {
                jobId,
                stepIndex,
                totalSteps,
                currentTitle: `Atualizando ${appId}`,
                logLine: `  ${line}`,
                status: 'running'
              })
          );
        }
      });
    }
  } else if (options.winget) {
    steps.push({
      title: 'Atualizando todos os aplicativos Desktop & Store via Winget...',
      run: async (stepIndex, totalSteps) => {
        await runWingetCommand(
          [
            'upgrade',
            '--all',
            '--accept-package-agreements',
            '--accept-source-agreements',
            '--silent'
          ],
          300000,
          (line) =>
            sendProgress(win, {
              jobId,
              stepIndex,
              totalSteps,
              currentTitle: 'Winget Upgrade --all',
              logLine: `  ${line}`,
              status: 'running'
            })
        );
      }
    });
  }

  if (options.msStore) {
    steps.push({
      title: 'Abrindo Microsoft Store (Downloads) e verificando atualizações...',
      run: async (stepIndex, totalSteps) => {
        const storeScript = `
          $ErrorActionPreference = 'SilentlyContinue'
          Start-Process "ms-windows-store://downloadsandupdates"
          Get-CimInstance -Namespace "Root\\cimv2\\mdm\\dmmap" -ClassName "MDM_EnterpriseModernAppManagement_AppManagement01" |
            Invoke-CimMethod -MethodName UpdateScanMethod | Out-Null
          Start-Sleep -Seconds 6

          $proc = Get-Process -Name "WinStore.App"
          if (-not $proc) {
            Write-Output "REOPENED"
            Start-Process "ms-windows-store://downloadsandupdates"
            Get-CimInstance -Namespace "Root\\cimv2\\mdm\\dmmap" -ClassName "MDM_EnterpriseModernAppManagement_AppManagement01" |
              Invoke-CimMethod -MethodName UpdateScanMethod | Out-Null
            Start-Sleep -Seconds 4
          } else {
            Write-Output "ACTIVE"
          }
        `;
        const out = await runPowerShell(storeScript, 30000).catch(() => '');
        if (out.includes('REOPENED')) {
          sendProgress(win, {
            jobId,
            stepIndex,
            totalSteps,
            currentTitle: 'Microsoft Store reaberta para verificação final',
            logLine: '  ↻ Microsoft Store fechou sozinha; reaberta em Downloads para confirmar atualizações.',
            status: 'running'
          });
        } else {
          sendProgress(win, {
            jobId,
            stepIndex,
            totalSteps,
            currentTitle: 'Verificação da Microsoft Store concluída',
            logLine: '  ✔ Microsoft Store aberta em Downloads e atualização automática disparada.',
            status: 'running'
          });
        }
      }
    });
  }

  for (let i = 0; i < steps.length; i++) {
    const stepIndex = i + 1;
    const s = steps[i];
    sendProgress(win, {
      jobId,
      stepIndex,
      totalSteps: steps.length,
      currentTitle: s.title,
      logLine: `[${stepIndex}/${steps.length}] ${s.title}`,
      status: 'running'
    });
    await s.run(stepIndex, steps.length);
  }

  sendProgress(win, {
    jobId,
    stepIndex: steps.length,
    totalSteps: steps.length,
    currentTitle: 'Atualização de aplicativos concluída!',
    logLine: '✔ Todos os gerenciadores selecionados finalizaram a atualização.',
    status: 'completed'
  });

  return { success: true };
}

export async function installApps(
  win: BrowserWindow | null,
  jobId: string,
  apps: { id: string; name: string; wingetId: string; fallbackUrl: string; silent: boolean }[]
): Promise<{ success: boolean }> {
  const total = apps.length;

  for (let i = 0; i < total; i++) {
    const item = apps[i];
    const stepIndex = i + 1;

    sendProgress(win, {
      jobId,
      stepIndex,
      totalSteps: total,
      currentTitle: `Instalando ${item.name}...`,
      logLine: `[${stepIndex}/${total}] Instalando ${item.name} (${item.wingetId || 'Site Oficial'})...`,
      status: 'running'
    });

    if (!item.wingetId) {
      sendProgress(win, {
        jobId,
        stepIndex,
        totalSteps: total,
        currentTitle: `Abrindo site oficial para ${item.name}`,
        logLine: `  ℹ ${item.name} não possui pacote no Winget. Abrindo página oficial atualizada: ${item.fallbackUrl}`,
        status: 'running'
      });
      await shell.openExternal(item.fallbackUrl).catch(() => undefined);
      continue;
    }

    const args = ['install', '--id', item.wingetId, '-e', '--accept-source-agreements', '--accept-package-agreements'];
    if (item.silent) args.push('--silent');

    const { code } = await runWingetCommand(args, 240000);
    if (code === 0) {
      sendProgress(win, {
        jobId,
        stepIndex,
        totalSteps: total,
        currentTitle: `${item.name} instalado`,
        logLine: `  ✔ ${item.name} instalado com sucesso via winget.`,
        status: 'running'
      });
    } else {
      sendProgress(win, {
        jobId,
        stepIndex,
        totalSteps: total,
        currentTitle: `Fallback para ${item.name}`,
        logLine: `  ⚠ Winget retornou código ${code} para ${item.name}. Abrindo link oficial: ${item.fallbackUrl}`,
        status: 'running'
      });
      await shell.openExternal(item.fallbackUrl).catch(() => undefined);
    }
  }

  sendProgress(win, {
    jobId,
    stepIndex: total,
    totalSteps: total,
    currentTitle: 'Instalação de programas concluída!',
    logLine: `✔ Processo de instalação finalizado para ${total} programa(s).`,
    status: 'completed'
  });

  return { success: true };
}
