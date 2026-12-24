# Compila la APK de Tonea móvil (carpeta movil/) en Windows, fuera de OneDrive.
#   powershell -ExecutionPolicy Bypass -File scripts\apk-android.ps1            (usa D:\ToneaDev)
#   powershell -ExecutionPolicy Bypass -File scripts\apk-android.ps1 -Dev E:\ToneaDev
# Necesita en -Dev: jdk17\ (Java 17), sdk\ (Android SDK con cmdline-tools y licencias aceptadas) y platform-tools\.
# Requisitos de Windows (una vez): rutas largas activadas (LongPathsEnabled=1, con permiso de administrador) y
# ninja 1.12 o más nuevo en sdk\cmake\<versión>\bin (el 1.10 que trae el SDK no entiende rutas largas).
# El resultado queda en <Dev>\Tonea.apk. Con -Install, la instala en el teléfono conectado por adb.
param([string]$Dev = 'D:\ToneaDev', [switch]$Install)
$ErrorActionPreference = 'Stop'
$SRC = Split-Path $PSScriptRoot -Parent
$env:JAVA_HOME = "$Dev\jdk17"; $env:ANDROID_HOME = "$Dev\sdk"; $env:ANDROID_SDK_ROOT = "$Dev\sdk"
$env:GRADLE_USER_HOME = "$Dev\gradle"; $env:npm_config_cache = "$Dev\npm-cache"; $env:TEMP = "$Dev\tmp"; $env:TMP = "$Dev\tmp"
$env:Path = "$Dev\jdk17\bin;$Dev\platform-tools;$env:Path"; $env:CI = '1'; $env:NODE_ENV = 'production'
New-Item -ItemType Directory -Force "$Dev\build", "$Dev\tmp" | Out-Null

Write-Host '== copiando el proyecto'
robocopy "$SRC\movil" "$Dev\build\movil" /E /XD node_modules .expo android ios /NFL /NDL /NJH /NJS /NP | Out-Null
robocopy "$SRC\shared" "$Dev\build\shared" /MIR /NFL /NDL /NJH /NJS /NP | Out-Null
Set-Location "$Dev\build\movil"
Write-Host '== dependencias'
npm install --no-audit --no-fund | Out-Null
if (-not (Test-Path "$Dev\build\movil\android\gradlew.bat")) {
  Write-Host '== expo prebuild'
  npx expo prebuild -p android --no-install
}
Set-Location "$Dev\build\movil\android"
# poca memoria: una sola línea de jvmargs y menos trabajo en paralelo; solo arm64 (los teléfonos actuales)
$gp = (Get-Content gradle.properties) | Where-Object { $_ -notmatch '^(org\.gradle\.jvmargs|org\.gradle\.workers\.max|kotlin\.compiler\.execution\.strategy|reactNativeArchitectures)=' }
$gp += 'org.gradle.jvmargs=-Xmx2560m -XX:MaxMetaspaceSize=768m -XX:+UseSerialGC', 'org.gradle.workers.max=2', 'kotlin.compiler.execution.strategy=in-process', 'reactNativeArchitectures=arm64-v8a'
Set-Content gradle.properties $gp -Encoding ascii
Write-Host '== gradle assembleRelease (la primera vez tarda 20-40 min; después, unos minutos)'
& "$Dev\build\movil\android\gradlew.bat" assembleRelease --no-daemon --console=plain -x lintVitalAnalyzeRelease -x lintVitalReportRelease -x lintVitalRelease
if ($LASTEXITCODE -ne 0) { throw 'La compilación falló (mira el registro de arriba).' }
$apk = Get-ChildItem "$Dev\build\movil\android\app\build\outputs\apk\release\*.apk" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
Copy-Item $apk.FullName "$Dev\Tonea.apk" -Force
Write-Host ("APK: $Dev\Tonea.apk ({0:N1} MB)" -f ((Get-Item "$Dev\Tonea.apk").Length / 1MB))
if ($Install) { & "$Dev\platform-tools\adb.exe" install -r "$Dev\Tonea.apk" }
