package expo.modules.toneaengine

import android.content.Context
import android.content.Intent
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.Settings
import android.system.Os
import android.util.Log
import com.yausername.ffmpeg.FFmpeg
import com.yausername.youtubedl_android.YoutubeDL
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.zip.ZipInputStream

// Node.js móvil: se arranca una sola vez por proceso y se queda funcionando en su propio hilo.
object NodeBridge {
  init {
    System.loadLibrary("node")
    System.loadLibrary("tonea-native")
  }
  external fun startNode(arguments: Array<String>): Int
}

// Motor de Tonea en el teléfono: prepara yt-dlp, QuickJS y ffmpeg (youtubedl-android), descomprime el servidor de Tonea
// y lo arranca con Node.js en 127.0.0.1. La interfaz (WebView) se conecta a él igual que en el PC.
class ToneaEngineModule : Module() {
  companion object {
    private const val TAG = "ToneaEngine"
    const val PORT = 3000
    @Volatile var started = false
    @Volatile var error: String? = null
    @Volatile var downloads: String = ""
    private val scanner = Executors.newSingleThreadScheduledExecutor()
  }

  private val context: Context
    get() = appContext.reactContext ?: throw IllegalStateException("Sin contexto de Android")

  private fun sharedText(intent: Intent?): String? =
    if (intent?.action == Intent.ACTION_SEND && intent.type?.startsWith("text/") == true) intent.getStringExtra(Intent.EXTRA_TEXT)?.takeIf { it.isNotBlank() } else null

  private fun allFilesAccess() = Build.VERSION.SDK_INT < Build.VERSION_CODES.R || Environment.isExternalStorageManager()

  override fun definition() = ModuleDefinition {
    Name("ToneaEngine")

    Function("hasAllFilesAccess") { allFilesAccess() }

    // «Descargar con Tonea» (menú Compartir): con la app ya abierta llega como evento; al abrirla, se lee una vez.
    Events("onShare")
    OnNewIntent { intent -> sharedText(intent)?.let { sendEvent("onShare", mapOf("text" to it)) } }
    Function("takeShared") {
      val act = appContext.currentActivity ?: return@Function ""
      val text = sharedText(act.intent) ?: return@Function ""
      act.intent = Intent(act.intent).apply { action = Intent.ACTION_MAIN; removeExtra(Intent.EXTRA_TEXT) }   // no se repite
      text
    }

    // Ajustes de Android → Acceso a todos los archivos → Tonea
    Function("openAllFilesSettings") {
      val ctx = context
      val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R)
        Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:" + ctx.packageName))
      else Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + ctx.packageName))
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      try { ctx.startActivity(intent) } catch (e: Exception) {
        ctx.startActivity(Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
    }

    // Duplicar la pantalla en el TV (Transmitir / Smart View / Miracast, según la marca del teléfono)
    Function("openCastSettings") {
      val ctx = context
      val opciones = listOf(Settings.ACTION_CAST_SETTINGS, "android.settings.WIFI_DISPLAY_SETTINGS", Settings.ACTION_SETTINGS)
      opciones.any { accion ->
        try { ctx.startActivity(Intent(accion).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); true } catch (e: Exception) { false }
      }
    }

    // Cookies de una web en las WebViews de la app (para la sesión de YouTube Music que se inicia dentro de Tonea)
    Function("cookies") { url: String -> android.webkit.CookieManager.getInstance().getCookie(url) ?: "" }

    Function("status") { mapOf("started" to started, "error" to error, "port" to PORT, "downloads" to downloads) }

    AsyncFunction("start") { opts: Map<String, Any?> ->
      if (!started) startEngine(opts["folder"] as? String ?: "snaptube/download/SnapTube Audio")
      mapOf("port" to PORT, "downloads" to downloads)
    }
  }

  @Synchronized
  private fun startEngine(folder: String) {
    if (started) return
    val ctx = context
    try {
      // 1. yt-dlp (Python + QuickJS) y ffmpeg: la primera vez se descomprimen (unos segundos)
      YoutubeDL.getInstance().init(ctx)
      FFmpeg.getInstance().init(ctx)

      // 2. el servidor de Tonea, descomprimido de nuevo cada vez que se instala otra versión de la app
      val server = File(ctx.filesDir, "server")
      val stamp = File(ctx.filesDir, "server.version")
      val version = ctx.packageManager.getPackageInfo(ctx.packageName, 0).lastUpdateTime.toString()
      if (!File(server, "android.js").exists() || !stamp.exists() || stamp.readText() != version) {
        server.deleteRecursively()
        unzipAsset(ctx, "tonea-server.zip", server)
        stamp.writeText(version)
      }

      // 3. ffmpeg y ffprobe con su nombre de siempre (yt-dlp los busca así en --ffmpeg-location)
      val lib = ctx.applicationInfo.nativeLibraryDir
      val bin = File(ctx.filesDir, "bin").apply { mkdirs() }
      for ((name, target) in listOf("ffmpeg" to "libffmpeg.so", "ffprobe" to "libffprobe.so")) {
        val link = File(bin, name)
        link.delete()
        try { Os.symlink("$lib/$target", link.absolutePath) } catch (e: Exception) { Log.w(TAG, "enlace $name: ${e.message}") }
      }

      // 4. carpeta de las descargas: la de Snaptube Audio si hay permiso de archivos; si no, la de la app
      val dl = if (allFilesAccess()) File(Environment.getExternalStorageDirectory(), folder)
               else File(ctx.getExternalFilesDir(Environment.DIRECTORY_MUSIC) ?: ctx.filesDir, "Tonea")
      dl.mkdirs()
      downloads = dl.absolutePath

      // 5. la misma orden y el mismo entorno con que youtubedl-android ejecuta yt-dlp
      val base = File(ctx.noBackupFilesDir, "youtubedl-android")
      val python = File(base, "packages/python").absolutePath
      val ffmpegPkg = File(base, "packages/ffmpeg").absolutePath
      val aria2c = File(base, "packages/aria2c").absolutePath
      val cache = ctx.cacheDir.absolutePath
      val ytdlp = JSONObject()
        .put("cmd", "$lib/libpython.so")
        .put("pre", JSONArray().put(File(base, "yt-dlp/yt-dlp").absolutePath))
        .put("env", JSONObject()
          .put("LD_LIBRARY_PATH", "$python/usr/lib:$ffmpegPkg/usr/lib:$aria2c/usr/lib")
          .put("SSL_CERT_FILE", "$python/usr/etc/tls/cert.pem")
          .put("PATH", (System.getenv("PATH") ?: "/system/bin") + ":" + lib)
          .put("PYTHONHOME", "$python/usr")
          .put("HOME", "$python/usr")
          .put("TMPDIR", cache))
      val temp = File(cache, "descargas").apply { mkdirs() }
      val cfg = JSONObject()
        .put("PORT", PORT.toString())
        .put("HOST", "127.0.0.1")
        .put("TONEA_ANDROID", "1")
        .put("TONEA_TZ", java.util.TimeZone.getDefault().id)
        .put("TONEA_YTDLP", ytdlp.toString())
        .put("TONEA_JS_RUNTIMES", "quickjs:$lib/libqjs.so")
        .put("TONEA_FFMPEG_DIR", bin.absolutePath)
        .put("TONEA_DOWNLOADS", downloads)
        .put("TONEA_DATA", File(ctx.filesDir, "data").absolutePath)
        .put("TONEA_SECRET_DIR", File(ctx.filesDir, "secret").absolutePath)
        .put("TONEA_META_DIR", File(ctx.filesDir, "meta").absolutePath)
        .put("TONEA_TEMP", temp.absolutePath)
        .put("TMPDIR", cache)
        .put("HOME", ctx.filesDir.absolutePath)

      // 6. Node.js en su hilo (pila grande, como recomienda nodejs-mobile)
      val script = File(server, "android.js").absolutePath
      Thread(null, {
        try {
          val code = NodeBridge.startNode(arrayOf("node", script, cfg.toString()))
          error = "Node.js terminó (código $code)"
          Log.e(TAG, error!!)
        } catch (e: Throwable) {
          error = e.message ?: e.toString()
          Log.e(TAG, "Node.js no arrancó", e)
        }
      }, "tonea-node", 64L * 1024 * 1024).start()
      started = true
      startMediaScan(ctx, dl)
      Descargas.vigilar(ctx, PORT)   // notificaciones de las descargas
    } catch (e: Throwable) {
      error = e.message ?: e.toString()
      Log.e(TAG, "No se pudo preparar el motor", e)
      throw e
    }
  }

  private fun unzipAsset(ctx: Context, name: String, dest: File) {
    dest.mkdirs()
    val root = dest.canonicalPath + File.separator
    ZipInputStream(ctx.assets.open(name).buffered()).use { zip ->
      while (true) {
        val entry = zip.nextEntry ?: break
        val out = File(dest, entry.name)
        if (!out.canonicalPath.startsWith(root)) continue   // nada fuera de la carpeta
        if (entry.isDirectory) out.mkdirs()
        else { out.parentFile?.mkdirs(); out.outputStream().use { zip.copyTo(it) } }
      }
    }
  }

  // Las canciones nuevas (o borradas) se avisan a Android para que aparezcan en los reproductores y en la galería de música.
  private fun startMediaScan(ctx: Context, dir: File) {
    val known = HashMap<String, Long>()
    val media = Regex("\\.(mp3|m4a|opus|ogg|wav|flac|aac|mp4|webm|mkv|mov)$", RegexOption.IGNORE_CASE)
    var first = true
    scanner.scheduleWithFixedDelay({
      try {
        val now = HashMap<String, Long>()
        // las carpetas ocultas (la carpeta privada «.privado») no se avisan a la galería
        dir.walkTopDown().onEnter { it == dir || !it.name.startsWith(".") }.maxDepth(2).filter { it.isFile && media.containsMatchIn(it.name) }.forEach { now[it.absolutePath] = it.lastModified() }
        val changed = if (first) emptyList() else now.filter { known[it.key] != it.value }.keys + known.keys.filter { it !in now }
        first = false
        known.clear(); known.putAll(now)
        if (changed.isNotEmpty()) MediaScannerConnection.scanFile(ctx, changed.toTypedArray(), null, null)
      } catch (e: Exception) { Log.w(TAG, "escaneo: ${e.message}") }
    }, 5, 15, TimeUnit.SECONDS)
  }
}
