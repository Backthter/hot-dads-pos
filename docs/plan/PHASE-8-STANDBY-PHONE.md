# Phase 8 — The standby phone

**Status:** planned · 2026-12
**Written:** after a service where the laptop died mid-trade with no way to charge it
**Supersedes, for the personal build only:** the transport in `V2-COMMERCIAL.md` Phase D (see *Divergence from V2* at the end)

---

## Goal

During a service the till laptop shut down and could not be charged. Nothing was
lost from disk, but **the stall lost access to everything it knew** at the worst
possible moment: which burgers were on the grill, which orders were waiting,
what had been parked. New orders could go on paper. The knowledge already in the
till could not.

This phase gives the till a **standby**: an Android phone that holds a live,
full copy of the till's data, on a local WiFi network that needs no internet,
and that can **take over as the till** when the laptop is gone and **hand back**
when it returns.

The trigger was a flat battery, but the fallback is for any loss of the laptop:
battery, crash, drop, dead disk.

### Settled with the owner

| Question | Decision |
|---|---|
| Phone | Android, someone's personal phone. A Samsung Note, confirmed by the owner as modern enough. No hardware gate. |
| Low battery | **No blocking screen.** Banners only: the laptop warns and never stops service. |
| Scope | Phase A (mirror) and Phase B (take over / hand back) are both essential. Phone printing is dropped: the stall does not print tickets. |
| Network | Must work with **no venue WiFi and no mobile data**. |
| Background link | **Optional**, a toggle on the phone. Without it, opening the app must be enough to catch up within the laptop's low-battery window (under a minute). |
| Take over PIN | **None.** Anyone at the stall can take over. A confirmation dialog only. |
| Phone login | **None.** The owner controls who gets the APK. The laptop keeps its login. |
| Phone order screen | **Deliberately minimal and temporary.** The owner will design a full custom phone UI later. This phase builds only what is needed to keep trading. |

---

## Setup check — the hotspot

The owner has confirmed the phone is modern enough. Tauri v2 needs Android 7.0
(API 24) or newer, so the build targets `minSdk 24`, and nothing further is
gated on the phone.

Before the first drill, run the **hotspot test** (two minutes):

1. Turn **mobile data off**.
2. Turn the **hotspot on** (*Settings → Connections → Mobile Hotspot and
   Tethering*).
3. Join it from the laptop. Windows should show **"No internet, secured"**.
   That is the expected, working state.
4. In the hotspot's settings, turn off **"Turn off hotspot when no devices are
   connected"** (Samsung calls it *Timeout settings*: set it to *Never*).

If the hotspot will not start with no SIM or no data, note it: see *Network*
below for the fallbacks.

---

## Network

**Default setup: the phone hosts the hotspot, mobile data off, the laptop
joins it.** A phone hotspot creates its own local network whether or not there
is internet, so it works at any venue.

The phone hosts rather than the laptop because:

- If the laptop hosts, **the network dies with the laptop**, which is the very
  event this phase is for.
- Windows' built-in Mobile Hotspot usually refuses to start when there is no
  internet connection to share. The workarounds (Wi-Fi Direct legacy mode, the
  deprecated `hostednetwork`) depend on the WiFi driver and are fragile.
- An Android phone that *joins* a network with no internet tends to ask "stay
  connected?" or quietly fall back to mobile data. As the *host* it has no such
  problem.

**The app does not depend on who hosts.** The link needs only that both devices
are on the same WiFi network. A travel router on a power bank, or venue WiFi,
works with no change. A laptop-hosted network would also work for Phase A, but
it is not the recommended setup.

**Venue WiFi: sometimes.** Many venue and guest networks use *client
isolation*: each device reaches the internet but cannot see other devices on the
same network. On those, the link cannot work, whatever the app does. Even where
it works, the stall's continuity would depend on the venue's router. **The
phone hotspot stays the recommended setup, even when venue WiFi exists.** The
self-test says plainly when the network is blocking the link.

### Windows firewall

Windows classifies a new WiFi network as **Public**, and blocks inbound
connections on Public networks by default. The setup checklist (Task A6) must
cover:

- When Windows first asks whether the POS may use the network, **tick both
  Private and Public**.
- In Windows, set the phone's hotspot network to **Private**.
- The link panel's self-test (Task A5) reports plainly if the phone can see the
  laptop but cannot connect, which is what a firewall block looks like.

---

## Design

### One till, one standby

At any moment exactly one device is the **till** and every other paired device
is a **standby**. Only the till takes orders or changes data. A standby's data
is replaced wholesale by what the till sends. There is no two-way merge in
normal operation, so there is no merge to get wrong.

| State | Laptop | Phone |
|---|---|---|
| Normal | Till. Sends the full state after every save. | Standby. Read-only board and upcoming orders, "updated 2 s ago", full copy on its own storage. |
| Laptop lost | — | "Laptop lost" banner, **Take over** button. Pressing it makes the phone the till. |
| Laptop returns | Finds the phone is the till, downloads its state, and becomes standby. | Still the till. **Hand back** when ready. |

### Local identity, never replicated

A new local-only table, `device_link`, holds:

- `device_id`: random, created on first launch
- `role`: `till` | `standby`
- `epoch`: an integer that rises on every take over and hand back
- `peer_id`, `peer_secret`: set by pairing
- `background_link`: the phone's toggle (Phase A, Task A4)

**`device_link` must not be in `SYNC_TABLES`, in `PersistedData`, or in any
snapshot.** If it replicated, a snapshot would overwrite the phone's role with
the laptop's. This is the phase's main invariant (see *Invariants*).

Cloud sync (SCSP) stays **laptop-only**. It is compiled out of the Android
build, so two devices never upload to the same cloud database.

### The link (Rust)

The link lives in Rust, not the WebView, so it keeps running when the phone's
screen is off and the background link is on.

- **Discovery.** The till broadcasts a small UDP beacon every 2 s:
  `{device_id, role, epoch, port}`. A standby that hears its paired peer
  connects. No IP addresses are ever typed in.
- **Connection.** TCP on a fixed port. The handshake is a challenge–response
  over `peer_secret`, so a stranger's device on the same network cannot connect
  or receive data. Traffic is not otherwise encrypted: the hotspot's WPA2
  password covers the air.
- **Pairing.** Once per phone. The laptop shows a 6-digit code and the phone
  enters it. Both store the derived `peer_secret`.
- **Snapshots.** When the till's SQLite `data_version` moves (the same signal
  cloud sync already uses), it waits 500 ms for writes to settle. It then reads
  every table in `SYNC_TABLES` order (reusing `read_table_data`) and sends the
  whole state as one compressed message. The size is a few thousand rows, which
  is nothing on local WiFi. Sending everything means a missed snapshot never
  matters: the next one heals it.
- **Apply.** The standby writes the snapshot in **one transaction**: `Replace`
  tables cleared and refilled, `Append` tables insert-or-ignore, in
  `SYNC_TABLES` order. This is the same logic as cloud download
  (`write_cloud_data_to_local`), so share it rather than copy it. Then it tells
  the front end to reload (`loadAllData`).
- **Acknowledge.** The standby replies with the snapshot's hash. The till uses
  this for the standby light.
- **Heartbeat.** Every 2 s in both directions. After 5 s of silence, the peer
  is "lost".
- **On connect, always a full snapshot.** Reopening the app, recovering from
  sleep, rejoining WiFi: all of these catch up automatically, with no button.

### The standby never saves

On a standby, the save coordinator (`saveImmediate` and the debounced
background save) is **off**. The front end only reads, and reloads when a
snapshot lands. If a standby wrote back its own in-memory copy, it would bump
`data_version`, and a later hand back could carry a stale write.

---

## Phase A — Live read-only mirror

### A1. The Android build

- `tauri android init`, then set up the Android SDK and NDK, and a signing
  keystore. **Back up the keystore off the laptop.** Without it, no update can
  ever be installed over the existing app.
- Compile out of Android with `cfg`: `print.rs` (unused) and `sync.rs`'s cloud
  client.
- Confirm `rusqlite` (bundled) and the SQL plugin build for `aarch64`.
- Manifest permissions: `INTERNET`, `ACCESS_NETWORK_STATE`,
  `ACCESS_WIFI_STATE`, `CHANGE_WIFI_MULTICAST_STATE` (a multicast lock, so
  beacons are received), and the foreground-service set for A4.
- Output: a sideloadable APK. It is installed once with *Install unknown apps*.

### A2. `device_link` and roles

- Create the table on first launch. The laptop defaults to `till`. A freshly
  installed phone defaults to `standby` and has **no data until its first
  snapshot**: it must never start as a till with an empty database.
- In `App.tsx`, read `role` and switch off the save coordinator on a standby.

### A3. The link

Discovery, pairing, handshake, snapshot, apply, acknowledge, heartbeat, as
above. A new `src-tauri/src/link.rs`, with the apply logic shared with
`sync.rs`.

### A4. Background link (optional, phone only)

A toggle on the phone: **"Stay connected in the background"**, shown at pairing
with one sentence on what it costs (battery). **Off by default.**

- **On:** a foreground service shows a permanent notification ("Hot Dads
  standby · connected · 3 s ago") and keeps the process, and so the Rust link,
  alive with the screen off. The app asks for the battery-optimisation
  exemption. On Samsung, it also walks the user to *Settings → Battery →
  Background usage limits → Never sleeping apps*, because Samsung kills
  background apps more aggressively than stock Android.
- **Off:** the link runs only while the app is open. Catching up is **opening
  the app**: it reconnects and pulls a full snapshot within about two seconds.
  There is also a **Sync now** button on the status bar.

Declare the service with a type that suits Android 14+. Android 15 caps
`dataSync` foreground services at 6 hours a day, which is shorter than a long
market day, so use `connectedDevice` (or another type with no daily cap) rather
than `dataSync`. Then the phone's Android version does not matter.

### A5. What each screen shows

**Laptop:**

- A **standby light** in the shell's top bar:
  - green: a phone is connected and acknowledged the latest snapshot
  - amber: connected but behind
  - red: no standby connected
- **Low-battery warning.** Rust reads the battery (Win32
  `GetSystemPowerStatus`). Running on battery at **20%**, the laptop shows a
  banner: "Battery 20%. Open Hot Dads on the phone." At **10%** the banner
  turns red, and also names the standby light's colour. **It never blocks the
  screen**: the till keeps working right up to the end. This fires well before
  Windows' own one-minute warning, so the "open the phone" plan has minutes,
  not seconds. Both thresholds are in Settings.
- A **Standby phone** panel in Settings: pair, unpair, the peer's name, the
  last acknowledged time, and a self-test ("phone can see laptop ✓ / can
  connect ✓").

**Phone, as standby** (temporary layout; the owner's custom phone UI replaces it
later):

- **Status bar:** role, connection dot, "updated N s ago" in large type (amber
  past 30 s, red past 2 min), and **Sync now**.
- **The board:** current tickets by stage, read-only.
- **Upcoming:** parked carts and orders not yet started.
- Nothing else. Analytics, stock, menu editing and settings show "Use the
  laptop for this".

### A6. Setup checklist and ADRs

- A one-page checklist in `docs/`: hotspot settings, firewall, installing the
  APK, pairing, the Samsung battery settings.
- ADRs for: Tauri Android over a PWA, the phone-hosted network, one till with
  full-state snapshots, and the never-replicated `device_link`.

**Phase A is done when:** with the phone in standby, ringing up an order on the
laptop appears on the phone within 2 s. Pulling the laptop's power leaves the
phone showing exactly the last state. Restarting the phone keeps that state.

---

## Phase B — Take over and hand back

### B1. Take over

- Offered on the phone only when the till has been silent for **5 s**.
- A confirmation dialog: "The laptop isn't responding. Make this phone the
  till?" No PIN.
- On confirm: `epoch + 1`, `role = till`, the save coordinator on, and the
  phone starts beaconing.
- Order numbering continues from the snapshot's counter, so the phone's first
  order follows the laptop's last.

### B2. The minimal phone till

The smallest screens that keep a service running. Placeholder, not design.

- **Take order:** category chips, then items as large rows, then an add-ons
  sheet, then a cart bar along the bottom, then the customer name, then place
  the order. It calls the same `useOrders` checkout as the laptop, so stock
  deduction, totals and the ledger are identical.
- **The board** becomes interactive: tap a ticket to move it to the next stage.
- **Out of scope on the phone:** discounts (they involve the manager PIN flow),
  order editing, voiding. These wait for the laptop or for the custom UI. If an
  order needs one of them during an outage, it is noted on paper.

### B3. Laptop returns

On launch, before the till screen accepts input, the laptop **listens for
beacons for 5 s**.

- **It hears its peer as till with a higher epoch:** it becomes standby, applies
  the snapshot, and shows "Phone is the till".
- **It hears nothing, and a phone is paired:** it shows a banner: "The phone
  isn't on the network. If it took over, connect it before taking orders."
  with **Trade anyway**. *Trade anyway* raises the epoch and starts as till.

### B4. Hand back

**Hand back** on the phone works only while the laptop is connected as standby.

1. The phone stops accepting input.
2. It sends a final snapshot.
3. It waits for an acknowledgement with a matching hash.
4. It raises the epoch, and the roles swap: the laptop becomes `till`, the
   phone `standby`.

If any step fails, nothing changes and the phone stays the till.

### B5. Two tills (rare)

This happens if the laptop restarts out of range, someone presses *Trade
anyway*, and the phone has also taken over. When the two meet, both are
beaconing as till.

- **Both screens** show "Two tills found", and nobody can take orders until it
  is resolved.
- The owner picks which device stays the till. That device **pulls the other's
  data and merges it**:
  - orders and order items, by `id`: rows it lacks are added, rows it has are
    kept as they are
  - stock movements: insert-or-ignore by id
  - sessions: by id
- Imported orders whose number collides with an existing one are renumbered to
  the next free number. Their ticket says "was #12", so the kitchen is not
  confused. Order ids are already immutable (`types.ts`), which makes the union
  safe.
- The other device then becomes standby and receives a full snapshot.

Keep the merge in one pure, tested function. It is the only place in the phase
where data from two sources combines.

**Phase B is done when the drill below passes.**

---

## The drill (how we know it works)

Run with the demo database first, then once at home with the real one, before
the first service that relies on it.

1. Laptop as till, phone as standby on the phone's hotspot. Ring up three
   orders. Move one to the grill.
2. **Pull the laptop's power** (or force it off).
3. On the phone: "Laptop lost", then **Take over**. Ring up two orders. Advance
   one ticket.
4. Power the laptop back on. It should show "Phone is the till" and the phone's
   five orders, with the right stages.
5. **Hand back.** Ring up one more order on the laptop. The phone should show
   it within 2 s.
6. Repeat with the background link **off** and the phone screen locked during
   step 1. Unlock it and open the app at step 2. It must catch up before the
   laptop dies.
7. Two-tills case: laptop off, phone takes over, then the laptop restarts with
   the phone's WiFi off and presses *Trade anyway*. Ring up an order on each.
   Turn the WiFi back on. Expect "Two tills found", then the merge, with both
   orders present and one renumbered.

**What failure looks like:** an order missing after step 4 or 5, a ticket in
the wrong stage, a stock level that does not match the orders, or the phone
starting as till with an empty database.

---

## Invariants this phase introduces

Add these to `03-INVARIANTS.md` when the phase lands.

1. `device_link` never replicates. It is not in `SYNC_TABLES`, not in
   `PersistedData`, and not in any snapshot.
2. A standby never writes domain tables, except by applying a snapshot.
3. A device never becomes till with an empty database. It only becomes till
   after at least one snapshot, or by being the laptop's original install.
4. Only the laptop talks to the cloud. SCSP is compiled out of Android.

## Risks

| Risk | Mitigation |
|---|---|
| Android or Samsung kills the background link | It is optional by design. The laptop's standby light and low-battery warning make a stale phone visible early. Opening the app always catches up. |
| The personal phone isn't at the stall | The laptop's light goes red. That is the honest signal; this phase cannot fix it. |
| Windows firewall blocks the link on a Public network | Setup checklist, and the self-test names it. |
| The standby copy contains the sign-in in plain text (`OPEN.md`) on a personal phone | Note it in the setup checklist. Fix it when the `OPEN.md` item is fixed. |
| Android build setup takes time | One-time cost. Do A1 first, so a blocker shows up before any link code is written. |

## Divergence from V2

`V2-COMMERCIAL.md` Phase D plans the phone as a **PWA** (SQLite WASM, a
service worker) syncing through a server. For this fallback that does not work:

- A page served by the laptop dies with the laptop.
- Service workers need a secure context, which a bare LAN address is not.
- There is no server at a market with no internet.

**Tauri Android** reuses the Rust SQLite layer and the replication code that
already exist. D.3's three-screen phone layout remains the right target for the
owner's later custom UI. B2's screens are a placeholder for it, not a
competitor.
