# Build Windows completa di Tombolone (NSIS + MSI).
#
# VA ESEGUITO SU WINDOWS: la build usa la toolchain MSVC nativa, non c'e' cross-compile da macOS.
# Da macOS usare la CI (vedi .github/workflows/build.yml, runner windows-latest).
#
# Prerequisiti:
#   - Node 22+ e npm
#   - Rust stable con target x86_64-pc-windows-msvc
#   - Visual Studio Build Tools con workload "Desktop development with C++" (linker MSVC)
#   - WebView2 Runtime (solo per eseguire l'app, non per compilarla)
#
# Uso (doppio click o terminale):
#   npm run build:win
#   powershell -ExecutionPolicy Bypass -File scripts\build-windows.ps1
#
# Gli artefatti finiscono in build\windows\ (ignorata da git) con i nomi prodotti dal bundler
# Tauri (Tombolone_<versione>_<arch>-setup.exe e il file .msi generato da WiX).

$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $PSScriptRoot
Set-Location $RootDir

$AppName = "Tombolone"
$OutDir = Join-Path $RootDir "build\windows"

function Write-Step([string]$Message) {
    Write-Host "==> $Message"
}

function Fail([string]$Message) {
    Write-Host "Errore: $Message" -ForegroundColor Red
    exit 1
}

function Assert-Command([string]$Name, [string]$Hint) {
    if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
        Fail "$Name non trovato nel PATH. $Hint"
    }
}

# --- Prerequisiti -----------------------------------------------------------

Assert-Command "node" "Installa Node 22+ da https://nodejs.org"
Assert-Command "npm" "npm dovrebbe arrivare con Node"
Assert-Command "cargo" "Installa Rust (rustup) con il target x86_64-pc-windows-msvc"
Assert-Command "rustc" "Installa Rust (rustup) con il target x86_64-pc-windows-msvc"

$NodeVersion = (& node -v).TrimStart("v")
$NodeMajor = [int]($NodeVersion.Split(".")[0])
if ($NodeMajor -lt 22) {
    Fail "Node $NodeVersion troppo vecchio: serve Node 22 o superiore."
}

$Version = (& node -p "require('./package.json').version").Trim()
if (-not $Version) {
    Fail "versione non leggibile da package.json"
}

Write-Step "$AppName $Version - build Windows (NSIS + MSI, target nativo x86_64-pc-windows-msvc)"

# --- Dipendenze -------------------------------------------------------------

if (-not (Test-Path (Join-Path $RootDir "node_modules"))) {
    Write-Step "node_modules assente: eseguo npm ci"
    & npm ci
    if ($LASTEXITCODE -ne 0) { Fail "npm ci fallito" }
} else {
    Write-Step "Dipendenze frontend gia' presenti (node_modules)"
}

# --- Build ------------------------------------------------------------------

Write-Step "Build del frontend"
& npm run build
if ($LASTEXITCODE -ne 0) { Fail "npm run build fallito" }

Write-Step "Build dell'app in release (bundle NSIS + MSI)"
& npm run tauri build -- --bundles nsis,msi
if ($LASTEXITCODE -ne 0) { Fail "npm run tauri build fallito" }

# --- Raccolta artefatti -----------------------------------------------------

$BundleRoots = @(
    (Join-Path $RootDir "src-tauri\target\x86_64-pc-windows-msvc\release\bundle"),
    (Join-Path $RootDir "src-tauri\target\release\bundle")
)

function Find-Artifact([string]$SubDir, [string]$Extension) {
    foreach ($Root in $BundleRoots) {
        $Dir = Join-Path $Root $SubDir
        if (Test-Path $Dir) {
            $File = Get-ChildItem -Path $Dir -Filter "*$Extension" -File |
                Sort-Object LastWriteTime -Descending |
                Select-Object -First 1
            if ($File) { return $File.FullName }
        }
    }
    return $null
}

$Installer = Find-Artifact "nsis" ".exe"
$Msi = Find-Artifact "msi" ".msi"

if (-not $Installer -and -not $Msi) {
    Fail "nessun artefatto trovato: controlla l'output di 'npm run tauri build'"
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

if ($Installer) {
    Copy-Item -Path $Installer -Destination $OutDir -Force
    Write-Step "Copiato installer NSIS: $(Split-Path -Leaf $Installer)"
} else {
    Write-Host "Avviso: installer NSIS non trovato (bundle nsis non prodotto?)" -ForegroundColor Yellow
}

if ($Msi) {
    Copy-Item -Path $Msi -Destination $OutDir -Force
    Write-Step "Copiato installer MSI: $(Split-Path -Leaf $Msi)"
} else {
    Write-Host "Avviso: MSI non trovato (WiX potrebbe non essere disponibile in questo ambiente)" -ForegroundColor Yellow
}

# --- Riepilogo --------------------------------------------------------------

function Format-Size([string]$Path) {
    $Mb = [math]::Round((Get-Item $Path).Length / 1MB, 1)
    return "$Mb MB"
}

Write-Host ""
Write-Step "Completato"
Get-ChildItem -Path $OutDir -File | ForEach-Object {
    Write-Host ("    {0} ({1})" -f $_.FullName, (Format-Size $_.FullName))
}
Write-Host "    Firma:    non firmata (SmartScreen avvisa al primo avvio; per distribuire servono i secret di code signing)"
Write-Host "    Nota:     build\windows\ e' ignorata da git"
