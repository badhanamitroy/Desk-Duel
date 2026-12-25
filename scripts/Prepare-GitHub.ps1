param([switch]$AllowSha1)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
& (Join-Path $PSScriptRoot 'Update-Checksums.ps1') -Verify
if ($LASTEXITCODE -ne 0) { throw 'Checksum verification failed.' }

$parent = Split-Path -Parent $root
$destination = Join-Path $parent ('Desk-Duel-GitHub-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
if (Test-Path -LiteralPath $destination) { throw 'Destination already exists.' }
& git clone -- 'https://github.com/badhanamitroy/Desk-Duel.git' $destination
if ($LASTEXITCODE -ne 0) { throw 'Git clone failed. Check access and authentication.' }
$format = (& git -C $destination rev-parse --show-object-format).Trim()
if ($LASTEXITCODE -ne 0) { throw 'Cannot determine repository format.' }
if ($format -ne 'sha256' -and -not $AllowSha1) {
    throw "Remote clone uses $format. No project files copied. Existing repositories cannot be converted in place. Clone retained at $destination"
}
$paths = foreach ($line in [System.IO.File]::ReadAllLines((Join-Path $root 'SHA256SUMS'))) {
    if ($line -notmatch '^[0-9a-fA-F]{64}  (.+)$') { throw 'Invalid manifest.' }
    $Matches[1]
}
foreach ($relative in (@($paths) + 'SHA256SUMS')) {
    if ([System.IO.Path]::IsPathRooted($relative) -or $relative -match '(^|[/\\])\.\.([/\\]|$)') {
        throw "Unsafe path: $relative"
    }
    $source = Join-Path $root $relative
    $target = Join-Path $destination $relative
    [System.IO.Directory]::CreateDirectory((Split-Path -Parent $target)) | Out-Null
    Copy-Item -LiteralPath $source -Destination $target -Force
}
Write-Host "Prepared $destination using $format. Review changes before committing."
Write-Output $destination
