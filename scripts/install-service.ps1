<#
.SYNOPSIS
  Registers the INFERNO Core Service with the Windows Service Control Manager.
.DESCRIPTION
  Must run elevated. Creates the service as LocalSystem with automatic start
  and crash-recovery actions, grants the invoking user access to the IPC
  pipe/key, and starts it. Idempotent: re-running reinstalls the service.
#>
[CmdletBinding()]
param(
  [string]$BinaryPath = (Join-Path $PSScriptRoot "..\apps\desktop\src-tauri\resources\inferno-service.exe"),
  [string]$ServiceName = "INFERNO"
)

$ErrorActionPreference = "Stop"

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  throw "Run this script from an elevated PowerShell window."
}
if (-not (Test-Path $BinaryPath)) {
  throw "Service binary not found: $BinaryPath"
}
$resolved = (Resolve-Path $BinaryPath).Path

# A user-session instance would hold the named pipe and the singleton mutex.
Get-Process inferno-service -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 500

# The service runs as LocalSystem; the interactive user must be allowed to
# connect to the pipe and read the HMAC key.
$dataDir = Join-Path $env:PROGRAMDATA "SabrWare\INFERNO"
New-Item -ItemType Directory -Path $dataDir -Force | Out-Null
$userSid = $identity.User.Value
Set-Content -Path (Join-Path $dataDir "allowed_clients.txt") `
  -Value @("# SIDs allowed to talk to the INFERNO Core Service", $userSid) -Encoding ascii
Write-Output "Allowed IPC client SID: $userSid"

$existing = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
if ($existing) {
  Stop-Service -Name $ServiceName -Force -ErrorAction SilentlyContinue
  sc.exe delete $ServiceName | Out-Null
  Start-Sleep -Seconds 1
}

New-Service -Name $ServiceName `
  -BinaryPathName ('"' + $resolved + '"') `
  -DisplayName "INFERNO Core Service" `
  -Description "DNS filtering and network protection for INFERNO." `
  -StartupType Automatic | Out-Null

# Restart after crashes (5s, 10s, 30s), reset the failure counter daily.
sc.exe failure $ServiceName reset= 86400 actions= restart/5000/restart/10000/restart/30000 | Out-Null

Start-Service -Name $ServiceName
Start-Sleep -Seconds 2

$service = Get-Service -Name $ServiceName
$process = Get-Process inferno-service -ErrorAction SilentlyContinue
Write-Output "Service: $($service.Name) Status: $($service.Status) StartType: $($service.StartType)"
if ($process) {
  Write-Output "Process: Id=$($process.Id) Path=$($process.Path)"
} else {
  Write-Warning "Service registered but no inferno-service process is running."
}
