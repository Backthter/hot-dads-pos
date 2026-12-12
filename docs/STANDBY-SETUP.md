# Setting up the standby phone

The standby phone keeps a full, live copy of the till. If the laptop dies in
the middle of a service, the phone still knows what is on the grill, what is
waiting and what was parked. (Taking orders on the phone comes in Phase 8B.
Until then the phone shows; it does not ring up.)

Do this once, at home, before the first market that relies on it.

---

## 1. Keep the signing key safe

The app on the phone is signed with a key that lives on this laptop, in:

```
Personal V1\android-signing\android-user-home\debug.keystore
```

**Back up the whole `android-signing\` folder off this laptop** (a USB stick,
cloud storage). If it is lost, the next version of the app will not install
over the old one, and the only way forward is to uninstall the app from the
phone, **which deletes the phone's copy of the data.**

Two rules, always:

- **Install over, never uninstall.** Updating the phone is always
  `adb install -r` or tapping the new APK. Never uninstall first.
- **Never update the phone while it is the till.** Hand back to the laptop
  first. (From Phase 8B.)

---

## 2. Install the app on the phone

The app is in `Personal V1\outputs\apk\`, named
`hotdads-8a-debug-<commit>.apk`. Use the newest one.

**By USB (recommended):**

1. On the phone: *Settings → About phone → Software information*, tap
   *Build number* seven times. *Developer options* appear in Settings.
2. *Settings → Developer options → USB debugging*: on.
3. Plug the phone into the laptop and accept *Allow USB debugging?* on the
   phone.
4. In PowerShell, from `Personal V1\`:

   ```powershell
   . .\android-toolchain\env.ps1
   adb install -r .\outputs\apk\hotdads-8a-debug-<commit>.apk
   ```

**Or by copying:** copy the APK to the phone (USB, cloud drive), tap it in the
phone's *My Files*, and allow *Install unknown apps* for that app when asked.

---

## 3. Building a new APK

On this laptop Windows does not allow the symbolic links Tauri's own Android
build makes, because **Developer Mode is off** and turning it on needs an
administrator. Until it is on, build with the script that copies instead:

```bash
cd "Pos - Phase 0"
bash ../android-toolchain/build-apk.sh 8a
```

The APK lands in `Personal V1\outputs\apk\`.

**No `pnpm tauri android build` yet: turn on Developer Mode (*Settings → System
→ For developers*), then run `pnpm tauri android build --apk --target aarch64
--debug` after sourcing `env.ps1`.** Once that works, the script is no longer
needed.

---

## 4. The phone's hotspot

The phone hosts the WiFi; the laptop joins it. This works at any venue, with
no internet at all.

1. On the phone, turn **mobile data off**.
2. Turn the **hotspot on** (*Settings → Connections → Mobile Hotspot and
   Tethering*). Note its name and password.
3. In the hotspot's settings, **Timeout settings → Never**, so it does not
   switch itself off when nothing is talking.
4. Join it from the laptop. Windows will say **"No internet, secured"**. That
   is correct.

---

## 5. The Windows firewall

The first time Hot Dads runs on a new network, Windows asks whether it may use
it. **Tick both Private and Public**, then *Allow*.

Then set the hotspot network to **Private**: click the WiFi icon, the
hotspot's *Properties*, *Network profile type → Private*.

If you missed the prompt: *Settings → Privacy & security → Windows Security →
Firewall & network protection → Allow an app through firewall*, find Hot Dads,
tick both boxes.

---

## 6. Pairing (once)

1. On the laptop: *Settings → Standby phone → Pair*. A six-digit code shows
   for two minutes.
2. On the phone: open Hot Dads. It shows *Pair with the laptop*, and the
   laptop's name once it has found it. Type the six digits and press **Pair**.
3. The laptop's panel shows the phone and **Connected · Up to date**. The light
   in the laptop's top bar turns green.

If it does not connect, the panel's three checks say where it stops:

| Phone seen on network | Connected | Means |
|---|---|---|
| no | no | Not on the same WiFi, or the network blocks devices from seeing each other. |
| yes | no | The firewall. Go back to step 5. |
| yes | yes | Working. |

---

## 7. Venue WiFi

It may work. Many venue and guest networks stop devices from seeing each other
(*client isolation*), and then the link cannot work whatever the app does; the
panel will say the phone is not seen. **The phone's hotspot is the setup to
rely on**, even where venue WiFi exists.

---

## 8. The background link (optional)

Without it, the phone catches up whenever Hot Dads is opened, in a few seconds.
That is enough: when the laptop's battery gets low it says *Open Hot Dads on
the phone*.

With it on (*Stay connected in the background* on the phone), the phone stays
current with the screen off and shows a notification. It uses more battery. On
a Samsung, also:

- *Settings → Battery → Background usage limits → Never sleeping apps*: add
  Hot Dads.
- *Settings → Apps → Hot Dads → Battery*: *Unrestricted*.

---

## 9. What the laptop shows

- **The light** in the top bar, once a phone is paired: green when the phone
  confirmed the latest data in the last 30 s, amber when it is behind or its
  last confirmation is older, red when it is not connected or has confirmed
  nothing for two minutes.
- **The battery strip** at the bottom, on battery below 20 %: *Open Hot Dads
  on the phone*. Red below 10 %. It never blocks the till. Both levels are in
  *Settings → Standby phone*.

---

## 10. The sign-in is on the phone too

The phone's copy includes the till's username, password and money PIN, as the
laptop's file does (see `OPEN.md`). Keep the phone locked.

---

## Removing the Android tools

Everything Android lives in `Personal V1\android-toolchain\` (about 5 GB).
Delete that folder to remove it. **Do not delete `android-signing\`** (step 1).
The Rust Android targets live in your Rust install; remove them with
`rustup target remove aarch64-linux-android armv7-linux-androideabi
i686-linux-android x86_64-linux-android` if wanted.
