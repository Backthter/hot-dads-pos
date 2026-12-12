# Phase 8A — The standby phone, mirror

**Status:** complete · 2026-12
**Base commit:** `bcfc90c` — the Phase 8 plan and prompt
**Branch:** `phase-8a`, off `master`
**ADRs:** 044–048
**Checks:** 824 → 848 in `metrics.check.ts`; `cargo test` 4 → 16 passing, plus 7 ignored for 8B

---

## Goal

During a service the till laptop shut down and could not be charged. Nothing
was lost from disk, but the stall lost everything the till knew at the worst
moment: what was on the grill, what was waiting, what had been parked.

8A gives the till a **standby**: an Android phone on the same WiFi (the phone's
own hotspot, needing no internet) that holds a full copy of the till's data,
kept current within a couple of seconds of every change, and shows the board
and upcoming orders read-only. If the laptop dies, the knowledge is in someone's
hand. Taking orders on the phone, and handing back, is 8B.

## What changed

### Task 1 — The Android build

A portable toolchain in `Personal V1\android-toolchain\` (JDK 17, Android SDK
36, NDK 30, Gradle 8.14.3; see its `README.txt`), `pnpm tauri android init`,
and a debug APK in `Personal V1\outputs\apk\`. `minSdk 24`. Printing and cloud
sync are `cfg(desktop)`; their TLS crates are not built for Android. The table
replication moved out of `sync.rs` into `replicate.rs`, shared by sync and the
link; `write_rows` takes `EmptyTable::Skip` (cloud download, as before) or
`Clear` (a snapshot: an empty table on the till means empty on the phone).

**Tauri's own Android build cannot run on this laptop**: it symlinks the Rust
library and Windows refuses without Developer Mode, which needs an
administrator (`reg add` was refused; not elevated, as the prompt requires).
`build-apk.sh` does the same steps with a copy. See `OPEN.md`.

### Task 2 — `device_link` and roles

One local row, created in Rust at startup (`link::ensure_device_link`), never
replicated (ADR-047, invariant 7). A fresh phone is `standby`, a fresh laptop
`till`, named after the computer. `decide()` is the pure role function; 8A has
*connect as standby* and *stay till*, and 8B's seven cases are `#[ignore]`d
tests with their names already written.

### Task 3 — The link

`link.rs`: UDP beacons on 47811 from every device, TCP on 47812,
length-prefixed JSON frames. Pairing by a 6-digit code shown on the laptop for
two minutes; both ends derive the secret with HMAC-SHA256 over the code, a salt
and both device ids; five wrong codes close the window. Every connection is a
mutual challenge-response. The till sends a full snapshot on connect and
whenever `data_version` moves (after 500 ms to settle); the standby applies it
in one transaction, acks with its sha256, and the front end reloads. Heartbeats
every 2 s; 5 s of silence is lost. A lower epoch's snapshot is refused (ADR-046).

Sessions take an event sink rather than the Tauri app handle, so the whole link
runs in a test over loopback.

### Task 4 — The laptop's battery

`battery.rs` reads `GetSystemPowerStatus`. A banner at the bottom below 20 %
on battery, red below 10 %, never blocking (ADR-048). Thresholds in Settings ·
Standby phone.

### Task 5 — The background link (phone, optional)

A toggle on the phone. On: a foreground service (`StandbyService.kt`, type
`connectedDevice`) keeps the process and so the Rust link alive with the screen
off, and asks for notifications and the battery exemption. The WiFi multicast
lock is held whenever the app runs, because Android drops broadcasts without
it. Samsung's extra steps are a dialog on the phone and in `STANDBY-SETUP.md`.

### Task 6 — The screens

- **Laptop:** a light in the nav bar once paired (green: confirmed in the last
  30 s; amber: behind, or older; red: not connected, or nothing for two
  minutes). Settings · Standby phone: Pair / Cancel / Unpair, the code with its
  countdown, the peer and when it last confirmed, and a three-step self-test
  (*seen on network*, *connected*, *up to date*) whose advice tells a firewall
  from a network that isolates devices.
- **Phone:** no login (owner's decision). Pairing; then a status bar with
  *Updated N s ago* in large type, coloured by freshness, and *Sync now*; the
  board by stage, read-only; *Upcoming* (parked carts and orders not started);
  everything else says *Use the laptop for this.*
- **A standby never saves** (invariant 8): `setPersistenceReadOnly`, the save
  coordinator and settings save off, undo disabled.

### Task 7 — Documentation

ADRs 044–048; invariants 7–10; *Link* in `00-ARCHITECTURE.md`; four `OPEN.md`
entries; `STANDBY-SETUP.md` for the owner.

## Files touched

| Path | What |
|---|---|
| `src-tauri/src/replicate.rs` | new: `SYNC_TABLES`, `read_table_data`, `write_rows` (moved from `sync.rs`) |
| `src-tauri/src/sync.rs` | uses `replicate`; desktop only |
| `src-tauri/src/link.rs` | new: the link, pairing, snapshots, `decide`, commands, tests |
| `src-tauri/src/battery.rs` | new |
| `src-tauri/src/lib.rs` | `cfg(desktop)` gates, `DbPath`, `is_mobile`, link start, two `handlers()` |
| `src-tauri/Cargo.toml` | `hmac`, `sha2`, `rand`, `windows-sys`; tokio features; TLS crates desktop only |
| `src-tauri/gen/android/` | generated; manifest permissions and the service; `MainActivity.kt`, `StandbyService.kt` |
| `src-tauri/icons/icon.png` | the 512 px icon Android needs |
| `src/app/lib/platform.ts`, `lib/standby.ts` | new: platform; light, freshness, banner, self-test (pure, checked) |
| `src/db/link-client.ts`, `state/useLink.tsx` | new |
| `src/app/components/StandbyIndicators.tsx`, `Navigation.tsx` | the light and the banner |
| `src/app/settings/StandbyPanel.tsx`, `SettingsView.tsx` | new panel; printer and sync hidden on mobile |
| `src/app/phone/` | new: `PhoneApp`, `PairingScreen`, `androidBridge` |
| `src/app/App.tsx`, `state/core.ts`, `db/persistence.ts`, `lib/history.tsx` | read-only standby |
| `src/print/printTicket.ts`, `state/useSettings.ts` | no printing on mobile |
| `metrics.check.ts` | 24 checks |

## Invariants introduced

Four, in `03-INVARIANTS.md` §7–10: `device_link` never replicates; a standby
never writes except by applying a snapshot; a device never becomes till with an
empty database; only the laptop talks to the cloud.

## How to verify

**Checked.** `metrics.check.ts`, *Phase 8A: the standby phone*: freshness at
its boundaries (30 s, 2 min, never confirmed, a clock jump), the light
(**the regression: disconnected with a fresh ack is red, not green**), *updated
N ago*, the battery banner at 21/20/11/10 %, charging, a missing reading, and
thresholds the wrong way round, and the self-test's advice.

`cargo test`: `device_link_never_replicates`; the three 8A role cases;
pairing derives one secret on both sides only from the right code; the
comparison is exact; a snapshot replaces state and unions the log; an empty
table clears the standby; a fresh phone is a standby and a fresh laptop the
till; **`the_link_end_to_end_over_loopback`** (pair, connect, snapshot, ack,
change, second snapshot); an older epoch's snapshot is refused; the battery's
readings.

Not run: `smoke.check.mjs`; anything on a real phone (none was connected); the
laptop UI past its login.

**By hand**, with the demo database first, then once at home with a copy of
the real one. Setup is `STANDBY-SETUP.md`.

1. **Laptop as till, phone as standby, on the phone's hotspot.** Pair. Ring up
   three orders; move one to the grill. Within about 2 s the phone's board
   shows all three, one on the grill, and *Updated 1 s ago*; the laptop's
   light is green. *Failure:* an order missing, a ticket in the wrong stage,
   the light amber or red while the phone says up to date, or the phone
   showing a login or an empty board after pairing.
2. **Pull the laptop's power.** Within 5 s the phone shows *Not connected to the
   laptop*; the board stays exactly as it was, and *Updated* keeps counting.
   (8B adds *Laptop lost* and *Take over* here.) *Failure:* the board empties or
   changes, or the phone crashes.
6. **Background link off, phone screen locked during step 1.** Unlock it and
   open the app at step 2, before the laptop dies. It catches up in a few
   seconds without a button. *Failure:* it shows the state from before the lock
   until *Sync now* is pressed, or never catches up.

Also: with the laptop on battery below 20 %, the strip shows and the till still
takes orders; on AC it goes.

## Bugs found and deliberately not fixed

All in `OPEN.md`:

- the phone holds the plain-text sign-in (with the shipped-database entry)
- Tauri's Android build needs Developer Mode here; `build-apk.sh` copies instead
- the background notification's text can lag behind the data
- the light shows only once paired

Found and fixed within the phase: a `MutexGuard` held across an `await` in the
till session; the test binary failing to start (`STATUS_ENTRYPOINT_NOT_FOUND`)
once tests reached code that used the Tauri app handle, fixed by the event-sink
refactor; a stale `target/` from the project's old path.

## Carried forward

> See `docs/OPEN.md`.

## What the next phase can now assume

- `decide(local: LocalView, heard: Option<Heard>) -> Action` is the one place
  roles are decided. 8B needs more than one heard device (two tills), so it
  takes a slice then. Extend `Action`; fill in the seven `b_*` tests and remove
  their `#[ignore]`.
- `LocalView.has_data` is there for *offer take over*. Never offer it without
  data (invariant 9).
- `device_link.epoch` exists and is compared on apply; nothing raises it yet
  except receiving a higher one. Take over and hand back must `epoch + 1`.
- A standby already beacons. Two tills heard is detectable from `Live.tills`.
- The front end's read-only switch is one boot-time decision in `App.tsx`
  (`setPersistenceReadOnly`, `useDataCore(…, standby)`, `HistoryProvider
  disabled`). Becoming till without a restart needs those to follow the role
  live; today they are read once.
- `PhoneApp` is a placeholder. Do not grow it into the owner's phone UI.
- **Do not** compress snapshots with a new crate without asking; the plan's
  "compressed" was dropped (ADR-046).
- **Do not** add `device_link` to anything that replicates, and do not move its
  creation into the front end's migrations.
