param([Parameter(Mandatory)][string] $InstallDirectory)

$ErrorActionPreference = 'Stop'
$target = [IO.Path]::GetFullPath((Join-Path $InstallDirectory 'abw.exe'))
if ($env:LOCALAPPDATA) {
    $poCheckDir = Join-Path $env:LOCALAPPDATA 'ABW\po-check'
    $manifest = Join-Path $poCheckDir 'native-host.json'
    $backup = Join-Path $poCheckDir 'native-host.json.updating'
    if (Test-Path -LiteralPath $manifest) {
        Move-Item -LiteralPath $manifest -Destination $backup -Force -ErrorAction SilentlyContinue
    }
}
for ($attempt = 0; $attempt -lt 5; $attempt++) {
    $hosts = @(Get-CimInstance Win32_Process -Filter "Name='abw.exe'" -ErrorAction SilentlyContinue | Where-Object {
        $_.ExecutablePath -and
        [string]::Equals([IO.Path]::GetFullPath($_.ExecutablePath), $target, [StringComparison]::OrdinalIgnoreCase) -and
        $_.CommandLine -match '(?:^|\s)"?chrome-extension://[a-p]{32}/?(?:"|\s|$)'
    })
    if ($hosts.Count -eq 0) {
        if ($attempt -gt 0) { Start-Sleep -Milliseconds 150 }
        exit 0
    }
    foreach ($hostProcess in $hosts) {
        $process = Get-Process -Id $hostProcess.ProcessId -ErrorAction SilentlyContinue
        if ($process -and [Math]::Abs(($process.StartTime - $hostProcess.CreationDate).TotalMilliseconds) -lt 50) {
            Stop-Process -Id $hostProcess.ProcessId -Force -ErrorAction SilentlyContinue
            [void] $process.WaitForExit(2000)
        }
    }
    Start-Sleep -Milliseconds 150
}
exit 1
