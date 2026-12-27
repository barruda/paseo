package sh.paseo.keepalive

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

class KeepAliveService : HeadlessJsTaskService() {
  private var taskStarted = false
  private var notificationTitle = DEFAULT_TITLE
  private var notificationText = DEFAULT_TEXT

  override fun onCreate() {
    super.onCreate()
    ensureChannel()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    notificationTitle = intent?.getStringExtra(EXTRA_TITLE)?.takeIf { it.isNotBlank() } ?: DEFAULT_TITLE
    notificationText = intent?.getStringExtra(EXTRA_TEXT)?.takeIf { it.isNotBlank() } ?: DEFAULT_TEXT
    ensureChannel()

    // Starting the foreground service first keeps the process alive even if no React context
    // is available to run the headless task.
    val foregroundType =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
        ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
      } else {
        0
      }
    ServiceCompat.startForeground(this, NOTIFICATION_ID, buildNotification(), foregroundType)
    if (consumeStart()) {
      stopSelf()
      return START_NOT_STICKY
    }

    if (!taskStarted) {
      if (reactContext == null) {
        stopSelf()
        return START_NOT_STICKY
      }
      taskStarted = true
      startTask(HeadlessJsTaskConfig(TASK_NAME, Arguments.createMap(), 0L, true))
    }
    return START_NOT_STICKY
  }

  override fun onHeadlessJsTaskFinish(taskId: Int) {
    taskStarted = false
    super.onHeadlessJsTaskFinish(taskId)
  }

  override fun onTaskRemoved(rootIntent: Intent?) {
    stopSelf()
    super.onTaskRemoved(rootIntent)
  }

  override fun onDestroy() {
    ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
    super.onDestroy()
  }

  private fun ensureChannel() {
    val manager = getSystemService(NotificationManager::class.java) ?: return
    if (manager.getNotificationChannel(CHANNEL_ID) != null) return
    val channel = NotificationChannel(CHANNEL_ID, CHANNEL_NAME, NotificationManager.IMPORTANCE_LOW)
    channel.setShowBadge(false)
    channel.setSound(null, null)
    manager.createNotificationChannel(channel)
  }

  private fun buildNotification(): Notification {
    return NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(resolveSmallIcon(this))
      .setContentTitle(notificationTitle)
      .setContentText(notificationText)
      .setOngoing(true)
      .setSilent(true)
      .setShowWhen(false)
      .setOnlyAlertOnce(true)
      .setContentIntent(createLaunchPendingIntent(this))
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .build()
  }

  private fun resolveSmallIcon(context: Context): Int {
    val resourceId = context.resources.getIdentifier("notification_icon", "drawable", context.packageName)
    if (resourceId != 0) return resourceId
    if (context.applicationInfo.icon != 0) return context.applicationInfo.icon
    return android.R.drawable.ic_dialog_info
  }

  private fun createLaunchPendingIntent(context: Context): PendingIntent {
    val launchIntent =
      context.packageManager.getLaunchIntentForPackage(context.packageName)
        ?: Intent(Intent.ACTION_MAIN)
          .addCategory(Intent.CATEGORY_LAUNCHER)
          .setPackage(context.packageName)
    launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    return PendingIntent.getActivity(
      context,
      0,
      launchIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  companion object {
    private const val CHANNEL_ID = "background-chat"
    private const val CHANNEL_NAME = "Background chat"
    private const val NOTIFICATION_ID = 7301
    private const val TASK_NAME = "PaseoKeepAlive"
    private const val EXTRA_TITLE = "sh.paseo.keepalive.TITLE"
    private const val EXTRA_TEXT = "sh.paseo.keepalive.TEXT"
    private const val DEFAULT_TITLE = "Paseo"
    private const val DEFAULT_TEXT = "Keeping the open chat up to date"

    private val startLock = Any()
    private var pendingStarts = 0
    private var stopRequested = false

    fun start(context: Context, title: String, text: String) {
      synchronized(startLock) {
        ContextCompat.startForegroundService(context, createIntent(context, title, text))
        pendingStarts += 1
        stopRequested = false
      }
    }

    /**
     * Android crashes the app when a service requested with startForegroundService is stopped before
     * it calls startForeground, as when the user leaves the app and returns at once. Until every
     * requested start arrives, the stop only waits for onStartCommand to carry it out.
     */
    fun stop(context: Context) {
      synchronized(startLock) {
        if (pendingStarts > 0) {
          stopRequested = true
        } else {
          context.stopService(Intent(context, KeepAliveService::class.java))
        }
      }
    }

    /** Counts a start as delivered. True when a stop was waiting for it. */
    private fun consumeStart(): Boolean =
      synchronized(startLock) {
        pendingStarts = maxOf(0, pendingStarts - 1)
        (pendingStarts == 0 && stopRequested).also { if (it) stopRequested = false }
      }

    private fun createIntent(context: Context, title: String, text: String): Intent {
      return Intent(context, KeepAliveService::class.java).apply {
        putExtra(EXTRA_TITLE, title)
        putExtra(EXTRA_TEXT, text)
      }
    }
  }
}
