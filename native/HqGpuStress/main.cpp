#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif

#include <windows.h>
#include <d3d12.h>
#include <dxgi1_6.h>
#include <d3dcompiler.h>
#include <wrl/client.h>

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <thread>
#include <vector>

using Microsoft::WRL::ComPtr;

namespace {

std::atomic<bool> g_stopRequested{false};

BOOL WINAPI ConsoleCtrlHandler(DWORD ctrlType) {
    switch (ctrlType) {
        case CTRL_C_EVENT:
        case CTRL_BREAK_EVENT:
        case CTRL_CLOSE_EVENT:
        case CTRL_LOGOFF_EVENT:
        case CTRL_SHUTDOWN_EVENT:
            g_stopRequested.store(true);
            return TRUE;
        default:
            return FALSE;
    }
}

void StartStdinWatcher() {
    std::thread([]() {
        while (!g_stopRequested.load()) {
            int ch = std::getchar();
            if (ch == EOF) {
                g_stopRequested.store(true);
                break;
            }
        }
    }).detach();
}

std::string WideToUtf8(const wchar_t* wide) {
    if (!wide || !*wide) return {};
    int len = WideCharToMultiByte(CP_UTF8, 0, wide, -1, nullptr, 0, nullptr, nullptr);
    if (len <= 1) return {};
    std::string out(static_cast<size_t>(len - 1), '\0');
    WideCharToMultiByte(CP_UTF8, 0, wide, -1, out.data(), len, nullptr, nullptr);
    return out;
}

std::string JsonEscape(const std::string& s) {
    std::string out;
    out.reserve(s.size() + 8);
    for (unsigned char c : s) {
        switch (c) {
            case '"': out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\b': out += "\\b"; break;
            case '\f': out += "\\f"; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default:
                if (c < 0x20) {
                    char buf[8];
                    std::snprintf(buf, sizeof(buf), "\\u%04x", c);
                    out += buf;
                } else {
                    out.push_back(static_cast<char>(c));
                }
                break;
        }
    }
    return out;
}

const char* VendorName(UINT vendorId) {
    switch (vendorId) {
        case 0x10DE: return "NVIDIA";
        case 0x1002: return "AMD";
        case 0x8086: return "Intel";
        case 0x1414: return "Microsoft";
        default: return "";
    }
}

struct AdapterEntry {
    int index = 0;
    std::string name;
    uint64_t vramMB = 0;
    uint64_t dedicatedBytes = 0;
    std::string vendor;
    ComPtr<IDXGIAdapter1> adapter;
};

std::vector<AdapterEntry> EnumerateAdapters() {
    std::vector<AdapterEntry> result;
    ComPtr<IDXGIFactory4> factory;
    if (FAILED(CreateDXGIFactory1(IID_PPV_ARGS(&factory)))) {
        return result;
    }

    ComPtr<IDXGIAdapter1> adapter;
    int idx = 0;
    for (UINT i = 0; factory->EnumAdapters1(i, &adapter) != DXGI_ERROR_NOT_FOUND; ++i) {
        DXGI_ADAPTER_DESC1 desc{};
        if (SUCCEEDED(adapter->GetDesc1(&desc))) {
            bool isSoftware = (desc.Flags & DXGI_ADAPTER_FLAG_SOFTWARE) != 0;
            if (!isSoftware) {
                AdapterEntry entry;
                entry.index = idx++;
                entry.name = WideToUtf8(desc.Description);
                entry.dedicatedBytes = static_cast<uint64_t>(desc.DedicatedVideoMemory);
                entry.vramMB = entry.dedicatedBytes / (1024ULL * 1024ULL);
                entry.vendor = VendorName(desc.VendorId);
                entry.adapter = adapter;
                result.push_back(std::move(entry));
            }
        }
        adapter.Reset();
    }

    // Fallback: if only software adapter exists, include it
    if (result.empty()) {
        for (UINT i = 0; factory->EnumAdapters1(i, &adapter) != DXGI_ERROR_NOT_FOUND; ++i) {
            DXGI_ADAPTER_DESC1 desc{};
            if (SUCCEEDED(adapter->GetDesc1(&desc))) {
                AdapterEntry entry;
                entry.index = idx++;
                entry.name = WideToUtf8(desc.Description);
                entry.dedicatedBytes = static_cast<uint64_t>(desc.DedicatedVideoMemory);
                entry.vramMB = entry.dedicatedBytes / (1024ULL * 1024ULL);
                entry.vendor = VendorName(desc.VendorId);
                entry.adapter = adapter;
                result.push_back(std::move(entry));
            }
            adapter.Reset();
        }
    }

    return result;
}

int PrintAdaptersJson() {
    auto adapters = EnumerateAdapters();
    std::printf("[");
    for (size_t i = 0; i < adapters.size(); ++i) {
        const auto& a = adapters[i];
        if (i > 0) std::printf(",");
        std::printf(
            "{\"index\":%d,\"name\":\"%s\",\"vramMB\":%llu,\"vendor\":\"%s\"}",
            a.index,
            JsonEscape(a.name).c_str(),
            static_cast<unsigned long long>(a.vramMB),
            JsonEscape(a.vendor).c_str()
        );
    }
    std::printf("]\n");
    std::fflush(stdout);
    return 0;
}

struct D3D12Context {
    ComPtr<ID3D12Device> device;
    ComPtr<ID3D12CommandQueue> queue;
    ComPtr<ID3D12CommandAllocator> allocator;
    ComPtr<ID3D12GraphicsCommandList> cmdList;
    ComPtr<ID3D12Fence> fence;
    HANDLE fenceEvent = nullptr;
    uint64_t fenceValue = 0;

    ~D3D12Context() {
        if (fenceEvent) {
            CloseHandle(fenceEvent);
            fenceEvent = nullptr;
        }
    }

    bool Init(IDXGIAdapter1* adapter) {
        if (FAILED(D3D12CreateDevice(adapter, D3D_FEATURE_LEVEL_11_0, IID_PPV_ARGS(&device)))) {
            return false;
        }
        D3D12_COMMAND_QUEUE_DESC qDesc{};
        qDesc.Type = D3D12_COMMAND_LIST_TYPE_DIRECT;
        if (FAILED(device->CreateCommandQueue(&qDesc, IID_PPV_ARGS(&queue)))) {
            return false;
        }
        if (FAILED(device->CreateCommandAllocator(D3D12_COMMAND_LIST_TYPE_DIRECT, IID_PPV_ARGS(&allocator)))) {
            return false;
        }
        if (FAILED(device->CreateCommandList(0, D3D12_COMMAND_LIST_TYPE_DIRECT, allocator.Get(), nullptr, IID_PPV_ARGS(&cmdList)))) {
            return false;
        }
        cmdList->Close();

        if (FAILED(device->CreateFence(0, D3D12_FENCE_FLAG_NONE, IID_PPV_ARGS(&fence)))) {
            return false;
        }
        fenceEvent = CreateEventW(nullptr, FALSE, FALSE, nullptr);
        return fenceEvent != nullptr;
    }

    bool WaitGpu() {
        const uint64_t target = ++fenceValue;
        if (FAILED(queue->Signal(fence.Get(), target))) {
            return false;
        }
        if (fence->GetCompletedValue() < target) {
            if (FAILED(fence->SetEventOnCompletion(target, fenceEvent))) {
                return false;
            }
            WaitForSingleObject(fenceEvent, INFINITE);
        }
        return true;
    }
};

ComPtr<ID3D12Resource> CreateBuffer(
    ID3D12Device* device,
    uint64_t sizeBytes,
    D3D12_HEAP_TYPE heapType,
    D3D12_RESOURCE_FLAGS flags,
    D3D12_RESOURCE_STATES initialState
) {
    D3D12_HEAP_PROPERTIES heapProps{};
    heapProps.Type = heapType;

    D3D12_RESOURCE_DESC desc{};
    desc.Dimension = D3D12_RESOURCE_DIMENSION_BUFFER;
    desc.Width = sizeBytes;
    desc.Height = 1;
    desc.DepthOrArraySize = 1;
    desc.MipLevels = 1;
    desc.SampleDesc.Count = 1;
    desc.Layout = D3D12_TEXTURE_LAYOUT_ROW_MAJOR;
    desc.Flags = flags;

    ComPtr<ID3D12Resource> res;
    if (FAILED(device->CreateCommittedResource(&heapProps, D3D12_HEAP_FLAG_NONE, &desc, initialState, nullptr, IID_PPV_ARGS(&res)))) {
        return nullptr;
    }
    return res;
}

ComPtr<ID3DBlob> CompileComputeShader(const char* hlslSource, const char* entryPoint) {
    ComPtr<ID3DBlob> shaderBlob;
    ComPtr<ID3DBlob> errorBlob;
    HRESULT hr = D3DCompile(
        hlslSource,
        std::strlen(hlslSource),
        nullptr,
        nullptr,
        nullptr,
        entryPoint,
        "cs_5_0",
        D3DCOMPILE_OPTIMIZATION_LEVEL3,
        0,
        &shaderBlob,
        &errorBlob
    );
    if (FAILED(hr)) {
        if (errorBlob) {
            std::fprintf(stderr, "HLSL compile error: %s\n", static_cast<const char*>(errorBlob->GetBufferPointer()));
        }
        return nullptr;
    }
    return shaderBlob;
}

int Run3DStress(D3D12Context& ctx, int adapterIndex, bool adaptive) {
    const char* hlsl = R"(
        RWStructuredBuffer<float4> OutputBuf : register(u0);
        cbuffer Params : register(b0) {
            uint Iterations;
            uint Seed;
        };

        [numthreads(256, 1, 1)]
        void CSMain(uint3 dtid : SV_DispatchThreadID) {
            float4 v = float4(
                (dtid.x & 255) * 0.00390625f + 0.1f,
                ((dtid.x >> 8) & 255) * 0.00390625f + 0.2f,
                (Seed & 255) * 0.00390625f + 0.3f,
                1.0f
            );
            float4 c = float4(0.9997f, 1.0003f, 0.9991f, 1.0007f);
            for (uint i = 0; i < Iterations; ++i) {
                v = mad(v, c, sin(v) * 0.001f + cos(v.yxwz) * 0.001f);
                v = frac(v) + 0.5f;
            }
            OutputBuf[dtid.x & 262143] = v;
        }
    )";

    auto csBlob = CompileComputeShader(hlsl, "CSMain");
    if (!csBlob) {
        std::fprintf(stderr, "Falha ao compilar compute shader 3D.\n");
        return 1;
    }

    D3D12_ROOT_PARAMETER params[2]{};
    params[0].ParameterType = D3D12_ROOT_PARAMETER_TYPE_UAV;
    params[0].Descriptor.ShaderRegister = 0;
    params[0].ShaderVisibility = D3D12_SHADER_VISIBILITY_ALL;

    params[1].ParameterType = D3D12_ROOT_PARAMETER_TYPE_32BIT_CONSTANTS;
    params[1].Constants.ShaderRegister = 0;
    params[1].Constants.Num32BitValues = 2;
    params[1].ShaderVisibility = D3D12_SHADER_VISIBILITY_ALL;

    D3D12_ROOT_SIGNATURE_DESC rsDesc{};
    rsDesc.NumParameters = 2;
    rsDesc.pParameters = params;

    ComPtr<ID3DBlob> rsBlob;
    ComPtr<ID3DBlob> rsErr;
    if (FAILED(D3D12SerializeRootSignature(&rsDesc, D3D_ROOT_SIGNATURE_VERSION_1, &rsBlob, &rsErr))) {
        return 1;
    }

    ComPtr<ID3D12RootSignature> rootSig;
    if (FAILED(ctx.device->CreateRootSignature(0, rsBlob->GetBufferPointer(), rsBlob->GetBufferSize(), IID_PPV_ARGS(&rootSig)))) {
        return 1;
    }

    D3D12_COMPUTE_PIPELINE_STATE_DESC psoDesc{};
    psoDesc.pRootSignature = rootSig.Get();
    psoDesc.CS = { csBlob->GetBufferPointer(), csBlob->GetBufferSize() };

    ComPtr<ID3D12PipelineState> pso;
    if (FAILED(ctx.device->CreateComputePipelineState(&psoDesc, IID_PPV_ARGS(&pso)))) {
        return 1;
    }

    // 262,144 float4 elements = 4 MB
    auto uavBuf = CreateBuffer(
        ctx.device.Get(),
        262144ULL * 16ULL,
        D3D12_HEAP_TYPE_DEFAULT,
        D3D12_RESOURCE_FLAG_ALLOW_UNORDERED_ACCESS,
        D3D12_RESOURCE_STATE_UNORDERED_ACCESS
    );
    if (!uavBuf) {
        return 1;
    }

    const int adaptiveSteps[5] = {20, 40, 60, 80, 100};
    auto startTime = std::chrono::steady_clock::now();
    auto lastEmit = startTime;
    uint64_t frameCount = 0;
    uint64_t errors = 0;
    uint32_t seed = 1;

    while (!g_stopRequested.load()) {
        auto now = std::chrono::steady_clock::now();
        double totalElapsedSec = std::chrono::duration<double>(now - startTime).count();

        int loadPct = 100;
        if (adaptive) {
            int stepIdx = static_cast<int>(totalElapsedSec / 3.0) % 5;
            loadPct = adaptiveSteps[stepIdx];
        }

        uint32_t groups = static_cast<uint32_t>(std::max(128, (2048 * loadPct) / 100));
        uint32_t iterations = static_cast<uint32_t>(std::max(16, (128 * loadPct) / 100));
        uint32_t constants[2] = { iterations, seed++ };

        HRESULT hr = ctx.allocator->Reset();
        if (SUCCEEDED(hr)) {
            hr = ctx.cmdList->Reset(ctx.allocator.Get(), pso.Get());
        }
        if (SUCCEEDED(hr)) {
            ctx.cmdList->SetComputeRootSignature(rootSig.Get());
            ctx.cmdList->SetComputeRootUnorderedAccessView(0, uavBuf->GetGPUVirtualAddress());
            ctx.cmdList->SetComputeRoot32BitConstants(1, 2, constants, 0);
            ctx.cmdList->Dispatch(groups, 1, 1);
            hr = ctx.cmdList->Close();
        }
        if (SUCCEEDED(hr)) {
            ID3D12CommandList* lists[] = { ctx.cmdList.Get() };
            ctx.queue->ExecuteCommandLists(1, lists);
            if (!ctx.WaitGpu()) {
                errors++;
                std::this_thread::sleep_for(std::chrono::milliseconds(50));
            } else {
                frameCount++;
            }
        } else {
            errors++;
            std::this_thread::sleep_for(std::chrono::milliseconds(50));
        }

        if (adaptive && loadPct < 100) {
            std::this_thread::sleep_for(std::chrono::milliseconds((100 - loadPct) / 8));
        }

        now = std::chrono::steady_clock::now();
        double tickSec = std::chrono::duration<double>(now - lastEmit).count();
        if (tickSec >= 0.5) {
            double fps = frameCount / tickSec;
            double frametimeMs = frameCount > 0 ? (tickSec * 1000.0) / frameCount : 0.0;
            const char* modeStr = adaptive ? "3d-adaptive" : "3d-standard";
            const char* labelStr = adaptive ? "GPU 3D Adaptativo" : "GPU 3D Padrão";

            std::printf(
                "{\"mode\":\"%s\",\"adapterIndex\":%d,\"fps\":%.1f,\"frametimeMs\":%.2f,\"gpuLoadPercent\":%d,\"errors\":%llu,\"detail\":\"%s (%d%%) — %.1f FPS (%.2f ms) | %llu erros\"}\n",
                modeStr,
                adapterIndex,
                fps,
                frametimeMs,
                loadPct,
                static_cast<unsigned long long>(errors),
                labelStr,
                loadPct,
                fps,
                frametimeMs,
                static_cast<unsigned long long>(errors)
            );
            std::fflush(stdout);

            frameCount = 0;
            lastEmit = now;
        }
    }

    return 0;
}

int RunVramStress(D3D12Context& ctx, const AdapterEntry& adapter) {
    const char* hlsl = R"(
        RWStructuredBuffer<uint> DataBuf : register(u0);
        RWStructuredBuffer<uint> ErrorBuf : register(u1);
        cbuffer Params : register(b0) {
            uint Pattern;
            uint ElemCount;
        };

        [numthreads(256, 1, 1)]
        void CSWrite(uint3 dtid : SV_DispatchThreadID) {
            uint idx = dtid.x;
            if (idx < ElemCount) {
                DataBuf[idx] = Pattern ^ idx;
            }
        }

        [numthreads(256, 1, 1)]
        void CSVerify(uint3 dtid : SV_DispatchThreadID) {
            uint idx = dtid.x;
            if (idx < ElemCount) {
                uint expected = Pattern ^ idx;
                if (DataBuf[idx] != expected) {
                    InterlockedAdd(ErrorBuf[0], 1);
                }
            }
        }
    )";

    auto writeBlob = CompileComputeShader(hlsl, "CSWrite");
    auto verifyBlob = CompileComputeShader(hlsl, "CSVerify");
    if (!writeBlob || !verifyBlob) {
        std::fprintf(stderr, "Falha ao compilar shaders de VRAM.\n");
        return 1;
    }

    D3D12_ROOT_PARAMETER params[3]{};
    params[0].ParameterType = D3D12_ROOT_PARAMETER_TYPE_UAV;
    params[0].Descriptor.ShaderRegister = 0;
    params[0].ShaderVisibility = D3D12_SHADER_VISIBILITY_ALL;

    params[1].ParameterType = D3D12_ROOT_PARAMETER_TYPE_UAV;
    params[1].Descriptor.ShaderRegister = 1;
    params[1].ShaderVisibility = D3D12_SHADER_VISIBILITY_ALL;

    params[2].ParameterType = D3D12_ROOT_PARAMETER_TYPE_32BIT_CONSTANTS;
    params[2].Constants.ShaderRegister = 0;
    params[2].Constants.Num32BitValues = 2;
    params[2].ShaderVisibility = D3D12_SHADER_VISIBILITY_ALL;

    D3D12_ROOT_SIGNATURE_DESC rsDesc{};
    rsDesc.NumParameters = 3;
    rsDesc.pParameters = params;

    ComPtr<ID3DBlob> rsBlob;
    ComPtr<ID3DBlob> rsErr;
    if (FAILED(D3D12SerializeRootSignature(&rsDesc, D3D_ROOT_SIGNATURE_VERSION_1, &rsBlob, &rsErr))) {
        return 1;
    }

    ComPtr<ID3D12RootSignature> rootSig;
    if (FAILED(ctx.device->CreateRootSignature(0, rsBlob->GetBufferPointer(), rsBlob->GetBufferSize(), IID_PPV_ARGS(&rootSig)))) {
        return 1;
    }

    D3D12_COMPUTE_PIPELINE_STATE_DESC writePsoDesc{};
    writePsoDesc.pRootSignature = rootSig.Get();
    writePsoDesc.CS = { writeBlob->GetBufferPointer(), writeBlob->GetBufferSize() };
    ComPtr<ID3D12PipelineState> writePso;
    if (FAILED(ctx.device->CreateComputePipelineState(&writePsoDesc, IID_PPV_ARGS(&writePso)))) {
        return 1;
    }

    D3D12_COMPUTE_PIPELINE_STATE_DESC verifyPsoDesc{};
    verifyPsoDesc.pRootSignature = rootSig.Get();
    verifyPsoDesc.CS = { verifyBlob->GetBufferPointer(), verifyBlob->GetBufferSize() };
    ComPtr<ID3D12PipelineState> verifyPso;
    if (FAILED(ctx.device->CreateComputePipelineState(&verifyPsoDesc, IID_PPV_ARGS(&verifyPso)))) {
        return 1;
    }

    // Allocate up to 85% of dedicated VRAM in 64 MB chunks
    const uint64_t chunkBytes = 64ULL * 1024ULL * 1024ULL;
    uint64_t targetBytes = (adapter.dedicatedBytes * 85ULL) / 100ULL;
    if (targetBytes < chunkBytes) {
        targetBytes = chunkBytes;
    }
    uint64_t maxChunks = std::max<uint64_t>(1ULL, targetBytes / chunkBytes);

    std::vector<ComPtr<ID3D12Resource>> vramChunks;
    for (uint64_t c = 0; c < maxChunks; ++c) {
        auto buf = CreateBuffer(
            ctx.device.Get(),
            chunkBytes,
            D3D12_HEAP_TYPE_DEFAULT,
            D3D12_RESOURCE_FLAG_ALLOW_UNORDERED_ACCESS,
            D3D12_RESOURCE_STATE_UNORDERED_ACCESS
        );
        if (!buf) {
            break;
        }
        vramChunks.push_back(std::move(buf));
    }

    if (vramChunks.empty()) {
        std::fprintf(stderr, "Não foi possível alocar VRAM dedicada.\n");
        return 1;
    }

    uint64_t vramAllocatedMB = (static_cast<uint64_t>(vramChunks.size()) * chunkBytes) / (1024ULL * 1024ULL);

    auto errDefault = CreateBuffer(
        ctx.device.Get(),
        4,
        D3D12_HEAP_TYPE_DEFAULT,
        D3D12_RESOURCE_FLAG_ALLOW_UNORDERED_ACCESS,
        D3D12_RESOURCE_STATE_UNORDERED_ACCESS
    );
    auto errZeroUpload = CreateBuffer(
        ctx.device.Get(),
        4,
        D3D12_HEAP_TYPE_UPLOAD,
        D3D12_RESOURCE_FLAG_NONE,
        D3D12_RESOURCE_STATE_GENERIC_READ
    );
    auto errReadback = CreateBuffer(
        ctx.device.Get(),
        4,
        D3D12_HEAP_TYPE_READBACK,
        D3D12_RESOURCE_FLAG_NONE,
        D3D12_RESOURCE_STATE_COPY_DEST
    );
    if (!errDefault || !errZeroUpload || !errReadback) {
        return 1;
    }

    void* pZero = nullptr;
    if (SUCCEEDED(errZeroUpload->Map(0, nullptr, &pZero))) {
        std::memset(pZero, 0, 4);
        errZeroUpload->Unmap(0, nullptr);
    }

    const uint32_t patterns[4] = { 0xAAAAAAAAu, 0x55555555u, 0xFF00FF00u, 0x0F0F0F0Fu };
    const uint32_t elemCount = static_cast<uint32_t>(chunkBytes / sizeof(uint32_t));
    const uint32_t groups = (elemCount + 255u) / 256u;

    uint64_t bytesWritten = 0;
    uint64_t bytesRead = 0;
    uint64_t totalErrors = 0;
    size_t patternIdx = 0;
    auto lastEmit = std::chrono::steady_clock::now();

    while (!g_stopRequested.load()) {
        uint32_t pattern = patterns[patternIdx];
        patternIdx = (patternIdx + 1) % 4;
        uint32_t constants[2] = { pattern, elemCount };

        for (size_t c = 0; c < vramChunks.size() && !g_stopRequested.load(); ++c) {
            HRESULT hr = ctx.allocator->Reset();
            if (SUCCEEDED(hr)) {
                hr = ctx.cmdList->Reset(ctx.allocator.Get(), writePso.Get());
            }
            if (SUCCEEDED(hr)) {
                // Clear ErrorBuf to 0
                D3D12_RESOURCE_BARRIER toCopy{};
                toCopy.Type = D3D12_RESOURCE_BARRIER_TYPE_TRANSITION;
                toCopy.Transition.pResource = errDefault.Get();
                toCopy.Transition.StateBefore = D3D12_RESOURCE_STATE_UNORDERED_ACCESS;
                toCopy.Transition.StateAfter = D3D12_RESOURCE_STATE_COPY_DEST;
                toCopy.Transition.Subresource = D3D12_RESOURCE_BARRIER_ALL_SUBRESOURCES;
                ctx.cmdList->ResourceBarrier(1, &toCopy);
                ctx.cmdList->CopyBufferRegion(errDefault.Get(), 0, errZeroUpload.Get(), 0, 4);

                D3D12_RESOURCE_BARRIER toUav{};
                toUav.Type = D3D12_RESOURCE_BARRIER_TYPE_TRANSITION;
                toUav.Transition.pResource = errDefault.Get();
                toUav.Transition.StateBefore = D3D12_RESOURCE_STATE_COPY_DEST;
                toUav.Transition.StateAfter = D3D12_RESOURCE_STATE_UNORDERED_ACCESS;
                toUav.Transition.Subresource = D3D12_RESOURCE_BARRIER_ALL_SUBRESOURCES;
                ctx.cmdList->ResourceBarrier(1, &toUav);

                // Write pass
                ctx.cmdList->SetComputeRootSignature(rootSig.Get());
                ctx.cmdList->SetComputeRootUnorderedAccessView(0, vramChunks[c]->GetGPUVirtualAddress());
                ctx.cmdList->SetComputeRootUnorderedAccessView(1, errDefault->GetGPUVirtualAddress());
                ctx.cmdList->SetComputeRoot32BitConstants(2, 2, constants, 0);
                ctx.cmdList->Dispatch(groups, 1, 1);

                D3D12_RESOURCE_BARRIER uavBarrier{};
                uavBarrier.Type = D3D12_RESOURCE_BARRIER_TYPE_UAV;
                uavBarrier.UAV.pResource = vramChunks[c].Get();
                ctx.cmdList->ResourceBarrier(1, &uavBarrier);

                // Verify pass
                ctx.cmdList->SetPipelineState(verifyPso.Get());
                ctx.cmdList->Dispatch(groups, 1, 1);

                D3D12_RESOURCE_BARRIER errBarrier{};
                errBarrier.Type = D3D12_RESOURCE_BARRIER_TYPE_TRANSITION;
                errBarrier.Transition.pResource = errDefault.Get();
                errBarrier.Transition.StateBefore = D3D12_RESOURCE_STATE_UNORDERED_ACCESS;
                errBarrier.Transition.StateAfter = D3D12_RESOURCE_STATE_COPY_SOURCE;
                errBarrier.Transition.Subresource = D3D12_RESOURCE_BARRIER_ALL_SUBRESOURCES;
                ctx.cmdList->ResourceBarrier(1, &errBarrier);

                ctx.cmdList->CopyBufferRegion(errReadback.Get(), 0, errDefault.Get(), 0, 4);

                D3D12_RESOURCE_BARRIER errBackToUav{};
                errBackToUav.Type = D3D12_RESOURCE_BARRIER_TYPE_TRANSITION;
                errBackToUav.Transition.pResource = errDefault.Get();
                errBackToUav.Transition.StateBefore = D3D12_RESOURCE_STATE_COPY_SOURCE;
                errBackToUav.Transition.StateAfter = D3D12_RESOURCE_STATE_UNORDERED_ACCESS;
                errBackToUav.Transition.Subresource = D3D12_RESOURCE_BARRIER_ALL_SUBRESOURCES;
                ctx.cmdList->ResourceBarrier(1, &errBackToUav);

                hr = ctx.cmdList->Close();
            }

            if (SUCCEEDED(hr)) {
                ID3D12CommandList* lists[] = { ctx.cmdList.Get() };
                ctx.queue->ExecuteCommandLists(1, lists);
                if (ctx.WaitGpu()) {
                    bytesWritten += chunkBytes;
                    bytesRead += chunkBytes;

                    void* pErr = nullptr;
                    D3D12_RANGE range{0, 4};
                    if (SUCCEEDED(errReadback->Map(0, &range, &pErr))) {
                        uint32_t chunkErrors = *static_cast<const uint32_t*>(pErr);
                        totalErrors += chunkErrors;
                        D3D12_RANGE emptyRange{0, 0};
                        errReadback->Unmap(0, &emptyRange);
                    }
                } else {
                    totalErrors++;
                }
            } else {
                totalErrors++;
            }

            auto now = std::chrono::steady_clock::now();
            double tickSec = std::chrono::duration<double>(now - lastEmit).count();
            if (tickSec >= 0.5) {
                double writeGBs = (bytesWritten / (1024.0 * 1024.0 * 1024.0)) / tickSec;
                double readGBs = (bytesRead / (1024.0 * 1024.0 * 1024.0)) / tickSec;
                std::printf(
                    "{\"mode\":\"vram\",\"adapterIndex\":%d,\"vramAllocatedMB\":%llu,\"writeGBs\":%.2f,\"readGBs\":%.2f,\"errors\":%llu,\"detail\":\"VRAM %llu MB — Escrita %.2f GB/s | Leitura %.2f GB/s | %llu erros\"}\n",
                    adapter.index,
                    static_cast<unsigned long long>(vramAllocatedMB),
                    writeGBs,
                    readGBs,
                    static_cast<unsigned long long>(totalErrors),
                    static_cast<unsigned long long>(vramAllocatedMB),
                    writeGBs,
                    readGBs,
                    static_cast<unsigned long long>(totalErrors)
                );
                std::fflush(stdout);
                bytesWritten = 0;
                bytesRead = 0;
                lastEmit = now;
            }
        }
    }

    return 0;
}

} // namespace

int main(int argc, char** argv) {
    SetConsoleCtrlHandler(ConsoleCtrlHandler, TRUE);

    bool listAdapters = false;
    int adapterIdx = 0;
    std::string mode = "3d-standard";

    for (int i = 1; i < argc; ++i) {
        std::string arg = argv[i];
        if (arg == "--list-adapters") {
            listAdapters = true;
        } else if (arg == "--adapter" && i + 1 < argc) {
            adapterIdx = std::atoi(argv[++i]);
        } else if (arg == "--mode" && i + 1 < argc) {
            mode = argv[++i];
        }
    }

    if (listAdapters) {
        return PrintAdaptersJson();
    }

    StartStdinWatcher();

    auto adapters = EnumerateAdapters();
    if (adapters.empty()) {
        std::fprintf(stderr, "Nenhum adaptador DXGI disponível.\n");
        return 1;
    }

    if (adapterIdx < 0 || adapterIdx >= static_cast<int>(adapters.size())) {
        adapterIdx = 0;
    }

    const auto& selected = adapters[static_cast<size_t>(adapterIdx)];
    D3D12Context ctx;
    if (!ctx.Init(selected.adapter.Get())) {
        std::fprintf(stderr, "Falha ao inicializar DirectX 12 no adaptador %d.\n", adapterIdx);
        return 1;
    }

    if (mode == "vram") {
        return RunVramStress(ctx, selected);
    }
    if (mode == "3d-adaptive") {
        return Run3DStress(ctx, adapterIdx, true);
    }
    return Run3DStress(ctx, adapterIdx, false);
}
