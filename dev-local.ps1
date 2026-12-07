# Windows launcher for the developed Something isoff checkout.
$ErrorActionPreference = 'Stop'
$projectRoot = 'C:\dev\Something isoff'
if ($PSScriptRoot -ne $projectRoot -or (Get-Location).Path -ne $projectRoot) {
    throw "Open PowerShell in '$projectRoot' and run .\dev-local.ps1 there."
}

$app = Get-Content -LiteralPath 'devvit.json' -Raw | ConvertFrom-Json
$package = Get-Content -LiteralPath 'package.json' -Raw | ConvertFrom-Json
if ($app.name -cne 'something-isoff' -or $package.name -cne 'something-isoff' -or
    $app.dev.subreddit -cne 'something_isoff_dev') {
    throw 'Project identity mismatch. Expected something-isoff targeting r/something_isoff_dev.'
}

$listeners = [System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
if ($listeners.Port -contains 5678) {
    Write-Warning 'Port 5678 is already in use. Another Devvit playtest may be running. If you recognize it, press Ctrl+C in its terminal, then run this launcher again.'
    exit 1
}

# Start npm in a child shell so the caller keeps its own environment, even after Ctrl+C.
& "$env:SystemRoot\System32\cmd.exe" /d /c 'set "DEVVIT_APP_NAME=something-isoff" && set "DEVVIT_SUBREDDIT=something_isoff_dev" && set "NODE_OPTIONS=--dns-result-order=ipv4first" && set "SIO_SKIP_CLIENT_MAPS=1" && npm.cmd run dev'
exit $LASTEXITCODE
