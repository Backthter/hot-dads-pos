# Phase 8 — The standby phone · execution prompt

**This is a prompt.** Hand it to an implementation agent as is:

```
Read docs/plan/PHASE-8-PROMPT.md and execute it. It is your whole brief.
```

It is **resumable**. Phase 8 is two sub-phases, **8A** (live read-only mirror)
and **8B** (take over and hand back), each on its own branch. A session starts
at the first one not yet in `ROADMAP.md`'s *Done* table, and stops cleanly at a
sub-phase boundary or at a task boundary inside one (see *When to stop*).

**The design is in `docs/plan/PHASE-8-STANDBY-PHONE.md`.** Read all of it
before starting. This prompt is how to build it. That file is what to build
and why. **Where this prompt and the plan disagree, this prompt wins**: it is
later.

**Why this phase exists.** In a service on 2026-12-12 the till laptop died with
no way to charge it. Nothing was lost from disk, but the stall lost sight of
what was on the grill and which orders were waiting. Taking new orders on paper
was easy. Recovering what the till already knew was impossible. This phase puts
a live copy of the till on an Android phone, on a local WiFi network that needs
no internet, and lets the phone take over as the till.

**The owner's standing direction still governs:** *it is a simple program for
stalls.* When a task offers more or less, take less.

---

## Part A — How to work

### A1. Settled by the owner. Do not reopen.

| | Decision |
|---|---|
| Phone | An Android phone, someone's personal one. **The owner confirms it is modern enough.** Target `minSdk 24`. There is no hardware gate. |
| Scope | 8A and 8B. **No phone printing**: the stall does not print tickets. |
| Network | Must work with no venue WiFi and no mobile data. Default: the phone hosts the hotspot. The app must not care who hosts. |
| Background link | **Optional**: a phone toggle, **off by default**. Without it, opening the app must catch up within about 2 s. |
| Low battery | **Banners only. Never block the screen.** Warn at 20% on battery, red at 10%. Both thresholds in Settings. |
| Take over | **No PIN.** A confirmation dialog only. |
| Android toolchain | **The agent installs it**, portably, into `Personal V1\android-toolchain\`, and builds the APK (A9). |
| Owner's approvals (2026-12-12, in chat) | **Yes to every download in A9.1, and yes to Google's Android SDK licence terms.** The owner gave both in advance. |
| Signing | **Debug APKs only, for now.** No release key and no signing setup in this phase (A9.5). |
| Developer Mode | **The owner consented (2026-12-12) to the agent turning it on**, only if the Android build needs it. It may not be possible without administrator rights; then it stays the owner's step (A9.4). |
| Phone login | **None.** The owner controls who gets the APK. The phone skips the login gate. The laptop keeps its login. |
| Venue WiFi | Supported when it allows devices to see each other. Many public networks block that ("client isolation"). The phone hotspot stays the recommended setup, and the self-test must say plainly when the network is the problem. |
| Phone screens | **Minimal and temporary.** The owner will design a custom phone UI later. Build only what keeps a service running, and keep it in its own folder so it can be replaced whole. |

### A2. Before the first task of a session

```bash
cd "E:/ProgrammerEra/Hot Dads POS/Personal V1/Pos - Phase 0"
git checkout master
git status
```

- **If `docs/plan/PHASE-8-STANDBY-PHONE.md`, this prompt, or
  `docs/plan/README.md` are uncommitted:** commit them on `master` alone as
  `docs: Phase 8 plan and prompt, the standby phone`, then push.
- Leave `src-tauri/gen/schemas/` untracked, as before. **`src-tauri/gen/android/`
  is tracked** once 8A Task 1 creates it: its manifest and Kotlin are source.
  Its build outputs are not (see Task 1).
- `git pull`, then run the gates. If a gate fails **before you have changed
  anything, stop and report**.

```bash
pnpm typecheck && pnpm check:metrics && pnpm demo:build
```

- Then record what toolchain this machine has, because this phase is mostly
  Rust and Android:

```bash
cargo --version
rustup target list --installed
ls "../android-toolchain/env.sh" && . "../android-toolchain/env.sh" && java -version && sdkmanager --list_installed
```

  The system `java` on this laptop is Java 8, too old for Android builds.
  That's why the toolchain brings its own JDK 17 (A9). If
  `../android-toolchain/` does not exist yet, 8A Task 1 installs it.

### A3. Working conditions

- **Always runs:** `pnpm typecheck`, `pnpm check:metrics`, `pnpm demo:build`.
- **Runs if the toolchain is present:** `cargo test` and `cargo check` in
  `src-tauri/`, and `cargo check --target aarch64-linux-android`. If `cargo`
  exists, **`cargo test` is a gate for every task that touches Rust.**
- **The agent installs the Android toolchain itself**, portably, into the
  `Personal V1` folder (Part A9), and builds the APK. Once the toolchain is in
  place, **`pnpm tauri android build` is a gate** for every task that touches
  Rust, the manifest or Kotlin.
- **Never done by the agent:**
  - creating a release signing key (out of scope for now, A9.5)
  - changing any system setting **other than** Developer Mode (A9.4)
  - setting system-wide environment variables or editing the registry
  - `smoke.check.mjs`

  If a toolchain step fails, write the code anyway, gate on what does run, and
  list the owner's steps in the report (A8).
- **The laptop app has a login gate** an agent cannot pass. Every screen is verified by
  the owner, by hand, from the phase document. Do not try to get past it.
- **pnpm only.**
- **Dependencies.** This phase may add exactly these Rust crates without
  stopping: `hmac`, `sha2`, `rand`, and `windows-sys` (feature
  `Win32_System_Power`, `[target.'cfg(windows)'.dependencies]` only). **No new
  npm dependencies.** In particular, do not add `@tauri-apps/plugin-os`: expose
  `is_mobile` as a Rust command using `cfg(mobile)`. Anything else, flag it in
  the report and skip that task.

### A4. The rhythm

1. `git checkout master && git pull && git checkout -b phase-8a` (or
   `phase-8b`). Record the base commit.
2. Read the *Read first* list for the sub-phase, plus `docs/ROADMAP.md`,
   `docs/03-INVARIANTS.md` (binding), `docs/00-ARCHITECTURE.md`,
   `docs/OPEN.md`, `docs/phases/TEMPLATE.md`, and the latest
   `docs/phases/*.md`.
3. Do the tasks in order. **One commit per task**, with a real message. Gates
   green before every commit.
4. **The documentation task is never skipped.**
5. Finish:

```bash
pnpm typecheck && pnpm check:metrics && pnpm demo:build
git checkout master && git merge --no-ff phase-8a -m "Phase 8A: the standby phone, mirror"
git push origin master phase-8a
git bundle create ../outputs/phase-8a.bundle <base>..phase-8a
```

### A5. The rules

- **The invariants in `03-INVARIANTS.md` are binding.** This phase adds four
  (plan, *Invariants this phase introduces*). Write them into that file in the
  documentation task. Respect them from Task 1.
- **Gate features, never parsers.** `device_link` is new and local. Every
  reader tolerates its absence, and a laptop that has never paired behaves
  exactly as today.
- **Nothing in the ordering path may wait on the link.** The link runs beside
  the till the way cloud sync does (`00-ARCHITECTURE.md`, step 7). If the link
  is broken, unconfigured or slow, the till behaves exactly as it does now.
- **Comments explain why.** Match `sync.rs`'s comments on `SYNC_TABLES` for
  the style.
- **Share, don't copy.** Applying a snapshot is cloud download's
  `write_cloud_data_to_local` logic. Reading tables is `read_table_data`.
  Refactor them into a shared place (for example `src-tauri/src/replicate.rs`)
  and have both `sync.rs` and the new `link.rs` call it. Keep `sync.rs`'s
  existing tests passing.
- **Pure decisions are tested.** These are pure functions with tests, worked
  out by hand before running, with **the wrong answer checked too**:
  - the role decision (what a device does when it hears a beacon)
  - the order merge (8B)
  - the staleness colour and the battery thresholds

  Rust ones go in `#[cfg(test)]` modules, as `sync.rs` already does. TypeScript
  ones go in `lib/` and are checked in `metrics.check.ts`.
- **Flag disagreements.** When the code contradicts the plan, say so in the
  report and the phase document. If it blocks a task, skip to the next
  independent one.
- **Never commit** any key or keystore, anything under `android-signing\`,
  `local.properties`, or any Android build output.

### A6. When to stop

- Prefer stopping at a sub-phase boundary. If a sub-phase will not fit, stop at
  a task boundary with the branch pushed (not merged), and say in the report
  which task is next.
- **Stop and report** if a gate fails and you cannot see why, or if a task
  would break an invariant.
- **Never** push to `master` except by the merge in A4, force-push, or delete a
  branch.

### A7. Not in this prompt, on purpose

- Phone printing, the custom phone UI, and tablet layouts.
- Discounts, order editing and voiding on the phone.
- Row versioning or a general merge engine. The only merge is 8B's two-tills
  case.
- Fixing the plain-text sign-in (`OPEN.md`). Note that the phone now holds a
  copy of it.
- Anything in `V2-COMMERCIAL.md`. The plan's *Divergence from V2* explains why
  this phase uses Tauri Android, not V2's PWA. Record it as an ADR. Do not edit
  V2.

### A8. The report at the end of a session

- Sub-phases and tasks completed (base and final commit), and what is next.
- Check counts (`metrics.check.ts` and `cargo test`) before and after.
- **Every schema change, loudly.** At least `device_link`. Remind the owner to
  run `pnpm tauri:dev` once against a **copy** of the real database before
  trading on the build.
- **The toolchain:** what was installed, versions, and disk used. Also
  where the debug APK is (`../outputs/apk/`), or that there is none yet
  because of Developer Mode.
- What could not run, and **the owner's steps for it**, in order. Expect:
  - **whether the build needed Developer Mode**, and so whether an APK exists
    yet (A9.4)
  - backing up `android-signing\android-user-home\` (A9.5)
  - USB debugging on the phone, or copying the APK across by hand
  - the Windows firewall prompt
  - the hotspot settings
- New dependencies added, with versions.
- Every disagreement with the plan or this prompt.
- The hand checks waiting for the owner, and **the drill** (plan, *The drill*).

### A9. The Android toolchain, installed by the agent

**Where.** Everything goes in one folder beside the repository, outside git:

```
E:\ProgrammerEra\Hot Dads POS\Personal V1\android-toolchain\
  jdk\            Eclipse Temurin JDK 17, Windows x64, unzipped
  sdk\            ANDROID_HOME
    cmdline-tools\latest\   Google's command-line tools
    platform-tools\ build-tools\ platforms\ ndk\<version>\
  gradle-home\    GRADLE_USER_HOME, so Gradle's cache stays here too
  env.ps1         sets the variables for one PowerShell session
  env.sh          the same, for Git Bash
  README.txt      what this is, the versions, and how to remove it
```

Deleting `android-toolchain\` removes it all. Rust's Android targets are the
one exception: `rustup` keeps them in the user profile. Say so in
`README.txt`.

**A9.1 Downloads: approved in advance.** On 2026-12-12 the owner said yes to
every download in this section. Before starting, post in chat the list (file,
official source, approximate size, and the total, expect roughly 4–6 GB) as
a record, then proceed. If your own rules require a confirmation in the chat
you are running in, ask once and say the owner has already approved it in
this prompt. Download only from these sources, and nothing outside this list
without asking:
- `adoptium.net` / `github.com/adoptium` for the JDK
- `dl.google.com/android/repository` for the command-line tools (Google's
  `sdkmanager` fetches the rest from Google)
- `rustup` for the Rust targets

Check free space on `E:` first. Stop if there is less than 10 GB.

**A9.2 Install.**
1. Download and unzip Temurin JDK 17 into `jdk\`. Verify its checksum against
   the one published beside it.
2. Download the command-line tools zip, verify its checksum, and unzip it so
   that `sdk\cmdline-tools\latest\bin\sdkmanager.bat` exists. The nested
   `latest` folder is required.
3. Write `env.ps1` and `env.sh`. They set `JAVA_HOME`, `ANDROID_HOME`,
   `ANDROID_SDK_ROOT`, `NDK_HOME`, `GRADLE_USER_HOME`, and `ANDROID_USER_HOME`
   (pointing at `Personal V1\android-signing\android-user-home\`, see A9.5).
   They also prepend `jdk\bin`,
   `sdk\platform-tools` and `sdk\cmdline-tools\latest\bin` to `PATH`, **for
   the current session only**. Every later Android command in this phase runs
   after sourcing one of them.
4. **Licences: approved in advance.** On 2026-12-12 the owner accepted
   Google's Android SDK licence terms. Run `sdkmanager --licenses` and accept,
   and record in chat and in `README.txt` which licences were accepted. If
   your own rules require a confirmation in the chat you are running in, ask
   once and say the owner has already accepted them in this prompt. A licence
   that is **not** an Android SDK licence (anything unexpected) is not
   covered: ask about it.
5. Install with `sdkmanager --sdk_root=...`:
   - `platform-tools`
   - the `platforms;android-<N>` and `build-tools;<N>.x.x` that
     `src-tauri/gen/android`'s Gradle files ask for (read them after
     `tauri android init`; until then, the latest stable)
   - the latest stable `ndk;<version>`

   Check against the current Tauri v2 Android prerequisites page
   (`v2.tauri.app/start/prerequisites`) and follow it where it differs. Record
   every version in `README.txt`.
6. `rustup target add aarch64-linux-android`. Modern Samsungs are 64-bit ARM.
   Add `x86_64-linux-android` only if an emulator is used.

**A9.3 Build.**
- From the repo, after sourcing the env script:
  `pnpm tauri android build --apk --target aarch64 --debug`. **Debug only in
  this phase.**
- Copy the result to `..\outputs\apk\hotdads-<8a|8b>-debug-<short sha>.apk`.
- **Installing on the phone:** if the owner has turned on USB debugging and
  plugged the phone in, `adb devices` shows it and the agent may run
  `adb install -r <apk>`. Otherwise the owner copies the APK across and taps
  it.

**A9.4 Windows symlinks.** On Windows, the Tauri Android build can fail with an
error about creating symbolic links. The fix is **Windows Developer Mode**
(*Settings → System → For developers*). That is a system setting. The owner
cannot reach it right now, but has consented to the agent turning it on.
- Check first whether it is already on, without changing anything (read
  `HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\AppModelUnlock`,
  `AllowDevelopmentWithoutDevLicense`; `1` means on).
- **Only if the build fails on symlinks and Developer Mode is off**, turn it on.
  The owner consented to this on 2026-12-12. Developer Mode lets Windows create
  symbolic links without administrator rights, and lets apps be installed from
  outside the Microsoft Store. Say that in the report.
  1. Try once, in the normal (not elevated) shell:

     ```powershell
     reg add "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\AppModelUnlock" /v AllowDevelopmentWithoutDevLicense /t REG_DWORD /d 1 /f
     ```

  2. It needs administrator rights, and may simply be refused. **Do not**
     elevate (`Start-Process -Verb RunAs`, `runas`, scheduled tasks), raise a
     UAC prompt, or look for any other way round it. The owner may not be at the
     screen to answer a prompt.
  3. Do not trust a read-back alone: a sandboxed app can see its own private
     copy of the registry. **The proof is the build:** rerun
     `pnpm tauri android build --apk --target aarch64 --debug`. If it gets past
     the symlink step, Developer Mode is on.
- **If that fails:** stop building, carry on with the code tasks, and gate
  Android-specific code on `cargo check --target aarch64-linux-android`
  instead (it needs the NDK, not symlinks). Put it at the top of the report:
  "No APK yet: turn on Developer Mode (*Settings → System → For developers*),
  then run `pnpm tauri android build --apk --target aarch64 --debug` after
  sourcing `env.ps1`." Write the same line into `docs/STANDBY-SETUP.md`.
- Never change any other system setting, and never turn Developer Mode off
  again without the owner asking.
- A later session that finds Developer Mode on builds the APK before anything
  else.

**A9.5 Signing: debug only, for now.**
- This phase builds **debug APKs only**. Do not create a release key, and do
  not add signing configuration to Gradle. Release signing is a later step,
  when the owner wants it.
- A debug APK is signed with Android's automatic **debug key**. **Only an APK
  signed with the same key installs over an existing one.** If that key is
  lost, the next APK will not install over the old one. The phone would have to
  uninstall the app, which deletes its copy of the data.
- So the env scripts set `ANDROID_USER_HOME` to
  `Personal V1\android-signing\android-user-home\`, and Gradle creates the
  debug key there, **outside `android-toolchain\`**. Deleting the toolchain
  never deletes it.
- `docs/STANDBY-SETUP.md` says, in bold:
  - back up `android-signing\` off this laptop
  - updating the phone is always *install over* (`adb install -r`, or tapping
    the new APK). **Never uninstall first.**
  - **never update the phone while it is the till**: hand back first
- The agent never commits anything under `android-signing\`.

---

## Part B — Phase 8A: live read-only mirror

**Goal.** With the phone as standby, an order rung up on the laptop appears on
the phone within 2 s. Pulling the laptop's power leaves the phone showing
exactly the last state. Restarting the phone keeps it. The laptop always shows
whether a standby has the latest data.

**Read first.**
- `src-tauri/src/lib.rs`: setup, `add_column_if_missing`, the DB bootstrap, and
  `invoke_handler`.
- `src-tauri/src/sync.rs`: the whole file, especially `SYNC_TABLES`,
  `read_table_data`, `get_table_columns`, `write_cloud_data_to_local`,
  `sync_has_unsent_changes`, the `data_version` use, and the tests.
- `src-tauri/Cargo.toml` and `tauri.conf.json`.
- `src/db/persistence.ts`: `loadAllData` and `saveAllData`.
- `src/db/sync-client.ts` and `src/db/SyncSettings.tsx`.
- `src/app/App.tsx`: the 30-second sync timer, `useDataPersistence`, the login
  gate.
- `src/app/state/core.ts` and the save coordinator.
- `src/app/components/LoginPage.tsx`: it writes fallback credentials on first
  run.
- The board and parked-order screens under `src/app/screens/`.

### Task 1 — The Android build

- **First, the toolchain (A9.1–A9.2)**, if `android-toolchain\` does not exist
  yet. A later session reuses it: source the env script and check the
  versions.
- `pnpm tauri android init`, after sourcing the env script. Track
  `src-tauri/gen/android/`. Add its `build/`, `.gradle/`, `local.properties`,
  `*.jks` and `*.keystore` to `.gitignore`.
- `minSdk 24`.
- `cfg`-gate for desktop only: `print.rs` and its command, and `sync.rs`'s cloud
  commands. Neither may register on Android, and neither may compile there if it
  does not build. **The invariant: only the laptop talks to the cloud.**
- On Android, hide `SyncSettings` and anything that prints. Decide by an
  `is_mobile` Rust command (`cfg(mobile)`), called once at startup and kept in
  state.
- Manifest permissions:
  - `INTERNET`, `ACCESS_NETWORK_STATE`, `ACCESS_WIFI_STATE`,
    `CHANGE_WIFI_MULTICAST_STATE`
  - for Task 5: `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_CONNECTED_DEVICE`,
    `POST_NOTIFICATIONS`, `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`
- Debug builds only. No signing configuration (A9.5). If Developer Mode blocks
  the build, follow A9.4 and carry on.
- **Done when:** `pnpm tauri android build --apk --target aarch64 --debug`
  succeeds (or A9.4 is recorded as the blocker), and the APK is in `../outputs/apk/`. If a phone is connected, it is
  installed and opens on the pairing screen (once Task 2 lands; before that,
  the app's normal first screen).

### Task 2 — `device_link` and roles

- Create a local-only table `device_link` in `lib.rs`'s bootstrap, holding:
  `device_id`, `role` (`till` | `standby`), `epoch`, `device_name`, `peer_id`,
  `peer_name`, `peer_secret`, `background_link`, and the two battery
  thresholds. **Not** in `SYNC_TABLES`, `schema.ts`'s replicated set,
  `PersistedData`, or `demo/build.ts`'s save path. Put a comment on it saying
  why.
- Defaults: desktop → `till`; mobile → `standby`.
- Rust commands: `link_get_state` and `link_set_role` (internal; the role
  changes only through the link logic).
- Front end: read the role at startup.
  - On a **standby**, the save coordinator does nothing: both `saveImmediate`
    and the debounced save are no-ops, and the undo history is disabled.
  - **The phone has no login** (owner's decision: the owner controls who gets
    the APK). On mobile, skip `LoginPage` entirely, in every role, and never run
    its fallback-credential write. The laptop's login is unchanged.
  - A **standby with an empty database** (never received a snapshot) opens on
    the pairing screen.
- A test: `SYNC_TABLES` does not contain `device_link`. This is the regression
  check for the main invariant.

### Task 3 — The link

A new `src-tauri/src/link.rs`, plus the shared replication module (A5,
*Share, don't copy*).

- **Discovery.** The till broadcasts UDP every 2 s on a fixed port:
  `{app:"hotdads", device_id, device_name, role, epoch, port}`. On Android, hold
  a `MulticastLock` while listening. That is a small Kotlin call; put it beside
  Task 5's service.
- **Pairing.** The laptop shows a 6-digit code for 2 minutes. The phone enters
  it. Both derive and store `peer_secret` (HMAC-SHA256 over the code and both
  device ids, with a random salt exchanged in the clear). Unpairing on either
  side clears it.
- **Connection.** TCP on a fixed port, length-prefixed JSON frames. The
  handshake is a challenge and response with HMAC over `peer_secret`. An
  unpaired or wrong peer is refused and logged.
- **Snapshots.**
  - On the till, a loop watches `PRAGMA data_version`. When it changes, wait
    500 ms, then send one `snapshot` frame: every `SYNC_TABLES` table in order,
    with columns and rows, plus `epoch` and a content hash.
  - **Always send a full snapshot right after the handshake.**
  - It never blocks a save. It runs on its own connection, as cloud sync does.
- **Apply.** On the standby, apply in **one transaction** through the shared
  apply function: `Replace` tables cleared and refilled, `Append` tables
  insert-or-ignore, in `SYNC_TABLES` order. Then emit a Tauri event
  (`link://snapshot-applied`). The front end reloads from `loadAllData` and
  replaces its state wholesale.
  - **Refuse a snapshot whose epoch is lower than the local one.**
- **Acknowledge** with the hash. **Heartbeat** every 2 s in both directions. A
  peer is *lost* after 5 s of silence.
- **The role decision** is one pure function, tested:
  `decide(local: {role, epoch, has_data}, heard: Option<Beacon>) -> Action`.
  For 8A the actions are *connect as standby*, *stay till*, and *wait*. 8B
  extends it. Write the tests for 8B's cases now as `#[ignore]`d placeholders,
  so 8B has its shape.
- The front end gets status through a Tauri event (`link://status`):
  `{connected, peer_name, last_snapshot_at, last_ack_at, behind}`.

### Task 4 — Battery (laptop)

- A Rust command `battery_status` → `{on_battery, percent}`, using
  `GetSystemPowerStatus` through `windows-sys`. On other platforms it returns
  `None`.
- A pure TS function in `lib/` decides the banner from percent, `on_battery`,
  the two thresholds and the standby light: `none` | `warn` | `urgent`. Check
  it in `metrics.check.ts`, including on-battery at exactly 20 and 10, charging
  at 5 (no banner), and a missing reading (no banner, never a crash).
- Poll every 30 s, and every 10 s when on battery.
- The banner sits in the shell, **never modal, never blocking input**:
  - warn: "Battery 20%. Open Hot Dads on the phone."
  - urgent: red, and adds the light: "Standby is up to date" or "Standby is
    NOT up to date".

### Task 5 — The background link (phone, optional)

- A Kotlin foreground service of type `connectedDevice`, started only when
  `background_link` is on. It shows a permanent notification ("Hot Dads
  standby · connected · 3 s ago") and keeps the process, and so the Rust link,
  alive.
- Turning the toggle on asks for notification permission and the
  battery-optimisation exemption. Then it shows one screen of Samsung
  instructions: *Settings → Battery → Background usage limits → Never sleeping
  apps → add Hot Dads*.
- **With the toggle off**, the link runs only in the foreground. On every
  resume (`visibilitychange` / app resume), reconnect at once and expect a full
  snapshot. A **Sync now** button forces a reconnect.
- Keep the Kotlin small, and in one place under `gen/android`. Comment why it
  exists.

### Task 6 — Screens

**Laptop:**
- **The standby light** in the shell's top bar: green, amber or red, as in the
  plan. The colour comes from one pure TS function of status and now, checked
  in `metrics.check.ts`.
- **Settings → Standby phone:** pair (shows the code), unpair, peer name, last
  acknowledged, the battery thresholds, and a self-test: "Phone seen on
  network ✓ / Connected ✓ / Up to date ✓". If the phone is seen but the
  connection fails, say: "probably the Windows firewall; see the setup
  checklist". If the phone is **never seen** after 10 s, say: "This network
  may block devices from seeing each other (common on venue and guest WiFi).
  Use the phone's hotspot instead."

**Phone, as standby.** All of it lives in a new `src/app/phone/` folder that
the owner's custom UI will replace. It reuses `ui/` primitives and adds nothing
to them.
- **Status bar:** role, connection dot, "updated N s ago" in large type (amber
  past 30 s, red past 2 min, from the same pure function), **Sync now**, and the
  background toggle.
- **Board:** the current tickets by stage, read-only, from the same state the
  laptop board uses.
- **Upcoming:** parked carts, and orders not yet started.
- Every other section says "Use the laptop for this." Do not render desktop
  screens at phone width.

### Task 7 — Documentation

- ADRs from **044** (check `ROADMAP.md`):
  - Tauri Android over V2's PWA for the standby
  - the phone-hosted network, with the app indifferent to who hosts
  - one till, full-state snapshots, epochs
  - `device_link` never replicates
  - banners, never a blocking screen, for low battery
- `03-INVARIANTS.md`: the four invariants.
- `00-ARCHITECTURE.md`: `link.rs`, the shared replication module, `phone/`,
  and a *Link* section beside *Sync*.
- `OPEN.md`: the phone holds the plain-text sign-in. Add what you found and
  left.
- **A setup checklist,** `docs/STANDBY-SETUP.md`, written for the owner, not a
  developer:
  - backing up `android-signing\` (the debug key), and *install over, never
    uninstall* (A9.5)
  - installing the APK: by USB with `adb`, or by copying it to the phone
  - Developer Mode, if the build needed it
  - removing the toolchain: delete `android-toolchain\`
  - phone hotspot settings: mobile data off; *Timeout settings → Never*
  - the Windows firewall prompt (tick Private and Public), and setting the
    hotspot network to Private
  - pairing
  - venue WiFi: it may work, but many venue networks block devices from seeing
    each other, and then only the hotspot works
  - the Samsung battery settings, if they use the background link
- `ROADMAP.md`: 8A to *Done*, ADRs, check count, next ADR, **Now** → 8B.
- `docs/phases/PHASE-8A-STANDBY-MIRROR.md` in `TEMPLATE.md`'s shape. *How to
  verify* includes drill steps 1, 2 and 6, with what failure looks like.

**Cut line for 8A:** Tasks 1–3 and 6's laptop light, plus the phone's status bar
and board. If the session is short, Task 4's banner, Task 5, and the phone's
*Upcoming* view move to the start of 8B. Task 7 always runs.

---

## Part C — Phase 8B: take over and hand back

**Goal.** When the laptop is gone, the phone becomes the till: it takes orders
and moves tickets along. When the laptop returns, it catches up and becomes
standby until someone hands back. If two tills ever exist, they are found,
stopped, and merged with no order lost.

**Read first.** Everything 8A touched, plus:
- `src/app/state/useOrders.ts`: checkout, `orderCounter`, board status moves
- `src/app/lib/orders.ts`: `formatOrderNumber` and the renumbering function
- the add-ons model from Phase 1F (`docs/phases/PHASE-1F-BOARD-AND-COUNTER.md`)
- `docs/phases/PHASE-8A-STANDBY-MIRROR.md`

### Task 1 — The role decision, complete

Un-ignore and finish 8A's placeholder tests. The actions are:

| Situation | Action |
|---|---|
| Standby, till silent for 5 s, has data | *offer take over* |
| Standby, has no data | never *offer take over* |
| Starting up, hears its peer as till with a **higher** epoch | *become standby* |
| Starting up, hears nothing for 5 s, a peer is paired | *warn, offer trade anyway* |
| Starting up, never paired | *stay till* (today's behaviour exactly) |
| Two tills heard | *stop and resolve* |
| Snapshot with a lower epoch | *refuse* |

### Task 2 — Take over

- The phone shows "Laptop lost" and **Take over** only on *offer take over*.
- A confirmation dialog, no PIN: "The laptop isn't responding. Make this phone
  the till?"
- On confirm: `epoch + 1`, `role = till`, the save coordinator on, undo on, and
  the phone starts beaconing.
- Ordering continues from the snapshot's `orderCounter`. Check by hand: the
  laptop's last order is #14, so the phone's first is #15.

### Task 3 — The minimal phone till

In `src/app/phone/`, placeholder screens only:

- **Take order:** category chips → items as large rows → the add-ons sheet → a
  cart bar along the bottom → customer name → place the order. It calls
  **the same `useOrders` checkout** the laptop uses. Do not reimplement
  totals, stock deduction or the ledger.
- **Board:** tap a ticket to move it to the next stage, using the same handler
  as the laptop board.
- No discounts, editing or voiding. Where the laptop would offer them, show
  nothing.

### Task 4 — Laptop returns

- At startup on desktop, when a peer is paired, the till screen waits up to 5 s
  for a beacon before accepting input. Show "Looking for the standby phone…"
  with **Skip**.
- *Become standby*: apply the snapshot, then show "Phone is the till" on the
  status bar. The laptop now behaves as a standby: no saves, read-only, and the
  same Task 6 views from 8A, at laptop size.
- *Warn*: a banner, "The phone isn't on the network. If it took over, connect
  it before taking orders," with **Trade anyway**. That raises the epoch and
  starts as till.

### Task 5 — Hand back

**Hand back** on the phone works only while the laptop is connected as standby:

1. The phone stops accepting input.
2. It sends a final snapshot.
3. It waits for an acknowledgement with a matching hash, with a 10 s timeout.
4. It sends `handback{epoch+1}`. The laptop sets `role = till` and the new
   epoch, and acknowledges.
5. The phone sets `role = standby` and the same epoch.

Any failure or timeout: **nothing changes**, the phone stays the till, and it
says so. Test the frame sequence as a pure state machine in Rust.

### Task 6 — Two tills

- Both screens show "Two tills found". Input is stopped on both until it is
  resolved.
- Each screen offers "Keep this one as the till". The first press wins. The
  kept till asks the other for a full snapshot and merges it **through one pure
  Rust function**, tested:
  - orders, order items, trading sessions and events, by `id`: add the rows it
    lacks, keep its own where both exist
  - `Append` tables: insert-or-ignore
  - other `Replace` tables (menu, stock items, settings): keep its own
  - an imported order whose `orderNumber` collides gets the next free number.
    Its notes are prefixed "was #12" (or a field, if one fits better; flag
    which).
  - stock: imported orders' stock movements come across with them. **Do not
    re-deduct.** The ledger is append-only (`03-INVARIANTS.md`).
- Then the kept till raises its epoch above both and sends a full snapshot. The
  other becomes standby.
- **Tests, worked by hand.** Two datasets that share 10 orders, each with 2 of
  its own, and one number collision. Expect 14 orders, one renumbered, and the
  stock movements counted once. **The wrong answers to check for:** 12 orders
  (one side dropped), 16 (duplicates), and double-deducted stock.

### Task 7 — Documentation

- ADRs:
  - take over has no PIN
  - hand back is all-or-nothing
  - the two-tills merge, and why it keeps the kept till's side of `Replace`
    tables
- `03-INVARIANTS.md`, `00-ARCHITECTURE.md` and `OPEN.md` as needed.
- `ROADMAP.md`: 8B to *Done*, and **Now** → the owner's custom phone UI (not
  planned yet).
- `docs/phases/PHASE-8B-TAKE-OVER.md`. *How to verify* is **the whole drill**
  from the plan, steps 1–7, with what failure looks like. Mark it as the
  owner's acceptance test: **no service relies on the phone until it passes
  once at home against a copy of the real database.**

**Cut line for 8B:** Tasks 1–5. If short, Task 6 (two tills) becomes its own
sub-phase, **8C**. Until it lands, *Trade anyway* must say plainly: "If the
phone also took over, orders from one device will need re-entering." Task 7
always runs.
