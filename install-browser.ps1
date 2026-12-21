param([switch]$ShortcutOnly)
$ErrorActionPreference = 'Stop'
$destination = Join-Path $PSScriptRoot 'browser'
$exe = Join-Path $destination 'chrome-win64\chrome.exe'

if (!$ShortcutOnly) {
    $feed = 'https://googlechromelabs.github.io/chrome-for-testing/last-known-good-versions-with-downloads.json'
    $stable = (Invoke-RestMethod -Uri $feed -TimeoutSec 40).channels.Stable
    $version = $stable.version
    if ($version -notmatch '^\d+\.\d+\.\d+\.\d+$') { throw 'Invalid Chrome version' }
    $url = "https://storage.googleapis.com/chrome-for-testing-public/$version/win64/chrome-win64.zip"
    if ($url -notin $stable.downloads.chrome.url) { throw 'No stable win64 release found' }
    if (!(Test-Path -LiteralPath $exe) -or (Get-Item -LiteralPath $exe).VersionInfo.ProductVersion -ne $version) {
        if (Get-Process -Name chrome -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe }) {
            throw 'Close Chrome CBCC before updating.'
        }
        [void](New-Item -ItemType Directory -Path $destination -Force)
        $zip = Join-Path $destination "$version.zip"
        $headers = & curl.exe --fail --silent --show-error --retry 2 --max-time 300 --dump-header - --output $zip $url
        if ($LASTEXITCODE -ne 0) { throw 'Chrome download failed' }
        $checksum = [regex]::Match(($headers -join ' '), 'md5=([a-zA-Z0-9+/=]+)').Groups[1].Value
        $expected = [BitConverter]::ToString([Convert]::FromBase64String($checksum)).Replace('-', '')
        if ((Get-FileHash -LiteralPath $zip -Algorithm MD5).Hash -ne $expected) { throw 'Incomplete download' }
        Expand-Archive -LiteralPath $zip -DestinationPath $destination -Force
        if ((Get-Item -LiteralPath $exe).VersionInfo.ProductVersion -ne $version) { throw 'Wrong version' }
        Remove-Item -LiteralPath $zip
    }
}

$config = node (Join-Path $PSScriptRoot 'index.js') --shortcut-config | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or $config.chrome -ne $exe) { throw 'Check the browser installation.' }
$shell = New-Object -ComObject WScript.Shell
$link = $shell.CreateShortcut((Join-Path $PSScriptRoot 'Chrome CBCC.lnk'))
$link.TargetPath = $exe
$link.WorkingDirectory = $PSScriptRoot
$link.Arguments = ($config.args | ForEach-Object { '"' + $_ + '"' }) -join ' '
$link.IconLocation = "$exe,0"
$link.Description = 'Chrome CBCC'
$link.Save()
Write-Output "Chrome CBCC $((Get-Item -LiteralPath $exe).VersionInfo.ProductVersion)"
