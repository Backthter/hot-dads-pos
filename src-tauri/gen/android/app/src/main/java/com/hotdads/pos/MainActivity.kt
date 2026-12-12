package com.hotdads.pos

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.net.wifi.WifiManager
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.WebView

/**
 * The phone's activity. Two additions to Tauri's, both for the standby link
 * (Phase 8), and kept here in one place so they are easy to find and remove:
 *
 * 1. A WiFi multicast lock, held while the app runs. Without it many phones
 *    drop broadcast packets to save battery, and the till's beacon is a
 *    broadcast: the phone would never hear the laptop.
 * 2. A tiny JavaScript interface, `HotDadsAndroid`, so the web screens can
 *    turn the optional background-link service on and off and update its
 *    notification (src/app/phone/androidBridge.ts). Two methods do not justify
 *    a Tauri plugin's permission files and build wiring.
 *
 * Edge-to-edge is off: the temporary phone screens sit below the status bar
 * rather than under it.
 */
class MainActivity : TauriActivity() {
  private var multicastLock: WifiManager.MulticastLock? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val wifi = applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
    multicastLock = wifi.createMulticastLock("hotdads-link").apply {
      setReferenceCounted(false)
      acquire()
    }
  }

  override fun onDestroy() {
    multicastLock?.let { if (it.isHeld) it.release() }
    super.onDestroy()
  }

  @SuppressLint("JavascriptInterface", "AddJavascriptInterface")
  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    webView.addJavascriptInterface(Bridge(), "HotDadsAndroid")
  }

  /** Called from the WebView's JavaScript thread; anything with UI hops to the main thread. */
  inner class Bridge {
    @JavascriptInterface
    fun setBackgroundLink(on: Boolean) {
      runOnUiThread {
        if (on) {
          askForNotifications()
          askForBatteryExemption()
          StandbyService.start(this@MainActivity)
        } else {
          StandbyService.stop(this@MainActivity)
        }
      }
    }

    @JavascriptInterface
    fun updateStatus(text: String) {
      StandbyService.update(this@MainActivity, text)
    }
  }

  /** Android 13+ needs permission before the service's notification shows. */
  private fun askForNotifications() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
      checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
    ) {
      requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 8801)
    }
  }

  /** Without the exemption, Doze stops the link within minutes of the screen going off. */
  @SuppressLint("BatteryLife")
  private fun askForBatteryExemption() {
    val power = getSystemService(Context.POWER_SERVICE) as PowerManager
    if (!power.isIgnoringBatteryOptimizations(packageName)) {
      try {
        startActivity(
          Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName"))
        )
      } catch (_: Exception) {
        // Some phones hide this screen; the in-app Samsung instructions cover it.
      }
    }
  }
}
