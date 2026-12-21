import { BrowserWindow, shell } from 'electron';
import { spawn } from 'child_process';
import { resolveHighResIconsBatch } from './icons';
import { runPowerShell, sendProgress } from './ps';
import { UpgradableApp } from '../src/types/ipc';
import { parseWingetUpgradeOutput } from './wingetParser';

const iconCache = new Map<string, string>();

function normalizeAppKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(x64|x86|arm64|64-bit|32-bit|user|pt-br|en-us)\b/g, ' ')
    .replace(/\bv?\d+(?:\.\d+)+\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

async function resolveAppIcons(apps: UpgradableApp[]): Promise<UpgradableApp[]> {
  if (apps.length === 0) return apps;
  const missing = apps.filter((a) => !iconCache.has(a.id));
  if (missing.length > 0) {
    try {
      const psScript = `
        $ErrorActionPreference = 'SilentlyContinue'
        $items = New-Object System.Collections.Generic.List[object]

        $regPaths = @(
          'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
          'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
          'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
        )
        foreach ($rp in $regPaths) {
          Get-ItemProperty -Path $rp | ForEach-Object {
            if ($_.DisplayName) {
              $items.Add(@{
                name = [string]$_.DisplayName
                icon = [string]$_.DisplayIcon
                loc = [string]$_.InstallLocation
                uninst = [string]$_.UninstallString
                storeIcon = ''
              })
            }
          }
        }

        $appPaths = @(
          'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\*',
          'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\*'
        )
        foreach ($ap in $appPaths) {
          Get-ItemProperty -Path $ap | ForEach-Object {
            $exe = [string]$_.'(default)'
            if ($exe) {
              $items.Add(@{
                name = [string]([System.IO.Path]::GetFileNameWithoutExtension($_.PSChildName))
                icon = $exe
                loc = ''
                uninst = ''
                storeIcon = ''
              })
            }
          }
        }

        $wsh = New-Object -ComObject WScript.Shell
        $startDirs = @(
          "$env:ProgramData\\Microsoft\\Windows\\Start Menu\\Programs",
          "$env:APPDATA\\Microsoft\\Windows\\Start Menu\\Programs"
        )
        foreach ($dir in $startDirs) {
          if (Test-Path $dir) {
            Get-ChildItem -Path $dir -Filter '*.lnk' -Recurse | ForEach-Object {
              $sc = $wsh.CreateShortcut($_.FullName)
              $target = [string]$sc.TargetPath
              $scIcon = [string]$sc.IconLocation
              if ($target -or $scIcon) {
                $items.Add(@{
                  name = [string]$_.BaseName
                  icon = if ($scIcon -and $scIcon -notmatch '^,') { $scIcon } else { $target }
                  loc = ''
                  uninst = $target
                  storeIcon = ''
                })
              }
            }
          }
        }

        Get-AppxPackage | Where-Object { (-not $_.IsFramework) -and ($_.SignatureKind -ne 'System') } | ForEach-Object {
          $loc = [string]$_.InstallLocation
          if ([string]::IsNullOrWhiteSpace($loc)) { return }
          $manifestPath = Join-Path $loc 'AppxManifest.xml'
          if (-not (Test-Path -LiteralPath $manifestPath)) { return }
          try {
            [xml]$xml = Get-Content -LiteralPath $manifestPath -ErrorAction Stop
            $ve = $xml.Package.Applications.Application.VisualElements | Select-Object -First 1
            $candRels = @()
            if ($ve -and $ve.Square44x44Logo) { $candRels += [string]$ve.Square44x44Logo }
            if ($xml.Package.Properties.Logo) { $candRels += [string]$xml.Package.Properties.Logo }
            $storeIcon = ''
            foreach ($logoRel in $candRels) {
              if ([string]::IsNullOrWhiteSpace($logoRel)) { continue }
              $exactLogo = Join-Path $loc $logoRel
              $logoDir = Split-Path -Path $exactLogo -Parent
              $logoBase = [System.IO.Path]::GetFileNameWithoutExtension($exactLogo)
              $logoExt = [System.IO.Path]::GetExtension($exactLogo)
              if ((Test-Path -LiteralPath $logoDir) -and (-not [string]::IsNullOrWhiteSpace($logoBase))) {
                $files = Get-ChildItem -LiteralPath $logoDir -Filter "$logoBase*$logoExt" -File
                $best = $files | Where-Object { $_.Name -like '*altform-unplated*' -and $_.Name -like '*targetsize-64*' } | Select-Object -First 1
                if (-not $best) { $best = $files | Where-Object { $_.Name -like '*altform-unplated*' -and $_.Name -like '*targetsize-48*' } | Select-Object -First 1 }
                if (-not $best) { $best = $files | Where-Object { $_.Name -like '*altform-unplated*' } | Select-Object -First 1 }
                if (-not $best) { $best = $files | Where-Object { $_.Name -like '*targetsize-64*' -or $_.Name -like '*targetsize-48*' } | Select-Object -First 1 }
                if (-not $best) { $best = $files | Select-Object -First 1 }
                if ($best) { $storeIcon = $best.FullName; break }
              }
              if (Test-Path -LiteralPath $exactLogo) { $storeIcon = $exactLogo; break }
            }
            if ($storeIcon) {
              $cleanName = (($_.Name -replace '^[^.]+\\.', '') -replace '\\.', ' ').Trim()
              $items.Add(@{
                name = $cleanName
                icon = ''
                loc = $loc
                uninst = ''
                storeIcon = $storeIcon
              })
            }
          } catch {}
        }

        $items | ConvertTo-Json -Depth 3 -Compress
      `;
      const raw = await runPowerShell(psScript, 20000);
      const parsed = raw ? JSON.parse(raw) : [];
      const regItems: { name: string; icon: string; loc: string; uninst: string; storeIcon?: string }[] = Array.isArray(parsed)
        ? parsed
        : [parsed];

      const candidates = regItems
        .map((r) => ({
          norm: normalizeAppKey(r.name || ''),
          icon: r.icon || '',
          loc: r.loc || '',
          uninst: r.uninst || '',
          storeIcon: r.storeIcon || ''
        }))
        .filter((c) => c.norm.length >= 2 && (c.icon || c.loc || c.uninst || c.storeIcon));

      const batchRequests: {
        key: string;
        displayIcon?: string;
        installLocation?: string;
        uninstallString?: string;
        storeIconPath?: string;
      }[] = [];

      for (const item of missing) {
        const normName = normalizeAppKey(item.name);
        const idTail = normalizeAppKey(item.id.split('.').slice(1).join(' '));

        const exactMatch =
          candidates.find((c) => c.norm === normName) ||
          candidates.find((c) => idTail && c.norm === idTail);
        const partialMatch =
          exactMatch ||
          candidates.find(
            (c) =>
              (normName.length >= 4 && (c.norm.includes(normName) || normName.includes(c.norm))) ||
              (idTail.length >= 4 && (c.norm.includes(idTail) || idTail.includes(c.norm)))
          );

        if (partialMatch) {
          batchRequests.push({
            key: item.id,
            displayIcon: partialMatch.icon,
            installLocation: partialMatch.loc,
            uninstallString: partialMatch.uninst,
            storeIconPath: partialMatch.storeIcon
          });
        }
      }

      const resolvedMap = await resolveHighResIconsBatch(batchRequests);
      for (const [id, dataUrl] of resolvedMap.entries()) {
        iconCache.set(id, dataUrl);
      }
    } catch (err) {
      console.warn('[Winget] Icon resolution failed:', err);
    }
  }

  return apps.map((a) => {
    const cached = iconCache.get(a.id);
    return cached ? { ...a, iconDataUrl: cached } : a;
  });
}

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
    const parsed = parseWingetUpgradeOutput(stdout);
    return await resolveAppIcons(parsed);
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
      title: 'Atualizando todos os aplicativos Desktop via Winget...',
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
      title: 'Abrindo Microsoft Store na aba de Downloads...',
      run: async (stepIndex, totalSteps) => {
        await shell.openExternal('ms-windows-store://downloadsandupdates').catch(() => undefined);
        sendProgress(win, {
          jobId,
          stepIndex,
          totalSteps,
          currentTitle: 'Microsoft Store aberta em Downloads',
          logLine: '  ✔ Microsoft Store aberta na aba de Downloads e atualizações.',
          status: 'running'
        });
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
