using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Runtime.Intrinsics;
using System.Runtime.Intrinsics.X86;
using System.Text.Json;

namespace HqStressRunner;

internal static class Program
{
    private enum RunnerMode
    {
        Cpu,
        Ram,
    }

    private enum DatasetSize
    {
        Small,
        Medium,
        Large,
    }

    private enum IntensityLevel
    {
        Normal,
        Extreme,
    }

    private enum LoadPattern
    {
        Steady,
        Variable,
    }

    private enum IsaMode
    {
        Auto,
        Sse,
        Avx,
        Avx2,
    }

    private sealed record Options(
        RunnerMode Mode,
        DatasetSize Dataset,
        IntensityLevel Intensity,
        LoadPattern Load,
        IsaMode Isa,
        int Threads,
        int RamPercent
    );

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Auto)]
    private struct MEMORYSTATUSEX
    {
        public uint dwLength;
        public uint dwMemoryLoad;
        public ulong ullTotalPhys;
        public ulong ullAvailPhys;
        public ulong ullTotalPageFile;
        public ulong ullAvailPageFile;
        public ulong ullTotalVirtual;
        public ulong ullAvailVirtual;
        public ulong ullAvailExtendedVirtual;
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Auto, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GlobalMemoryStatusEx(ref MEMORYSTATUSEX lpBuffer);

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
    };

    private static volatile bool _stopRequested;

    public static int Main(string[] args)
    {
        Options opts = ParseArgs(args);

        Console.CancelKeyPress += (_, e) =>
        {
            e.Cancel = true;
            _stopRequested = true;
        };

        // Exit cleanly if parent closes stdin pipe
        var stdinWatcher = new Thread(() =>
        {
            try
            {
                while (!_stopRequested && Console.In.Read() != -1)
                {
                }
            }
            catch
            {
                // Ignore pipe errors
            }
            _stopRequested = true;
        })
        {
            IsBackground = true,
            Name = "StdinWatcher",
        };
        stdinWatcher.Start();

        try
        {
            if (opts.Mode == RunnerMode.Ram)
            {
                RunRamStress(opts);
            }
            else
            {
                RunCpuStress(opts);
            }
            return 0;
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine($"Erro fatal no HqStressRunner: {ex.Message}");
            return 1;
        }
    }

    private static Options ParseArgs(string[] args)
    {
        var mode = RunnerMode.Cpu;
        var dataset = DatasetSize.Medium;
        var intensity = IntensityLevel.Normal;
        var load = LoadPattern.Steady;
        var isa = IsaMode.Auto;
        int threads = Math.Max(1, Environment.ProcessorCount);
        int ramPercent = 70;

        for (int i = 0; i < args.Length; i++)
        {
            string arg = args[i].ToLowerInvariant();
            string? next = i + 1 < args.Length ? args[i + 1] : null;

            switch (arg)
            {
                case "--mode" when next is not null:
                    mode = next.ToLowerInvariant() == "ram" ? RunnerMode.Ram : RunnerMode.Cpu;
                    i++;
                    break;
                case "--dataset" when next is not null:
                    dataset = next.ToLowerInvariant() switch
                    {
                        "small" => DatasetSize.Small,
                        "large" => DatasetSize.Large,
                        _ => DatasetSize.Medium,
                    };
                    i++;
                    break;
                case "--intensity" when next is not null:
                    intensity = next.ToLowerInvariant() == "extreme"
                        ? IntensityLevel.Extreme
                        : IntensityLevel.Normal;
                    i++;
                    break;
                case "--load" when next is not null:
                    load = next.ToLowerInvariant() == "variable"
                        ? LoadPattern.Variable
                        : LoadPattern.Steady;
                    i++;
                    break;
                case "--isa" when next is not null:
                    isa = next.ToLowerInvariant() switch
                    {
                        "sse" => IsaMode.Sse,
                        "avx" => IsaMode.Avx,
                        "avx2" => IsaMode.Avx2,
                        _ => IsaMode.Auto,
                    };
                    i++;
                    break;
                case "--threads" when next is not null && int.TryParse(next, out int parsedThreads):
                    threads = Math.Clamp(parsedThreads, 1, Math.Max(1, Environment.ProcessorCount * 2));
                    i++;
                    break;
                case "--ram-percent" when next is not null && int.TryParse(next, out int parsedRam):
                    ramPercent = Math.Clamp(parsedRam, 10, 95);
                    i++;
                    break;
            }
        }

        return new Options(mode, dataset, intensity, load, isa, threads, ramPercent);
    }

    private static string ResolveEffectiveIsa(IsaMode requested)
    {
        return requested switch
        {
            IsaMode.Avx2 when Avx2.IsSupported => "avx2",
            IsaMode.Avx2 when Avx.IsSupported => "avx",
            IsaMode.Avx2 when Sse2.IsSupported => "sse",
            IsaMode.Avx when Avx.IsSupported => "avx",
            IsaMode.Avx when Sse2.IsSupported => "sse",
            IsaMode.Sse when Sse2.IsSupported => "sse",
            IsaMode.Auto when Avx2.IsSupported => "avx2",
            IsaMode.Auto when Avx.IsSupported => "avx",
            IsaMode.Auto when Sse2.IsSupported => "sse",
            _ => "scalar",
        };
    }

    private static unsafe void RunCpuStress(Options opts)
    {
        string effectiveIsa = ResolveEffectiveIsa(opts.Isa);
        int bufferBytes = opts.Dataset switch
        {
            DatasetSize.Small => 256 * 1024,        // 256 KB (L2)
            DatasetSize.Large => 32 * 1024 * 1024,  // 32 MB (RAM/L3)
            _ => 4 * 1024 * 1024,                   // 4 MB (L3)
        };
        int innerRounds = opts.Intensity == IntensityLevel.Extreme ? 4 : 1;

        long totalPasses = 0;
        long totalErrors = 0;
        var globalWatch = Stopwatch.StartNew();

        var workers = new Thread[opts.Threads];
        for (int t = 0; t < opts.Threads; t++)
        {
            int threadId = t;
            workers[t] = new Thread(() =>
            {
                int uintCount = bufferBytes / sizeof(uint);
                int floatCount = bufferBytes / sizeof(float);

                uint[] intBuf = GC.AllocateArray<uint>(uintCount, pinned: true);
                float[] floatBuf = GC.AllocateArray<float>(floatCount, pinned: true);

                // Deterministic seed per thread
                for (int i = 0; i < uintCount; i++)
                {
                    uint v = (uint)((i * 2654435761u) ^ (uint)(threadId * 0x9E3779B9u) ^ 0xA5A55A5Au);
                    intBuf[i] = v;
                    floatBuf[i] = ((v & 0xFFFFu) + 1u) * 0.0001220703125f; // exact dyadic fraction
                }

                ulong expectedChecksum = 0;
                bool hasBaseline = false;

                fixed (uint* pInt = intBuf)
                fixed (float* pFloat = floatBuf)
                {
                    while (!_stopRequested)
                    {
                        if (opts.Load == LoadPattern.Variable)
                        {
                            long phaseMs = globalWatch.ElapsedMilliseconds % 2000;
                            if (phaseMs >= 1500)
                            {
                                Thread.Sleep(40);
                                continue;
                            }
                        }

                        ulong checksum = effectiveIsa switch
                        {
                            "avx2" => ComputeAvx2Pass(pInt, uintCount, pFloat, floatCount, innerRounds),
                            "avx" => ComputeAvxPass(pInt, uintCount, pFloat, floatCount, innerRounds),
                            "sse" => ComputeSse2Pass(pInt, uintCount, pFloat, floatCount, innerRounds),
                            _ => ComputeScalarPass(pInt, uintCount, pFloat, floatCount, innerRounds),
                        };

                        if (!hasBaseline)
                        {
                            expectedChecksum = checksum;
                            hasBaseline = true;
                        }
                        else if (checksum != expectedChecksum)
                        {
                            Interlocked.Increment(ref totalErrors);
                        }

                        Interlocked.Increment(ref totalPasses);
                    }
                }
            })
            {
                IsBackground = true,
                Name = $"CpuStress-{threadId}",
            };
            workers[t].Start();
        }

        while (!_stopRequested)
        {
            Thread.Sleep(500);
            if (_stopRequested) break;

            long passes = Interlocked.Read(ref totalPasses);
            long errors = Interlocked.Read(ref totalErrors);
            bool inLowPhase = opts.Load == LoadPattern.Variable && (globalWatch.ElapsedMilliseconds % 2000) >= 1500;
            int loadPct = inLowPhase ? 25 : 100;

            EmitJson(new
            {
                mode = "cpu",
                isa = effectiveIsa,
                threads = opts.Threads,
                passes,
                errors,
                cpuLoadPercent = loadPct,
                detail = $"CPU {effectiveIsa.ToUpperInvariant()} ({opts.Threads} threads) — {passes} passes, {errors} erros",
            });
        }

        foreach (var w in workers)
        {
            w.Join(500);
        }
    }

    private static unsafe ulong ComputeAvx2Pass(uint* pInt, int uintCount, float* pFloat, int floatCount, int rounds)
    {
        Vector256<uint> accInt = Vector256.Create(0x13579BDFu, 0x2468ACE0u, 0xA5A5A5A5u, 0x5A5A5A5Au, 0xDEADBEEFu, 0xCAFEBABEu, 0x0F0F0F0Fu, 0xF0F0F0F0u);
        Vector256<uint> mulConst = Vector256.Create(0x9E3779B1u);
        Vector256<float> accFloat = Vector256.Create(1.0f);
        Vector256<float> scaleFloat = Vector256.Create(0.9999847412109375f);
        Vector256<float> biasFloat = Vector256.Create(0.0000152587890625f);

        int vecLen = uintCount & ~7;
        for (int r = 0; r < rounds; r++)
        {
            for (int i = 0; i < vecLen; i += 8)
            {
                Vector256<uint> v = Avx.LoadVector256(pInt + i);
                Vector256<uint> prod = Avx2.MultiplyLow(v, mulConst);
                accInt = Avx2.Xor(Avx2.Add(accInt, prod), Avx2.ShiftRightLogical(v, 7));

                Vector256<float> fv = Avx.LoadVector256(pFloat + i);
                if (Fma.IsSupported)
                {
                    accFloat = Fma.MultiplyAdd(accFloat, scaleFloat, fv);
                }
                else
                {
                    accFloat = Avx.Add(Avx.Multiply(accFloat, scaleFloat), fv);
                }
                accFloat = Avx.Add(Avx.Multiply(accFloat, scaleFloat), biasFloat);
            }
        }

        ulong sum = 0;
        for (int k = 0; k < 8; k++)
        {
            sum = (sum * 1315423911u) ^ accInt.GetElement(k) ^ (uint)BitConverter.SingleToInt32Bits(accFloat.GetElement(k));
        }
        return sum;
    }

    private static unsafe ulong ComputeAvxPass(uint* pInt, int uintCount, float* pFloat, int floatCount, int rounds)
    {
        Vector256<float> accFloat = Vector256.Create(1.0f);
        Vector256<float> scaleFloat = Vector256.Create(0.9999847412109375f);
        Vector128<uint> accInt = Vector128.Create(0x13579BDFu, 0x2468ACE0u, 0xA5A5A5A5u, 0x5A5A5A5Au);
        Vector128<uint> addConst = Vector128.Create(0x9E3779B1u);

        int vecLen = floatCount & ~7;
        for (int r = 0; r < rounds; r++)
        {
            for (int i = 0; i < vecLen; i += 8)
            {
                Vector256<float> fv = Avx.LoadVector256(pFloat + i);
                accFloat = Avx.Add(Avx.Multiply(accFloat, scaleFloat), fv);

                Vector128<uint> vLo = Sse2.LoadVector128(pInt + i);
                accInt = Sse2.Xor(Sse2.Add(accInt, vLo), addConst);
            }
        }

        ulong sum = 0;
        for (int k = 0; k < 8; k++)
        {
            sum = (sum * 1315423911u) ^ (uint)BitConverter.SingleToInt32Bits(accFloat.GetElement(k));
        }
        for (int k = 0; k < 4; k++)
        {
            sum ^= ((ulong)accInt.GetElement(k) << (k * 8));
        }
        return sum;
    }

    private static unsafe ulong ComputeSse2Pass(uint* pInt, int uintCount, float* pFloat, int floatCount, int rounds)
    {
        Vector128<uint> accInt = Vector128.Create(0x13579BDFu, 0x2468ACE0u, 0xA5A5A5A5u, 0x5A5A5A5Au);
        Vector128<uint> xorConst = Vector128.Create(0x9E3779B1u);
        Vector128<float> accFloat = Vector128.Create(1.0f);
        Vector128<float> scaleFloat = Vector128.Create(0.9999847412109375f);

        int vecLen = uintCount & ~3;
        for (int r = 0; r < rounds; r++)
        {
            for (int i = 0; i < vecLen; i += 4)
            {
                Vector128<uint> v = Sse2.LoadVector128(pInt + i);
                accInt = Sse2.Xor(Sse2.Add(accInt, v), Sse2.ShiftRightLogical(v, 5));
                accInt = Sse2.Add(accInt, xorConst);

                Vector128<float> fv = Sse.LoadVector128(pFloat + i);
                accFloat = Sse.Add(Sse.Multiply(accFloat, scaleFloat), fv);
            }
        }

        ulong sum = 0;
        for (int k = 0; k < 4; k++)
        {
            sum = (sum * 1315423911u) ^ accInt.GetElement(k) ^ (uint)BitConverter.SingleToInt32Bits(accFloat.GetElement(k));
        }
        return sum;
    }

    private static unsafe ulong ComputeScalarPass(uint* pInt, int uintCount, float* pFloat, int floatCount, int rounds)
    {
        ulong acc = 0x13579BDF2468ACE0UL;
        double facc = 1.0;
        for (int r = 0; r < rounds; r++)
        {
            for (int i = 0; i < uintCount; i++)
            {
                uint v = pInt[i];
                acc = ((acc << 5) | (acc >> 59)) ^ (v * 0x9E3779B1u);
                facc = facc * 0.9999847412109375 + pFloat[i];
            }
        }
        return acc ^ (ulong)BitConverter.DoubleToInt64Bits(facc);
    }

    private static unsafe void RunRamStress(Options opts)
    {
        var memStatus = new MEMORYSTATUSEX { dwLength = (uint)Marshal.SizeOf<MEMORYSTATUSEX>() };
        ulong freeMB = 2048;
        if (GlobalMemoryStatusEx(ref memStatus))
        {
            freeMB = memStatus.ullAvailPhys / (1024UL * 1024UL);
        }

        // Reserve at least 512 MB for OS stability
        ulong maxSafeMB = freeMB > 768 ? freeMB - 512 : Math.Max(256UL, freeMB / 2);
        ulong targetMB = Math.Clamp((freeMB * (ulong)opts.RamPercent) / 100UL, 256UL, maxSafeMB);

        const int blockBytes = 256 * 1024 * 1024; // 256 MB blocks
        const int fallbackBlockBytes = 64 * 1024 * 1024; // 64 MB fallback
        int blockCount = Math.Max(1, (int)(targetMB / 256UL));

        var blocks = new List<(IntPtr Ptr, int SizeBytes)>(blockCount);
        try
        {
            for (int b = 0; b < blockCount; b++)
            {
                try
                {
                    IntPtr ptr = Marshal.AllocHGlobal(blockBytes);
                    blocks.Add((ptr, blockBytes));
                }
                catch (OutOfMemoryException)
                {
                    break;
                }
            }

            if (blocks.Count == 0)
            {
                // Fallback to single 64 MB block
                blocks.Add((Marshal.AllocHGlobal(fallbackBlockBytes), fallbackBlockBytes));
            }

            long totalAllocatedBytes = 0;
            foreach (var block in blocks)
            {
                totalAllocatedBytes += block.SizeBytes;
            }
            long testedMB = totalAllocatedBytes / (1024L * 1024L);

            ulong[] patterns =
            [
                0xAAAAAAAAAAAAAAAAUL,
                0x5555555555555555UL,
                0xFF00FF00FF00FF00UL,
                0x0F0F0F0F0F0F0F0FUL,
            ];

            long bytesWritten = 0;
            long bytesRead = 0;
            long totalErrors = 0;
            int threadCount = Math.Min(opts.Threads, Math.Max(1, blocks.Count));

            var workers = new Thread[threadCount];
            for (int t = 0; t < threadCount; t++)
            {
                int workerId = t;
                workers[t] = new Thread(() =>
                {
                    int patternIdx = workerId % patterns.Length;

                    while (!_stopRequested)
                    {
                        ulong basePattern = patterns[patternIdx];
                        patternIdx = (patternIdx + 1) % patterns.Length;

                        for (int b = workerId; b < blocks.Count && !_stopRequested; b += threadCount)
                        {
                            var block = blocks[b];
                            ulong* ptr = (ulong*)block.Ptr.ToPointer();
                            int ulongsPerBlock = block.SizeBytes / sizeof(ulong);

                            // Write pass
                            for (int i = 0; i < ulongsPerBlock; i++)
                            {
                                ptr[i] = basePattern ^ (ulong)i;
                            }
                            Interlocked.Add(ref bytesWritten, block.SizeBytes);

                            if (_stopRequested) break;

                            // Verify pass
                            for (int i = 0; i < ulongsPerBlock; i++)
                            {
                                ulong expected = basePattern ^ (ulong)i;
                                if (ptr[i] != expected)
                                {
                                    Interlocked.Increment(ref totalErrors);
                                }
                            }
                            Interlocked.Add(ref bytesRead, block.SizeBytes);
                        }
                    }
                })
                {
                    IsBackground = true,
                    Name = $"RamStress-{workerId}",
                };
                workers[t].Start();
            }

            long lastWritten = 0;
            long lastRead = 0;
            var tickWatch = Stopwatch.StartNew();

            while (!_stopRequested)
            {
                Thread.Sleep(500);
                if (_stopRequested) break;

                double elapsedSec = Math.Max(0.05, tickWatch.Elapsed.TotalSeconds);
                tickWatch.Restart();

                long curWritten = Interlocked.Read(ref bytesWritten);
                long curRead = Interlocked.Read(ref bytesRead);
                long errors = Interlocked.Read(ref totalErrors);

                double writeGBs = Math.Round(((curWritten - lastWritten) / (1024.0 * 1024.0 * 1024.0)) / elapsedSec, 2);
                double readGBs = Math.Round(((curRead - lastRead) / (1024.0 * 1024.0 * 1024.0)) / elapsedSec, 2);

                lastWritten = curWritten;
                lastRead = curRead;

                EmitJson(new
                {
                    mode = "ram",
                    testedMB,
                    writeGBs,
                    readGBs,
                    errors,
                    detail = $"RAM {testedMB} MB — Escrita {writeGBs:F2} GB/s | Leitura {readGBs:F2} GB/s | {errors} erros",
                });
            }

            foreach (var w in workers)
            {
                w.Join(500);
            }
        }
        finally
        {
            foreach (var block in blocks)
            {
                Marshal.FreeHGlobal(block.Ptr);
            }
        }
    }

    private static void EmitJson(object payload)
    {
        Console.WriteLine(JsonSerializer.Serialize(payload, JsonOptions));
        Console.Out.Flush();
    }
}
