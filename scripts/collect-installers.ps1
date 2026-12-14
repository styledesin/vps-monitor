$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$bundle = Join-Path $root 'src-tauri/target/release/bundle'
$destination = Join-Path $root 'release/windows-x64'
$installerPaths = @(
    (Join-Path $bundle 'msi/*.msi'),
    (Join-Path $bundle 'nsis/*-setup.exe')
)
$installers = @(Get-ChildItem -Path $installerPaths -File | Sort-Object Name)
if ($installers.Count -ne 2 -or @($installers.Extension | Sort-Object -Unique).Count -ne 2) {
    throw 'Expected exactly one MSI and one NSIS installer from the Windows build.'
}
New-Item -ItemType Directory -Path $destination -Force | Out-Null
$lines = foreach ($installer in $installers) {
    $copy = Join-Path $destination $installer.Name
    Copy-Item -LiteralPath $installer.FullName -Destination $copy
    $digest = (Get-FileHash -LiteralPath $copy -Algorithm SHA256).Hash.ToLowerInvariant()
    "$digest  $($installer.Name)"
}
$lines | Set-Content -LiteralPath (Join-Path $destination 'SHA256SUMS.txt') -Encoding ascii
$lines