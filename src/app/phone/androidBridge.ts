/**
 * The one door from the phone's web screens into Android.
 *
 * MainActivity.kt adds a small JavaScript interface named `HotDadsAndroid` to
 * the WebView. It does two things: start or stop the background-link service,
 * and update that service's notification text. A plain JavaScript interface
 * rather than a Tauri plugin, because two methods do not justify a plugin's
 * permission files and build wiring.
 *
 * Absent (the laptop, a browser, an older APK), every call is a no-op.
 */
interface HotDadsAndroid {
  setBackgroundLink(on: boolean): void;
  updateStatus(text: string): void;
}

function bridge(): HotDadsAndroid | null {
  const w = window as unknown as { HotDadsAndroid?: HotDadsAndroid };
  return w.HotDadsAndroid ?? null;
}

export function hasAndroidBridge(): boolean {
  return bridge() !== null;
}

/**
 * Starts (or stops) the foreground service that keeps the link alive with the
 * screen off. Turning it on also asks for notification permission and the
 * battery-optimisation exemption.
 */
export function setBackgroundService(on: boolean): void {
  try {
    bridge()?.setBackgroundLink(on);
  } catch (e) {
    console.error('Background link bridge failed:', e);
  }
}

/** "Hot Dads standby · connected · 3 s ago", on the permanent notification. */
export function updateServiceStatus(text: string): void {
  try {
    bridge()?.updateStatus(text);
  } catch {
    // the notification is a courtesy; never let it break the screen
  }
}
