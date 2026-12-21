$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = Resolve-Path (Join-Path $scriptDir "..\..")
$outDir = Join-Path $repoRoot "public\bin"
$srcFile = Join-Path $scriptDir "main.cpp"
$outExe = Join-Path $outDir "HqGpuStress.exe"

New-Item -ItemType Directory -Force -Path $outDir | Out-Null

$cl = Get-Command cl.exe -ErrorAction SilentlyContinue
if ($cl) {
    & cl.exe /nologo /O2 /EHsc /std:c++17 /DUNICODE /D_UNICODE $srcFile /Fe:$outExe /link d3d12.lib dxgi.lib d3dcompiler.lib ole32.lib
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    exit 0
}

$vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
if (Test-Path $vswhere) {
    $vsPath = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
    if ($vsPath) {
        $vcvars = Join-Path $vsPath "VC\Auxiliary\Build\vcvars64.bat"
        if (Test-Path $vcvars) {
            $cmd = "call `"$vcvars`" >nul && cl.exe /nologo /O2 /EHsc /std:c++17 /DUNICODE /D_UNICODE `"$srcFile`" /Fe:`"$outExe`" /Fo:`"$scriptDir\main.obj`" /link d3d12.lib dxgi.lib d3dcompiler.lib ole32.lib"
            cmd.exe /c $cmd
            if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
            Remove-Item -ErrorAction SilentlyContinue (Join-Path $scriptDir "main.obj")
            exit 0
        }
    }
}

$gpp = Get-Command g++.exe -ErrorAction SilentlyContinue
if ($gpp) {
    & g++.exe -O2 -std=c++17 -DUNICODE -D_UNICODE $srcFile -o $outExe -ld3d12 -ldxgi -ld3dcompiler -lole32
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    exit 0
}

Write-Error "Nenhum compilador C++ (cl.exe ou g++.exe) encontrado."
exit 1
