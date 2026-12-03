param(
    [ValidateSet("web", "headless", "test", "dump", "setup")]
    [string]$Mode = "web",
    [switch]$StrictDeepSeek,
    [switch]$NoOpen,
    [switch]$NoWorkspace,
    [switch]$InteractiveApproval,
    [switch]$Bootstrap,
    [int]$Port = 3080,
    [string]$Workspace = "",
    [string]$DecisionDriver = "",
    [string]$DecisionModel = "",
    [string]$CodeMode = "",
    [string[]]$ExtraArgs = @()
)

$ErrorActionPreference = 'Stop'

$studioPkg = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
if (-not $Workspace) {
    $Workspace = (Get-Location).Path
}

$cliArgs = @($Mode)
if ($Mode -eq "web") {
    $cliArgs += @("--port", "$Port")
}
if ($Workspace) {
    $cliArgs += @("--workspace", $Workspace)
}
if ($NoOpen) { $cliArgs += "--no-open" }
if ($NoWorkspace) { $cliArgs += "--no-workspace" }
if ($StrictDeepSeek) { $cliArgs += "--strict-lockin" }
if ($InteractiveApproval) { $cliArgs += "--interactive-approval" }
if ($Bootstrap) { $cliArgs += "--bootstrap" }
if ($DecisionDriver) { $cliArgs += @("--decision-driver", $DecisionDriver) }
if ($DecisionModel) { $cliArgs += @("--decision-model", $DecisionModel) }
if ($CodeMode) { $cliArgs += @("--code-mode", $CodeMode) }
if ($ExtraArgs -and $ExtraArgs.Count -gt 0) {
    $cliArgs += "--"
    $cliArgs += $ExtraArgs
}

$cliEntry = Join-Path $studioPkg "bin\spec2rtl-studio.mjs"
node --use-system-ca $cliEntry @cliArgs
exit $LASTEXITCODE
