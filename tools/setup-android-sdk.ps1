# JAGA Phase 0: install Android SDK command-line pieces from dl.google.com (official),
# set ANDROID_HOME / JAVA_HOME / PATH for the current user. Safe to re-run.
$ErrorActionPreference = 'Stop'
$jaga   = Split-Path -Parent $PSScriptRoot
$dl     = Join-Path $jaga 'tools\_downloads'
$log    = Join-Path $dl 'sdk-setup.log'
New-Item -ItemType Directory -Force $dl | Out-Null
Start-Transcript -Path $log -Force | Out-Null
try {
    $sdk  = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
    $jbr  = 'C:\Program Files\Android\Android Studio\jbr'
    $zip  = 'commandlinetools-win-17093898_latest.zip'
    $sha1 = '967ec3b35648fec8bb5720e2745b04073767a1ce'
    $latest = Join-Path $sdk 'cmdline-tools\latest'

    if (-not (Test-Path (Join-Path $latest 'bin\sdkmanager.bat'))) {
        $zipPath = Join-Path $dl $zip
        if (-not (Test-Path $zipPath)) {
            Invoke-WebRequest -UseBasicParsing "https://dl.google.com/android/repository/$zip" -OutFile $zipPath
        }
        $h = (Get-FileHash $zipPath -Algorithm SHA1).Hash.ToLower()
        if ($h -ne $sha1) { throw "SHA1 mismatch: $h" }
        $tmp = Join-Path $dl 'clt-extract'
        if (Test-Path $tmp) { Remove-Item -Recurse -Force $tmp }
        Expand-Archive $zipPath $tmp
        New-Item -ItemType Directory -Force (Join-Path $sdk 'cmdline-tools') | Out-Null
        Move-Item (Join-Path $tmp 'cmdline-tools') $latest
        Remove-Item -Recurse -Force $tmp
    }

    $env:JAVA_HOME    = $jbr
    $env:ANDROID_HOME = $sdk
    # cmdline-tools 24 replaces sdkmanager with the 'android' CLI (package names use '/', no licence step).
    $cli = Join-Path $latest 'bin\android.exe'
    & $cli "--sdk=$sdk" sdk install platform-tools platforms/android-35 build-tools/35.0.0
    & $cli "--sdk=$sdk" sdk list

    [Environment]::SetEnvironmentVariable('ANDROID_HOME', $sdk, 'User')
    [Environment]::SetEnvironmentVariable('JAVA_HOME', $jbr, 'User')
    $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
    $add = @((Join-Path $sdk 'platform-tools'), (Join-Path $jbr 'bin'))
    foreach ($p in $add) {
        if (($userPath -split ';') -notcontains $p) { $userPath = ($userPath.TrimEnd(';') + ';' + $p) }
    }
    [Environment]::SetEnvironmentVariable('Path', $userPath, 'User')

    & (Join-Path $jbr 'bin\java.exe') -version
    & (Join-Path $sdk 'platform-tools\adb.exe') version
    & (Join-Path $sdk 'platform-tools\adb.exe') devices -l
    'SDK_SETUP_DONE'
} catch {
    "SDK_SETUP_FAILED: $_"
} finally {
    Stop-Transcript | Out-Null
}
