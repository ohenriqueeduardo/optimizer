using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Management;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading;
using System.Threading.Tasks;
using LibreHardwareMonitor.Hardware;
using Microsoft.Win32;

namespace HqSensorDaemon;

internal sealed class SensorReadingDto
{
    [JsonPropertyName("id")]
    public string Id { get; set; } = string.Empty;

    [JsonPropertyName("deviceId")]
    public string DeviceId { get; set; } = string.Empty;

    [JsonPropertyName("deviceName")]
    public string DeviceName { get; set; } = string.Empty;

    [JsonPropertyName("deviceType")]
    public string DeviceType { get; set; } = "other";

    [JsonPropertyName("name")]
    public string Name { get; set; } = string.Empty;

    [JsonPropertyName("category")]
    public string Category { get; set; } = "other";

    [JsonPropertyName("value")]
    public double Value { get; set; }

    [JsonPropertyName("unit")]
    public string Unit { get; set; } = string.Empty;

    [JsonPropertyName("throttled")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public bool? Throttled { get; set; }
}

internal sealed class SensorSnapshotDto
{
    [JsonPropertyName("ts")]
    public long Ts { get; set; }

    [JsonPropertyName("pawnIoStatus")]
    public string PawnIoStatus { get; set; } = "unknown";

    [JsonPropertyName("sensors")]
    public List<SensorReadingDto> Sensors { get; set; } = new();
}

internal sealed class UpdateVisitor : IVisitor
{
    public void VisitComputer(IComputer computer) => computer.Traverse(this);

    public void VisitHardware(IHardware hardware)
    {
        hardware.Update();
        foreach (IHardware subHardware in hardware.SubHardware)
        {
            subHardware.Update();
        }
    }

    public void VisitSensor(ISensor sensor) { }
    public void VisitParameter(IParameter parameter) { }
}

internal static class Program
{
    private const int SampleIntervalMs = 500;

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        WriteIndented = false,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    private static readonly CancellationTokenSource ShutdownCts = new();

    private static PerformanceCounter? _cpuLoadCounter;
    private static PerformanceCounter? _cpuPerfCounter;
    private static PerformanceCounter? _memAvailMbCounter;
    private static double _totalMemoryGb;
    private static double _cpuBaseClockMhz;
    private static string _cpuFallbackName = "CPU";
    private static string? _nvidiaSmiPath;
    private static DateTime _lastNvidiaPollUtc = DateTime.MinValue;
    private static List<SensorReadingDto> _cachedNvidiaSensors = new();

    public static int Main(string[] args)
    {
        Console.OutputEncoding = Encoding.UTF8;
        Console.CancelKeyPress += (_, e) =>
        {
            e.Cancel = true;
            ShutdownCts.Cancel();
        };
        AppDomain.CurrentDomain.ProcessExit += (_, _) => ShutdownCts.Cancel();

        if (Console.IsInputRedirected)
        {
            _ = Task.Run(async () =>
            {
                try
                {
                    while (await Console.In.ReadLineAsync().ConfigureAwait(false) is not null)
                    {
                        // Keep draining stdin until parent closes pipe
                    }
                }
                catch
                {
                    // Ignore pipe errors on shutdown
                }
                finally
                {
                    ShutdownCts.Cancel();
                }
            });
        }

        Computer? computer = null;
        bool lhmOpenFailed = false;
        bool pawnIoServicePresent = IsPawnIoInstalled();

        try
        {
            computer = new Computer
            {
                IsCpuEnabled = true,
                IsGpuEnabled = true,
                IsMemoryEnabled = true,
                IsMotherboardEnabled = true,
                IsControllerEnabled = true,
                IsStorageEnabled = true
            };
            computer.Open();
        }
        catch
        {
            lhmOpenFailed = true;
            try
            {
                computer?.Close();
            }
            catch
            {
                // Ignore cleanup failure
            }
            computer = null;
        }

        InitFallbackCounters();
        _nvidiaSmiPath = FindNvidiaSmi();

        var visitor = new UpdateVisitor();
        var stopwatch = Stopwatch.StartNew();
        long nextTickMs = 0;

        while (!ShutdownCts.IsCancellationRequested)
        {
            long nowMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            var sensors = new List<SensorReadingDto>();
            var existingIds = new HashSet<string>(StringComparer.Ordinal);
            bool hasRing0Sensors = false;
            bool hasGpuSensors = false;

            if (computer is not null)
            {
                try
                {
                    computer.Accept(visitor);
                    foreach (IHardware hardware in computer.Hardware)
                    {
                        CollectHardwareSensors(hardware, sensors, existingIds, ref hasRing0Sensors, ref hasGpuSensors);
                    }
                }
                catch
                {
                    lhmOpenFailed = true;
                }
            }

            string pawnIoStatus = DeterminePawnIoStatus(hasRing0Sensors, lhmOpenFailed, pawnIoServicePresent);

            if (!hasRing0Sensors)
            {
                CollectFallbackSystemSensors(sensors, existingIds);
            }

            if (!hasGpuSensors && _nvidiaSmiPath is not null)
            {
                CollectNvidiaSmiSensors(sensors, existingIds);
            }

            var snapshot = new SensorSnapshotDto
            {
                Ts = nowMs,
                PawnIoStatus = pawnIoStatus,
                Sensors = sensors
            };

            string line = JsonSerializer.Serialize(snapshot, JsonOptions);
            Console.Out.WriteLine(line);
            Console.Out.Flush();

            nextTickMs += SampleIntervalMs;
            long remainingMs = nextTickMs - stopwatch.ElapsedMilliseconds;
            if (remainingMs > 0)
            {
                ShutdownCts.Token.WaitHandle.WaitOne((int)Math.Min(remainingMs, SampleIntervalMs));
            }
            else if (remainingMs < -SampleIntervalMs * 2)
            {
                // Re-sync if system slept or stalled
                nextTickMs = stopwatch.ElapsedMilliseconds;
            }
        }

        try
        {
            computer?.Close();
        }
        catch
        {
            // Ignore shutdown errors
        }

        _cpuLoadCounter?.Dispose();
        _cpuPerfCounter?.Dispose();
        _memAvailMbCounter?.Dispose();

        return 0;
    }

    private static bool IsPawnIoInstalled()
    {
        try
        {
            using RegistryKey? svcKey = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Services\PawnIO");
            if (svcKey is not null)
            {
                return true;
            }

            string programFiles = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            if (!string.IsNullOrEmpty(programFiles) && Directory.Exists(Path.Combine(programFiles, "PawnIO")))
            {
                return true;
            }
        }
        catch
        {
            // Ignore registry/fs access errors
        }

        return false;
    }

    private static string DeterminePawnIoStatus(bool hasRing0Sensors, bool lhmOpenFailed, bool pawnIoServicePresent)
    {
        if (hasRing0Sensors)
        {
            return "active";
        }
        if (lhmOpenFailed || pawnIoServicePresent)
        {
            return "blocked";
        }
        return "missing";
    }

    private static void CollectHardwareSensors(
        IHardware hardware,
        List<SensorReadingDto> output,
        HashSet<string> existingIds,
        ref bool hasRing0Sensors,
        ref bool hasGpuSensors)
    {
        string deviceType = MapDeviceType(hardware.HardwareType);
        string deviceId = hardware.Identifier.ToString();
        string deviceName = string.IsNullOrWhiteSpace(hardware.Name) ? "Desconhecido" : hardware.Name.Trim();

        foreach (ISensor sensor in hardware.Sensors)
        {
            if (!sensor.Value.HasValue)
            {
                continue;
            }

            double rawVal = sensor.Value.Value;
            if (!double.IsFinite(rawVal))
            {
                continue;
            }

            var (category, unit) = MapCategoryAndUnit(sensor.SensorType);
            double value = sensor.SensorType == SensorType.SmallData
                ? Math.Round(rawVal, 2)
                : Math.Round(rawVal, 2);

            string id = sensor.Identifier.ToString();
            if (!existingIds.Add(id))
            {
                continue;
            }

            if (hardware.HardwareType == HardwareType.Cpu &&
                (sensor.SensorType == SensorType.Temperature ||
                 sensor.SensorType == SensorType.Clock ||
                 sensor.SensorType == SensorType.Power ||
                 sensor.SensorType == SensorType.Voltage))
            {
                hasRing0Sensors = true;
            }
            else if (hardware.HardwareType is HardwareType.Motherboard or HardwareType.SuperIO)
            {
                hasRing0Sensors = true;
            }

            if (hardware.HardwareType is HardwareType.GpuNvidia or HardwareType.GpuAmd or HardwareType.GpuIntel)
            {
                hasGpuSensors = true;
            }

            bool? throttled = null;
            if ((deviceType == "cpu" || deviceType == "gpu") &&
                (sensor.Name.Contains("Throttling", StringComparison.OrdinalIgnoreCase) ||
                 sensor.Name.Contains("Power Limit", StringComparison.OrdinalIgnoreCase)) &&
                value > 0)
            {
                throttled = true;
            }

            output.Add(new SensorReadingDto
            {
                Id = id,
                DeviceId = deviceId,
                DeviceName = deviceName,
                DeviceType = deviceType,
                Name = sensor.Name,
                Category = category,
                Value = value,
                Unit = unit,
                Throttled = throttled
            });
        }

        foreach (IHardware sub in hardware.SubHardware)
        {
            CollectHardwareSensors(sub, output, existingIds, ref hasRing0Sensors, ref hasGpuSensors);
        }
    }

    private static string MapDeviceType(HardwareType type) => type switch
    {
        HardwareType.Cpu => "cpu",
        HardwareType.GpuNvidia or HardwareType.GpuAmd or HardwareType.GpuIntel => "gpu",
        HardwareType.Memory => "memory",
        HardwareType.Motherboard or HardwareType.SuperIO => "motherboard",
        HardwareType.Storage => "storage",
        HardwareType.Cooler or HardwareType.EmbeddedController or HardwareType.Psu or HardwareType.Battery => "controller",
        _ => "other"
    };

    private static (string Category, string Unit) MapCategoryAndUnit(SensorType type) => type switch
    {
        SensorType.Temperature => ("temperature", "°C"),
        SensorType.Voltage => ("voltage", "V"),
        SensorType.Power => ("power", "W"),
        SensorType.Fan => ("fan", "RPM"),
        SensorType.Clock => ("clock", "MHz"),
        SensorType.Load => ("load", "%"),
        SensorType.Data => ("data", "GB"),
        SensorType.SmallData => ("data", "MB"),
        SensorType.Throughput => ("throughput", "B/s"),
        _ => ("other", string.Empty)
    };

    private static void InitFallbackCounters()
    {
        try
        {
            _cpuLoadCounter = new PerformanceCounter("Processor Information", "% Processor Utility", "_Total", true);
            _cpuLoadCounter.NextValue();
        }
        catch
        {
            try
            {
                _cpuLoadCounter?.Dispose();
                _cpuLoadCounter = new PerformanceCounter("Processor", "% Processor Time", "_Total", true);
                _cpuLoadCounter.NextValue();
            }
            catch
            {
                _cpuLoadCounter = null;
            }
        }

        try
        {
            _cpuPerfCounter = new PerformanceCounter("Processor Information", "% Processor Performance", "_Total", true);
            _cpuPerfCounter.NextValue();
        }
        catch
        {
            _cpuPerfCounter = null;
        }

        try
        {
            _memAvailMbCounter = new PerformanceCounter("Memory", "Available MBytes", true);
            _memAvailMbCounter.NextValue();
        }
        catch
        {
            _memAvailMbCounter = null;
        }

        try
        {
            using var csSearcher = new ManagementObjectSearcher("SELECT TotalPhysicalMemory FROM Win32_ComputerSystem");
            foreach (ManagementBaseObject obj in csSearcher.Get())
            {
                if (obj["TotalPhysicalMemory"] is ulong bytes && bytes > 0)
                {
                    _totalMemoryGb = bytes / (1024.0 * 1024.0 * 1024.0);
                    break;
                }
            }
        }
        catch
        {
            _totalMemoryGb = 0;
        }

        try
        {
            using var cpuSearcher = new ManagementObjectSearcher("SELECT Name, MaxClockSpeed FROM Win32_Processor");
            foreach (ManagementBaseObject obj in cpuSearcher.Get())
            {
                if (obj["Name"] is string name && !string.IsNullOrWhiteSpace(name))
                {
                    _cpuFallbackName = name.Trim();
                }
                if (obj["MaxClockSpeed"] is uint maxMhz && maxMhz > 0)
                {
                    _cpuBaseClockMhz = maxMhz;
                }
                break;
            }
        }
        catch
        {
            // Ignore WMI query failure
        }
    }

    private static void CollectFallbackSystemSensors(List<SensorReadingDto> output, HashSet<string> existingIds)
    {
        if (_cpuLoadCounter is not null)
        {
            try
            {
                double cpuLoad = Math.Clamp(Math.Round(_cpuLoadCounter.NextValue(), 2), 0, 100);
                AddIfMissing(output, existingIds, new SensorReadingDto
                {
                    Id = "/pdh/cpu/0/load/total",
                    DeviceId = "/pdh/cpu/0",
                    DeviceName = _cpuFallbackName,
                    DeviceType = "cpu",
                    Name = "CPU Total (PDH)",
                    Category = "load",
                    Value = cpuLoad,
                    Unit = "%"
                });
            }
            catch
            {
                // Ignore transient PDH read failure
            }
        }

        if (_cpuPerfCounter is not null && _cpuBaseClockMhz > 0)
        {
            try
            {
                double perfPct = _cpuPerfCounter.NextValue();
                if (double.IsFinite(perfPct) && perfPct > 0)
                {
                    double effMhz = Math.Round(_cpuBaseClockMhz * (perfPct / 100.0), 0);
                    AddIfMissing(output, existingIds, new SensorReadingDto
                    {
                        Id = "/pdh/cpu/0/clock/effective",
                        DeviceId = "/pdh/cpu/0",
                        DeviceName = _cpuFallbackName,
                        DeviceType = "cpu",
                        Name = "CPU Efetivo (PDH)",
                        Category = "clock",
                        Value = effMhz,
                        Unit = "MHz"
                    });
                }
            }
            catch
            {
                // Ignore transient PDH read failure
            }
        }

        if (_memAvailMbCounter is not null)
        {
            try
            {
                double availGb = Math.Round(_memAvailMbCounter.NextValue() / 1024.0, 2);
                AddIfMissing(output, existingIds, new SensorReadingDto
                {
                    Id = "/pdh/memory/0/data/available",
                    DeviceId = "/pdh/memory/0",
                    DeviceName = "Memória do Sistema",
                    DeviceType = "memory",
                    Name = "Memória Disponível",
                    Category = "data",
                    Value = availGb,
                    Unit = "GB"
                });

                if (_totalMemoryGb > 0)
                {
                    double usedGb = Math.Max(0, Math.Round(_totalMemoryGb - availGb, 2));
                    double usedPct = Math.Clamp(Math.Round((usedGb / _totalMemoryGb) * 100.0, 2), 0, 100);
                    AddIfMissing(output, existingIds, new SensorReadingDto
                    {
                        Id = "/pdh/memory/0/data/used",
                        DeviceId = "/pdh/memory/0",
                        DeviceName = "Memória do Sistema",
                        DeviceType = "memory",
                        Name = "Memória em Uso",
                        Category = "data",
                        Value = usedGb,
                        Unit = "GB"
                    });
                    AddIfMissing(output, existingIds, new SensorReadingDto
                    {
                        Id = "/pdh/memory/0/load/usage",
                        DeviceId = "/pdh/memory/0",
                        DeviceName = "Memória do Sistema",
                        DeviceType = "memory",
                        Name = "Uso de Memória",
                        Category = "load",
                        Value = usedPct,
                        Unit = "%"
                    });
                }
            }
            catch
            {
                // Ignore transient PDH read failure
            }
        }

        // ACPI thermal zone fallback via WMI (only emits when firmware exposes valid thermal zones)
        try
        {
            using var tzSearcher = new ManagementObjectSearcher(@"root\WMI", "SELECT InstanceName, CurrentTemperature FROM MSAcpi_ThermalZoneTemperature");
            int idx = 0;
            foreach (ManagementBaseObject obj in tzSearcher.Get())
            {
                if (obj["CurrentTemperature"] is uint tenthsKelvin && tenthsKelvin > 2732)
                {
                    double celsius = Math.Round((tenthsKelvin - 2732.0) / 10.0, 1);
                    if (celsius > -20 && celsius < 150)
                    {
                        string zoneName = obj["InstanceName"]?.ToString() ?? $"Zona Térmica {idx}";
                        AddIfMissing(output, existingIds, new SensorReadingDto
                        {
                            Id = $"/wmi/acpi/thermal/{idx}",
                            DeviceId = "/wmi/acpi",
                            DeviceName = "ACPI Térmico (WMI)",
                            DeviceType = "motherboard",
                            Name = zoneName,
                            Category = "temperature",
                            Value = celsius,
                            Unit = "°C"
                        });
                        idx++;
                    }
                }
            }
        }
        catch
        {
            // MSAcpi_ThermalZoneTemperature is often unavailable or requires elevation
        }
    }

    private static string? FindNvidiaSmi()
    {
        string sysCandidate = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), "nvidia-smi.exe");
        if (File.Exists(sysCandidate))
        {
            return sysCandidate;
        }

        string? pathEnv = Environment.GetEnvironmentVariable("PATH");
        if (!string.IsNullOrEmpty(pathEnv))
        {
            foreach (string dir in pathEnv.Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries))
            {
                string candidate = Path.Combine(dir.Trim(), "nvidia-smi.exe");
                if (File.Exists(candidate))
                {
                    return candidate;
                }
            }
        }

        return null;
    }

    private static void CollectNvidiaSmiSensors(List<SensorReadingDto> output, HashSet<string> existingIds)
    {
        DateTime now = DateTime.UtcNow;
        if ((now - _lastNvidiaPollUtc).TotalMilliseconds >= 450)
        {
            _lastNvidiaPollUtc = now;
            _cachedNvidiaSensors = QueryNvidiaSmi(_nvidiaSmiPath!);
        }

        foreach (SensorReadingDto sensor in _cachedNvidiaSensors)
        {
            AddIfMissing(output, existingIds, sensor);
        }
    }

    private static List<SensorReadingDto> QueryNvidiaSmi(string exePath)
    {
        var result = new List<SensorReadingDto>();
        try
        {
            using var proc = new Process
            {
                StartInfo = new ProcessStartInfo
                {
                    FileName = exePath,
                    Arguments = "--query-gpu=index,name,temperature.gpu,utilization.gpu,memory.used,memory.total,clocks.current.graphics,power.draw,fan.speed,clocks_throttle_reasons.hw_thermal_slowdown,clocks_throttle_reasons.sw_power_cap --format=csv,noheader,nounits",
                    UseShellExecute = false,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true,
                    CreateNoWindow = true
                }
            };

            if (!proc.Start())
            {
                return result;
            }

            using var cts = new CancellationTokenSource(1000);
            Task<string> stdoutTask = proc.StandardOutput.ReadToEndAsync(cts.Token);
            Task<string> stderrTask = proc.StandardError.ReadToEndAsync(cts.Token);
            Task waitTask = proc.WaitForExitAsync(cts.Token);

            try
            {
                Task.WhenAll(stdoutTask, stderrTask, waitTask).GetAwaiter().GetResult();
            }
            catch (OperationCanceledException)
            {
                try { proc.Kill(true); } catch { }
                return result;
            }

            string stdout = stdoutTask.Result;

            foreach (string rawLine in stdout.Split('\n', StringSplitOptions.RemoveEmptyEntries))
            {
                string[] cols = rawLine.Split(',');
                if (cols.Length < 11)
                {
                    continue;
                }

                string idx = cols[0].Trim();
                string gpuName = cols[1].Trim();
                string devId = $"/nvidiasmi/gpu/{idx}";
                bool thermalThrottle = cols[9].Trim().Equals("Active", StringComparison.OrdinalIgnoreCase);
                bool powerThrottle = cols[10].Trim().Equals("Active", StringComparison.OrdinalIgnoreCase);

                TryAddNvidiaMetric(result, $"{devId}/temperature/core", devId, gpuName, "GPU Core", "temperature", cols[2], "°C", thermalThrottle ? true : null);
                TryAddNvidiaMetric(result, $"{devId}/load/core", devId, gpuName, "GPU Core", "load", cols[3], "%", null);
                TryAddNvidiaMetric(result, $"{devId}/data/vram-used", devId, gpuName, "VRAM Usada", "data", cols[4], "MB", null);
                TryAddNvidiaMetric(result, $"{devId}/data/vram-total", devId, gpuName, "VRAM Total", "data", cols[5], "MB", null);
                TryAddNvidiaMetric(result, $"{devId}/clock/core", devId, gpuName, "GPU Core", "clock", cols[6], "MHz", thermalThrottle ? true : null);
                TryAddNvidiaMetric(result, $"{devId}/power/package", devId, gpuName, "GPU Power", "power", cols[7], "W", powerThrottle ? true : null);
                TryAddNvidiaMetric(result, $"{devId}/fan/0", devId, gpuName, "GPU Fan", "fan", cols[8], "%", null);
            }
        }
        catch
        {
            // Ignore nvidia-smi errors
        }

        return result;
    }

    private static void TryAddNvidiaMetric(
        List<SensorReadingDto> output,
        string id,
        string deviceId,
        string deviceName,
        string name,
        string category,
        string rawValue,
        string unit,
        bool? throttled)
    {
        if (double.TryParse(rawValue.Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out double val) &&
            double.IsFinite(val))
        {
            output.Add(new SensorReadingDto
            {
                Id = id,
                DeviceId = deviceId,
                DeviceName = deviceName,
                DeviceType = "gpu",
                Name = name,
                Category = category,
                Value = Math.Round(val, 2),
                Unit = unit,
                Throttled = throttled
            });
        }
    }

    private static void AddIfMissing(List<SensorReadingDto> output, HashSet<string> existingIds, SensorReadingDto dto)
    {
        if (existingIds.Add(dto.Id))
        {
            output.Add(dto);
        }
    }
}
