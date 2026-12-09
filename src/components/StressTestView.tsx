import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Cpu,
  Flame,
  HardDrive,
  MemoryStick,
  Monitor,
  Play,
  Square
} from 'lucide-react';
import { DiskSpeedResult, RamStressResult, StressProgressEvent } from '../types/ipc';

type ActiveTest = 'none' | 'cpu' | 'gpu' | 'ram' | 'disk' | 'all';
type DurationOption = 30 | 60 | 600;
type CpuMode = 'single' | 'multi';
type RamMode = '1gb' | 'max';
type DiskTargetGB = 1 | 10 | 100;

interface CpuRenderStats {
  mode: CpuMode;
  renders: number;
  lastMs: number | null;
  threads: number;
}

interface GpuSceneStats {
  fps: number;
  frameTimeMs: number;
  frames: number;
}

function formatCountdown(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

const CPU_WORKER_CODE = `
  self.onmessage = function(e) {
    const { startY, endY, width, height, tileId, zoomShift } = e.data;
    const rows = endY - startY;
    const pixels = new Uint8ClampedArray(width * rows * 4);
    const maxIter = 460;
    const samples = 4;

    for (let y = startY; y < endY; y++) {
      const rowOffset = (y - startY) * width * 4;
      for (let x = 0; x < width; x++) {
        let rAcc = 0, gAcc = 0, bAcc = 0;
        for (let sy = 0; sy < 2; sy++) {
          for (let sx = 0; sx < 2; sx++) {
            const cx = ((x + sx * 0.5) / width) * (2.6 - zoomShift) - (2.0 - zoomShift * 0.4);
            const cy = ((y + sy * 0.5) / height) * (1.7 - zoomShift * 0.65) - (0.85 - zoomShift * 0.32);
            let zx = 0, zy = 0, iter = 0;
            while (zx * zx + zy * zy <= 4.0 && iter < maxIter) {
              const xt = zx * zx - zy * zy + cx;
              zy = 2.0 * zx * zy + cy;
              zx = xt;
              iter++;
            }
            if (iter < maxIter) {
              const smooth = iter + 1 - Math.log(Math.log(Math.sqrt(zx * zx + zy * zy))) / Math.LN2;
              const t = smooth * 0.08;
              rAcc += Math.floor(127 + 127 * Math.sin(t * 2.1 + 0.5));
              gAcc += Math.floor(127 + 127 * Math.sin(t * 1.7 + 2.1));
              bAcc += Math.floor(127 + 127 * Math.sin(t * 1.3 + 4.2));
            }
          }
        }
        const idx = rowOffset + x * 4;
        pixels[idx] = rAcc / samples;
        pixels[idx + 1] = gAcc / samples;
        pixels[idx + 2] = bAcc / samples;
        pixels[idx + 3] = 255;
      }
    }

    self.postMessage({ tileId, startY, rows, width, pixels }, [pixels.buffer]);
  };
`;

export function StressTestView() {
  const cpuCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const gpuCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const abortRef = useRef(false);
  const workersRef = useRef<Worker[]>([]);

  const [durationSec, setDurationSec] = useState<DurationOption>(30);
  const [cpuMode, setCpuMode] = useState<CpuMode>('multi');
  const [ramMode, setRamMode] = useState<RamMode>('1gb');
  const [diskTargetGB, setDiskTargetGB] = useState<DiskTargetGB>(1);

  const [activeTest, setActiveTest] = useState<ActiveTest>('none');
  const [remainingSec, setRemainingSec] = useState<number | null>(null);
  const [statusLabel, setStatusLabel] = useState<string>('Pronto para testar no limite');

  const [cpuStats, setCpuStats] = useState<CpuRenderStats>({
    mode: 'multi',
    renders: 0,
    lastMs: null,
    threads: navigator.hardwareConcurrency || 4
  });
  const [gpuStats, setGpuSceneStats] = useState<GpuSceneStats | null>(null);
  const [ramStats, setRamStats] = useState<RamStressResult | null>(null);
  const [diskStats, setDiskStats] = useState<DiskSpeedResult | null>(null);
  const [liveProgress, setLiveProgress] = useState<StressProgressEvent | null>(null);

  useEffect(() => {
    let mounted = true;
    const unsubProgress = window.mwApi.onStressProgress((ev) => {
      if (!mounted) return;
      setLiveProgress(ev);
      if (ev.kind === 'ram') {
        setRamStats({
          writeGBs: ev.writeSpeed,
          readGBs: ev.readSpeed,
          testedMB: Number.parseInt(ev.detail, 10) || 1024,
          errors: ev.errors ?? 0,
          passed: (ev.errors ?? 0) === 0
        });
      } else if (ev.kind === 'disk') {
        setDiskStats((prev) => ({
          writeMBs: ev.writeSpeed,
          readMBs: ev.readSpeed,
          testedMB: prev?.testedMB ?? 0,
          processedGB: Number.parseInt(ev.detail.split('/')[0], 10) || 0,
          targetGB: prev?.targetGB ?? diskTargetGB
        }));
      }
    });

    return () => {
      mounted = false;
      unsubProgress();
      stopAllTests();
    };
  }, []);

  const stopAllTests = () => {
    abortRef.current = true;
    for (const w of workersRef.current) {
      try {
        w.terminate();
      } catch {
        // Ignore
      }
    }
    workersRef.current = [];
    window.mwApi.stopStressTests().catch(() => undefined);
    setActiveTest('none');
    setRemainingSec(null);
    setLiveProgress(null);
    setStatusLabel('Teste interrompido');
  };

  const runCpuStressForDuration = (mode: CpuMode, totalSec: number): Promise<void> => {
    return new Promise((resolve) => {
      const canvas = cpuCanvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) {
        resolve();
        return;
      }

      const width = canvas.width;
      const height = canvas.height;
      const workerCount = mode === 'single' ? 1 : Math.max(2, navigator.hardwareConcurrency || 4);
      const totalTiles = mode === 'single' ? 6 : Math.max(workerCount * 2, 16);
      const rowsPerTile = Math.ceil(height / totalTiles);

      const blob = new Blob([CPU_WORKER_CODE], { type: 'application/javascript' });
      const blobUrl = URL.createObjectURL(blob);
      const workers: Worker[] = [];

      const endAt = Date.now() + totalSec * 1000;
      let renders = 0;
      let nextTile = 0;
      let completedTiles = 0;
      let frameStart = performance.now();

      setCpuStats((prev) => ({ ...prev, mode, renders: 0, lastMs: null }));

      const countdownTimer = setInterval(() => {
        if (abortRef.current) {
          clearInterval(countdownTimer);
          return;
        }
        const rem = Math.max(0, (endAt - Date.now()) / 1000);
        setRemainingSec(rem);
        if (rem <= 0) clearInterval(countdownTimer);
      }, 250);

      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        clearInterval(countdownTimer);
        setRemainingSec(null);
        for (const w of workers) {
          try {
            w.terminate();
          } catch {
            // Ignore
          }
        }
        workersRef.current = [];
        URL.revokeObjectURL(blobUrl);
        resolve();
      };

      const dispatchNext = (worker: Worker) => {
        if (abortRef.current || Date.now() >= endAt) {
          finish();
          return;
        }
        if (nextTile >= totalTiles) return;
        const tileId = nextTile++;
        const startY = tileId * rowsPerTile;
        const endY = Math.min(height, startY + rowsPerTile);
        if (startY >= height) {
          completedTiles++;
          if (completedTiles >= totalTiles) {
            const elapsed = Math.round(performance.now() - frameStart);
            renders++;
            setCpuStats((prev) => ({ ...prev, mode, renders, lastMs: elapsed }));
            nextTile = 0;
            completedTiles = 0;
            frameStart = performance.now();
            for (const w of workers) dispatchNext(w);
          } else {
            dispatchNext(worker);
          }
          return;
        }
        const zoomShift = (renders % 8) * 0.08;
        worker.postMessage({ startY, endY, width, height, tileId, zoomShift });
      };

      for (let i = 0; i < workerCount; i++) {
        const w = new Worker(blobUrl);
        workers.push(w);
        w.onmessage = (ev) => {
          if (abortRef.current || Date.now() >= endAt) {
            finish();
            return;
          }
          const { startY, rows, pixels } = ev.data as {
            startY: number;
            rows: number;
            pixels: Uint8ClampedArray;
          };
          const imgData = new ImageData(new Uint8ClampedArray(pixels), width, rows);
          ctx.putImageData(imgData, 0, startY);
          completedTiles++;
          if (completedTiles >= totalTiles) {
            const elapsed = Math.round(performance.now() - frameStart);
            renders++;
            setCpuStats((prev) => ({ ...prev, mode, renders, lastMs: elapsed }));
            nextTile = 0;
            completedTiles = 0;
            frameStart = performance.now();
            for (const wItem of workers) dispatchNext(wItem);
          } else {
            dispatchNext(w);
          }
        };
      }

      workersRef.current = workers;
      for (const w of workers) dispatchNext(w);
    });
  };

  const runGpu3dSceneStress = (totalSec: number): Promise<GpuSceneStats> => {
    return new Promise((resolve) => {
      const canvas = gpuCanvasRef.current;
      if (!canvas) {
        resolve({ fps: 0, frameTimeMs: 0, frames: 0 });
        return;
      }

      const gl = (canvas.getContext('webgl2', { powerPreference: 'high-performance', antialias: false }) ||
        canvas.getContext('webgl', { powerPreference: 'high-performance', antialias: false })) as
        | WebGL2RenderingContext
        | WebGLRenderingContext
        | null;
      if (!gl) {
        resolve({ fps: 0, frameTimeMs: 0, frames: 0 });
        return;
      }

      const vsSrc = `
        attribute vec2 a_pos;
        void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }
      `;
      // Ultra-heavy 3D raymarched scene + soft shadows + 6-octave FBM noise
      const fsSrc = `
        precision highp float;
        uniform float u_time;
        uniform vec2 u_res;
        uniform float u_pass;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 6; i++) {
            v += a * noise(p);
            p *= 2.03;
            a *= 0.5;
          }
          return v;
        }

        float mapScene(vec3 p) {
          vec3 q = p;
          q.xz = mod(p.xz + 2.0, 4.0) - 2.0;
          float s1 = length(q - vec3(0.0, sin(u_time * 1.4) * 0.4, 0.0)) - 0.85;
          float s2 = length(p - vec3(sin(u_time) * 1.6, 0.3, cos(u_time) * 1.6)) - 0.55;
          float disp = fbm(p.xz * 0.8 + u_time * 0.2) * 0.18;
          float plane = p.y + 1.2 + disp;
          return min(plane, min(s1, s2));
        }

        vec3 calcNormal(vec3 p) {
          vec2 e = vec2(0.002, 0.0);
          return normalize(vec3(
            mapScene(p + e.xyy) - mapScene(p - e.xyy),
            mapScene(p + e.yxy) - mapScene(p - e.yxy),
            mapScene(p + e.yyx) - mapScene(p - e.yyx)
          ));
        }

        float calcShadow(vec3 ro, vec3 rd) {
          float res = 1.0;
          float t = 0.05;
          for (int i = 0; i < 24; i++) {
            float h = mapScene(ro + rd * t);
            res = min(res, 8.0 * h / t);
            t += clamp(h, 0.04, 0.4);
            if (res < 0.01 || t > 10.0) break;
          }
          return clamp(res, 0.0, 1.0);
        }

        void main() {
          vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / u_res.y;
          vec3 ro = vec3(sin(u_time * 0.35 + u_pass * 0.001) * 3.8, 1.1, cos(u_time * 0.35) * 3.8);
          vec3 ta = vec3(0.0, 0.0, 0.0);
          vec3 ww = normalize(ta - ro);
          vec3 uu = normalize(cross(ww, vec3(0.0, 1.0, 0.0)));
          vec3 vv = cross(uu, ww);
          vec3 rd = normalize(uv.x * uu + uv.y * vv + 1.5 * ww);

          float t = 0.0;
          for (int i = 0; i < 112; i++) {
            float d = mapScene(ro + rd * t);
            if (d < 0.0015 || t > 28.0) break;
            t += d;
          }

          vec3 col = vec3(0.03, 0.05, 0.09);
          if (t < 28.0) {
            vec3 pos = ro + rd * t;
            vec3 nor = calcNormal(pos);
            vec3 lig = normalize(vec3(0.7, 0.8, -0.4));
            float sh = calcShadow(pos + nor * 0.01, lig);
            float dif = clamp(dot(nor, lig), 0.0, 1.0) * sh;
            float spe = pow(clamp(dot(reflect(rd, nor), lig), 0.0, 1.0), 40.0) * sh;
            float fre = pow(clamp(1.0 + dot(nor, rd), 0.0, 1.0), 3.0);
            col = vec3(0.06, 0.25, 0.38) * dif + vec3(0.0, 0.88, 1.0) * (spe + fre * 0.45);
            col *= exp(-0.04 * t * t * 0.2);
          }
          gl_FragColor = vec4(pow(col, vec3(0.4545)), 1.0);
        }
      `;

      const compile = (type: number, src: string) => {
        const s = gl.createShader(type)!;
        gl.shaderSource(s, src);
        gl.compileShader(s);
        return s;
      };

      const prog = gl.createProgram()!;
      gl.attachShader(prog, compile(gl.VERTEX_SHADER, vsSrc));
      gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fsSrc));
      gl.linkProgram(prog);
      gl.useProgram(prog);

      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, 'a_pos');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

      const uTime = gl.getUniformLocation(prog, 'u_time');
      const uRes = gl.getUniformLocation(prog, 'u_res');
      const uPass = gl.getUniformLocation(prog, 'u_pass');

      // High-resolution offscreen render target (1280x720) to saturate GPU shader units
      const offW = 1280;
      const offH = 720;
      const fboTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, fboTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, offW, offH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, fboTex, 0);

      const durationMs = totalSec * 1000;
      const start = performance.now();
      let frames = 0;
      let passesPerTick = 4;
      let lastTickTime = start;

      const renderFrame = (now: number) => {
        const elapsedMs = now - start;
        const remSec = Math.max(0, (durationMs - elapsedMs) / 1000);
        setRemainingSec(remSec);

        if (abortRef.current) {
          const elapsed = Math.max(0.1, elapsedMs / 1000);
          setRemainingSec(null);
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          resolve({
            fps: Math.round(frames / elapsed),
            frameTimeMs: frames > 0 ? Math.round(((elapsed * 1000) / frames) * 10) / 10 : 0,
            frames
          });
          return;
        }

        // Adaptively tune pass count to keep GPU saturated near 95-100% without freezing OS
        const delta = now - lastTickTime;
        lastTickTime = now;
        if (frames > 5) {
          if (delta < 20 && passesPerTick < 14) passesPerTick++;
          else if (delta > 45 && passesPerTick > 2) passesPerTick--;
        }

        // Heavy offscreen passes
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.viewport(0, 0, offW, offH);
        gl.uniform2f(uRes, offW, offH);
        gl.uniform1f(uTime, elapsedMs * 0.001);
        for (let p = 0; p < passesPerTick; p++) {
          gl.uniform1f(uPass, p);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }

        // Visible preview pass
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform2f(uRes, canvas.width, canvas.height);
        gl.uniform1f(uPass, 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.flush();
        frames++;

        const elapsedSec = elapsedMs / 1000;
        if (frames % 6 === 0 && elapsedSec > 0.2) {
          setGpuSceneStats({
            fps: Math.round(frames / elapsedSec),
            frameTimeMs: Math.round(((elapsedSec * 1000) / frames) * 10) / 10,
            frames
          });
        }

        if (elapsedMs < durationMs) {
          requestAnimationFrame(renderFrame);
        } else {
          const finalStats: GpuSceneStats = {
            fps: Math.round(frames / Math.max(0.1, elapsedSec)),
            frameTimeMs: Math.round(((elapsedSec * 1000) / Math.max(1, frames)) * 10) / 10,
            frames
          };
          setGpuSceneStats(finalStats);
          setRemainingSec(null);
          resolve(finalStats);
        }
      };

      requestAnimationFrame(renderFrame);
    });
  };

  const handleRunCpu = async () => {
    if (activeTest !== 'none') return;
    abortRef.current = false;
    setActiveTest('cpu');
    setStatusLabel(
      `Estressando CPU (${cpuMode === 'single' ? 'Single-Thread' : `Multi-Thread ${cpuStats.threads}T`}) por ${formatCountdown(durationSec)}...`
    );
    await runCpuStressForDuration(cpuMode, durationSec);
    if (!abortRef.current) {
      setActiveTest('none');
      setStatusLabel('Stress Test de CPU concluído');
    }
  };

  const handleRunGpu = async () => {
    if (activeTest !== 'none') return;
    abortRef.current = false;
    setActiveTest('gpu');
    setStatusLabel(`Estressando GPU em cena 3D pesada por ${formatCountdown(durationSec)}...`);
    await runGpu3dSceneStress(durationSec);
    if (!abortRef.current) {
      setActiveTest('none');
      setStatusLabel('Stress Test de GPU concluído');
    }
  };

  const handleRunRam = async () => {
    if (activeTest !== 'none') return;
    abortRef.current = false;
    setActiveTest('ram');
    setLiveProgress(null);
    setStatusLabel(
      `Estressando Memória RAM (${ramMode === '1gb' ? '1 GB' : 'Limite Livre'}) por ${formatCountdown(durationSec)}...`
    );
    const res = await window.mwApi.runRamStressTest(ramMode, durationSec);
    setRamStats(res);
    setLiveProgress(null);
    if (!abortRef.current) {
      setActiveTest('none');
      setStatusLabel(res.cancelled ? 'Teste de RAM interrompido' : 'Teste de Memória RAM concluído');
    }
  };

  const handleRunDisk = async () => {
    if (activeTest !== 'none') return;
    abortRef.current = false;
    setActiveTest('disk');
    setLiveProgress(null);
    setStatusLabel(`Testando Disco (${diskTargetGB} GB leitura & gravação)...`);
    const res = await window.mwApi.runDiskSpeedTest(diskTargetGB);
    setDiskStats(res);
    setLiveProgress(null);
    if (!abortRef.current) {
      setActiveTest('none');
      setStatusLabel(res.cancelled ? 'Teste de Disco interrompido' : `Teste de Disco (${diskTargetGB} GB) concluído`);
    }
  };

  const handleRunAll = async () => {
    if (activeTest !== 'none') return;
    abortRef.current = false;
    setActiveTest('all');

    setStatusLabel(`1/4 • CPU ${cpuMode === 'single' ? 'Single' : 'Multi-Thread'} (${formatCountdown(durationSec)})...`);
    await runCpuStressForDuration(cpuMode, durationSec);
    if (abortRef.current) return;

    setStatusLabel(`2/4 • GPU Cena 3D Pesada (${formatCountdown(durationSec)})...`);
    await runGpu3dSceneStress(durationSec);
    if (abortRef.current) return;

    setStatusLabel(`3/4 • Memória RAM ${ramMode === '1gb' ? '1 GB' : 'Limite'} (${formatCountdown(durationSec)})...`);
    const ramRes = await window.mwApi.runRamStressTest(ramMode, durationSec);
    setRamStats(ramRes);
    setLiveProgress(null);
    if (abortRef.current) return;

    setStatusLabel(`4/4 • Disco (${diskTargetGB} GB leitura & gravação)...`);
    const diskRes = await window.mwApi.runDiskSpeedTest(diskTargetGB);
    setDiskStats(diskRes);
    setLiveProgress(null);
    if (abortRef.current) return;

    setActiveTest('none');
    setStatusLabel('Stress Test completo finalizado');
  };

  const isRunning = activeTest !== 'none';

  return (
    <div className="h-full flex flex-col gap-3.5" style={{ minHeight: 0 }}>
      {/* Header + Duration Selector + Master Controls */}
      <div className="rounded-2xl bg-slate-900/75 border border-slate-800/90 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center text-rose-400">
            <Flame className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-slate-100 leading-tight">Stress Test no Limite</h2>
              {remainingSec !== null && (
                <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-[10px] font-mono font-bold text-amber-300 tabular-nums">
                  {formatCountdown(remainingSec)}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400">{statusLabel}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Duration Selector: 30s, 1m, 10m */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-950/80 border border-slate-800">
            <Clock className="w-3.5 h-3.5 text-slate-400 ml-1.5 mr-1" />
            {(
              [
                { value: 30, label: '30s' },
                { value: 60, label: '1m' },
                { value: 600, label: '10m' }
              ] as { value: DurationOption; label: string }[]
            ).map((opt) => {
              const active = durationSec === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={isRunning}
                  onClick={() => setDurationSec(opt.value)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                    active
                      ? 'bg-cyan-500/20 border border-cyan-500/50 text-cyan-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {isRunning && (
            <button
              type="button"
              onClick={stopAllTests}
              className="h-9 px-3.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/50 text-xs font-bold text-rose-200 flex items-center gap-1.5"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              Parar
            </button>
          )}
          <button
            type="button"
            onClick={handleRunAll}
            disabled={isRunning}
            className="h-9 px-4 rounded-xl btn-cyan-gradient text-xs font-bold flex items-center gap-1.5 shadow-lg"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            {isRunning ? 'Executando...' : 'Testar Tudo no Limite'}
          </button>
        </div>
      </div>

      {/* Top Row: CPU Heavy Image Render + GPU 3D Heavy Scene */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 flex-1" style={{ minHeight: 0 }}>
        {/* CPU Card */}
        <div className="rounded-2xl bg-slate-900/70 border border-slate-800/80 p-4 flex flex-col gap-2.5" style={{ minHeight: 0 }}>
          <div className="flex items-center justify-between gap-2 shrink-0">
            <div>
              <div className="text-xs font-bold text-slate-100 flex items-center gap-1.5">
                <Cpu className="w-4 h-4 text-sky-400" />
                CPU — Renderização Contínua
              </div>
              <div className="text-[11px] text-slate-400">
                {cpuMode === 'single' ? '1 thread no máximo' : `${cpuStats.threads} threads no máximo`} · {formatCountdown(durationSec)}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <div className="flex items-center p-0.5 rounded-lg bg-slate-950/80 border border-slate-800">
                {(['single', 'multi'] as CpuMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={isRunning}
                    onClick={() => setCpuMode(m)}
                    className={`px-2 py-1 rounded text-[10px] font-bold ${
                      cpuMode === m ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {m === 'single' ? 'Single' : 'Multi'}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleRunCpu}
                disabled={isRunning}
                className="px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/45 text-[11px] font-bold text-sky-300"
              >
                Testar CPU
              </button>
            </div>
          </div>

          <div className="flex-1 rounded-xl bg-slate-950/90 border border-slate-800/90 overflow-hidden flex items-center justify-center" style={{ minHeight: 0 }}>
            <canvas
              ref={cpuCanvasRef}
              width={480}
              height={240}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          </div>

          <div
            className="text-[11px] font-mono tabular-nums shrink-0"
            style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '8px' }}
          >
            <div className="rounded-lg bg-slate-950/70 border border-slate-800/80 px-2.5 py-1.5 flex items-center justify-between">
              <span className="text-slate-400">MODO</span>
              <strong className="text-slate-100">{cpuStats.mode === 'single' ? 'Single' : 'Multi'}</strong>
            </div>
            <div className="rounded-lg bg-slate-950/70 border border-slate-800/80 px-2.5 py-1.5 flex items-center justify-between">
              <span className="text-slate-400">RENDERS</span>
              <strong className="text-sky-300">{cpuStats.renders}</strong>
            </div>
            <div className="rounded-lg bg-slate-950/70 border border-slate-800/80 px-2.5 py-1.5 flex items-center justify-between">
              <span className="text-slate-400">ÚLTIMO</span>
              <strong className="text-emerald-300">{cpuStats.lastMs ? `${cpuStats.lastMs} ms` : '—'}</strong>
            </div>
          </div>
        </div>

        {/* GPU Card */}
        <div className="rounded-2xl bg-slate-900/70 border border-slate-800/80 p-4 flex flex-col gap-2.5" style={{ minHeight: 0 }}>
          <div className="flex items-center justify-between gap-2 shrink-0">
            <div>
              <div className="text-xs font-bold text-slate-100 flex items-center gap-1.5">
                <Monitor className="w-4 h-4 text-purple-400" />
                GPU — Cena 3D Pesada no Limite
              </div>
              <div className="text-[11px] text-slate-400">
                Raymarching 96 passos WebGL2 · {formatCountdown(durationSec)}
              </div>
            </div>

            <button
              type="button"
              onClick={handleRunGpu}
              disabled={isRunning}
              className="px-3 py-1 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/45 text-[11px] font-bold text-purple-200 shrink-0"
            >
              Testar GPU
            </button>
          </div>

          <div className="flex-1 rounded-xl bg-slate-950/90 border border-slate-800/90 overflow-hidden flex items-center justify-center" style={{ minHeight: 0 }}>
            <canvas
              ref={gpuCanvasRef}
              width={640}
              height={320}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          </div>

          <div
            className="text-[11px] font-mono tabular-nums shrink-0"
            style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '8px' }}
          >
            <div className="rounded-lg bg-slate-950/70 border border-slate-800/80 px-2.5 py-1.5 flex items-center justify-between">
              <span className="text-slate-400">FPS</span>
              <strong className="text-purple-300">{gpuStats ? `${gpuStats.fps}` : '—'}</strong>
            </div>
            <div className="rounded-lg bg-slate-950/70 border border-slate-800/80 px-2.5 py-1.5 flex items-center justify-between">
              <span className="text-slate-400">FRAME</span>
              <strong className="text-slate-100">{gpuStats ? `${gpuStats.frameTimeMs} ms` : '—'}</strong>
            </div>
            <div className="rounded-lg bg-slate-950/70 border border-slate-800/80 px-2.5 py-1.5 flex items-center justify-between">
              <span className="text-slate-400">QUADROS</span>
              <strong className="text-cyan-300">{gpuStats ? gpuStats.frames : '—'}</strong>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row: RAM (1GB / Max) + Disk (1 / 10 / 100 GB) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 shrink-0">
        {/* RAM Card */}
        <div className="rounded-2xl bg-slate-900/70 border border-slate-800/80 p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-100 flex items-center gap-1.5 truncate">
              <MemoryStick className="w-4 h-4 text-emerald-400 shrink-0" />
              Memória RAM — {ramMode === '1gb' ? '1 GB' : 'Limite Livre'}
            </span>

            <div className="flex items-center gap-2 shrink-0">
              <div className="flex items-center p-0.5 rounded-lg bg-slate-950/80 border border-slate-800">
                {(
                  [
                    { key: '1gb', label: '1 GB' },
                    { key: 'max', label: 'Limite' }
                  ] as { key: RamMode; label: string }[]
                ).map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    disabled={isRunning}
                    onClick={() => setRamMode(m.key)}
                    className={`px-2 py-1 rounded text-[10px] font-bold ${
                      ramMode === m.key ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleRunRam}
                disabled={isRunning}
                className="px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/45 text-[11px] font-bold text-emerald-300 shrink-0"
              >
                Testar RAM
              </button>
            </div>
          </div>

          <div
            className="text-[11px] font-mono tabular-nums"
            style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '8px' }}
          >
            <div className="rounded-lg bg-slate-950/70 border border-slate-800/80 px-2.5 py-1.5 flex items-center justify-between">
              <span className="text-slate-400">LEITURA</span>
              <strong className="text-emerald-300">{ramStats ? `${ramStats.readGBs} GB/s` : '—'}</strong>
            </div>
            <div className="rounded-lg bg-slate-950/70 border border-slate-800/80 px-2.5 py-1.5 flex items-center justify-between">
              <span className="text-slate-400">GRAVAÇÃO</span>
              <strong className="text-cyan-300">{ramStats ? `${ramStats.writeGBs} GB/s` : '—'}</strong>
            </div>
            <div className="rounded-lg bg-slate-950/70 border border-slate-800/80 px-2.5 py-1.5 flex items-center justify-between">
              <span className="text-slate-400">STATUS</span>
              {liveProgress?.kind === 'ram' ? (
                <strong className="text-amber-300">{liveProgress.percent}%</strong>
              ) : ramStats ? (
                <strong className={`flex items-center gap-1 ${ramStats.passed ? 'text-emerald-400' : 'text-rose-400'}`}>
                  <CheckCircle2 className="w-3 h-3" />
                  {ramStats.passed ? `${ramStats.testedMB}MB OK` : `${ramStats.errors} err`}
                </strong>
              ) : (
                <strong className="text-slate-400">—</strong>
              )}
            </div>
          </div>
        </div>

        {/* Disk Card */}
        <div className="rounded-2xl bg-slate-900/70 border border-slate-800/80 p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-100 flex items-center gap-1.5 truncate">
              <HardDrive className="w-4 h-4 text-cyan-400 shrink-0" />
              Disco — Leitura & Gravação
            </span>

            <div className="flex items-center gap-2 shrink-0">
              <div className="flex items-center p-0.5 rounded-lg bg-slate-950/80 border border-slate-800">
                {([1, 10, 100] as DiskTargetGB[]).map((gb) => (
                  <button
                    key={gb}
                    type="button"
                    disabled={isRunning}
                    onClick={() => setDiskTargetGB(gb)}
                    className={`px-2 py-1 rounded text-[10px] font-bold ${
                      diskTargetGB === gb ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {gb} GB
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleRunDisk}
                disabled={isRunning}
                className="px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/45 text-[11px] font-bold text-cyan-300 shrink-0"
              >
                Testar Disco
              </button>
            </div>
          </div>

          <div
            className="text-[11px] font-mono tabular-nums"
            style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '8px' }}
          >
            <div className="rounded-lg bg-slate-950/70 border border-slate-800/80 px-2.5 py-1.5 flex items-center justify-between">
              <span className="text-slate-400">LEITURA</span>
              <strong className="text-emerald-300">{diskStats ? `${diskStats.readMBs} MB/s` : '—'}</strong>
            </div>
            <div className="rounded-lg bg-slate-950/70 border border-slate-800/80 px-2.5 py-1.5 flex items-center justify-between">
              <span className="text-slate-400">GRAVAÇÃO</span>
              <strong className="text-cyan-300">{diskStats ? `${diskStats.writeMBs} MB/s` : '—'}</strong>
            </div>
            <div className="rounded-lg bg-slate-950/70 border border-slate-800/80 px-2.5 py-1.5 flex items-center justify-between">
              <span className="text-slate-400">VOLUME</span>
              <strong className="text-amber-300">
                {liveProgress?.kind === 'disk'
                  ? `${liveProgress.percent}%`
                  : diskStats && diskStats.processedGB > 0
                    ? `${diskStats.processedGB}/${diskStats.targetGB} GB`
                    : `${diskTargetGB} GB`}
              </strong>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
