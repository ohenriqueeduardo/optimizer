using System.Buffers;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.Win32.SafeHandles;

namespace HqDiskBench;

internal static class Program
{
    private const uint GenericRead = 0x80000000;
    private const uint GenericWrite = 0x40000000;
    private const uint FileShareNone = 0;
    private const uint CreateAlways = 2;
    private const uint OpenExisting = 3;
    private const uint FileFlagWriteThrough = 0x80000000;
    private const uint FileFlagOverlapped = 0x40000000;
    private const uint FileFlagNoBuffering = 0x20000000;
    private const int AlignmentBytes = 4096;

    // Pass duration cap in seconds so 4K random passes complete deterministically even on slow HDDs
    private const double SequentialPassDurationSec = 3.0;
    private const double RandomPassDurationSec = 3.0;

    private sealed record ProfileSpec(
        string Id,
        string Label,
        int BlockSize,
        int QueueDepth,
        int Threads,
        bool IsRandom
    );

    private sealed record Options(
        string DriveRoot,
        long SizeBytes,
        int Passes,
        string Profile
    );

    private static readonly ProfileSpec[] AllProfiles =
    [
        new("seq1m_q8t1", "SEQ1M Q8T1", 1024 * 1024, 8, 1, false),
        new("seq128k_q32t1", "SEQ128K Q32T1", 128 * 1024, 32, 1, false),
        new("rnd4k_q32t16", "RND4K Q32T16", 4096, 32, 16, true),
        new("rnd4k_q1t1", "RND4K Q1T1", 4096, 1, 1, true),
    ];

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
    };

    private static readonly object StdoutLock = new();
    private static readonly CancellationTokenSource Cts = new();

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern SafeFileHandle CreateFileW(
        string lpFileName,
        uint dwDesiredAccess,
        uint dwShareMode,
        IntPtr lpSecurityAttributes,
        uint dwCreationDisposition,
        uint dwFlagsAndAttributes,
        IntPtr hTemplateFile
    );

    private sealed unsafe class AlignedNativeMemoryManager : MemoryManager<byte>
    {
        private byte* _ptr;
        private readonly int _length;

        public AlignedNativeMemoryManager(int length, int alignment)
        {
            _length = length;
            _ptr = (byte*)NativeMemory.AlignedAlloc((nuint)length, (nuint)alignment);
        }

        public override Span<byte> GetSpan() => new(_ptr, _length);

        public override MemoryHandle Pin(int elementIndex = 0)
        {
            if ((uint)elementIndex > (uint)_length)
                throw new ArgumentOutOfRangeException(nameof(elementIndex));
            return new MemoryHandle(_ptr + elementIndex);
        }

        public override void Unpin()
        {
        }

        protected override void Dispose(bool disposing)
        {
            if (_ptr != null)
            {
                NativeMemory.AlignedFree(_ptr);
                _ptr = null;
            }
        }
    }

    public static async Task<int> Main(string[] args)
    {
        Options opts;
        try
        {
            opts = ParseArgs(args);
        }
        catch (Exception ex)
        {
            EmitJson(new { type = "error", message = $"Parâmetros inválidos: {ex.Message}" });
            return 2;
        }

        Console.CancelKeyPress += (_, e) =>
        {
            e.Cancel = true;
            Cts.Cancel();
        };

        var stdinWatcher = new Thread(() =>
        {
            try
            {
                while (!Cts.IsCancellationRequested && Console.In.Read() != -1)
                {
                }
            }
            catch
            {
                // Ignorar erro de pipe
            }
            Cts.Cancel();
        })
        {
            IsBackground = true,
            Name = "StdinWatcher",
        };
        stdinWatcher.Start();

        string benchFilePath = Path.Combine(opts.DriveRoot, ".hqbench.tmp");
        ProfileSpec[] profiles = opts.Profile == "all"
            ? AllProfiles
            : AllProfiles.Where(p => p.Id == opts.Profile).ToArray();

        if (profiles.Length == 0)
        {
            EmitJson(new { type = "error", message = $"Perfil de benchmark inválido: {opts.Profile}" });
            return 2;
        }

        try
        {
            // Clean any stale temp file first
            TryDeleteFile(benchFilePath);

            // Pre-allocate and initialize physical clusters with non-zero pseudo-random data
            EmitJson(new
            {
                type = "progress",
                profile = profiles[0].Id,
                label = profiles[0].Label,
                phase = "prepare",
                pass = 0,
                totalPasses = opts.Passes,
                percent = 0,
                readMBs = 0.0,
                writeMBs = 0.0,
            });

            await InitializeBenchFileAsync(benchFilePath, opts.SizeBytes, Cts.Token);

            var completedResults = new List<object>();

            for (int idx = 0; idx < profiles.Length; idx++)
            {
                Cts.Token.ThrowIfCancellationRequested();
                ProfileSpec spec = profiles[idx];

                double writeMBs = await RunBenchmarkPhaseAsync(
                    benchFilePath,
                    opts.SizeBytes,
                    spec,
                    isWrite: true,
                    opts.Passes,
                    idx,
                    profiles.Length,
                    Cts.Token
                );

                double readMBs = await RunBenchmarkPhaseAsync(
                    benchFilePath,
                    opts.SizeBytes,
                    spec,
                    isWrite: false,
                    opts.Passes,
                    idx,
                    profiles.Length,
                    Cts.Token
                );

                var profileObj = new
                {
                    type = "profile",
                    profile = spec.Id,
                    label = spec.Label,
                    readMBs = Math.Round(readMBs, 2),
                    writeMBs = Math.Round(writeMBs, 2),
                };

                completedResults.Add(new
                {
                    profile = spec.Id,
                    label = spec.Label,
                    readMBs = Math.Round(readMBs, 2),
                    writeMBs = Math.Round(writeMBs, 2),
                });

                EmitJson(profileObj);
            }

            EmitJson(new { type = "done", results = completedResults });
            return 0;
        }
        catch (OperationCanceledException)
        {
            EmitJson(new { type = "error", message = "Benchmark de disco cancelado." });
            return 1;
        }
        catch (Exception ex)
        {
            EmitJson(new { type = "error", message = $"Falha ao executar benchmark de disco: {ex.Message}" });
            return 1;
        }
        finally
        {
            TryDeleteFile(benchFilePath);
        }
    }

    private static Options ParseArgs(string[] args)
    {
        string drive = "";
        long sizeMb = 1024;
        int passes = 3;
        string profile = "all";

        for (int i = 0; i < args.Length; i++)
        {
            string arg = args[i];
            if (arg == "--drive" && i + 1 < args.Length)
            {
                drive = args[++i].Trim();
            }
            else if (arg == "--size-mb" && i + 1 < args.Length)
            {
                if (!long.TryParse(args[++i], out sizeMb))
                {
                    throw new ArgumentException("Valor inválido para --size-mb.");
                }
            }
            else if (arg == "--passes" && i + 1 < args.Length)
            {
                if (!int.TryParse(args[++i], out passes))
                {
                    throw new ArgumentException("Valor inválido para --passes.");
                }
            }
            else if (arg == "--profile" && i + 1 < args.Length)
            {
                profile = args[++i].Trim().ToLowerInvariant();
            }
        }

        if (string.IsNullOrWhiteSpace(drive))
        {
            throw new ArgumentException("Argumento --drive é obrigatório.");
        }

        string driveRoot = NormalizeDriveRoot(drive);

        if (sizeMb is not (256 or 1024 or 4096))
        {
            throw new ArgumentException("--size-mb deve ser 256, 1024 ou 4096.");
        }

        if (passes is not (1 or 3 or 5))
        {
            throw new ArgumentException("--passes deve ser 1, 3 ou 5.");
        }

        return new Options(driveRoot, sizeMb * 1024L * 1024L, passes, profile);
    }

    private static string NormalizeDriveRoot(string input)
    {
        string trimmed = input.Trim();
        if (trimmed.Length == 1 && char.IsLetter(trimmed[0]))
        {
            return $"{char.ToUpperInvariant(trimmed[0])}:\\";
        }
        if (trimmed.Length == 2 && char.IsLetter(trimmed[0]) && trimmed[1] == ':')
        {
            return $"{char.ToUpperInvariant(trimmed[0])}:\\";
        }
        if (trimmed.Length == 3 && char.IsLetter(trimmed[0]) && trimmed[1] == ':' && (trimmed[2] == '\\' || trimmed[2] == '/'))
        {
            return $"{char.ToUpperInvariant(trimmed[0])}:\\";
        }
        throw new ArgumentException($"Unidade inválida: {input}");
    }

    private static SafeFileHandle OpenDirectAsyncHandle(string path, uint desiredAccess, uint creationDisposition)
    {
        uint flags = FileFlagOverlapped | FileFlagWriteThrough | FileFlagNoBuffering;
        SafeFileHandle handle = CreateFileW(
            path,
            desiredAccess,
            FileShareNone,
            IntPtr.Zero,
            creationDisposition,
            flags,
            IntPtr.Zero
        );

        if (!handle.IsInvalid)
        {
            return handle;
        }

        int err = Marshal.GetLastWin32Error();
        handle.Dispose();

        // Fallback if NO_BUFFERING is rejected by a virtual/emulated volume
        if (err == 87 || err == 1)
        {
            SafeFileHandle fallback = CreateFileW(
                path,
                desiredAccess,
                FileShareNone,
                IntPtr.Zero,
                creationDisposition,
                FileFlagOverlapped | FileFlagWriteThrough,
                IntPtr.Zero
            );
            if (!fallback.IsInvalid)
            {
                return fallback;
            }
            int fallbackErr = Marshal.GetLastWin32Error();
            fallback.Dispose();
            throw new IOException($"Erro Win32 {fallbackErr} ao abrir arquivo de benchmark.");
        }

        if (err == 5)
        {
            throw new IOException($"Acesso negado ao gravar em {path}. Execute o aplicativo como Administrador para testar esta unidade.");
        }

        throw new IOException($"Erro Win32 {err} ao abrir arquivo de benchmark.");
    }

    private static async Task InitializeBenchFileAsync(string path, long sizeBytes, CancellationToken token)
    {
        const int blockSize = 1024 * 1024;
        const int queueDepth = 8;

        using SafeFileHandle handle = OpenDirectAsyncHandle(path, GenericWrite, CreateAlways);
        RandomAccess.SetLength(handle, sizeBytes);

        var buffers = new AlignedNativeMemoryManager[queueDepth];
        var inFlight = new List<Task>(queueDepth);
        try
        {
            for (int i = 0; i < queueDepth; i++)
            {
                buffers[i] = new AlignedNativeMemoryManager(blockSize, AlignmentBytes);
                FillPseudoRandom(buffers[i].GetSpan(), (ulong)(0x9E3779B97F4A7C15UL + (ulong)i * 1337UL));
            }

            long totalBlocks = sizeBytes / blockSize;
            long nextBlock = 0;
            long completedBlocks = 0;
            var progressSw = Stopwatch.StartNew();

            while (nextBlock < totalBlocks || inFlight.Count > 0)
            {
                token.ThrowIfCancellationRequested();

                while (inFlight.Count < queueDepth && nextBlock < totalBlocks)
                {
                    int slot = (int)(nextBlock % queueDepth);
                    long offset = nextBlock * blockSize;
                    nextBlock++;
                    inFlight.Add(RandomAccess.WriteAsync(handle, buffers[slot].Memory, offset, token).AsTask());
                }

                if (inFlight.Count > 0)
                {
                    Task finished = await Task.WhenAny(inFlight);
                    inFlight.Remove(finished);
                    await finished;
                    completedBlocks++;

                    if (progressSw.ElapsedMilliseconds >= 500)
                    {
                        progressSw.Restart();
                        int prepPct = Math.Clamp((int)Math.Round((completedBlocks / (double)totalBlocks) * 10.0), 0, 10);
                        EmitJson(new
                        {
                            type = "progress",
                            profile = "prepare",
                            label = "Preparando arquivo de teste",
                            phase = "prepare",
                            pass = 0,
                            totalPasses = 0,
                            percent = prepPct,
                            readMBs = 0.0,
                            writeMBs = 0.0,
                        });
                    }
                }
            }

            RandomAccess.FlushToDisk(handle);
        }
        catch
        {
            await DrainAndDisposeBuffersAsync(inFlight, buffers);
            throw;
        }

        await DrainAndDisposeBuffersAsync(inFlight, buffers);
    }

    private static async Task<double> RunBenchmarkPhaseAsync(
        string path,
        long sizeBytes,
        ProfileSpec spec,
        bool isWrite,
        int passes,
        int profileIndex,
        int totalProfiles,
        CancellationToken token)
    {
        double totalMBs = 0.0;
        uint access = isWrite ? GenericWrite : GenericRead;

        using SafeFileHandle handle = OpenDirectAsyncHandle(path, access, OpenExisting);

        for (int pass = 1; pass <= passes; pass++)
        {
            token.ThrowIfCancellationRequested();

            double passMBs = await RunSinglePassAsync(
                handle,
                sizeBytes,
                spec,
                isWrite,
                token
            );

            totalMBs += passMBs;

            double phaseFraction = ((profileIndex * 2) + (isWrite ? 0 : 1) + ((double)pass / passes)) / (totalProfiles * 2.0);
            int percent = Math.Clamp(10 + (int)Math.Round(phaseFraction * 89.0), 10, 99);

            EmitJson(new
            {
                type = "progress",
                profile = spec.Id,
                label = spec.Label,
                phase = isWrite ? "write" : "read",
                pass,
                totalPasses = passes,
                percent,
                readMBs = isWrite ? 0.0 : Math.Round(totalMBs / pass, 2),
                writeMBs = isWrite ? Math.Round(totalMBs / pass, 2) : 0.0,
            });
        }

        if (isWrite)
        {
            RandomAccess.FlushToDisk(handle);
        }

        return totalMBs / passes;
    }

    private static async Task<double> RunSinglePassAsync(
        SafeFileHandle handle,
        long sizeBytes,
        ProfileSpec spec,
        bool isWrite,
        CancellationToken token)
    {
        long totalBlocks = Math.Max(1L, sizeBytes / spec.BlockSize);
        long nextSeqBlock = 0;
        long totalBytesTransferred = 0;
        double targetDurationSec = spec.IsRandom ? RandomPassDurationSec : SequentialPassDurationSec;

        using var passCts = CancellationTokenSource.CreateLinkedTokenSource(token);
        var sw = Stopwatch.StartNew();

        var workerTasks = new Task[spec.Threads];

        for (int t = 0; t < spec.Threads; t++)
        {
            int threadId = t;
            workerTasks[t] = Task.Run(async () =>
            {
                var buffers = new AlignedNativeMemoryManager[spec.QueueDepth];
                var tasks = new List<Task>(spec.QueueDepth);
                var slots = new List<int>(spec.QueueDepth);

                try
                {
                    for (int q = 0; q < spec.QueueDepth; q++)
                    {
                        buffers[q] = new AlignedNativeMemoryManager(spec.BlockSize, AlignmentBytes);
                        if (isWrite)
                        {
                            FillPseudoRandom(
                                buffers[q].GetSpan(),
                                (ulong)(0x517CC1B727220A95UL ^ (ulong)((threadId + 1) * 1000 + q))
                            );
                        }
                    }

                    ulong rngState = (ulong)(0xA5A5A5A512345678UL ^ (ulong)((threadId + 1) * 7919));

                    void EnqueueNext(int slot)
                    {
                        long blockIdx;
                        if (spec.IsRandom)
                        {
                            rngState ^= rngState >> 12;
                            rngState ^= rngState << 25;
                            rngState ^= rngState >> 27;
                            ulong randVal = rngState * 0x2545F4914F6CDD1DUL;
                            blockIdx = (long)(randVal % (ulong)totalBlocks);
                        }
                        else
                        {
                            blockIdx = (Interlocked.Increment(ref nextSeqBlock) - 1) % totalBlocks;
                        }

                        long offset = blockIdx * spec.BlockSize;
                        Task ioTask = isWrite
                            ? RandomAccess.WriteAsync(handle, buffers[slot].Memory, offset, passCts.Token).AsTask()
                            : RandomAccess.ReadAsync(handle, buffers[slot].Memory, offset, passCts.Token).AsTask();

                        tasks.Add(ioTask);
                        slots.Add(slot);
                    }

                    for (int q = 0; q < spec.QueueDepth; q++)
                    {
                        if (sw.Elapsed.TotalSeconds >= targetDurationSec || passCts.IsCancellationRequested)
                            break;
                        EnqueueNext(q);
                    }

                    while (tasks.Count > 0)
                    {
                        Task finished = await Task.WhenAny(tasks);
                        int finishedIdx = tasks.IndexOf(finished);
                        int freedSlot = slots[finishedIdx];
                        int lastIdx = tasks.Count - 1;
                        if (finishedIdx != lastIdx)
                        {
                            tasks[finishedIdx] = tasks[lastIdx];
                            slots[finishedIdx] = slots[lastIdx];
                        }
                        tasks.RemoveAt(lastIdx);
                        slots.RemoveAt(lastIdx);

                        await finished;
                        Interlocked.Add(ref totalBytesTransferred, spec.BlockSize);

                        bool timeReached = sw.Elapsed.TotalSeconds >= targetDurationSec;
                        bool coveredOneFullSweep = spec.IsRandom || Interlocked.Read(ref nextSeqBlock) >= totalBlocks;

                        if ((!timeReached || !coveredOneFullSweep) && !passCts.IsCancellationRequested)
                        {
                            // For sequential profiles, ensure at least 1 full pass OR targetDurationSec,
                            // capped at 12s to avoid stalling very slow drives on 4096 MB.
                            if (!spec.IsRandom && sw.Elapsed.TotalSeconds >= 12.0)
                            {
                                continue;
                            }
                            EnqueueNext(freedSlot);
                        }
                    }
                }
                catch
                {
                    await DrainAndDisposeBuffersAsync(tasks, buffers);
                    throw;
                }

                await DrainAndDisposeBuffersAsync(tasks, buffers);
            }, passCts.Token);
        }

        await Task.WhenAll(workerTasks);
        sw.Stop();

        double elapsedSec = Math.Max(0.001, sw.Elapsed.TotalSeconds);
        return (totalBytesTransferred / 1_000_000.0) / elapsedSec;
    }

    private static async Task DrainAndDisposeBuffersAsync(
        List<Task> remainingTasks,
        AlignedNativeMemoryManager[] buffers)
    {
        if (remainingTasks.Count > 0)
        {
            try
            {
                await Task.WhenAll(remainingTasks);
            }
            catch
            {
                // Drain all pending overlapped I/O before freeing aligned native pointers
            }
        }

        foreach (var buf in buffers)
        {
            if (buf is not null)
            {
                ((IDisposable)buf).Dispose();
            }
        }
    }

    private static void FillPseudoRandom(Span<byte> span, ulong seed)
    {
        ulong x = seed == 0 ? 0x9E3779B97F4A7C15UL : seed;
        var ulongSpan = MemoryMarshal.Cast<byte, ulong>(span);
        for (int i = 0; i < ulongSpan.Length; i++)
        {
            x ^= x >> 12;
            x ^= x << 25;
            x ^= x >> 27;
            ulongSpan[i] = x * 0x2545F4914F6CDD1DUL;
        }
    }

    private static void TryDeleteFile(string path)
    {
        try
        {
            if (File.Exists(path))
            {
                File.Delete(path);
            }
        }
        catch
        {
            // Ignorar falhas de limpeza
        }
    }

    private static void EmitJson(object payload)
    {
        string line = JsonSerializer.Serialize(payload, JsonOptions);
        lock (StdoutLock)
        {
            Console.Out.WriteLine(line);
            Console.Out.Flush();
        }
    }
}
