package expo.modules.labiobackground

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.os.Handler
import android.os.Looper
import android.util.Log
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import org.json.JSONArray
import org.json.JSONObject

class LabioWorkerService : Service() {
  companion object {
    const val CHANNEL_ID = "labio_worker"
    const val NOTIFICATION_ID = 2408
    const val EXTRA_API_BASE = "labio_api_base"
    const val EXTRA_ACCESS_TOKEN = "labio_access_token"
    const val EXTRA_NODE_ID = "labio_node_id"
    const val EXTRA_CAPABILITIES = "labio_capabilities"
    private const val PREFS = "labio_worker_config"
    private const val KEY_API_BASE = "api_base"
    private const val KEY_ACCESS_TOKEN = "access_token"
    private const val KEY_NODE_ID = "node_id"
    private const val KEY_CAPABILITIES = "capabilities"
    @Volatile var isRunning = false

    fun clearStoredConfig(context: Context) {
      context.getSharedPreferences(PREFS, MODE_PRIVATE)
        .edit()
        .clear()
        .apply()
    }
  }

  private var wakeLock: PowerManager.WakeLock? = null
  private val handler = Handler(Looper.getMainLooper())
  private val heartbeatExecutor = Executors.newSingleThreadExecutor()
  private val heartbeatInFlight = AtomicBoolean(false)
  private val ticker = object : Runnable {
    override fun run() {
      sendNativeHeartbeat()
      LabioBackgroundModule.emitTick()
      handler.postDelayed(this, 15_000L)
    }
  }

  override fun onCreate() {
    super.onCreate()
    isRunning = true
    createChannel()
    startForeground(NOTIFICATION_ID, buildNotification())
    val power = getSystemService(POWER_SERVICE) as PowerManager
    wakeLock = power.newWakeLock(
      PowerManager.PARTIAL_WAKE_LOCK,
      "LABIO:DistributedWorker"
    ).apply {
      setReferenceCounted(false)
      acquire()
    }
    handler.post(ticker)
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    persistConfig(intent)
    sendNativeHeartbeat()
    return START_STICKY
  }

  override fun onDestroy() {
    handler.removeCallbacks(ticker)
    wakeLock?.let { if (it.isHeld) it.release() }
    wakeLock = null
    heartbeatExecutor.shutdownNow()
    isRunning = false
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  private fun createChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val channel = NotificationChannel(
        CHANNEL_ID,
        "Processamento LABIO",
        NotificationManager.IMPORTANCE_LOW
      ).apply {
        description = "Mantém o nó disponível para jobs autorizados"
        setShowBadge(false)
      }
      getSystemService(NotificationManager::class.java)
        .createNotificationChannel(channel)
    }
  }

  private fun buildNotification(): Notification {
    val launchIntent = packageManager.getLaunchIntentForPackage(packageName)
    val pendingIntent = PendingIntent.getActivity(
      this,
      0,
      launchIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, CHANNEL_ID)
    } else {
      @Suppress("DEPRECATION") Notification.Builder(this)
    }
    return builder
      .setSmallIcon(applicationInfo.icon)
      .setContentTitle("LABIO Mobile ativo")
      .setContentText("Aguardando jobs compatíveis com seus limites")
      .setContentIntent(pendingIntent)
      .setOngoing(true)
      .setCategory(Notification.CATEGORY_SERVICE)
      .build()
  }

  private fun persistConfig(intent: Intent?) {
    if (intent == null) return
    val apiBase = intent.getStringExtra(EXTRA_API_BASE)?.trim()?.trimEnd('/')
    val accessToken = intent.getStringExtra(EXTRA_ACCESS_TOKEN)?.trim()
    val nodeId = intent.getStringExtra(EXTRA_NODE_ID)?.trim()
    val capabilities = intent.getStringArrayListExtra(EXTRA_CAPABILITIES)
    if (apiBase.isNullOrBlank() || accessToken.isNullOrBlank() || nodeId.isNullOrBlank()) return

    val capabilitiesJson = JSONArray(capabilities ?: arrayListOf<String>()).toString()
    getSharedPreferences(PREFS, MODE_PRIVATE).edit()
      .putString(KEY_API_BASE, apiBase)
      .putString(KEY_ACCESS_TOKEN, accessToken)
      .putString(KEY_NODE_ID, nodeId)
      .putString(KEY_CAPABILITIES, capabilitiesJson)
      .apply()
  }

  private fun sendNativeHeartbeat() {
    if (!heartbeatInFlight.compareAndSet(false, true)) return

    heartbeatExecutor.execute {
      var connection: HttpURLConnection? = null
      try {
        val prefs = getSharedPreferences(PREFS, MODE_PRIVATE)
        val apiBase = prefs.getString(KEY_API_BASE, null)?.trim()?.trimEnd('/')
        val accessToken = prefs.getString(KEY_ACCESS_TOKEN, null)?.trim()
        val nodeId = prefs.getString(KEY_NODE_ID, null)?.trim()
        val capabilities = prefs.getString(KEY_CAPABILITIES, "[]") ?: "[]"
        if (apiBase.isNullOrBlank() || accessToken.isNullOrBlank() || nodeId.isNullOrBlank()) return@execute

        val body = JSONObject().put("capabilities", JSONArray(capabilities)).toString()
        connection = (URL("$apiBase/nodes/$nodeId/heartbeat").openConnection() as HttpURLConnection).apply {
          requestMethod = "POST"
          connectTimeout = 10_000
          readTimeout = 10_000
          doOutput = true
          setRequestProperty("Authorization", "Bearer $accessToken")
          setRequestProperty("Content-Type", "application/json")
          setRequestProperty("Accept", "application/json")
        }
        connection.outputStream.use { output ->
          output.write(body.toByteArray(Charsets.UTF_8))
        }
        val status = connection.responseCode
        if (status in 200..299) {
          prefs.edit().putLong("last_success_at", System.currentTimeMillis()).apply()
        } else {
          Log.w("LABIO", "Native heartbeat HTTP $status")
        }
      } catch (error: Exception) {
        Log.w("LABIO", "Native heartbeat failed", error)
      } finally {
        connection?.disconnect()
        heartbeatInFlight.set(false)
      }
    }
  }
}
