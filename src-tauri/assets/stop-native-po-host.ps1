param([Parameter(Mandatory)][string] $InstallDirectory)

$ErrorActionPreference = 'Stop'
$target = Join-Path ([IO.Path]::GetFullPath($InstallDirectory)) 'abw.exe'
for ($attempt = 0; $attempt -lt 3; $attempt++) {
    $hosts = @(Get-CimInstance Win32_Process -Filter "Name='abw.exe'" | Where-Object {
        $_.ExecutablePath -eq $target -and $_.CommandLine -match '(?:^|\s)"?chrome-extension://[a-p]{32}/?(?:"|\s|$)'
    })
    if ($hosts.Count -eq 0) { exit 0 }
    foreach ($hostProcess in $hosts) {
        $process = Get-Process -Id $hostProcess.ProcessId -ErrorAction SilentlyContinue
        if ($process -and $process.Path -eq $target -and
            [Math]::Abs(($process.StartTime - $hostProcess.CreationDate).TotalMilliseconds) -lt 1) {
            Stop-Process -InputObject $process -ErrorAction Stop
            [void] $process.WaitForExit(1000)
        }
    }
    # Let setup replace the binary before the extension reconnects.
}
exit 1
