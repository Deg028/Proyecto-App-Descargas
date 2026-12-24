package expo.modules.toneaengine

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

// Descargas en segundo plano: mientras haya alguna, un servicio en primer plano muestra su progreso en una notificación
// (y así Android no cierra Tonea al cambiar de app). Al terminar cada una, otra notificación avisa.
object Descargas {
  private const val TAG = "ToneaDescargas"
  private const val CANAL_PROGRESO = "tonea_descargas"
  private const val CANAL_AVISOS = "tonea_avisos"
  const val ID_PROGRESO = 4100
  private val ACTIVAS = setOf("queued", "downloading", "converting", "updating")
  @Volatile private var vigilando = false
  @Volatile var titulo = ""
  @Volatile var detalle = ""
  @Volatile var pct = -1

  private fun canales(ctx: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = ctx.getSystemService(NotificationManager::class.java)
    nm.createNotificationChannel(NotificationChannel(CANAL_PROGRESO, "Descargas en curso", NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) })
    nm.createNotificationChannel(NotificationChannel(CANAL_AVISOS, "Descargas terminadas", NotificationManager.IMPORTANCE_DEFAULT))
  }

  private fun abrirApp(ctx: Context): PendingIntent? {
    val intent = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName) ?: return null
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    return PendingIntent.getActivity(ctx, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  @Suppress("DEPRECATION")
  private fun builder(ctx: Context, canal: String): Notification.Builder =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(ctx, canal) else Notification.Builder(ctx)

  fun progreso(ctx: Context): Notification {
    canales(ctx)
    return builder(ctx, CANAL_PROGRESO)
      .setSmallIcon(R.drawable.tonea_notif)
      .setContentTitle(if (titulo.isNotEmpty()) titulo else "Descargando…")
      .setContentText(detalle)
      .setProgress(100, if (pct >= 0) pct else 0, pct < 0)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setContentIntent(abrirApp(ctx))
      .build()
  }

  private fun aviso(ctx: Context, cabecera: String, texto: String, id: Int) {
    canales(ctx)
    val n = builder(ctx, CANAL_AVISOS)
      .setSmallIcon(R.drawable.tonea_notif)
      .setContentTitle(cabecera)
      .setContentText(texto)
      .setStyle(Notification.BigTextStyle().bigText(texto))
      .setAutoCancel(true)
      .setContentIntent(abrirApp(ctx))
      .build()
    try { ctx.getSystemService(NotificationManager::class.java).notify(id, n) } catch (e: SecurityException) { /* sin permiso de notificaciones */ }
  }

  // Mira las descargas del servidor de Tonea (en este mismo teléfono) cada pocos segundos.
  fun vigilar(ctx: Context, puerto: Int) {
    if (vigilando) return
    vigilando = true
    val app = ctx.applicationContext
    Thread({
      val estados = HashMap<String, String>()
      var servicio = false
      var primera = true
      while (true) {
        try {
          val con = URL("http://127.0.0.1:$puerto/api/android/jobs").openConnection() as HttpURLConnection
          con.connectTimeout = 2000; con.readTimeout = 4000
          val lista = JSONArray(con.inputStream.bufferedReader().use { it.readText() })
          val activas = ArrayList<JSONObject>()
          for (i in 0 until lista.length()) {
            val j = lista.getJSONObject(i)
            val id = j.optString("id"); val st = j.optString("status"); val antes = estados[id]
            if (st in ACTIVAS) activas.add(j)
            if (!primera && antes != null && antes in ACTIVAS && st !in ACTIVAS) {
              val nombre = j.optString("title").ifEmpty { "Tu descarga" }
              if (st == "done") aviso(app, "Descarga completada", nombre, id.hashCode())
              else if (st == "error") aviso(app, "No se pudo descargar", nombre + (j.optString("error").let { if (it.isNotEmpty()) ": $it" else "" }), id.hashCode())
            }
            estados[id] = st
          }
          primera = false
          if (activas.isNotEmpty()) {
            val cur = activas.firstOrNull { it.optString("status") != "queued" } ?: activas[0]
            titulo = cur.optString("title")
            pct = cur.optDouble("percent", 0.0).toInt().coerceIn(0, 100)
            val st = cur.optString("status")
            detalle = (if (activas.size > 1) "${activas.size} descargas · " else "") +
              when (st) { "converting" -> "Convirtiendo…"; "queued" -> "En cola"; "updating" -> "Actualizando yt-dlp…"; else -> "$pct %" }
            if (st == "queued" || st == "updating") pct = -1
            if (!servicio) {
              try {
                val intent = Intent(app, DownloadService::class.java)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) app.startForegroundService(intent) else app.startService(intent)
                servicio = true
              } catch (e: Exception) { Log.w(TAG, "sin servicio en primer plano: ${e.message}") }
            } else {
              try { app.getSystemService(NotificationManager::class.java).notify(ID_PROGRESO, progreso(app)) } catch (e: SecurityException) { }
            }
          } else if (servicio) {
            app.stopService(Intent(app, DownloadService::class.java))
            servicio = false
          }
        } catch (e: Exception) { /* el servidor aún arranca */ }
        try { Thread.sleep(if (servicio) 1500 else 3000) } catch (e: InterruptedException) { return@Thread }
      }
    }, "tonea-descargas").apply { isDaemon = true }.start()
  }
}

class DownloadService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val n = Descargas.progreso(this)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) startForeground(Descargas.ID_PROGRESO, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
    else startForeground(Descargas.ID_PROGRESO, n)
    return START_NOT_STICKY
  }
  override fun onDestroy() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) stopForeground(STOP_FOREGROUND_REMOVE) else @Suppress("DEPRECATION") stopForeground(true)
    super.onDestroy()
  }
}
