import type { UpgradableApp } from '../src/types/ipc';

/**
 * Strips leading non-numeric prefixes (e.g., "ad 8.0.10" -> "8.0.10", "v1.2.3" -> "1.2.3")
 * and stray whitespace from Winget version strings.
 */
export function cleanWingetVersion(raw: string): string {
  const trimmed = raw.trim();
  const withoutPrefix = trimmed.replace(/^(?:ad|ver\.?|v)\s+/i, '').trim();
  if (/^v\d/i.test(withoutPrefix)) {
    return withoutPrefix.slice(1);
  }
  return withoutPrefix;
}

const KNOWN_SOURCES = new Set(['winget', 'msstore']);
const WINGET_ID_REGEX = /^(?=.*[A-Za-z])[A-Za-z0-9_+-]+(?:\.[A-Za-z0-9_+-]+)+$/;
const MSSTORE_ID_REGEX = /^[A-Z0-9]{12}$/;

function isPackageIdToken(token: string): boolean {
  return WINGET_ID_REGEX.test(token) || MSSTORE_ID_REGEX.test(token);
}

/**
 * Parses `winget upgrade` tabular stdout into structured UpgradableApp items.
 * Handles long/truncated names that collapse column whitespace (e.g. Microsoft Visual C++ Redistributable)
 * and strips invalid version prefixes (e.g. AnyDesk "ad 8.0.10").
 */
export function parseWingetUpgradeOutput(stdout: string): UpgradableApp[] {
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

    const tokens = line.split(/\s+/).filter(Boolean);
    if (tokens.length < 4) continue;

    // Identify source at the end of the line
    const lastToken = tokens[tokens.length - 1];
    const hasExplicitSource = KNOWN_SOURCES.has(lastToken.toLowerCase());
    const source = hasExplicitSource ? lastToken.toLowerCase() : 'winget';
    const endIdx = hasExplicitSource ? tokens.length - 1 : tokens.length;

    if (endIdx < 3) continue;

    const availableVersionRaw = tokens[endIdx - 1];
    if (KNOWN_SOURCES.has(availableVersionRaw.toLowerCase())) continue;

    // Find the Package ID token scanning backwards before availableVersion
    let idIdx = -1;
    for (let t = endIdx - 2; t >= 1; t--) {
      if (isPackageIdToken(tokens[t])) {
        idIdx = t;
        break;
      }
    }

    if (idIdx === -1) continue;

    const id = tokens[idIdx];
    const rawName = tokens.slice(0, idIdx).join(' ').replace(/…+$/, '').trim();
    const name = rawName && rawName !== id ? rawName : id;

    const currentVersionRaw = tokens.slice(idIdx + 1, endIdx - 1).join(' ').trim();
    const currentVersion = cleanWingetVersion(currentVersionRaw);
    const availableVersion = cleanWingetVersion(availableVersionRaw);

    if (
      !currentVersion ||
      !availableVersion ||
      currentVersion === 'Unknown' ||
      availableVersion === 'Unknown' ||
      currentVersion === availableVersion ||
      source === 'msstore'
    ) {
      continue;
    }

    apps.push({
      name,
      id,
      currentVersion,
      availableVersion,
      source
    });
  }

  return apps;
}
