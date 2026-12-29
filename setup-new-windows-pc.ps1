$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

function Read-EnvSetting([string]$Path, [string]$Name) {
  if (-not (Test-Path -LiteralPath $Path)) { return '' }
  $pattern = '^\s*' + [regex]::Escape($Name) + '='
  $line = Get-Content -LiteralPath $Path | Where-Object { $_ -match $pattern } | Select-Object -First 1
  if ($null -eq $line) { return '' }
  return (($line -split '=', 2)[1]).Trim().Trim('"').Trim("'")
}

function Write-EnvSetting([string]$Path, [string]$Name, [string]$Value) {
  $lines = if (Test-Path -LiteralPath $Path) { @(Get-Content -LiteralPath $Path) } else { @() }
  $pattern = '^\s*' + [regex]::Escape($Name) + '='
  $found = $false
  $updated = foreach ($line in $lines) {
    if ($line -match $pattern) {
      $found = $true
      "$Name=$Value"
    } else { $line }
  }
  if (-not $found) { $updated = @($updated) + "$Name=$Value" }
  $content = [string]::Join([Environment]::NewLine, [string[]]$updated) + [Environment]::NewLine
  [IO.File]::WriteAllText($Path, $content, [Text.UTF8Encoding]::new($false))
}

function New-BridgeToken {
  $bytes = [byte[]]::new(32)
  $generator = [Security.Cryptography.RandomNumberGenerator]::Create()
  try { $generator.GetBytes($bytes) } finally { $generator.Dispose() }
  return [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

function Refresh-ProcessPath {
  $machinePath = [Environment]::GetEnvironmentVariable('Path', 'Machine')
  $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
  $env:Path = "$machinePath;$userPath;$env:Path"
}

function Install-WinGetPackage([string]$PackageId) {
  $winget = Get-Command winget -ErrorAction SilentlyContinue
  if (-not $winget) {
    throw 'Windows Package Manager (winget) is missing. Install Microsoft App Installer, then rerun this setup script.'
  }
  Write-Host "Installing $PackageId with Windows Package Manager…"
  & $winget.Source install --exact --id $PackageId --source winget --accept-source-agreements --accept-package-agreements
  if ($LASTEXITCODE -ne 0) { throw "Windows could not install $PackageId. Rerun the script after resolving the installer message." }
  Refresh-ProcessPath
}

if (-not (Test-Path -LiteralPath 'package.json') -or -not (Test-Path -LiteralPath 'mt5_bridge.py')) {
  throw 'Run this script from the copied dashboard folder. package.json and mt5_bridge.py must be present.'
}

if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
  Install-WinGetPackage 'OpenJS.NodeJS.LTS'
  if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    throw 'Node.js installed, but npm is not visible yet. Close and reopen PowerShell, then run this script again.'
  }
}

if (-not (Get-Command python -ErrorAction SilentlyContinue) -and -not (Get-Command py -ErrorAction SilentlyContinue)) {
  Install-WinGetPackage 'Python.Python.3.12'
}

foreach ($pair in @(@('.env', '.env.example'), @('.env.mt5', '.env.mt5.example'))) {
  if (-not (Test-Path -LiteralPath $pair[0])) {
    if (-not (Test-Path -LiteralPath $pair[1])) { throw "Missing config template: $($pair[1])" }
    Copy-Item -LiteralPath $pair[1] -Destination $pair[0]
    Write-Host "Created $($pair[0]) from its example template."
  }
}

$dashboardToken = Read-EnvSetting '.env' 'MT5_BRIDGE_TOKEN'
$bridgeToken = Read-EnvSetting '.env.mt5' 'MT5_BRIDGE_TOKEN'
$dashboardTokenMissing = [string]::IsNullOrWhiteSpace($dashboardToken) -or $dashboardToken.StartsWith('replace-with-')
$bridgeTokenMissing = [string]::IsNullOrWhiteSpace($bridgeToken) -or $bridgeToken.StartsWith('replace-with-')
if ($dashboardTokenMissing -and $bridgeTokenMissing) {
  $dashboardToken = New-BridgeToken
  Write-EnvSetting '.env' 'MT5_BRIDGE_TOKEN' $dashboardToken
  Write-EnvSetting '.env.mt5' 'MT5_BRIDGE_TOKEN' $dashboardToken
  Write-Host 'Created a private matching dashboard/bridge token in the local config files.'
} elseif ($dashboardTokenMissing) {
  Write-EnvSetting '.env' 'MT5_BRIDGE_TOKEN' $bridgeToken
} elseif ($bridgeTokenMissing) {
  Write-EnvSetting '.env.mt5' 'MT5_BRIDGE_TOKEN' $dashboardToken
} elseif ($dashboardToken -cne $bridgeToken) {
  throw 'The bridge tokens in .env and .env.mt5 do not match. Set the same private token in both files, then rerun.'
}

$liveSetting = Read-EnvSetting '.env.mt5' 'MT5_ALLOW_LIVE_EXECUTION'
if ($liveSetting -ieq 'YES') {
  $confirmation = Read-Host 'Live MT5 execution is enabled. Type START to launch the bridge'
  if ($confirmation -cne 'START') { Write-Host 'Cancelled. Nothing was started.'; exit 0 }
}

$pythonCommand = Read-EnvSetting '.env' 'MT5_PYTHON'
if ([string]::IsNullOrWhiteSpace($pythonCommand)) {
  if (Get-Command python -ErrorAction SilentlyContinue) { $pythonCommand = 'python' }
  elseif (Get-Command py -ErrorAction SilentlyContinue) { $pythonCommand = 'py' }
  else { throw 'Python is missing. Install Python, reopen PowerShell, and run this script again.' }
  Write-EnvSetting '.env' 'MT5_PYTHON' $pythonCommand
}
if (-not (Get-Command $pythonCommand -ErrorAction SilentlyContinue) -and -not (Test-Path -LiteralPath $pythonCommand)) {
  throw "Python command '$pythonCommand' was not found. Set MT5_PYTHON in .env to python or py."
}

$terminalPath = Read-EnvSetting '.env' 'MT5_PRIMARY_PATH'
if ([string]::IsNullOrWhiteSpace($terminalPath)) { $terminalPath = 'C:\Program Files\MetaTrader 5\terminal64.exe' }
if (-not (Test-Path -LiteralPath $terminalPath)) {
  Write-Warning "MetaTrader 5 was not found at the configured path: $terminalPath"
  $enteredPath = Read-Host 'Enter the full path to this computer’s terminal64.exe, or press Enter to continue without MT5'
  if (-not [string]::IsNullOrWhiteSpace($enteredPath)) {
    $terminalPath = $enteredPath.Trim('"')
    if (-not (Test-Path -LiteralPath $terminalPath)) { throw 'That terminal64.exe path does not exist.' }
    Write-EnvSetting '.env' 'MT5_PRIMARY_PATH' $terminalPath
    Write-EnvSetting '.env.mt5' 'MT5_PATH' $terminalPath
  }
}

if (-not (Test-Path -LiteralPath '.dashboard-auth')) {
  Write-Warning 'No .dashboard-auth folder was copied. Existing dashboard users will not be present; owner setup may be needed.'
}
if (-not (Test-Path -LiteralPath 'data/mt5-automation.json')) {
  Write-Warning 'No saved MT5 automation config was copied. The dashboard may start with automation disabled.'
}

if (-not (Test-Path -LiteralPath 'node_modules/.package-lock.json')) {
  Write-Host 'Installing dashboard dependencies…'
  npm ci
  if ($LASTEXITCODE -ne 0) { throw 'npm ci failed. Fix the displayed error and rerun this script.' }
} else { Write-Host 'Dashboard dependencies are already installed.' }

& $pythonCommand -m pip show MetaTrader5 requests python-dotenv *> $null
if ($LASTEXITCODE -ne 0) {
  Write-Host 'Installing MT5 bridge dependencies…'
  & $pythonCommand -m pip install MetaTrader5 requests python-dotenv
  if ($LASTEXITCODE -ne 0) { throw 'Python package installation failed. Fix the displayed error and rerun this script.' }
} else { Write-Host 'MT5 bridge packages are already installed.' }

$secondaryPath = Read-EnvSetting '.env' 'MT5_SECONDARY_PATH'
if ([string]::IsNullOrWhiteSpace($secondaryPath)) { $secondaryPath = 'C:\Program Files\MetaTrader 5- Account 2\terminal64.exe' }
foreach ($path in @($terminalPath, $secondaryPath)) {
  if (Test-Path -LiteralPath $path) { Start-Process -FilePath $path }
  else { Write-Warning "MT5 terminal not found at $path; skipping it." }
}

$portValue = Read-EnvSetting '.env' 'PORT'
if ([string]::IsNullOrWhiteSpace($portValue)) { $portValue = '3002' }
$port = [int]$portValue
$serverReady = Test-NetConnection -ComputerName '127.0.0.1' -Port $port -InformationLevel Quiet -WarningAction SilentlyContinue
if (-not $serverReady) {
  $encodedCommand = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes('npm.cmd run dev'))
  Start-Process -FilePath 'powershell.exe' -WorkingDirectory $PSScriptRoot `
    -ArgumentList @('-NoExit', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', $encodedCommand)
  for ($attempt = 0; $attempt -lt 30; $attempt++) {
    Start-Sleep -Seconds 1
    $serverReady = Test-NetConnection -ComputerName '127.0.0.1' -Port $port -InformationLevel Quiet -WarningAction SilentlyContinue
    if ($serverReady) { break }
  }
}
if (-not $serverReady) { throw "Dashboard did not open port $port. Check the dashboard PowerShell window for its error." }

Start-Process "http://127.0.0.1:$port"
Write-Host 'MT5 terminals, dashboard, and browser are started.'
