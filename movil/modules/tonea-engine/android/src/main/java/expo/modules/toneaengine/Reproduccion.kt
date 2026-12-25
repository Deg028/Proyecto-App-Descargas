package expo.modules.toneaengine

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.drawable.Icon
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

// Lo que suena en Tonea (canción o video) en la pantalla de bloqueo y en la notificación: título, artista, portada,
// anterior / reproducir-pausa / siguiente y barra de avance. Los botones (y los de los auriculares) vuelven a la
// interfaz como órdenes ('play', 'pause', 'next', 'prev', 'seek:<segundos>'). Mientras suena, un servicio en primer
// plano evita que Android cierre Tonea al cambiar de app.
object Reproduccion {
  private const val TAG = "ToneaReproduccion"
  private const val CANAL = "tonea_reproduccion"
  const val ID = 4200
  private const val PAUSA_MAX = 10 * 60 * 1000L   // en pausa más de 10 minutos: la notificación ya se puede quitar
  const val A_PREV = "expo.modules.toneaengine.PREV"
  const val A_PLAY = "expo.modules.toneaengine.PLAYPAUSE"
  const val A_NEXT = "expo.modules.toneaengine.NEXT"
  const val A_CERRAR = "expo.modules.toneaengine.CERRAR"

  // la interfaz (ToneaEngineModule) recibe las órdenes por aquí
  @Volatile var onCmd: ((String) -> Unit)? = null
  @Volatile var servicio = false

  private val main = Handler(Looper.getMainLooper())
  private val hilo = Executors.newSingleThreadExecutor()
  private var session: MediaSession? = null
  private var titulo = ""
  private var artista = ""
  private var arteUrl = ""
  private var arte: Bitmap? = null
  @Volatile var sonando = false
  private var durMs = 0L
  private var posMs = 0L
  private var activo = false
  private var pausaDesde = 0L
  private val vencePausa = Runnable { pausaLarga() }

  fun cmd(c: String) { main.post { try { onCmd?.invoke(c) } catch (e: Exception) { Log.w(TAG, "orden: ${e.message}") } } }

  // Datos que manda la interfaz: { title, artist, artwork, playing, duration, position, kind } o { clear: true }
  fun actualizar(ctx: Context, m: Map<String, Any?>) {
    val app = ctx.applicationContext
    appRef = app
    if (m["clear"] == true) { main.post { limpiar(app) }; return }
    val num = { k: String -> (m[k] as? Number)?.toDouble() ?: 0.0 }
    val t = m["title"]?.toString().orEmpty()
    val a = m["artist"]?.toString().orEmpty()
    val playing = m["playing"] == true
    val dur = (num("duration") * 1000).toLong()
    val pos = (num("position") * 1000).toLong()
    var url = m["artwork"]?.toString().orEmpty()
    if (url.startsWith("/")) url = "http://127.0.0.1:${ToneaEngineModule.PORT}$url"
    main.post {
      titulo = t; artista = a; sonando = playing; durMs = dur; posMs = pos; activo = true
      if (url != arteUrl) {
        arteUrl = url; arte = null
        if (url.startsWith("http")) hilo.execute {
          val b = bajarArte(url)
          main.post { if (arteUrl == url && activo) { arte = b; publicar(app) } }
        }
      }
      publicar(app)
    }
  }

  private fun bajarArte(url: String): Bitmap? = try {
    val con = URL(url).openConnection() as HttpURLConnection
    con.connectTimeout = 4000; con.readTimeout = 6000
    val bytes = con.inputStream.use { it.readBytes() }
    val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts)
    var s = 1
    while (opts.outWidth / (s * 2) >= 512 && opts.outHeight / (s * 2) >= 512) s *= 2
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = s })
  } catch (e: Exception) { null }

  private fun sesion(app: Context): MediaSession {
    session?.let { return it }
    val s = MediaSession(app, "Tonea")
    s.setCallback(object : MediaSession.Callback() {
      override fun onPlay() = cmd("play")
      override fun onPause() = cmd("pause")
      override fun onStop() = cmd("pause")
      override fun onSkipToNext() = cmd("next")
      override fun onSkipToPrevious() = cmd("prev")
      override fun onSeekTo(pos: Long) = cmd("seek:" + pos / 1000.0)
    }, main)
    @Suppress("DEPRECATION")
    s.setFlags(MediaSession.FLAG_HANDLES_MEDIA_BUTTONS or MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS)
    abrirApp(app)?.let { s.setSessionActivity(it) }
    s.isActive = true
    session = s
    return s
  }

  private fun publicar(app: Context) {
    val s = sesion(app)
    val meta = MediaMetadata.Builder()
      .putString(MediaMetadata.METADATA_KEY_TITLE, titulo)
      .putString(MediaMetadata.METADATA_KEY_ARTIST, artista)
      .putLong(MediaMetadata.METADATA_KEY_DURATION, durMs)
    arte?.let { meta.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, it) }
    s.setMetadata(meta.build())
    s.setPlaybackState(PlaybackState.Builder()
      .setActions(PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_PLAY_PAUSE or PlaybackState.ACTION_STOP or
        PlaybackState.ACTION_SKIP_TO_NEXT or PlaybackState.ACTION_SKIP_TO_PREVIOUS or PlaybackState.ACTION_SEEK_TO)
      .setState(if (sonando) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED, posMs, if (sonando) 1f else 0f, SystemClock.elapsedRealtime())
      .build())
    val nm = app.getSystemService(NotificationManager::class.java)
    main.removeCallbacks(vencePausa)
    if (sonando) {
      pausaDesde = 0L
      if (!servicio) {
        try {
          val i = Intent(app, PlaybackService::class.java)
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) app.startForegroundService(i) else app.startService(i)
        } catch (e: Exception) { Log.w(TAG, "sin servicio en primer plano: ${e.message}"); avisar(nm, app) }
      } else avisar(nm, app)
    } else {
      if (pausaDesde == 0L) pausaDesde = SystemClock.elapsedRealtime()
      avisar(nm, app)
      main.postDelayed(vencePausa, PAUSA_MAX)
    }
  }

  private fun avisar(nm: NotificationManager, app: Context) {
    try { nm.notify(ID, notificacion(app)) } catch (e: SecurityException) { /* sin permiso de notificaciones */ }
  }

  // En pausa mucho rato: se deja de estar en primer plano y la notificación se puede quitar deslizando.
  private fun pausaLarga() {
    if (sonando || !activo) return
    val app = appRef ?: return
    if (servicio) app.stopService(Intent(app, PlaybackService::class.java))
    main.postDelayed({ if (!sonando && activo) avisar(app.getSystemService(NotificationManager::class.java), app) }, 300)
  }
  private var appRef: Context? = null

  fun limpiar(app: Context) {
    activo = false; sonando = false; arteUrl = ""; arte = null; pausaDesde = 0L
    main.removeCallbacks(vencePausa)
    if (servicio) app.stopService(Intent(app, PlaybackService::class.java))
    app.getSystemService(NotificationManager::class.java).cancel(ID)
    session?.let { it.isActive = false; it.release() }
    session = null
  }

  private fun canal(app: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = app.getSystemService(NotificationManager::class.java)
    if (nm.getNotificationChannel(CANAL) != null) return
    nm.createNotificationChannel(NotificationChannel(CANAL, "Reproducción", NotificationManager.IMPORTANCE_LOW).apply {
      setShowBadge(false); lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    })
  }

  private fun abrirApp(app: Context): PendingIntent? {
    val i = app.packageManager.getLaunchIntentForPackage(app.packageName) ?: return null
    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    return PendingIntent.getActivity(app, 1, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  private fun boton(app: Context, accion: String, req: Int): PendingIntent =
    PendingIntent.getBroadcast(app, req, Intent(app, BotonesReceiver::class.java).setAction(accion), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

  fun notificacion(ctx: Context): Notification {
    val app = ctx.applicationContext
    appRef = app
    canal(app)
    val s = sesion(app)
    @Suppress("DEPRECATION")
    val b = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(app, CANAL) else Notification.Builder(app)
    val accion = { icono: Int, texto: String, a: String, req: Int -> Notification.Action.Builder(Icon.createWithResource(app, icono), texto, boton(app, a, req)).build() }
    b.setSmallIcon(R.drawable.tonea_notif)
      .setContentTitle(titulo.ifEmpty { "Tonea" })
      .setContentText(artista)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setOnlyAlertOnce(true)
      .setShowWhen(false)
      .setOngoing(sonando || (pausaDesde != 0L && SystemClock.elapsedRealtime() - pausaDesde < PAUSA_MAX))
      .setDeleteIntent(boton(app, A_CERRAR, 13))
      .addAction(accion(android.R.drawable.ic_media_previous, "Anterior", A_PREV, 10))
      .addAction(if (sonando) accion(android.R.drawable.ic_media_pause, "Pausar", A_PLAY, 11) else accion(android.R.drawable.ic_media_play, "Reproducir", A_PLAY, 11))
      .addAction(accion(android.R.drawable.ic_media_next, "Siguiente", A_NEXT, 12))
      .setStyle(Notification.MediaStyle().setMediaSession(s.sessionToken).setShowActionsInCompactView(0, 1, 2))
    abrirApp(app)?.let { b.setContentIntent(it) }
    arte?.let { b.setLargeIcon(it) }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
    return b.build()
  }

  // botones de la notificación
  fun boton(accion: String?) {
    when (accion) {
      A_PREV -> cmd("prev")
      A_NEXT -> cmd("next")
      A_PLAY -> { val c = if (sonando) "pause" else "play"; sonando = !sonando; appRef?.let { main.post { publicar(it) } }; cmd(c) }
      A_CERRAR -> { cmd("pause"); appRef?.let { a -> main.post { limpiar(a) } } }
    }
  }
}

class BotonesReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) = Reproduccion.boton(intent.action)
}

// Servicio en primer plano mientras suena algo: Android no cierra Tonea y la música sigue con la pantalla apagada.
class PlaybackService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val n = Reproduccion.notificacion(this)
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) startForeground(Reproduccion.ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
      else startForeground(Reproduccion.ID, n)
      Reproduccion.servicio = true
    } catch (e: Exception) {
      Log.w("ToneaReproduccion", "primer plano: ${e.message}")
      stopSelf()
    }
    return START_NOT_STICKY
  }
  // Tonea cerrada desde las apps recientes: se quita la notificación
  override fun onTaskRemoved(rootIntent: Intent?) {
    Reproduccion.limpiar(applicationContext)
    stopSelf()
  }
  override fun onDestroy() {
    Reproduccion.servicio = false
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) stopForeground(STOP_FOREGROUND_REMOVE) else @Suppress("DEPRECATION") stopForeground(true)
    super.onDestroy()
  }
}
