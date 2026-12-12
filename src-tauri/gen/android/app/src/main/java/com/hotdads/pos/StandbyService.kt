package com.hotdads.pos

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

/**
 * The optional background link (Phase 8A, Task 5).
 *
 * Off by default. When the owner turns on "Stay connected in the background",
 * this foreground service shows a permanent notification and so keeps the
 * process alive with the screen off — and with it the Rust link, which is what
 * actually receives the till's snapshots. The service itself does no work.
 *
 * Its type is `connectedDevice`, not `dataSync`: Android 15 caps `dataSync`
 * services at six hours a day, which is shorter than a long market day.
 */
class StandbyService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val text = intent?.getStringExtra(EXTRA_TEXT) ?: lastText
    lastText = text
    val notification = build(this, text)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE)
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }
    return START_STICKY
  }

  companion object {
    private const val CHANNEL_ID = "hotdads-standby"
    private const val NOTIFICATION_ID = 8801
    private const val EXTRA_TEXT = "text"
    @Volatile private var running = false
    @Volatile private var lastText = "Hot Dads standby"

    fun start(context: Context) {
      running = true
      val intent = Intent(context, StandbyService::class.java).putExtra(EXTRA_TEXT, lastText)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent)
      else context.startService(intent)
    }

    fun stop(context: Context) {
      running = false
      context.stopService(Intent(context, StandbyService::class.java))
    }

    /** Refreshes the notification text, only while the service runs. */
    fun update(context: Context, text: String) {
      lastText = text
      if (!running) return
      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      manager.notify(NOTIFICATION_ID, build(context, text))
    }

    private fun build(context: Context, text: String): Notification {
      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        manager.createNotificationChannel(
          NotificationChannel(CHANNEL_ID, "Standby link", NotificationManager.IMPORTANCE_LOW)
        )
      }
      val open = PendingIntent.getActivity(
        context, 0,
        Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
      )
      val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
        Notification.Builder(context, CHANNEL_ID) else @Suppress("DEPRECATION") Notification.Builder(context)
      return builder
        .setContentTitle("Hot Dads standby")
        .setContentText(text)
        .setSmallIcon(R.mipmap.ic_launcher)
        .setOngoing(true)
        .setContentIntent(open)
        .build()
    }
  }
}
