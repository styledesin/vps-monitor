$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Push-Location -LiteralPath $root
try {
    $prefixes = [ordered]@{}
    if ($env:USERPROFILE) { $prefixes[$env:USERPROFILE] = '/build-user' }
    if ($env:CARGO_HOME) { $prefixes[$env:CARGO_HOME] = '/cargo' }
    if ($env:RUSTUP_HOME) { $prefixes[$env:RUSTUP_HOME] = '/rustup' }
    $prefixes[$root] = '/vps-monitor'
    $flags = @()
    if ($env:CARGO_ENCODED_RUSTFLAGS) {
        $flags += $env:CARGO_ENCODED_RUSTFLAGS -split [char]31
    }
    foreach ($path in $prefixes.Keys) {
        foreach ($variant in @($path.Replace('\','/'), $path.Replace('/','\')) | Select-Object -Unique) {
            $flags += "--remap-path-prefix=$variant=$($prefixes[$path])"
        }
    }
    $flags += '-Clink-arg=/PDBALTPATH:%_PDB%'
    $prior = $env:CARGO_ENCODED_RUSTFLAGS
    $env:CARGO_ENCODED_RUSTFLAGS = $flags -join [char]31
    try {
        npm.cmd run tauri -- build --bundles nsis,msi -- --locked
        if ($LASTEXITCODE -ne 0) { throw 'Windows packaging failed.' }
        node scripts/check-binary-paths.mjs 'src-tauri/target/release/vps-monitor.exe'
        if ($LASTEXITCODE -ne 0) { throw 'The executable failed its local path check.' }
        $msi = @(Get-ChildItem -LiteralPath 'src-tauri/target/release/bundle/msi' -Filter '*.msi' -File)
        if ($msi.Count -ne 1) { throw 'Expected exactly one Windows MSI.' }
        & (Join-Path $PSScriptRoot 'check-msi-main-program.ps1') -InstallerPath $msi[0].FullName
    } finally {
        $env:CARGO_ENCODED_RUSTFLAGS = $prior
    }
} finally {
    Pop-Location
}
