package expo.modules.toneaengine

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.util.Log
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

// «Descargar solo con Wi-Fi»: el servidor de Tonea (en este teléfono) sabe en todo momento si hay Wi-Fi y si la red
// es de datos medidos. Se le avisa al arrancar y cada vez que cambia la red.
object Red {
  private const val TAG = "ToneaRed"
  @Volatile private var vigilando = false
  private val hilo = Executors.newSingleThreadExecutor()
  @Volatile private var ultimo = ""

  fun vigilar(ctx: Context, puerto: Int) {
    if (vigilando) return
    vigilando = true
    val app = ctx.applicationContext
    val cm = app.getSystemService(ConnectivityManager::class.java) ?: return
    fun estado(): Pair<Boolean, Boolean> {
      val caps = try { cm.getNetworkCapabilities(cm.activeNetwork) } catch (e: Exception) { null }
      val wifi = caps != null && (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET))
      return wifi to cm.isActiveNetworkMetered
    }
    // al arrancar el servidor puede tardar: se reintenta un rato
    fun enviar(intentos: Int) = hilo.execute {
      val (wifi, metered) = estado()
      val json = "{\"wifi\":$wifi,\"metered\":$metered}"
      if (json == ultimo) return@execute
      for (i in 0 until intentos) {
        try {
          val con = URL("http://127.0.0.1:$puerto/api/android/net").openConnection() as HttpURLConnection
          con.requestMethod = "POST"; con.doOutput = true
          con.connectTimeout = 2000; con.readTimeout = 3000
          con.setRequestProperty("Content-Type", "application/json")
          con.outputStream.use { it.write(json.toByteArray()) }
          val code = con.responseCode
          con.disconnect()
          if (code in 200..499) { ultimo = json; return@execute }   // 404: el servidor aún no tiene la ruta; no insistir
        } catch (e: Exception) { /* el servidor aún arranca */ }
        try { Thread.sleep(1500) } catch (e: InterruptedException) { return@execute }
      }
      Log.w(TAG, "no se pudo avisar del estado de la red")
    }
    try {
      cm.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) = enviar(5)
        override fun onLost(network: Network) = enviar(5)
        override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) = enviar(5)
      })
    } catch (e: Exception) { Log.w(TAG, "sin aviso de cambios de red: ${e.message}") }
    enviar(60)
  }
}
