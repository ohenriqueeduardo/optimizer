import { app as electronApp } from 'electron';
import fs from 'fs';
import path from 'path';
import { runPowerShell } from './ps';

export interface ParsedIconSource {
  filePath: string;
  iconIndex: number;
}

export const GENERIC_SYSTEM_EXECUTABLES = new Set([
  'msiexec.exe',
  'rundll32.exe',
  'cmd.exe',
  'powershell.exe',
  'pwsh.exe',
  'regsvr32.exe'
]);

/**
 * Parses a Windows registry DisplayIcon value (e.g. `"C:\App\app.exe",-101` or `C:\App\icon.ico,0`)
 * into a clean file path and icon resource index.
 */
export function parseDisplayIcon(raw: string): ParsedIconSource | null {
  if (!raw) return null;
  let trimmed = raw.trim();
  let iconIndex = 0;

  // Check trailing ",<index>" outside quotes
  const indexMatch = trimmed.match(/,\s*(-?\d+)\s*$/);
  if (indexMatch) {
    iconIndex = Number.parseInt(indexMatch[1], 10) || 0;
    trimmed = trimmed.slice(0, indexMatch.index).trim();
  }

  if (trimmed.startsWith('"')) {
    const endQuote = trimmed.indexOf('"', 1);
    if (endQuote > 1) {
      trimmed = trimmed.slice(1, endQuote);
    }
  }

  let filePath = trimmed.replace(/^"+|"+$/g, '').trim();
  if (!filePath) return null;

  filePath = filePath.replace(/%([^%]+)%/g, (_, key: string) => process.env[key] || `%${key}%`);
  return { filePath, iconIndex };
}

export function extractExeFromCommand(cmd: string): string {
  if (!cmd) return '';
  const trimmed = cmd.trim();
  if (trimmed.startsWith('"')) {
    const endQuote = trimmed.indexOf('"', 1);
    if (endQuote > 1) return trimmed.slice(1, endQuote);
  }
  const match = trimmed.match(/^([^\s"]+\.exe)\b/i);
  return match ? match[1] : '';
}

export function findPrimaryExeInFolder(folder: string): string {
  if (!folder) return '';
  try {
    if (!fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) return '';
    const entries = fs.readdirSync(folder, { withFileTypes: true });
    const exes = entries
      .filter((e) => e.isFile() && e.name.toLowerCase().endsWith('.exe'))
      .map((e) => e.name);
    if (exes.length === 0) return '';
    const nonUninst = exes.find((name) => !/^(unins|uninstall|setup|update)/i.test(name));
    return path.join(folder, nonUninst || exes[0]);
  } catch {
    return '';
  }
}

export function readImageFileAsDataUrl(filePath: string): string | undefined {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size === 0 || stat.size > 512 * 1024) return undefined;
    const ext = path.extname(filePath).toLowerCase();
    const mime =
      ext === '.png'
        ? 'image/png'
        : ext === '.ico'
          ? 'image/x-icon'
          : ext === '.jpg' || ext === '.jpeg'
            ? 'image/jpeg'
            : ext === '.svg'
              ? 'image/svg+xml'
              : '';
    if (!mime) return undefined;
    const buf = fs.readFileSync(filePath);
    return `data:${mime};base64,${buf.toString('base64')}`;
  } catch {
    return undefined;
  }
}

/**
 * Resolves the best transparent ("sem fundo") high-res icon for a list of Control Panel / Store apps.
 * - Store image files (.png/.jpg/.svg) are read directly.
 * - Win32 executables, DLLs, and .ico files are extracted at 64x64 ARGB via PrivateExtractIcons
 *   (respecting DisplayIcon's `,iconIndex`) with Electron's `getFileIcon` as fallback.
 */
export async function resolveHighResIconsBatch(
  entries: {
    key: string;
    displayIcon?: string;
    installLocation?: string;
    uninstallString?: string;
    storeIconPath?: string;
  }[]
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const win32Targets: { key: string; filePath: string; iconIndex: number }[] = [];

  for (const entry of entries) {
    // 1. Microsoft Store unplated PNG/image
    if (entry.storeIconPath) {
      const storeUrl = readImageFileAsDataUrl(entry.storeIconPath);
      if (storeUrl) {
        result.set(entry.key, storeUrl);
        continue;
      }
    }

    // 2. Win32 Control Panel DisplayIcon (with exact iconIndex)
    const parsedDisplay = entry.displayIcon ? parseDisplayIcon(entry.displayIcon) : null;
    if (parsedDisplay && fs.existsSync(parsedDisplay.filePath)) {
      const ext = path.extname(parsedDisplay.filePath).toLowerCase();
      if (ext === '.png' || ext === '.jpg' || ext === '.jpeg' || ext === '.svg') {
        const imgUrl = readImageFileAsDataUrl(parsedDisplay.filePath);
        if (imgUrl) {
          result.set(entry.key, imgUrl);
          continue;
        }
      }
      win32Targets.push({
        key: entry.key,
        filePath: parsedDisplay.filePath,
        iconIndex: parsedDisplay.iconIndex
      });
      continue;
    }

    // 3. Fallback: primary .exe in InstallLocation
    if (entry.installLocation) {
      const folderExe = findPrimaryExeInFolder(entry.installLocation);
      if (folderExe && fs.existsSync(folderExe)) {
        win32Targets.push({ key: entry.key, filePath: folderExe, iconIndex: 0 });
        continue;
      }
    }

    // 4. Fallback: UninstallString .exe (excluding msiexec/cmd/etc.)
    const uninstExe = entry.uninstallString ? extractExeFromCommand(entry.uninstallString) : '';
    if (
      uninstExe &&
      !GENERIC_SYSTEM_EXECUTABLES.has(path.basename(uninstExe).toLowerCase()) &&
      fs.existsSync(uninstExe)
    ) {
      win32Targets.push({ key: entry.key, filePath: uninstExe, iconIndex: 0 });
    }
  }

  if (win32Targets.length === 0) return result;

  // Deduplicate by (filePath.toLowerCase(), iconIndex) so each unique icon is extracted once
  const uniqueMap = new Map<string, { filePath: string; iconIndex: number; keys: string[] }>();
  for (const t of win32Targets) {
    const sig = `${t.filePath.toLowerCase()}|${t.iconIndex}`;
    const existing = uniqueMap.get(sig);
    if (existing) {
      existing.keys.push(t.key);
    } else {
      uniqueMap.set(sig, { filePath: t.filePath, iconIndex: t.iconIndex, keys: [t.key] });
    }
  }

  const uniqueItems = Array.from(uniqueMap.values());
  const payloadB64 = Buffer.from(
    JSON.stringify(uniqueItems.map((u, idx) => ({ idx, path: u.filePath, index: u.iconIndex }))),
    'utf8'
  ).toString('base64');

  const psScript = `
    $ErrorActionPreference = 'SilentlyContinue'
    $ProgressPreference = 'SilentlyContinue'
    Add-Type -AssemblyName System.Drawing
    $sig = @'
[DllImport("user32.dll", CharSet = CharSet.Unicode)]
public static extern uint PrivateExtractIcons(string lpszFile, int nIconIndex, int cxIcon, int cyIcon, IntPtr[] phicon, uint[] piconid, uint nIcons, uint flags);
[DllImport("user32.dll")]
public static extern bool DestroyIcon(IntPtr hIcon);
'@
    if (-not ('HQ.Win32Icon' -as [type])) {
      Add-Type -MemberDefinition $sig -Name Win32Icon -Namespace HQ | Out-Null
    }
    $raw = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${payloadB64}'))
    $items = $raw | ConvertFrom-Json
    $out = New-Object System.Collections.Generic.List[object]

    foreach ($it in $items) {
      if (-not (Test-Path -LiteralPath $it.path)) { continue }
      $h = New-Object IntPtr[] 1
      $id = New-Object uint32[] 1
      $n = [HQ.Win32Icon]::PrivateExtractIcons($it.path, [int]$it.index, 64, 64, $h, $id, 1, 0)
      if ($n -gt 0 -and $h[0] -ne [IntPtr]::Zero) {
        try {
          $ico = [System.Drawing.Icon]::FromHandle($h[0])
          $bmp = $ico.ToBitmap()
          $ms = New-Object System.IO.MemoryStream
          $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
          $b64 = [System.Convert]::ToBase64String($ms.ToArray())
          $out.Add(@{ idx = $it.idx; dataUrl = "data:image/png;base64,$b64" })
          $ms.Dispose()
          $bmp.Dispose()
          $ico.Dispose()
        } catch {}
        [HQ.Win32Icon]::DestroyIcon($h[0]) | Out-Null
      }
    }

    $out | ConvertTo-Json -Compress
  `;

  try {
    const rawOut = await runPowerShell(psScript, 25000);
    if (rawOut && rawOut !== 'null') {
      const parsed = JSON.parse(rawOut);
      const list = Array.isArray(parsed) ? parsed : [parsed];
      for (const row of list) {
        const item = uniqueItems[Number(row.idx)];
        if (item && row.dataUrl) {
          for (const k of item.keys) {
            result.set(k, String(row.dataUrl));
          }
        }
      }
    }
  } catch (err) {
    console.warn('[Icons] Batch PrivateExtractIcons failed:', err);
  }

  // Fallback to Electron getFileIcon for any remaining unresolved targets
  const unresolved = uniqueItems.filter((u) => u.keys.some((k) => !result.has(k)));
  if (unresolved.length > 0 && electronApp.isReady()) {
    const BATCH = 15;
    for (let i = 0; i < unresolved.length; i += BATCH) {
      const slice = unresolved.slice(i, i + BATCH);
      await Promise.all(
        slice.map(async (u) => {
          try {
            const ext = path.extname(u.filePath).toLowerCase();
            if (ext === '.ico') {
              const icoUrl = readImageFileAsDataUrl(u.filePath);
              if (icoUrl) {
                for (const k of u.keys) result.set(k, icoUrl);
                return;
              }
            }
            const img = await electronApp.getFileIcon(u.filePath, { size: 'large' });
            if (img && !img.isEmpty()) {
              const dataUrl = img.toDataURL();
              for (const k of u.keys) result.set(k, dataUrl);
            }
          } catch {
            // Ignore
          }
        })
      );
    }
  }

  return result;
}
