import { createServer } from 'vite';
import { spawn } from 'child_process';
import electronPath from 'electron';
import path from 'path';
import { fileURLToPath } from 'url';
import * as esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

async function compileElectron() {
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
}

async function start() {
  console.log('[DevRunner] Compiling Electron scripts...');
  await compileElectron();

  console.log('[DevRunner] Starting Vite development server...');
  const server = await createServer({
    configFile: path.join(rootDir, 'vite.config.ts'),
    root: rootDir,
  });

  await server.listen(5175);
  const address = server.httpServer?.address();
  const port = typeof address === 'object' && address ? address.port : 5175;
  const devUrl = `http://localhost:${port}`;
  console.log(`[DevRunner] Vite running at: ${devUrl}`);

  console.log('[DevRunner] Spawning Electron desktop process...');
  const electronProcess = spawn(electronPath, ['.'], {
    cwd: rootDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_ENV: 'development',
      VITE_DEV_SERVER_URL: devUrl,
    },
  });

  electronProcess.on('close', async (code) => {
    console.log(`[DevRunner] Electron process exited with code ${code}.`);
    await server.close();
    process.exit(code || 0);
  });
}

start().catch((err) => {
  console.error('[DevRunner] Failed to start dev environment:', err);
  process.exit(1);
});
