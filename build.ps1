param(
    [switch]$Release,
    [string]$Version,
    [string]$BuildRoot = 'C:\Temp\MDedit-Build'
)
$ErrorActionPreference = 'Stop'
$source = $PSScriptRoot
$root = [IO.Path]::GetFullPath($BuildRoot).TrimEnd('\')
if ($root -match '(?i)onedrive' -or $root.StartsWith($source + '\', [StringComparison]::OrdinalIgnoreCase) -or $root -eq $source) {
    throw 'BuildRoot must be outside OneDrive and the source directory.'
}
$manifest = Join-Path $source 'Cargo.toml'
$utf8 = [Text.UTF8Encoding]::new($false)
if ($Release) {
    $content = [IO.File]::ReadAllText($manifest)
    $match = [regex]::Match($content, '(?m)^version = "(\d+)\.(\d+)\.(\d+)"')
    if (!$match.Success) { throw 'Package version not found.' }
    if ($Version) {
        if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw 'Version must use major.minor.patch format.' }
        $version = $Version
    } else {
        $version = '{0}.{1}.{2}' -f $match.Groups[1].Value, $match.Groups[2].Value, ([int]$match.Groups[3].Value + 1)
    }
    $content = $content.Remove($match.Index, $match.Length).Insert($match.Index, 'version = "' + $version + '"')
    [IO.File]::WriteAllText($manifest, $content, $utf8)
}
$mirror = Join-Path $root 'srcmirror'
New-Item -ItemType Directory -Force $mirror | Out-Null
foreach ($file in @('Cargo.toml','Cargo.lock','build.rs')) {
    if (Test-Path (Join-Path $source $file)) { Copy-Item (Join-Path $source $file) $mirror -Force }
}
foreach ($directory in @('src','ui','assets')) {
    $destination = Join-Path $mirror $directory
    New-Item -ItemType Directory -Force $destination | Out-Null
    & robocopy (Join-Path $source $directory) $destination /E /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "Copy failed for $directory" }
}
$env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"
Push-Location $mirror
try {
    if ($Release) { & cargo build --release } else { & cargo test --locked }
    if ($LASTEXITCODE -ne 0) { throw 'Cargo failed.' }
} finally { Pop-Location }
if ($Release) {
    Copy-Item (Join-Path $mirror 'Cargo.lock') (Join-Path $source 'Cargo.lock') -Force
    $artifacts = Join-Path $root 'artifacts'
    New-Item -ItemType Directory -Force $artifacts | Out-Null
    $exe = Join-Path $artifacts 'MDedit.exe'
    Copy-Item (Join-Path $mirror 'target\release\mdedit.exe') $exe -Force
    $hash = (Get-FileHash $exe -Algorithm SHA256).Hash
    [IO.File]::WriteAllText($exe + '.sha256', "$hash  $([IO.Path]::GetFileName($exe))`n", $utf8)
    Write-Output "MDedit $version"
    Write-Output $exe
    Write-Output "SHA256 $hash"
}
