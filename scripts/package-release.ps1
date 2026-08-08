param(
  [string]$Version = "1.0.0"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$release = Join-Path $root "release"
$winUnpacked = Join-Path $release "win-unpacked"
$serverStage = Join-Path $release "Wanxiang-Wendao-$Version-Server"
$portableZip = Join-Path $release "Wanxiang-Wendao-$Version-Portable.zip"
$serverZip = Join-Path $release "Wanxiang-Wendao-$Version-Server.zip"

if (-not (Get-ChildItem -LiteralPath $winUnpacked -Filter "*.exe" -File -ErrorAction SilentlyContinue)) {
  throw "No packaged client executable found. Run npm run release:win or npm run release:portable first."
}
if (-not (Test-Path (Join-Path $root "server\dist\index.js"))) {
  throw "server\dist\index.js was not found. Run npm run server:build first."
}

Remove-Item -LiteralPath $serverStage -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -LiteralPath $portableZip -Force -ErrorAction SilentlyContinue
Remove-Item -LiteralPath $serverZip -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Path $serverStage | Out-Null

$serverFiles = @(
  "dist",
  "content",
  "migrations",
  "schema.sql",
  "package.json",
  "package-lock.json",
  "README.md",
  "Dockerfile",
  "Dockerfile.executor"
)
foreach ($relative in $serverFiles) {
  $source = Join-Path $root "server\$relative"
  if (Test-Path $source) {
    Copy-Item -LiteralPath $source -Destination (Join-Path $serverStage $relative) -Recurse -Force
  }
}
Copy-Item -LiteralPath (Join-Path $root ".env.example") -Destination (Join-Path $serverStage ".env.example") -Force
Copy-Item -LiteralPath (Join-Path $root "docs\deployment-windows.md") -Destination (Join-Path $serverStage "DEPLOYMENT.md") -Force

Compress-Archive -Path (Join-Path $serverStage "*") -DestinationPath $serverZip -CompressionLevel Optimal
Compress-Archive -Path (Join-Path $winUnpacked "*") -DestinationPath $portableZip -CompressionLevel Optimal
Remove-Item -LiteralPath $serverStage -Recurse -Force

function Get-Sha256([string]$Path) {
  $sha256 = [System.Security.Cryptography.SHA256]::Create()
  $stream = [System.IO.File]::OpenRead($Path)
  try {
    return ([System.BitConverter]::ToString($sha256.ComputeHash($stream))).Replace("-", "").ToLowerInvariant()
  }
  finally {
    $stream.Dispose()
    $sha256.Dispose()
  }
}

$artifacts = @(
  (Join-Path $release "Wanxiang-Wendao-$Version-Setup.exe"),
  $portableZip,
  $serverZip
)
$checksumLines = foreach ($artifact in $artifacts) {
  "$(Get-Sha256 $artifact)  $(Split-Path -Leaf $artifact)"
}
$checksumPath = Join-Path $release "SHA256SUMS.txt"
[System.IO.File]::WriteAllLines($checksumPath, $checksumLines, [System.Text.Encoding]::ASCII)
$checksumLines | ForEach-Object { Write-Host $_ }

$intermediateFiles = @(
  (Join-Path $release "builder-debug.yml"),
  (Join-Path $release "Wanxiang-Wendao-$Version-Setup.exe.blockmap")
)
foreach ($intermediate in $intermediateFiles) {
  Remove-Item -LiteralPath $intermediate -Force -ErrorAction SilentlyContinue
}
if ([System.IO.Directory]::Exists($winUnpacked)) {
  [System.IO.Directory]::Delete($winUnpacked, $true)
}

Write-Host "Release bundles created:"
Write-Host "  $serverZip"
Write-Host "  $portableZip"
Write-Host "  $checksumPath"
