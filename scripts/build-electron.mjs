import * as esbuild from 'esbuild';
import { build as viteBuild } from 'vite';
import { spawnSync } from 'child_process';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { ensureNativeBinaries } from './build-native.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

async function build() {
  console.log('[HQ Tech Build] Verifying native runners in public/bin...');
  ensureNativeBinaries();

  console.log('[HQ Tech Build] Compiling Electron main & preload...');
  fs.mkdirSync(path.join(rootDir, 'dist-electron'), { recursive: true });
  fs.mkdirSync(path.join(rootDir, 'dist'), { recursive: true });

  await esbuild.build({
    entryPoints: [path.join(rootDir, 'electron/main.ts')],
    outfile: path.join(rootDir, 'dist-electron/main.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['electron'],
    sourcemap: true,
  });

  await esbuild.build({
    entryPoints: [path.join(rootDir, 'electron/preload.ts')],
    outfile: path.join(rootDir, 'dist-electron/preload.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['electron'],
    sourcemap: true,
  });

  console.log('[HQ Tech Build] Compiling React + Vite Frontend...');
  await viteBuild({
    configFile: path.join(rootDir, 'vite.config.ts'),
    root: rootDir,
  });

  if (process.argv.includes('--package')) {
    console.log('[HQ Tech Build] Packaging Windows Installer (.exe) via electron-builder...');
    const builderBin = path.join(rootDir, 'node_modules', '.bin', 'electron-builder.cmd');
    const res = spawnSync(`"${builderBin}"`, ['--win'], {
      cwd: rootDir,
      stdio: 'inherit',
      shell: true,
    });
    if (res.status !== 0) {
      process.exit(res.status || 1);
    }
  }

  console.log('[HQ Tech Build] Build completed successfully!');
}

build().catch((err) => {
  console.error('[HQ Tech Build] Error:', err);
  process.exit(1);
});
