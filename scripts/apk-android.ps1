# Compila la APK de Tonea móvil (carpeta movil/) en Windows, fuera de OneDrive.
#   powershell -ExecutionPolicy Bypass -File scripts\apk-android.ps1            (usa D:\ToneaDev)
#   powershell -ExecutionPolicy Bypass -File scripts\apk-android.ps1 -Dev E:\ToneaDev
# La APK lleva Tonea completo: el servidor de este proyecto (Node.js móvil) con yt-dlp, QuickJS y ffmpeg de
# youtubedl-android, así que funciona sin PC.
# Necesita en -Dev: jdk17\ (Java 17), sdk\ (Android SDK con cmdline-tools y licencias aceptadas), platform-tools\ y
# nodejs-mobile\ (nodejs-mobile-v18.20.4-android.zip de github.com/nodejs-mobile/nodejs-mobile, descomprimido).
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
# solo se excluyen las carpetas de primer nivel (modules\tonea-engine\android sí se copia)
robocopy "$SRC\movil" "$Dev\build\movil" /E /XD "$SRC\movil\node_modules" "$SRC\movil\.expo" "$SRC\movil\android" "$SRC\movil\ios" /NFL /NDL /NJH /NJS /NP | Out-Null
robocopy "$SRC\shared" "$Dev\build\shared" /MIR /NFL /NDL /NJH /NJS /NP | Out-Null

Write-Host '== motor: Node.js móvil y el servidor de Tonea'
$eng = "$Dev\build\movil\modules\tonea-engine\android"
robocopy "$Dev\nodejs-mobile" "$eng\libnode" /MIR /NFL /NDL /NJH /NJS /NP | Out-Null
New-Item -ItemType Directory -Force "$eng\src\main\assets" | Out-Null
node "$SRC\scripts\empaquetar-android.js" "$Dev\server-stage" "$eng\src\main\assets\tonea-server.zip"
if ($LASTEXITCODE -ne 0) { throw 'No se pudo empaquetar el servidor.' }

Set-Location "$Dev\build\movil"
Write-Host '== dependencias'
npm install --no-audit --no-fund | Out-Null
Write-Host '== expo prebuild (aplica app.json y los módulos nativos)'
npx expo prebuild -p android --no-install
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
