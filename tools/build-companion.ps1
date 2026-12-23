# Build and test the JAGA companion app. Usage: build-companion.ps1 [gradle tasks...]
# Default tasks: unit tests, then the debug APK.
# Phase 3: first builds the React interface (web/) into web/dist/web, which the APK bundles (D6).
param([string[]]$Tasks = @('testDebugUnitTest', 'assembleDebug'))
$env:JAVA_HOME    = 'C:\Program Files\Android\Android Studio\jbr'
$env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
# This network's IPv6 route to GitHub's release-asset host times out for Java (see tools/listener-probe/README.md).
$env:GRADLE_OPTS  = '-Djava.net.preferIPv4Stack=true'
$root = Split-Path -Parent $PSScriptRoot

Push-Location (Join-Path $root 'web')
try {
    if (-not (Test-Path node_modules)) { & npm ci; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }
    & npm run build
    if ($LASTEXITCODE -ne 0) { "web build failed"; exit $LASTEXITCODE }
} finally { Pop-Location }

Push-Location (Join-Path $root 'android')
try {
    & .\gradlew.bat @Tasks --no-daemon --console=plain
    $code = $LASTEXITCODE
    $apk = 'app\build\outputs\apk\debug\app-debug.apk'
    if (Test-Path $apk) { "APK $(Resolve-Path $apk) $((Get-Item $apk).Length)" }
    exit $code
} finally { Pop-Location }
