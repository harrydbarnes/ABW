param([string] $PreviousInstaller, [string] $ExpectedExecutableHash)
$ErrorActionPreference = 'Stop'
$env:ABW_CI_TRACE = '1'
if (-not $env:CI) { throw 'Installer smoke checks must run on a disposable CI runner.' }
if ($PreviousInstaller -and $ExpectedExecutableHash -notmatch '^[A-Fa-f0-9]{64}$') {
    throw 'Previous-version upgrades require the verified current installer executable hash.'
}
$installers = @(Get-ChildItem 'src-tauri/target/release/bundle/nsis/*-setup.exe' -File)
if ($installers.Count -ne 1) { throw 'Expected one installer.' }
$directory = Join-Path $env:RUNNER_TEMP 'ABW-installer-smoke'
$runKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$preferenceKey = 'HKCU:\Software\net.insidemedia.abw'
if ((Test-Path $directory) -or (Test-Path $preferenceKey) -or
    (Get-ItemProperty $runKey -Name ABW -ErrorAction SilentlyContinue)) {
    throw 'Refusing to overwrite an existing ABW installation or startup preference.'
}
function Wait-SmokeExecutableReady([string] $Path, [string] $InstallDir) {
    Start-Sleep -Milliseconds 1500
    $deadline = (Get-Date).AddSeconds(25)
    $resolvedDir = $InstallDir.TrimEnd('\', '/')
    while ((Get-Date) -lt $deadline) {
        $running = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
            $_.ExecutablePath -and $_.ExecutablePath.StartsWith($resolvedDir, [StringComparison]::OrdinalIgnoreCase)
        }
        if (-not $running -and (Test-Path -LiteralPath $Path)) {
            $locked = $false
            $binaries = @(Get-ChildItem -LiteralPath $resolvedDir -Include '*.exe', '*.dll' -File -Recurse -ErrorAction SilentlyContinue)
            if ($binaries.Count -eq 0) { $binaries = @(Get-Item -LiteralPath $Path) }
            foreach ($bin in $binaries) {
                try {
                    $stream = [IO.File]::Open($bin.FullName, [IO.FileMode]::Open, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
                    $stream.Dispose()
                } catch {
                    $locked = $true
                    break
                }
            }
            if (-not $locked) { return }
        }
        Start-Sleep -Milliseconds 250
    }
    throw "Timed out waiting for executable lock release: $Path"
}

function Invoke-Setup([string[]] $Arguments, [string] $Scenario) {
    $stdoutPath = Join-Path $env:TEMP ("abw-setup-out-$([guid]::NewGuid().ToString('N')).log")
    $stderrPath = Join-Path $env:TEMP ("abw-setup-err-$([guid]::NewGuid().ToString('N')).log")
    $timer = [Diagnostics.Stopwatch]::StartNew()
    try {
        $process = Start-Process -FilePath $script:setupPath -ArgumentList $Arguments -WindowStyle Hidden -RedirectStandardOutput $stdoutPath -RedirectStandardError $stderrPath -PassThru
        $null = $process.Handle
        if (-not $process.WaitForExit(60000)) {
            $outText = if (Test-Path -LiteralPath $stdoutPath) { (Get-Content -LiteralPath $stdoutPath -Raw).Trim() } else { '' }
            $errText = if (Test-Path -LiteralPath $stderrPath) { (Get-Content -LiteralPath $stderrPath -Raw).Trim() } else { '' }
            $procs = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
                $_.ProcessId -eq $process.Id -or ($_.ExecutablePath -and $_.ExecutablePath.StartsWith($directory, [StringComparison]::OrdinalIgnoreCase))
            } | ForEach-Object { "$($_.ProcessId):$($_.Name)" }
            $windows = Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle } | ForEach-Object { "$($_.Id):$($_.ProcessName):$($_.MainWindowTitle)" }
            Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue
            Write-Warning "Installer '$Scenario' timed out. stdout=[$outText] stderr=[$errText] procs=[$($procs -join '; ')] windows=[$($windows -join '; ')]"
            throw 'Installer timed out.'
        }
        $timer.Stop()
        if ($process.ExitCode -ne 0) {
            $outText = if (Test-Path -LiteralPath $stdoutPath) { (Get-Content -LiteralPath $stdoutPath -Raw).Trim() } else { '' }
            $errText = if (Test-Path -LiteralPath $stderrPath) { (Get-Content -LiteralPath $stderrPath -Raw).Trim() } else { '' }
            $procs = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
                $_.ExecutablePath -and $_.ExecutablePath.StartsWith($directory, [StringComparison]::OrdinalIgnoreCase)
            } | ForEach-Object { "$($_.ProcessId):$($_.Name):$($_.ExecutablePath)" }
            Write-Warning "Installer '$Scenario' exited with $($process.ExitCode). stdout=[$outText] stderr=[$errText] procs=[$($procs -join '; ')]"
            throw "Installer failed: $($process.ExitCode)"
        }
    } finally {
        Remove-Item -LiteralPath $stdoutPath, $stderrPath -Force -ErrorAction SilentlyContinue
    }
    $setupBytes = (Get-Item -LiteralPath $script:setupPath).Length
    $installedBytes = (Get-ChildItem -LiteralPath $directory -File -Recurse | Measure-Object -Property Length -Sum).Sum
    $metric = "| $Scenario | $setupBytes | $installedBytes | $($timer.ElapsedMilliseconds) |"
    Write-Output $metric
    if ($env:GITHUB_STEP_SUMMARY) { Add-Content -LiteralPath $env:GITHUB_STEP_SUMMARY -Value $metric }
}
function Assert-Startup([bool] $Enabled, [bool] $Minimized = $false) {
    $value = Get-ItemProperty $runKey -Name ABW -ErrorAction SilentlyContinue
    if ($Enabled -ne [bool]$value) { throw 'Startup choice was not preserved.' }
    $expected = '"' + $directory + '\ABW.exe"'
    if ($Minimized) { $expected += ' --minimized' }
    if ($Enabled -and $value.ABW -ne $expected) {
        throw "Unexpected startup command. Expected $expected"
    }
}
if ($env:GITHUB_STEP_SUMMARY) {
    Add-Content -LiteralPath $env:GITHUB_STEP_SUMMARY -Value @(
        '', '### ABW installer measurements', '',
        '| Scenario | Setup bytes | Installed bytes | Installer ms |',
        '| --- | ---: | ---: | ---: |'
    )
}
$script:setupPath = if ($PreviousInstaller) { (Resolve-Path -LiteralPath $PreviousInstaller).Path } else { $installers[0].FullName }
Invoke-Setup @('/S', "/D=$directory") 'Fresh silent install'
$executable = Join-Path $directory 'ABW.exe'
if (-not (Test-Path $executable)) { throw 'Fresh installation did not create ABW.exe.' }
if (-not $PreviousInstaller) {
    $version = (Get-Content 'src-tauri/tauri.conf.json' -Raw | ConvertFrom-Json).version
    $installedVersion = (Get-Item $executable).VersionInfo.ProductVersion
    if ($installedVersion -notmatch ('^' + [regex]::Escape($version) + '(?:\.0)?$')) {
        throw "Fresh installer version mismatch: expected $version, found $installedVersion."
    }
    $ExpectedExecutableHash = (Get-FileHash $executable -Algorithm SHA256).Hash
    if ($env:GITHUB_OUTPUT) { "executable_hash=$ExpectedExecutableHash" >> $env:GITHUB_OUTPUT }
}
Assert-Startup $false
$dataDirectory = Join-Path $env:APPDATA 'net.insidemedia.abw'
if (Test-Path $dataDirectory) { throw 'Refusing to overwrite existing application data.' }
New-Item $dataDirectory -ItemType Directory | Out-Null
$sentinel = Join-Path $dataDirectory 'installer-smoke.txt'
Set-Content $sentinel 'preserve local user data'
@{
    spellCheck = $true; launchWrikeOnStart = $false; downloadNotifications = $false
    openAbwAtSystemStartup = $false; closeToNotificationArea = $true
    confirmBeforeClosingTabs = $true; openDownloadedFilesAutomatically = $false
    autoCheckForUpdates = $false
    customDictionary = @('InstallerSmoke'); theme = 'default'; startupTabUrls = @(); pinnedDownloadIds = @()
} | ConvertTo-Json | Set-Content (Join-Path $dataDirectory 'settings.json')
New-Item $preferenceKey -Force | Out-Null
New-ItemProperty $preferenceKey -Name StartupEnabled -Value 1 -PropertyType DWord -Force | Out-Null
if (-not (Test-Path -LiteralPath $runKey)) {
    New-Item -Path $runKey -Force | Out-Null
}
New-ItemProperty $runKey -Name ABW -Value ('"' + $executable + '"') -PropertyType String -Force | Out-Null
$app = Start-Process $executable -WindowStyle Hidden -PassThru
Start-Sleep -Seconds 8
if ($app.HasExited) { throw 'Installed app failed to stay running.' }
$script:setupPath = $installers[0].FullName
Invoke-Setup @('/S', '/UPDATE', "/D=$directory") 'Running app upgrade with startup visible'
if (-not $app.WaitForExit(10000)) {
    Stop-Process -Id $app.Id -Force -ErrorAction SilentlyContinue
    throw 'Running app did not exit during upgrade.'
}
Wait-SmokeExecutableReady $executable $directory
Assert-Startup $true
if ((Get-FileHash $executable -Algorithm SHA256).Hash -ne $ExpectedExecutableHash) {
    throw 'Upgrade executable differs from the verified fresh current installation.'
}
if ((Get-Content $sentinel -Raw).Trim() -ne 'preserve local user data') { throw 'Upgrade changed local user data.' }
if ((Get-Content (Join-Path $dataDirectory 'settings.json') -Raw | ConvertFrom-Json).customDictionary -notcontains 'InstallerSmoke') { throw 'Upgrade lost saved preferences.' }
Set-ItemProperty $runKey -Name ABW -Value ('"' + $executable + '" --minimized')
Wait-SmokeExecutableReady $executable $directory
Invoke-Setup @('/S', '/UPDATE', "/D=$directory") 'Upgrade with startup minimised'
Wait-SmokeExecutableReady $executable $directory
Assert-Startup $true $true
Remove-ItemProperty $runKey -Name ABW
Set-ItemProperty $preferenceKey -Name StartupEnabled -Value 0
Wait-SmokeExecutableReady $executable $directory
Invoke-Setup @('/S', '/UPDATE', "/D=$directory") 'Upgrade with startup disabled'
Wait-SmokeExecutableReady $executable $directory
Assert-Startup $false
if ((Get-FileHash $executable -Algorithm SHA256).Hash -ne $ExpectedExecutableHash) {
    throw 'Startup-disabled upgrade executable differs from the verified fresh current installation.'
}
Remove-Item -LiteralPath $preferenceKey -Recurse -Force
Wait-SmokeExecutableReady $executable $directory
Invoke-Setup @('/P', '/UPDATE', "/D=$directory") 'Passive upgrade'
Wait-SmokeExecutableReady $executable $directory
Assert-Startup $false
if ((Get-FileHash $executable -Algorithm SHA256).Hash -ne $ExpectedExecutableHash) {
    throw 'Passive upgrade executable differs from the verified fresh current installation.'
}
./scripts/native-workflow-smoke.ps1 -Executable $executable -DataDirectory $dataDirectory
node ./scripts/po-bridge-smoke.mjs $executable
if ($LASTEXITCODE -ne 0) { throw 'Automatic PO native messaging smoke test failed.' }
$uninstaller = Join-Path $directory 'uninstall.exe'
if (-not (Test-Path $uninstaller)) { throw 'Uninstaller was not created.' }
$process = Start-Process $uninstaller -ArgumentList @('/S', "_?=$directory") -WindowStyle Hidden -PassThru
if (-not $process.WaitForExit(180000)) { throw 'Uninstaller timed out.' }
if ($process.ExitCode -ne 0 -or (Test-Path $executable)) { throw 'Uninstall failed.' }
Assert-Startup $false
if (Test-Path $preferenceKey) { throw 'Uninstall did not remove the StartupEnabled preference key.' }
if (-not (Test-Path $sentinel)) { throw 'Uninstall unexpectedly removed local user data.' }
Write-Output 'Fresh silent install, running-app upgrade, passive upgrade, startup preservation and uninstall passed.'
$resolvedDirectory = [IO.Path]::GetFullPath($directory)
$runnerRoot = [IO.Path]::GetFullPath($env:RUNNER_TEMP).TrimEnd('\') + '\'
if (-not $resolvedDirectory.StartsWith($runnerRoot, [StringComparison]::OrdinalIgnoreCase)) { throw 'Unsafe installer cleanup path.' }
Remove-Item -LiteralPath $resolvedDirectory -Recurse -Force
if ([IO.Path]::GetFullPath($dataDirectory) -ne [IO.Path]::GetFullPath((Join-Path $env:APPDATA 'net.insidemedia.abw')) -or
    -not (Test-Path $sentinel)) { throw 'Unsafe application-data cleanup path.' }
Remove-Item -LiteralPath $dataDirectory -Recurse -Force
