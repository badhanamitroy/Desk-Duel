param([switch]$Verify)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$manifest = Join-Path $root 'SHA256SUMS'
if ($Verify) {
    if (-not (Test-Path -LiteralPath $manifest)) { throw 'SHA256SUMS is missing.' }
    foreach ($line in [System.IO.File]::ReadAllLines($manifest)) {
        if ($line -notmatch '^([0-9a-fA-F]{64})  (.+)$') { throw "Invalid manifest line: $line" }
        $expected = $Matches[1]
        $relative = $Matches[2]
        $file = Join-Path $root $relative
        if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing file: $relative" }
        $actual = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash
        if ($actual -ne $expected) { throw "Checksum mismatch: $relative" }
    }
    Write-Host 'SHA-256 checksums verified.'
    exit 0
}
$names = @(
    '.gitattributes', '.gitignore', 'LICENSE', 'NOTICE', 'README.md',
    'package.json', 'package-lock.json', 'render.yaml', 'online-server.cjs',
    'DeskDuel.html', 'DeskDuel_Classic.html', 'Start_DeskDuel.bat',
    'server.py', 'platform.js'
)
$files = foreach ($name in $names) { Get-Item -LiteralPath (Join-Path $root $name) }
$files += Get-ChildItem -LiteralPath (Join-Path $root 'src'), (Join-Path $root 'scripts'), (Join-Path $root '.github') -Recurse -File |
    Where-Object { $_.FullName -notlike '*__pycache__*' -and $_.Extension -ne '.pyc' }
$lines = foreach ($file in ($files | Sort-Object FullName)) {
    $relative = $file.FullName.Substring($root.Length + 1).Replace('\', '/')
    $hash = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    "$hash  $relative"
}
[System.IO.File]::WriteAllLines($manifest, [string[]]$lines, [System.Text.UTF8Encoding]::new($false))
Write-Host "Updated $manifest"
