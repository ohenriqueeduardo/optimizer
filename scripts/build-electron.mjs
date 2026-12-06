import esbuild from 'file:///E:/Backup%20-%20Windows%2011/GitHub/jarvis-os/node_modules/esbuild/lib/main.js';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const sharedModules = 'E:/Backup - Windows 11/GitHub/jarvis-os/node_modules';

async function build() {
  console.log('[MW Build] Compiling Electron main & preload...');
  fs.mkdirSync(path.join(rootDir, 'dist-electron'), { recursive: true });
  fs.mkdirSync(path.join(rootDir, 'dist'), { recursive: true });

  await esbuild.build({
    entryPoints: [path.join(rootDir, 'electron/main.ts')],
    outfile: path.join(rootDir, 'dist-electron/main.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['electron'],
    nodePaths: [sharedModules],
    sourcemap: true,
  });

  await esbuild.build({
    entryPoints: [path.join(rootDir, 'electron/preload.ts')],
    outfile: path.join(rootDir, 'dist-electron/preload.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['electron'],
    nodePaths: [sharedModules],
    sourcemap: true,
  });

  console.log('[MW Build] Compiling React Frontend...');
  await esbuild.build({
    entryPoints: [path.join(rootDir, 'src/main.tsx')],
    outfile: path.join(rootDir, 'dist/app.js'),
    bundle: true,
    platform: 'browser',
    format: 'esm',
    jsx: 'automatic',
    nodePaths: [sharedModules],
    minify: true,
    sourcemap: true,
    loader: {
      '.tsx': 'tsx',
      '.ts': 'ts',
      '.css': 'css'
    }
  });

  console.log('[MW Build] Build completed successfully!');
}

build().catch((err) => {
  console.error('[MW Build] Error:', err);
  process.exit(1);
});
