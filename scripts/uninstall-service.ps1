<#
.SYNOPSIS
  Stops and removes the INFERNO Core Service.
.DESCRIPTION
  Must run elevated. Stopping the service gracefully restores any DNS
  configuration that protection changed, then the service is deleted.
#>
[CmdletBinding()]
param([string]$ServiceName = "INFERNO")

$ErrorActionPreference = "Stop"

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  throw "Run this script from an elevated PowerShell window."
}

$service = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
if (-not $service) {
  Write-Output "Service $ServiceName is not installed."
  return
}

Stop-Service -Name $ServiceName -Force
# Graceful shutdown restores DNS before the process exits; wait for it.
$deadline = (Get-Date).AddSeconds(30)
while ((Get-Process inferno-service -ErrorAction SilentlyContinue) -and (Get-Date) -lt $deadline) {
  Start-Sleep -Milliseconds 500
}
sc.exe delete $ServiceName | Out-Null
Start-Sleep -Seconds 1

if (Get-Service -Name $ServiceName -ErrorAction SilentlyContinue) {
  throw "Service $ServiceName still exists after delete."
}
Write-Output "Service $ServiceName removed."
