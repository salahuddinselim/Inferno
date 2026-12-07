param(
  [string]$GoExecutable = $env:INFERNO_GO
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot

if (-not $GoExecutable) {
  $command = Get-Command go -ErrorAction SilentlyContinue
  if ($command) {
    $GoExecutable = $command.Source
  } else {
    $fallback = "$env:LOCALAPPDATA\Temp\opencode\go-toolchain\go\bin\go.exe"
    if (Test-Path -LiteralPath $fallback) {
      $GoExecutable = $fallback
    } else {
      throw "Go toolchain not found. Install Go 1.24+ or set INFERNO_GO."
    }
  }
}

$resource = "$root\apps\desktop\src-tauri\resources\inferno-service.exe"
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $resource) | Out-Null

Push-Location "$root\services\core"
try {
  & $GoExecutable build -trimpath -ldflags "-s -w" -o $resource ./cmd/inferno-service
  if ($LASTEXITCODE -ne 0) { throw "Go Core Service build failed" }
} finally {
  Pop-Location
}

Push-Location $root
try {
  & npm run tauri build
  if ($LASTEXITCODE -ne 0) { throw "Tauri bundle build failed" }
} finally {
  Pop-Location
}

Write-Output "Installers:"
Get-ChildItem "$root\apps\desktop\src-tauri\target\release\bundle" -Recurse -File |
  Where-Object { $_.Extension -in @(".exe", ".msi") } |
  ForEach-Object { $_.FullName }
