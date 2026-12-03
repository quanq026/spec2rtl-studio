param(
    [string]$Distro = "Ubuntu-22.04",
    [switch]$ForceUpdate
)

$ErrorActionPreference = 'Stop'

Write-Host "=== Checking & Installing EDA Toolchain in WSL ($Distro) ===" -ForegroundColor Cyan

$bashScript = @'
set -e
export DEBIAN_FRONTEND=noninteractive

missing=0
for cmd in g++ python3 iverilog vvp verilator yosys; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    missing=1
  fi
done
if ! python3 -m pytest --version >/dev/null 2>&1; then
  missing=1
fi

if [ "$missing" -eq 1 ] || [ "${FORCE_APT:-0}" = "1" ]; then
  echo "[WSL] Updating apt index and installing build-essential, python3-pytest, iverilog, verilator, yosys..."
  apt-get update -qq
  apt-get install -y -qq build-essential python3-pytest iverilog verilator yosys
else
  echo "[WSL] All required EDA tools already installed."
fi

echo "=== Installed EDA Versions ==="
printf "g++:       "; g++ --version | head -n 1
printf "python3:   "; python3 --version | head -n 1
printf "pytest:    "; python3 -m pytest --version | head -n 1
printf "iverilog:  "; iverilog -V 2>&1 | head -n 1
printf "vvp:       "; vvp -V 2>&1 | head -n 1
printf "verilator: "; verilator --version | head -n 1
printf "yosys:     "; yosys -V 2>&1 | head -n 1
'@

# Normalize CRLF -> LF for WSL bash
$bashLf = ($bashScript -replace "`r`n", "`n")
if ($ForceUpdate) {
    $bashLf = "export FORCE_APT=1`n" + $bashLf
}

$tmpSh = [System.IO.Path]::GetTempFileName()
try {
    [System.IO.File]::WriteAllText($tmpSh, $bashLf, [System.Text.UTF8Encoding]::new($false))
    $wslTmp = (wsl -d $Distro -u root -- wslpath -u ($tmpSh -replace '\\', '/')).Trim()
    wsl -d $Distro -u root -- bash $wslTmp
    if ($LASTEXITCODE -ne 0) {
        throw "WSL EDA setup exited with code $LASTEXITCODE"
    }
    wsl -d $Distro -u root -- rm -f $wslTmp | Out-Null
} finally {
    if (Test-Path -LiteralPath $tmpSh) {
        Remove-Item -LiteralPath $tmpSh -Force -ErrorAction SilentlyContinue
    }
}

Write-Host "=== WSL EDA Setup Complete ===" -ForegroundColor Green
