//! The standby link: the till keeps a paired phone holding a full copy of
//! everything it knows, over local WiFi, with no internet.
//!
//! Why it exists: in a service on 2026-12-12 the laptop died with no way to
//! charge it, and the stall lost sight of what was on the grill and who was
//! waiting. Nothing was lost from disk; it was simply out of reach. This module
//! makes sure a second device always has it in reach. See
//! docs/plan/PHASE-8-STANDBY-PHONE.md.
//!
//! The shape, and why:
//!
//! - **One till, any number of standbys.** Only the till changes data. A
//!   standby's domain tables are replaced wholesale by the till's snapshot, so
//!   there is no merge in normal operation and nothing to get wrong.
//! - **Full snapshots, never deltas.** A missed snapshot never matters: the
//!   next one heals it. A few thousand rows is nothing on local WiFi.
//! - **It runs beside the till, never in front of it.** Like cloud sync
//!   (00-ARCHITECTURE.md, step 7), nothing in the ordering path waits on the
//!   link. It reads the database on its own connection and only ever *reads*
//!   on the till.
//! - **`device_link` never replicates.** It holds who this device is and what
//!   role it plays. If a snapshot carried it, the phone would receive the
//!   laptop's role and both would think they were the till. It is not in
//!   `SYNC_TABLES`, and the test at the bottom keeps it that way.
//!
//! The wire: UDP beacons on `BEACON_PORT` for discovery, then TCP on
//! `LINK_PORT` with length-prefixed JSON frames. Pairing derives a shared
//! secret from a 6-digit code, and every connection starts with a mutual
//! challenge-response over it, so a stranger on the same hotspot can neither
//! read the till's data nor feed the phone a fake one. Traffic is otherwise not
//! encrypted; the hotspot's WPA2 password covers the air.

use std::collections::HashMap;
use std::net::{IpAddr, SocketAddr};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use hmac::{Hmac, Mac};
use rand::RngCore;
use rusqlite::{Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::tcp::{OwnedReadHalf, OwnedWriteHalf};
use tokio::net::{TcpListener, TcpStream, UdpSocket};
use tokio::sync::{mpsc, Notify};

use crate::replicate::{get_table_columns, read_table_data, write_rows, EmptyTable, SYNC_TABLES};

/// Discovery. Fixed, so nobody ever types an address or a port.
pub const BEACON_PORT: u16 = 47811;
/// The till listens here; a standby connects to it.
pub const LINK_PORT: u16 = 47812;

const BEACON_EVERY: Duration = Duration::from_secs(2);
const HEARTBEAT_EVERY: Duration = Duration::from_secs(2);
/// A peer that has said nothing for this long is lost.
const PEER_LOST_AFTER: Duration = Duration::from_secs(5);
/// How long the till lets a burst of writes settle before it sends. A
/// checkout writes several tables; sending mid-burst would only mean sending
/// again a moment later.
const SNAPSHOT_SETTLE: Duration = Duration::from_millis(500);
const PAIRING_WINDOW_MS: i64 = 120_000;
/// Wrong codes allowed before the pairing window closes. Six digits is a
/// million codes; five guesses in two minutes is not an attack surface.
const PAIRING_MAX_FAILURES: u32 = 5;
/// The till counts a standby as behind only once a snapshot has gone this long
/// unacknowledged, so the light does not flash amber for the half second after
/// every order.
const BEHIND_GRACE_MS: i64 = 3_000;
/// A frame larger than this is refused rather than allocated. A real shop's
/// snapshot is a few megabytes at most.
const MAX_FRAME: usize = 64 * 1024 * 1024;

type HmacSha256 = Hmac<Sha256>;

/* ------------------------------------------------------------------ roles */

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    Till,
    Standby,
}

impl Role {
    fn as_str(self) -> &'static str {
        match self {
            Role::Till => "till",
            Role::Standby => "standby",
        }
    }
    fn parse(s: &str) -> Role {
        if s == "till" { Role::Till } else { Role::Standby }
    }
}

/// What a device knows about itself when it decides what to do.
#[derive(Clone, Copy, Debug)]
pub struct LocalView {
    pub role: Role,
    pub epoch: i64,
    /// Read by 8B's take over: a standby with no data never offers it.
    #[allow(dead_code)]
    pub has_data: bool,
}

/// What it heard. `is_peer` is worked out by the caller: the beacon's device id
/// is the one this device is paired with.
#[derive(Clone, Copy, Debug)]
pub struct Heard {
    pub role: Role,
    pub epoch: i64,
    pub is_peer: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Action {
    /// Connect to the beacon's sender and receive its snapshots.
    ConnectAsStandby,
    /// Carry on as the till.
    StayTill,
    /// Do nothing yet: nothing worth acting on was heard.
    Wait,
}

/// The role decision: what a device does when it hears a beacon, or nothing.
///
/// One pure function so the rules are in one place and tested. 8A has three
/// outcomes; 8B adds take over, two tills and the rest (the ignored tests at
/// the bottom are their shape).
///
/// - A till stays the till. In 8A nothing changes a role at runtime.
/// - A standby connects only to its own paired peer, only when that peer is a
///   till, and only when the peer's epoch is not behind its own. A lower epoch
///   is a till from before a take over; its data is older than ours.
/// - Anything else is noise: wait.
pub fn decide(local: LocalView, heard: Option<Heard>) -> Action {
    match local.role {
        Role::Till => Action::StayTill,
        Role::Standby => match heard {
            Some(h) if h.is_peer && h.role == Role::Till && h.epoch >= local.epoch => {
                Action::ConnectAsStandby
            }
            _ => Action::Wait,
        },
    }
}

/* -------------------------------------------------------- device_link table */

/// Creates `device_link` if it is missing, and its one row with this device's
/// defaults.
///
/// Local identity, and it must never replicate (03-INVARIANTS.md). It is
/// deliberately not in `SYNC_TABLES`, not in the front end's `PersistedData`,
/// not in `schema.ts` and not in the demo builder: the role and the pairing
/// secret belong to this device and no other. A laptop that has never paired
/// behaves exactly as it did before this table existed — every reader below
/// treats a missing row as "till, unpaired" on the laptop.
///
/// Defaults: the laptop is the till, as it always was. A freshly installed
/// phone is a standby with no data, and stays one until a snapshot arrives.
pub fn ensure_device_link(conn: &Connection, mobile: bool) -> Result<(), String> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS device_link (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            device_id TEXT NOT NULL,
            role TEXT NOT NULL,
            epoch INTEGER NOT NULL DEFAULT 0,
            device_name TEXT NOT NULL DEFAULT '',
            peer_id TEXT,
            peer_name TEXT,
            peer_secret TEXT,
            background_link INTEGER NOT NULL DEFAULT 0,
            battery_warn INTEGER NOT NULL DEFAULT 20,
            battery_urgent INTEGER NOT NULL DEFAULT 10
        );",
    )
    .map_err(|e| format!("Failed to create device_link: {e}"))?;

    let exists: Option<i64> = conn
        .query_row("SELECT id FROM device_link WHERE id = 1", [], |r| r.get(0))
        .optional()
        .map_err(|e| e.to_string())?;
    if exists.is_none() {
        let role = if mobile { Role::Standby } else { Role::Till };
        let name = default_device_name(mobile);
        conn.execute(
            "INSERT INTO device_link (id, device_id, role, epoch, device_name) VALUES (1, ?1, ?2, 0, ?3)",
            rusqlite::params![random_hex(16), role.as_str(), name],
        )
        .map_err(|e| format!("Failed to seed device_link: {e}"))?;
    }
    Ok(())
}

fn default_device_name(mobile: bool) -> String {
    if mobile {
        "Phone".to_string()
    } else {
        std::env::var("COMPUTERNAME")
            .ok()
            .filter(|n| !n.trim().is_empty())
            .map(|n| format!("Laptop ({n})"))
            .unwrap_or_else(|| "Laptop".to_string())
    }
}

/// This device's row of `device_link`.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkRecord {
    pub device_id: String,
    pub role: Role,
    pub epoch: i64,
    pub device_name: String,
    pub peer_id: Option<String>,
    pub peer_name: Option<String>,
    /// Never sent to the front end. It is the key to the till's data.
    #[serde(skip)]
    pub peer_secret: Option<String>,
    pub background_link: bool,
    pub battery_warn: i64,
    pub battery_urgent: i64,
}

impl LinkRecord {
    pub fn paired(&self) -> bool {
        self.peer_id.is_some() && self.peer_secret.is_some()
    }
}

fn read_record(conn: &Connection) -> Result<LinkRecord, String> {
    conn.query_row(
        "SELECT device_id, role, epoch, device_name, peer_id, peer_name, peer_secret,
                background_link, battery_warn, battery_urgent
         FROM device_link WHERE id = 1",
        [],
        |r| {
            Ok(LinkRecord {
                device_id: r.get(0)?,
                role: Role::parse(&r.get::<_, String>(1)?),
                epoch: r.get(2)?,
                device_name: r.get(3)?,
                peer_id: r.get(4)?,
                peer_name: r.get(5)?,
                peer_secret: r.get(6)?,
                background_link: r.get::<_, i64>(7)? != 0,
                battery_warn: r.get(8)?,
                battery_urgent: r.get(9)?,
            })
        },
    )
    .map_err(|e| format!("Failed to read device_link: {e}"))
}

/* ------------------------------------------------------------------ state */

pub struct LinkState {
    /// The real database, always: `device_link` is this device's identity and
    /// lives with it even when a demo build is replicating its demo file.
    device_db: PathBuf,
    /// The database the link replicates. The front end names it once at
    /// startup (`link_set_data_db`), because a demo build trades on
    /// `hotdads-demo.db` and the drill is run on the demo data first.
    data_db: Mutex<PathBuf>,
    mobile: bool,
    live: Mutex<Live>,
    /// Bumped to end the current connection (unpair, Sync now, a role change).
    generation: AtomicU64,
    /// Wakes a standby to reconnect at once rather than on its next poll.
    wake: Notify,
}

#[derive(Default)]
struct Live {
    connected: bool,
    /// Where the peer's beacon last came from, and when.
    peer_addr: Option<SocketAddr>,
    peer_seen_at: Option<i64>,
    /// Tills heard recently, for a phone that is not paired yet: it needs to
    /// know where to send the code. Keyed by device id.
    tills: HashMap<String, (SocketAddr, String, i64)>,
    /// Every address a beacon came from recently. The beacon is also sent to
    /// each of them directly, because a broadcast does not always cross from
    /// one device to the other (a phone hosting a hotspot may have no route
    /// for one), while an answer to a known address does.
    heard_from: HashMap<IpAddr, i64>,
    /// Till: when the latest snapshot went out, and its hash. Standby: when
    /// the latest one was applied, and its hash.
    last_snapshot_at: Option<i64>,
    snapshot_hash: Option<String>,
    /// Till: when the standby last confirmed it holds the latest snapshot.
    /// Standby: when the till last confirmed this copy is current. Both come
    /// from heartbeats carrying the hash, so an idle till still shows fresh.
    last_ack_at: Option<i64>,
    acked_hash: Option<String>,
    last_error: Option<String>,
    pairing: Option<Pairing>,
    /// Set by `link_unpair` so a live session tells the other side too.
    send_unpair: bool,
}

struct Pairing {
    code: String,
    expires_at: i64,
    failures: u32,
}

/// What the front end sees, on `link://status` and from `link_get_status`.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkStatus {
    pub role: Role,
    pub paired: bool,
    pub connected: bool,
    pub peer_name: Option<String>,
    pub last_snapshot_at: Option<i64>,
    pub last_ack_at: Option<i64>,
    /// Till only: connected, but the standby has not confirmed the latest.
    pub behind: bool,
    /// When this device last heard its peer's beacon (the self-test's "seen").
    pub peer_seen_at: Option<i64>,
    /// When any Hot Dads device was last heard, paired or not.
    pub any_seen_at: Option<i64>,
    /// Phone, unpaired: the name of a laptop it can hear, if any.
    pub till_in_range: Option<String>,
    pub pairing_code: Option<String>,
    pub pairing_expires_at: Option<i64>,
    pub error: Option<String>,
    pub epoch: i64,
}

impl LinkState {
    pub fn new(device_db: PathBuf, mobile: bool) -> Self {
        LinkState {
            data_db: Mutex::new(device_db.clone()),
            device_db,
            mobile,
            live: Mutex::new(Live::default()),
            generation: AtomicU64::new(0),
            wake: Notify::new(),
        }
    }

    fn open_device(&self) -> Result<Connection, String> {
        let conn = Connection::open(&self.device_db).map_err(|e| format!("Failed to open database: {e}"))?;
        let _ = conn.busy_timeout(Duration::from_secs(5));
        ensure_device_link(&conn, self.mobile)?;
        Ok(conn)
    }

    pub fn record(&self) -> Result<LinkRecord, String> {
        read_record(&self.open_device()?)
    }

    fn data_db(&self) -> PathBuf {
        self.data_db.lock().unwrap().clone()
    }

    fn bump(&self) {
        self.generation.fetch_add(1, Ordering::SeqCst);
        self.wake.notify_waiters();
    }

    fn set_error(&self, msg: impl Into<String>) {
        let msg = msg.into();
        eprintln!("[link] {msg}");
        self.live.lock().unwrap().last_error = Some(msg);
    }

    pub fn status(&self) -> LinkStatus {
        let rec = self.record().ok();
        let now = now_ms();
        let live = self.live.lock().unwrap();
        let role = rec.as_ref().map(|r| r.role).unwrap_or(if self.mobile { Role::Standby } else { Role::Till });
        let behind = role == Role::Till
            && live.connected
            && live.snapshot_hash.is_some()
            && live.snapshot_hash != live.acked_hash
            && live.last_snapshot_at.map_or(false, |t| now - t > BEHIND_GRACE_MS);
        let pairing = live.pairing.as_ref().filter(|p| p.expires_at > now);
        let till_in_range = live
            .tills
            .values()
            .filter(|(_, _, at)| now - at < 6_000)
            .max_by_key(|(_, _, at)| *at)
            .map(|(_, name, _)| name.clone());
        let any_seen_at = live.heard_from.values().copied().max();
        LinkStatus {
            role,
            paired: rec.as_ref().map_or(false, |r| r.paired()),
            connected: live.connected,
            peer_name: rec.as_ref().and_then(|r| r.peer_name.clone()),
            last_snapshot_at: live.last_snapshot_at,
            last_ack_at: live.last_ack_at,
            behind,
            peer_seen_at: live.peer_seen_at,
            any_seen_at,
            till_in_range,
            pairing_code: pairing.map(|p| p.code.clone()),
            pairing_expires_at: pairing.map(|p| p.expires_at),
            error: live.last_error.clone(),
            epoch: rec.as_ref().map_or(0, |r| r.epoch),
        }
    }
}

/* ------------------------------------------------------------- utilities */

fn now_ms() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

fn random_hex(bytes: usize) -> String {
    let mut buf = vec![0u8; bytes];
    rand::thread_rng().fill_bytes(&mut buf);
    hex(&buf)
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn hmac_hex(key: &[u8], msg: &[u8]) -> String {
    let mut mac = HmacSha256::new_from_slice(key).expect("HMAC takes a key of any length");
    mac.update(msg);
    hex(&mac.finalize().into_bytes())
}

/// Constant-time comparison, so a wrong guess learns nothing from timing.
fn same(a: &str, b: &str) -> bool {
    a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

/// The shared secret pairing produces: HMAC-SHA256 keyed by the code, over the
/// salt and both device ids. Both sides compute it; it never crosses the wire.
pub fn derive_secret(code: &str, salt: &str, till_id: &str, standby_id: &str) -> String {
    hmac_hex(code.as_bytes(), format!("{salt}|{till_id}|{standby_id}").as_bytes())
}

/// Whether this database has domain data at all. `loadAllData` treats a
/// missing `db_version` as an empty database, and so does this.
pub fn has_data(db: &Path) -> bool {
    Connection::open(db)
        .ok()
        .and_then(|c| {
            c.query_row("SELECT 1 FROM app_state WHERE key = 'db_version'", [], |r| r.get::<_, i64>(0))
                .optional()
                .ok()
                .flatten()
        })
        .is_some()
}

/* ------------------------------------------------------------------ wire */

async fn write_frame(w: &mut OwnedWriteHalf, value: &Value) -> Result<(), String> {
    let body = serde_json::to_vec(value).map_err(|e| e.to_string())?;
    w.write_all(&(body.len() as u32).to_be_bytes()).await.map_err(|e| e.to_string())?;
    w.write_all(&body).await.map_err(|e| e.to_string())?;
    w.flush().await.map_err(|e| e.to_string())
}

async fn read_frame(r: &mut OwnedReadHalf) -> Result<Value, String> {
    let mut len = [0u8; 4];
    r.read_exact(&mut len).await.map_err(|e| e.to_string())?;
    let len = u32::from_be_bytes(len) as usize;
    if len > MAX_FRAME {
        return Err(format!("frame of {len} bytes refused"));
    }
    let mut body = vec![0u8; len];
    r.read_exact(&mut body).await.map_err(|e| e.to_string())?;
    serde_json::from_slice(&body).map_err(|e| e.to_string())
}

/// One frame, or an error if none arrives in time. Only for the handshake;
/// once a session is running, frames come through `spawn_reader`.
async fn read_frame_within(r: &mut OwnedReadHalf, limit: Duration) -> Result<Value, String> {
    tokio::time::timeout(limit, read_frame(r))
        .await
        .map_err(|_| "timed out waiting for the other device".to_string())?
}

/// Reads frames on their own task and hands them over a channel, so a session
/// can wait on frames and timers together without losing half a frame when a
/// timer fires first.
fn spawn_reader(mut r: OwnedReadHalf) -> mpsc::Receiver<Value> {
    let (tx, rx) = mpsc::channel(8);
    // Plain tokio inside a session: sessions only ever run on a runtime
    // already (Tauri's, or a test's), and this keeps them free of Tauri.
    tokio::spawn(async move {
        while let Ok(frame) = read_frame(&mut r).await {
            if tx.send(frame).await.is_err() {
                break;
            }
        }
    });
    rx
}

fn kind(frame: &Value) -> &str {
    frame.get("t").and_then(Value::as_str).unwrap_or("")
}

fn field<'a>(frame: &'a Value, key: &str) -> &'a str {
    frame.get(key).and_then(Value::as_str).unwrap_or("")
}

/* -------------------------------------------------------------- snapshots */

#[derive(Serialize, Deserialize)]
struct SnapshotTable {
    name: String,
    columns: Vec<String>,
    rows: Vec<Vec<Value>>,
}

/// Every replicated table, in `SYNC_TABLES` order, and the hash of it all.
///
/// Read through the same `read_table_data` cloud upload uses. The hash is over
/// the serialized tables, so two snapshots of an unchanged till hash the same,
/// and a standby's heartbeat can say exactly which state it holds.
fn read_snapshot(db: &Path) -> Result<(Vec<SnapshotTable>, String), String> {
    let conn = Connection::open(db).map_err(|e| format!("Failed to open database: {e}"))?;
    let _ = conn.busy_timeout(Duration::from_secs(5));
    let mut tables = Vec::new();
    for t in SYNC_TABLES {
        let columns = get_table_columns(&conn, t.name)?;
        if columns.is_empty() {
            continue;
        }
        let rows = read_table_data(&conn, t.name)?;
        tables.push(SnapshotTable { name: t.name.to_string(), columns, rows });
    }
    let body = serde_json::to_vec(&tables).map_err(|e| e.to_string())?;
    let hash = hex(&Sha256::digest(&body));
    Ok((tables, hash))
}

/// Writes a snapshot into the standby's database in one transaction.
///
/// Through the same `write_rows` cloud download uses: current-state tables
/// cleared and refilled, append-only tables insert-or-ignore, in
/// `SYNC_TABLES` order. Two differences, both because a snapshot is the whole
/// live state rather than a cloud copy of unknown age: an empty table is
/// cleared (`EmptyTable::Clear`), and everything is one transaction, so a
/// standby whose power fails mid-apply keeps the previous snapshot whole
/// rather than half of each.
///
/// Columns the standby does not have are dropped rather than failing the
/// apply, so a till one build ahead still mirrors; a table missing from the
/// snapshot entirely is left alone, never cleared.
fn apply_snapshot(db: &Path, tables: &[SnapshotTable]) -> Result<u64, String> {
    let mut conn = Connection::open(db).map_err(|e| format!("Failed to open database: {e}"))?;
    let _ = conn.busy_timeout(Duration::from_secs(5));
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let mut prepared = Vec::new();
    for t in SYNC_TABLES {
        let Some(table) = tables.iter().find(|s| s.name == t.name) else { continue };
        let local = get_table_columns(&tx, t.name)?;
        if local.is_empty() {
            continue;
        }
        let keep: Vec<String> = table.columns.iter().filter(|c| local.contains(c)).cloned().collect();
        let rows: Vec<Value> = table
            .rows
            .iter()
            .map(|row| {
                let mut obj = serde_json::Map::new();
                for (c, v) in table.columns.iter().zip(row.iter()) {
                    obj.insert(c.clone(), v.clone());
                }
                Value::Object(obj)
            })
            .collect();
        prepared.push((t.name.to_string(), rows, keep));
    }
    let (count, _) = write_rows(&tx, &prepared, EmptyTable::Clear)?;
    tx.commit().map_err(|e| format!("Failed to commit snapshot: {e}"))?;
    Ok(count)
}

fn data_version(conn: &Connection) -> i64 {
    conn.query_row("PRAGMA data_version", [], |r| r.get(0)).unwrap_or(0)
}

/* ------------------------------------------------------------ the runtime */

/// Starts the link's background tasks. Called once from `setup`.
///
/// Three loops, all beside the till and none in its way: beacons out, beacons
/// in, and either the till's listener or the standby's connector. Each checks
/// the role as it goes, so 8B's role changes need no restart.
pub fn start(app: AppHandle) {
    let a = app.clone();
    tauri::async_runtime::spawn(async move { beacon_loop(a).await });
    let a = app.clone();
    tauri::async_runtime::spawn(async move { listen_beacons(a).await });
    let a = app.clone();
    tauri::async_runtime::spawn(async move { till_listener(a).await });
    let a = app.clone();
    tauri::async_runtime::spawn(async move { standby_connector(a).await });
    tauri::async_runtime::spawn(async move { status_ticker(app).await });
}

fn state(app: &AppHandle) -> tauri::State<'_, Arc<LinkState>> {
    app.state::<Arc<LinkState>>()
}

fn emit_status(app: &AppHandle) {
    let status = state(app).status();
    let _ = app.emit("link://status", status);
}

/// Where a session's news goes: to the front end in the app, and nowhere in
/// the loopback tests, which run two sessions with no window at all.
///
/// A closure rather than an `AppHandle`, so a test that runs a session never
/// links the window code — on Windows that pulls in a system DLL entry point
/// a test binary has no manifest for, and the test exe will not even start.
type Emit = Arc<dyn Fn(&'static str, Value) + Send + Sync>;

#[derive(Clone)]
struct Events(Option<Emit>);

impl Events {
    fn for_app(app: &AppHandle) -> Self {
        let app = app.clone();
        Events(Some(Arc::new(move |name, payload| {
            let _ = app.emit(name, payload);
        })))
    }
    fn status(&self, st: &LinkState) {
        if let Some(emit) = &self.0 {
            emit("link://status", serde_json::to_value(st.status()).unwrap_or(Value::Null));
        }
    }
    fn applied(&self, payload: Value) {
        if let Some(emit) = &self.0 {
            emit("link://snapshot-applied", payload);
        }
    }
}

async fn status_ticker(app: AppHandle) {
    loop {
        emit_status(&app);
        tokio::time::sleep(Duration::from_secs(1)).await;
    }
}

/// Every device beacons, every 2 s. Only a till's beacon invites a connection
/// (see `decide`); a standby's lets the laptop's self-test say the phone is on
/// the network, and gives the laptop an address to answer directly.
async fn beacon_loop(app: AppHandle) {
    let socket = match UdpSocket::bind(("0.0.0.0", 0)).await {
        Ok(s) => s,
        Err(e) => {
            state(&app).set_error(format!("Could not open the beacon socket: {e}"));
            return;
        }
    };
    let _ = socket.set_broadcast(true);
    loop {
        if let Ok(rec) = state(&app).record() {
            let beacon = json!({
                "app": "hotdads",
                "device_id": rec.device_id,
                "device_name": rec.device_name,
                "role": rec.role,
                "epoch": rec.epoch,
                "port": LINK_PORT,
            });
            let bytes = beacon.to_string().into_bytes();
            let _ = socket.send_to(&bytes, ("255.255.255.255", BEACON_PORT)).await;
            let now = now_ms();
            let direct: Vec<IpAddr> = {
                let st = state(&app);
                let mut live = st.live.lock().unwrap();
                live.heard_from.retain(|_, at| now - *at < 10_000);
                live.heard_from.keys().copied().collect()
            };
            for ip in direct {
                let _ = socket.send_to(&bytes, SocketAddr::new(ip, BEACON_PORT)).await;
            }
        }
        tokio::time::sleep(BEACON_EVERY).await;
    }
}

async fn listen_beacons(app: AppHandle) {
    let socket = match UdpSocket::bind(("0.0.0.0", BEACON_PORT)).await {
        Ok(s) => s,
        Err(e) => {
            state(&app).set_error(format!(
                "Could not listen for the other device on port {BEACON_PORT}: {e}. Is Hot Dads already open?"
            ));
            return;
        }
    };
    let mut buf = vec![0u8; 2048];
    loop {
        let Ok((n, from)) = socket.recv_from(&mut buf).await else { continue };
        let Ok(b) = serde_json::from_slice::<Value>(&buf[..n]) else { continue };
        if field(&b, "app") != "hotdads" {
            continue;
        }
        let st = state(&app);
        let Ok(rec) = st.record() else { continue };
        let device_id = field(&b, "device_id").to_string();
        if device_id == rec.device_id {
            continue; // our own broadcast, looped back
        }
        let role = Role::parse(field(&b, "role"));
        let epoch = b.get("epoch").and_then(Value::as_i64).unwrap_or(0);
        let port = b.get("port").and_then(Value::as_u64).unwrap_or(LINK_PORT as u64) as u16;
        let addr = SocketAddr::new(from.ip(), port);
        let now = now_ms();
        let is_peer = rec.peer_id.as_deref() == Some(device_id.as_str()) && rec.paired();

        let action = decide(
            LocalView { role: rec.role, epoch: rec.epoch, has_data: true },
            Some(Heard { role, epoch, is_peer }),
        );

        let mut live = st.live.lock().unwrap();
        live.heard_from.insert(from.ip(), now);
        if role == Role::Till {
            live.tills.insert(device_id.clone(), (addr, field(&b, "device_name").to_string(), now));
        }
        if is_peer {
            live.peer_seen_at = Some(now);
            if action == Action::ConnectAsStandby {
                let first = live.peer_addr != Some(addr);
                live.peer_addr = Some(addr);
                if first {
                    drop(live);
                    st.wake.notify_waiters();
                }
            }
        }
    }
}

/* ------------------------------------------------------------- the till */

async fn till_listener(app: AppHandle) {
    let listener = match TcpListener::bind(("0.0.0.0", LINK_PORT)).await {
        Ok(l) => l,
        Err(e) => {
            state(&app).set_error(format!("Could not open the link port {LINK_PORT}: {e}"));
            return;
        }
    };
    loop {
        let Ok((stream, from)) = listener.accept().await else { continue };
        let _ = stream.set_nodelay(true);
        let st = state(&app).inner().clone();
        let ev = Events::for_app(&app);
        tauri::async_runtime::spawn(async move {
            if let Err(e) = till_session(st.clone(), ev.clone(), stream, from).await {
                st.set_error(e);
            }
            ev.status(&st);
        });
    }
}

/// One connection to the till: a pairing attempt, or a standby's session.
async fn till_session(st: Arc<LinkState>, ev: Events, stream: TcpStream, from: SocketAddr) -> Result<(), String> {
    let (mut r, mut w) = stream.into_split();
    let first = read_frame_within(&mut r, Duration::from_secs(5)).await?;
    let rec = st.record()?;
    if rec.role != Role::Till {
        let _ = write_frame(&mut w, &json!({"t": "refused", "code": "not_till", "reason": "This device is not the till."})).await;
        return Ok(());
    }

    if kind(&first) == "pair_hello" {
        return till_pair(&st, &rec, &first, &mut r, &mut w).await;
    }
    if kind(&first) != "hello" {
        return Err(format!("Refused a connection from {from}: it did not say hello."));
    }

    // Only the paired phone, and only once it proves it holds the secret.
    let their_id = field(&first, "device_id").to_string();
    let secret = match (&rec.peer_id, &rec.peer_secret) {
        (Some(id), Some(secret)) if *id == their_id => secret.clone(),
        _ => {
            let _ = write_frame(&mut w, &json!({"t": "refused", "code": "not_paired", "reason": "This laptop is not paired with that phone."})).await;
            return Err(format!("Refused {from}: not the paired phone."));
        }
    };
    let nonce = random_hex(16);
    write_frame(&mut w, &json!({"t": "challenge", "nonce": nonce})).await?;
    let resp = read_frame_within(&mut r, Duration::from_secs(5)).await?;
    let expected = hmac_hex(secret.as_bytes(), format!("standby|{nonce}").as_bytes());
    if kind(&resp) != "response" || !same(field(&resp, "mac"), &expected) {
        let _ = write_frame(&mut w, &json!({"t": "refused", "code": "bad_proof", "reason": "The phone failed the check."})).await;
        return Err(format!("Refused {from}: wrong answer to the challenge."));
    }
    let their_nonce = field(&resp, "nonce").to_string();
    let mac = hmac_hex(secret.as_bytes(), format!("till|{their_nonce}").as_bytes());
    write_frame(
        &mut w,
        &json!({"t": "welcome", "mac": mac, "device_name": rec.device_name, "epoch": rec.epoch}),
    )
    .await?;

    // A new session from the peer replaces any old one.
    st.bump();
    let my_gen = st.generation.load(Ordering::SeqCst);
    {
        let mut live = st.live.lock().unwrap();
        live.connected = true;
        live.acked_hash = None;
        live.last_error = None;
    }
    ev.status(&st);
    let result = till_stream(&ev, &st, my_gen, r, &mut w).await;
    if st.generation.load(Ordering::SeqCst) == my_gen {
        st.live.lock().unwrap().connected = false;
    }
    result
}

/// The till's side of a running session: a full snapshot at once, another
/// after every change, heartbeats both ways.
async fn till_stream(
    ev: &Events,
    st: &Arc<LinkState>,
    my_gen: u64,
    r: OwnedReadHalf,
    w: &mut OwnedWriteHalf,
) -> Result<(), String> {
    let db = st.data_db();
    // A connection of its own that only ever reads. `PRAGMA data_version`
    // moves when *another* connection commits — which is exactly the front
    // end saving an order.
    let watch = Connection::open(&db).map_err(|e| e.to_string())?;
    let mut last_dv = data_version(&watch);
    let mut rx = spawn_reader(r);

    send_snapshot(st, w).await?;

    let mut heard_at = Instant::now();
    let mut pending: Option<Instant> = None;
    let mut hb = tokio::time::interval(HEARTBEAT_EVERY);
    let mut poll = tokio::time::interval(Duration::from_millis(250));
    loop {
        tokio::select! {
            frame = rx.recv() => {
                let Some(frame) = frame else { return Ok(()) };
                heard_at = Instant::now();
                match kind(&frame) {
                    "ack" | "hb" => {
                        let hash = field(&frame, "hash").to_string();
                        let mut live = st.live.lock().unwrap();
                        if !hash.is_empty() && live.snapshot_hash.as_deref() == Some(hash.as_str()) {
                            live.acked_hash = Some(hash);
                            live.last_ack_at = Some(now_ms());
                        }
                    }
                    "unpair" => {
                        unpair_locally(st)?;
                        return Ok(());
                    }
                    _ => {}
                }
            }
            _ = hb.tick() => {
                if heard_at.elapsed() > PEER_LOST_AFTER {
                    return Err("The phone stopped answering.".into());
                }
                if st.generation.load(Ordering::SeqCst) != my_gen { return Ok(()); }
                if take_unpair(st) {
                    let _ = write_frame(w, &json!({"t": "unpair"})).await;
                    return Ok(());
                }
                let hash = st.live.lock().unwrap().snapshot_hash.clone();
                write_frame(w, &json!({"t": "hb", "hash": hash})).await?;
            }
            _ = poll.tick() => {
                let dv = data_version(&watch);
                if dv != last_dv {
                    last_dv = dv;
                    pending.get_or_insert_with(Instant::now);
                }
                if pending.map_or(false, |t| t.elapsed() >= SNAPSHOT_SETTLE) {
                    pending = None;
                    send_snapshot(st, w).await?;
                    ev.status(st);
                }
            }
        }
    }
}

async fn send_snapshot(st: &Arc<LinkState>, w: &mut OwnedWriteHalf) -> Result<(), String> {
    let db = st.data_db();
    let rec = st.record()?;
    let (tables, hash) = tokio::task::spawn_blocking(move || read_snapshot(&db))
        .await
        .map_err(|e| e.to_string())??;
    let frame = json!({"t": "snapshot", "epoch": rec.epoch, "hash": hash, "tables": tables});
    write_frame(w, &frame).await?;
    let mut live = st.live.lock().unwrap();
    live.snapshot_hash = Some(hash);
    live.last_snapshot_at = Some(now_ms());
    Ok(())
}

/// The till's half of pairing. Open only while the laptop shows a code.
async fn till_pair(
    st: &Arc<LinkState>,
    rec: &LinkRecord,
    hello: &Value,
    r: &mut OwnedReadHalf,
    w: &mut OwnedWriteHalf,
) -> Result<(), String> {
    let code = {
        let live = st.live.lock().unwrap();
        live.pairing.as_ref().filter(|p| p.expires_at > now_ms()).map(|p| p.code.clone())
    };
    let Some(code) = code else {
        let _ = write_frame(w, &json!({"t": "pair_fail", "reason": "Pairing is not open on the laptop. Press Pair on the laptop first, then enter the code it shows."})).await;
        return Ok(());
    };
    let standby_id = field(hello, "device_id").to_string();
    let standby_name = field(hello, "device_name").to_string();
    let salt = random_hex(16);
    write_frame(w, &json!({"t": "pair_salt", "device_id": rec.device_id, "device_name": rec.device_name, "salt": salt})).await?;
    let proof = read_frame_within(r, Duration::from_secs(10)).await?;
    let secret = derive_secret(&code, &salt, &rec.device_id, &standby_id);
    let expected = hmac_hex(secret.as_bytes(), b"pair|standby");
    if kind(&proof) != "pair_proof" || !same(field(&proof, "proof"), &expected) {
        {
            let mut live = st.live.lock().unwrap();
            if let Some(p) = live.pairing.as_mut() {
                p.failures += 1;
                if p.failures >= PAIRING_MAX_FAILURES {
                    live.pairing = None;
                }
            }
        }
        let _ = write_frame(w, &json!({"t": "pair_fail", "reason": "That code is not right. Check the code on the laptop and try again."})).await;
        return Err("A phone tried to pair with the wrong code.".into());
    }
    st.open_device()?
        .execute(
            "UPDATE device_link SET peer_id = ?1, peer_name = ?2, peer_secret = ?3 WHERE id = 1",
            rusqlite::params![standby_id, standby_name, secret],
        )
        .map_err(|e| e.to_string())?;
    st.live.lock().unwrap().pairing = None;
    let mine = hmac_hex(secret.as_bytes(), b"pair|till");
    write_frame(w, &json!({"t": "pair_ok", "proof": mine})).await?;
    Ok(())
}

/* ---------------------------------------------------------- the standby */

/// Keeps a standby connected to its till whenever it can hear it.
///
/// Wakes on a beacon from a new address, on Sync now, or every half second.
/// Reconnecting always brings a full snapshot (the till sends one straight
/// after the handshake), so reopening the app, recovering from sleep and
/// rejoining the WiFi all catch up with no button.
async fn standby_connector(app: AppHandle) {
    let st = state(&app).inner().clone();
    let ev = Events::for_app(&app);
    loop {
        tokio::select! {
            _ = st.wake.notified() => {}
            _ = tokio::time::sleep(Duration::from_millis(500)) => {}
        }
        let Ok(rec) = st.record() else { continue };
        if rec.role != Role::Standby || !rec.paired() {
            continue;
        }
        let target = {
            let live = st.live.lock().unwrap();
            match (live.peer_addr, live.peer_seen_at) {
                (Some(addr), Some(at)) if now_ms() - at < 6_000 => Some(addr),
                _ => None,
            }
        };
        let Some(addr) = target else { continue };
        let my_gen = st.generation.load(Ordering::SeqCst);
        match standby_session(&ev, &st, &rec, addr, my_gen).await {
            Ok(()) => {}
            Err(e) => st.set_error(e),
        }
        st.live.lock().unwrap().connected = false;
        emit_status(&app);
    }
}

async fn standby_session(
    ev: &Events,
    st: &Arc<LinkState>,
    rec: &LinkRecord,
    addr: SocketAddr,
    my_gen: u64,
) -> Result<(), String> {
    let secret = rec.peer_secret.clone().ok_or("not paired")?;
    let stream = tokio::time::timeout(Duration::from_secs(3), TcpStream::connect(addr))
        .await
        .map_err(|_| format!("The laptop at {addr} did not answer. If this keeps happening, check the Windows firewall (see the setup checklist)."))?
        .map_err(|e| format!("Could not reach the laptop at {addr}: {e}. If this keeps happening, check the Windows firewall (see the setup checklist)."))?;
    let _ = stream.set_nodelay(true);
    let (mut r, mut w) = stream.into_split();

    write_frame(&mut w, &json!({"t": "hello", "device_id": rec.device_id, "device_name": rec.device_name, "epoch": rec.epoch})).await?;
    let challenge = read_frame_within(&mut r, Duration::from_secs(5)).await?;
    if kind(&challenge) == "refused" {
        if field(&challenge, "code") == "not_paired" {
            // The laptop has forgotten us (it was unpaired while we were
            // away). Unpairing on either side clears both.
            unpair_locally(st)?;
        }
        return Err(format!("The laptop refused: {}", field(&challenge, "reason")));
    }
    if kind(&challenge) != "challenge" {
        return Err("The laptop did not send a challenge.".into());
    }
    let mine = random_hex(16);
    let mac = hmac_hex(secret.as_bytes(), format!("standby|{}", field(&challenge, "nonce")).as_bytes());
    write_frame(&mut w, &json!({"t": "response", "mac": mac, "nonce": mine})).await?;
    let welcome = read_frame_within(&mut r, Duration::from_secs(5)).await?;
    let expected = hmac_hex(secret.as_bytes(), format!("till|{mine}").as_bytes());
    if kind(&welcome) != "welcome" || !same(field(&welcome, "mac"), &expected) {
        return Err("The device on the network failed the till's check, so nothing was taken from it.".into());
    }

    {
        let mut live = st.live.lock().unwrap();
        live.connected = true;
        live.last_error = None;
    }
    ev.status(st);

    let mut rx = spawn_reader(r);
    let mut heard_at = Instant::now();
    let mut hb = tokio::time::interval(HEARTBEAT_EVERY);
    loop {
        tokio::select! {
            frame = rx.recv() => {
                let Some(frame) = frame else { return Err("The laptop closed the link.".into()) };
                heard_at = Instant::now();
                match kind(&frame) {
                    "snapshot" => {
                        let hash = field(&frame, "hash").to_string();
                        if receive_snapshot(ev, st, frame).await? {
                            write_frame(&mut w, &json!({"t": "ack", "hash": hash})).await?;
                        }
                    }
                    "hb" => {
                        let hash = field(&frame, "hash").to_string();
                        let mut live = st.live.lock().unwrap();
                        if !hash.is_empty() && live.snapshot_hash.as_deref() == Some(hash.as_str()) {
                            live.last_ack_at = Some(now_ms());
                        }
                    }
                    "unpair" => {
                        unpair_locally(st)?;
                        return Ok(());
                    }
                    _ => {}
                }
            }
            _ = hb.tick() => {
                if heard_at.elapsed() > PEER_LOST_AFTER {
                    return Err("The laptop stopped answering.".into());
                }
                if st.generation.load(Ordering::SeqCst) != my_gen { return Ok(()); }
                if take_unpair(st) {
                    let _ = write_frame(&mut w, &json!({"t": "unpair"})).await;
                    return Ok(());
                }
                let hash = st.live.lock().unwrap().snapshot_hash.clone();
                write_frame(&mut w, &json!({"t": "hb", "hash": hash})).await?;
            }
            _ = st.wake.notified() => {
                if st.generation.load(Ordering::SeqCst) != my_gen { return Ok(()); }
            }
        }
    }
}

/// Applies a snapshot, unless its epoch is behind ours. True when applied.
async fn receive_snapshot(ev: &Events, st: &Arc<LinkState>, frame: Value) -> Result<bool, String> {
    let epoch = frame.get("epoch").and_then(Value::as_i64).unwrap_or(0);
    let rec = st.record()?;
    if epoch < rec.epoch {
        // A till from before a take over. Its data is older than ours, and
        // applying it would roll the shop back.
        st.set_error(format!("Refused a snapshot from an older till (epoch {epoch}, ours is {}).", rec.epoch));
        return Ok(false);
    }
    let hash = field(&frame, "hash").to_string();
    let tables: Vec<SnapshotTable> = serde_json::from_value(frame.get("tables").cloned().unwrap_or(Value::Null))
        .map_err(|e| format!("The snapshot could not be read: {e}"))?;
    let db = st.data_db();
    let rows = tokio::task::spawn_blocking(move || apply_snapshot(&db, &tables))
        .await
        .map_err(|e| e.to_string())??;
    if epoch > rec.epoch {
        st.open_device()?
            .execute("UPDATE device_link SET epoch = ?1 WHERE id = 1", [epoch])
            .map_err(|e| e.to_string())?;
    }
    {
        let now = now_ms();
        let mut live = st.live.lock().unwrap();
        live.snapshot_hash = Some(hash.clone());
        live.last_snapshot_at = Some(now);
        live.last_ack_at = Some(now);
    }
    ev.applied(json!({"hash": hash, "rows": rows}));
    ev.status(st);
    Ok(true)
}

fn unpair_locally(st: &Arc<LinkState>) -> Result<(), String> {
    st.open_device()?
        .execute("UPDATE device_link SET peer_id = NULL, peer_name = NULL, peer_secret = NULL WHERE id = 1", [])
        .map_err(|e| e.to_string())?;
    let mut live = st.live.lock().unwrap();
    live.peer_addr = None;
    live.peer_seen_at = None;
    live.acked_hash = None;
    live.last_ack_at = None;
    Ok(())
}

fn take_unpair(st: &Arc<LinkState>) -> bool {
    std::mem::take(&mut st.live.lock().unwrap().send_unpair)
}

/// The phone's half of pairing: send the code's proof to the laptop it can
/// hear, and store the secret if the laptop agrees.
async fn standby_pair(st: &Arc<LinkState>, code: &str) -> Result<String, String> {
    let rec = st.record()?;
    let target = {
        let live = st.live.lock().unwrap();
        live.tills
            .values()
            .filter(|(_, _, at)| now_ms() - at < 6_000)
            .max_by_key(|(_, _, at)| *at)
            .map(|(addr, _, _)| *addr)
    };
    let addr = target.ok_or(
        "No laptop found on this network yet. Check both are on the same WiFi (the phone's hotspot is best), and that Hot Dads is open on the laptop.",
    )?;
    let stream = tokio::time::timeout(Duration::from_secs(3), TcpStream::connect(addr))
        .await
        .map_err(|_| "The laptop can be seen but did not answer. This is probably the Windows firewall: see the setup checklist.".to_string())?
        .map_err(|e| format!("The laptop can be seen but did not answer ({e}). This is probably the Windows firewall: see the setup checklist."))?;
    let (mut r, mut w) = stream.into_split();
    write_frame(&mut w, &json!({"t": "pair_hello", "device_id": rec.device_id, "device_name": rec.device_name})).await?;
    let salt = read_frame_within(&mut r, Duration::from_secs(5)).await?;
    if kind(&salt) == "pair_fail" || kind(&salt) == "refused" {
        return Err(field(&salt, "reason").to_string());
    }
    if kind(&salt) != "pair_salt" {
        return Err("The laptop answered with something unexpected.".into());
    }
    let till_id = field(&salt, "device_id").to_string();
    let till_name = field(&salt, "device_name").to_string();
    let secret = derive_secret(code, field(&salt, "salt"), &till_id, &rec.device_id);
    let proof = hmac_hex(secret.as_bytes(), b"pair|standby");
    write_frame(&mut w, &json!({"t": "pair_proof", "proof": proof})).await?;
    let answer = read_frame_within(&mut r, Duration::from_secs(5)).await?;
    if kind(&answer) != "pair_ok" {
        return Err(field(&answer, "reason").to_string());
    }
    if !same(field(&answer, "proof"), &hmac_hex(secret.as_bytes(), b"pair|till")) {
        return Err("The laptop's answer did not check out, so the phone did not pair.".into());
    }
    st.open_device()?
        .execute(
            "UPDATE device_link SET peer_id = ?1, peer_name = ?2, peer_secret = ?3 WHERE id = 1",
            rusqlite::params![till_id, till_name, secret],
        )
        .map_err(|e| e.to_string())?;
    {
        let mut live = st.live.lock().unwrap();
        live.peer_addr = Some(addr);
        live.peer_seen_at = Some(now_ms());
        live.last_error = None;
    }
    st.wake.notify_waiters();
    Ok(till_name)
}

/* -------------------------------------------------------------- commands */

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkStateView {
    #[serde(flatten)]
    pub record: LinkRecord,
    pub paired: bool,
    pub is_mobile: bool,
    /// Whether the replicated database has any domain data. A standby with
    /// none opens on the pairing screen and can never become a till.
    pub has_data: bool,
}

#[tauri::command]
pub fn link_get_state(state: tauri::State<'_, Arc<LinkState>>) -> Result<LinkStateView, String> {
    let record = state.record()?;
    Ok(LinkStateView {
        paired: record.paired(),
        is_mobile: state.mobile,
        has_data: has_data(&state.data_db()),
        record,
    })
}

/// Sets this device's role. Internal: nothing in 8A's interface calls it, and
/// in 8B only the link's own take over and hand back do. It refuses to make a
/// device with no data the till (03-INVARIANTS.md).
#[tauri::command]
pub fn link_set_role(state: tauri::State<'_, Arc<LinkState>>, role: Role, epoch: i64) -> Result<(), String> {
    if role == Role::Till && !has_data(&state.data_db()) {
        return Err("A device with no data can never become the till.".into());
    }
    state
        .open_device()?
        .execute("UPDATE device_link SET role = ?1, epoch = ?2 WHERE id = 1", rusqlite::params![role.as_str(), epoch])
        .map_err(|e| e.to_string())?;
    state.bump();
    Ok(())
}

#[tauri::command]
pub fn link_get_status(state: tauri::State<'_, Arc<LinkState>>) -> LinkStatus {
    state.status()
}

/// Names the database the link replicates: the real one, or a demo build's.
/// Only those two names are accepted; nothing else on disk can be named.
#[tauri::command]
pub fn link_set_data_db(state: tauri::State<'_, Arc<LinkState>>, file: String) -> Result<(), String> {
    if file != "hotdads.db" && file != "hotdads-demo.db" {
        return Err(format!("Not a Hot Dads database: {file}"));
    }
    let dir = state.device_db.parent().ok_or("no data folder")?.to_path_buf();
    *state.data_db.lock().unwrap() = dir.join(file);
    state.bump();
    Ok(())
}

/// Laptop: opens pairing for two minutes and returns the code to show.
#[tauri::command]
pub fn link_pair_start(state: tauri::State<'_, Arc<LinkState>>) -> Result<LinkStatus, String> {
    let n = rand::thread_rng().next_u32() % 1_000_000;
    state.live.lock().unwrap().pairing = Some(Pairing {
        code: format!("{n:06}"),
        expires_at: now_ms() + PAIRING_WINDOW_MS,
        failures: 0,
    });
    Ok(state.status())
}

#[tauri::command]
pub fn link_pair_cancel(state: tauri::State<'_, Arc<LinkState>>) {
    state.live.lock().unwrap().pairing = None;
}

/// Phone: enters the code the laptop shows. Returns the laptop's name.
#[tauri::command]
pub async fn link_pair_enter(state: tauri::State<'_, Arc<LinkState>>, code: String) -> Result<String, String> {
    let code: String = code.chars().filter(|c| c.is_ascii_digit()).collect();
    if code.len() != 6 {
        return Err("The code is six digits.".into());
    }
    let st = state.inner().clone();
    standby_pair(&st, &code).await
}

/// Forgets the pairing here, and tells the other device if it is connected.
#[tauri::command]
pub fn link_unpair(state: tauri::State<'_, Arc<LinkState>>) -> Result<(), String> {
    let connected = state.live.lock().unwrap().connected;
    if connected {
        state.live.lock().unwrap().send_unpair = true;
    }
    unpair_locally(state.inner())?;
    if !connected {
        state.bump();
    }
    Ok(())
}

/// Drops the current connection and reconnects at once, which always brings a
/// full snapshot. Sync now, and every time the phone's app comes back to the
/// front.
#[tauri::command]
pub fn link_reconnect(state: tauri::State<'_, Arc<LinkState>>) {
    state.live.lock().unwrap().last_error = None;
    state.bump();
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkSettings {
    pub background_link: Option<bool>,
    pub battery_warn: Option<i64>,
    pub battery_urgent: Option<i64>,
    pub device_name: Option<String>,
}

#[tauri::command]
pub fn link_set_settings(state: tauri::State<'_, Arc<LinkState>>, settings: LinkSettings) -> Result<LinkRecord, String> {
    let conn = state.open_device()?;
    if let Some(on) = settings.background_link {
        conn.execute("UPDATE device_link SET background_link = ?1 WHERE id = 1", [on as i64]).map_err(|e| e.to_string())?;
    }
    if let Some(v) = settings.battery_warn {
        conn.execute("UPDATE device_link SET battery_warn = ?1 WHERE id = 1", [v.clamp(1, 99)]).map_err(|e| e.to_string())?;
    }
    if let Some(v) = settings.battery_urgent {
        conn.execute("UPDATE device_link SET battery_urgent = ?1 WHERE id = 1", [v.clamp(1, 99)]).map_err(|e| e.to_string())?;
    }
    if let Some(name) = settings.device_name.filter(|n| !n.trim().is_empty()) {
        conn.execute("UPDATE device_link SET device_name = ?1 WHERE id = 1", [name.trim()]).map_err(|e| e.to_string())?;
    }
    read_record(&conn)
}

/* ------------------------------------------------------------------ tests */

#[cfg(test)]
mod tests {
    use super::*;

    fn standby(epoch: i64) -> LocalView {
        LocalView { role: Role::Standby, epoch, has_data: true }
    }
    fn till(epoch: i64) -> LocalView {
        LocalView { role: Role::Till, epoch, has_data: true }
    }
    fn heard(role: Role, epoch: i64, is_peer: bool) -> Option<Heard> {
        Some(Heard { role, epoch, is_peer })
    }

    /// The regression check for the phase's main invariant. If `device_link`
    /// ever replicated, a snapshot would hand the phone the laptop's role and
    /// pairing, and both devices would believe they were the till.
    #[test]
    fn device_link_never_replicates() {
        assert!(SYNC_TABLES.iter().all(|t| t.name != "device_link"));
    }

    #[test]
    fn a_standby_connects_to_its_paired_till() {
        assert_eq!(decide(standby(0), heard(Role::Till, 0, true)), Action::ConnectAsStandby);
        // A till that has moved on (a later epoch) is still ours to follow.
        assert_eq!(decide(standby(1), heard(Role::Till, 3, true)), Action::ConnectAsStandby);
    }

    /// The wrong answers: connecting to a stranger, to another standby, or to a
    /// till from before a take over.
    #[test]
    fn a_standby_ignores_everything_else() {
        assert_eq!(decide(standby(0), heard(Role::Till, 0, false)), Action::Wait, "not our peer");
        assert_eq!(decide(standby(0), heard(Role::Standby, 0, true)), Action::Wait, "a standby is not a till");
        assert_eq!(decide(standby(2), heard(Role::Till, 1, true)), Action::Wait, "an older till");
        assert_eq!(decide(standby(0), None), Action::Wait, "nothing heard");
    }

    #[test]
    fn a_till_stays_the_till_in_8a() {
        assert_eq!(decide(till(0), None), Action::StayTill);
        assert_eq!(decide(till(0), heard(Role::Standby, 0, true)), Action::StayTill);
    }

    #[test]
    fn pairing_derives_the_same_secret_on_both_sides_and_only_from_the_code() {
        let a = derive_secret("123456", "salt", "laptop", "phone");
        let b = derive_secret("123456", "salt", "laptop", "phone");
        assert_eq!(a, b);
        assert_ne!(a, derive_secret("123457", "salt", "laptop", "phone"), "a wrong code");
        assert_ne!(a, derive_secret("123456", "salt", "phone", "laptop"), "ids swapped");
        assert_ne!(a, derive_secret("123456", "other", "laptop", "phone"), "another salt");
        assert_eq!(a.len(), 64);
    }

    #[test]
    fn comparison_is_exact() {
        assert!(same("abc", "abc"));
        assert!(!same("abc", "abd"));
        assert!(!same("abc", "ab"));
    }

    fn db_with(rows: &[(&str, &str)]) -> (tempdir::Dir, PathBuf) {
        let dir = tempdir::Dir::new();
        let path = dir.path.join("t.db");
        let conn = Connection::open(&path).unwrap();
        conn.execute_batch(
            "CREATE TABLE app_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);
             CREATE TABLE parked_sessions (id TEXT PRIMARY KEY, label TEXT NOT NULL, notes TEXT DEFAULT '', last_modified INTEGER NOT NULL);
             CREATE TABLE stock_movements (id TEXT PRIMARY KEY, stock_item_id TEXT NOT NULL, delta REAL NOT NULL DEFAULT 0, resulting REAL NOT NULL DEFAULT 0, reason TEXT NOT NULL DEFAULT 'added', note TEXT, timestamp INTEGER NOT NULL);",
        )
        .unwrap();
        for (k, v) in rows {
            conn.execute("INSERT INTO app_state (key, value) VALUES (?1, ?2)", [k, v]).unwrap();
        }
        (dir, path)
    }

    /// Worked by hand: the till has one parked cart and one movement; the
    /// standby has an old cart, a movement the till lacks, and an old setting.
    /// After applying: the till's cart only (Replace), both movements (Append,
    /// never cleared), the till's settings only. The wrong answers would be
    /// two carts (not cleared), one movement (an append-only log cleared), or
    /// the standby's old setting surviving.
    #[test]
    fn applying_a_snapshot_replaces_state_and_unions_the_log() {
        let (_d, till_db) = db_with(&[("db_version", "6"), ("grill", "8")]);
        let till = Connection::open(&till_db).unwrap();
        till.execute_batch(
            "INSERT INTO parked_sessions VALUES ('p-till', 'Table 2', '', 1);
             INSERT INTO stock_movements VALUES ('m1', 's1', -1, 9, 'sale', NULL, 1);",
        )
        .unwrap();
        let (tables, hash) = read_snapshot(&till_db).unwrap();

        let (_d2, standby_db) = db_with(&[("old", "x")]);
        let sb = Connection::open(&standby_db).unwrap();
        sb.execute_batch(
            "INSERT INTO parked_sessions VALUES ('p-old', 'Gone', '', 0);
             INSERT INTO stock_movements VALUES ('m0', 's1', 10, 10, 'added', NULL, 0);",
        )
        .unwrap();
        assert!(!has_data(&standby_db));

        apply_snapshot(&standby_db, &tables).unwrap();

        let parked: Vec<String> = sb.prepare("SELECT id FROM parked_sessions").unwrap()
            .query_map([], |r| r.get(0)).unwrap().map(Result::unwrap).collect();
        assert_eq!(parked, vec!["p-till".to_string()]);
        let moves: i64 = sb.query_row("SELECT COUNT(*) FROM stock_movements", [], |r| r.get(0)).unwrap();
        assert_eq!(moves, 2);
        let old: i64 = sb.query_row("SELECT COUNT(*) FROM app_state WHERE key = 'old'", [], |r| r.get(0)).unwrap();
        assert_eq!(old, 0);
        assert!(has_data(&standby_db));

        // Unchanged state hashes the same; the standby's copy now matches.
        let (_, again) = read_snapshot(&till_db).unwrap();
        assert_eq!(hash, again);
    }

    /// The last parked cart taken on the till must vanish from the standby.
    /// Cloud download would skip an empty table; a snapshot must not.
    #[test]
    fn an_empty_table_in_a_snapshot_clears_the_standby() {
        let (_d, till_db) = db_with(&[("db_version", "6")]);
        let (tables, _) = read_snapshot(&till_db).unwrap();
        let (_d2, standby_db) = db_with(&[]);
        Connection::open(&standby_db).unwrap()
            .execute("INSERT INTO parked_sessions VALUES ('p', 'x', '', 0)", []).unwrap();
        apply_snapshot(&standby_db, &tables).unwrap();
        let n: i64 = Connection::open(&standby_db).unwrap()
            .query_row("SELECT COUNT(*) FROM parked_sessions", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 0);
    }

    #[test]
    fn a_fresh_phone_is_a_standby_and_a_fresh_laptop_the_till() {
        let conn = Connection::open_in_memory().unwrap();
        ensure_device_link(&conn, true).unwrap();
        let r = read_record(&conn).unwrap();
        assert_eq!(r.role, Role::Standby);
        assert!(!r.paired());
        assert_eq!((r.battery_warn, r.battery_urgent), (20, 10));

        let conn = Connection::open_in_memory().unwrap();
        ensure_device_link(&conn, false).unwrap();
        assert_eq!(read_record(&conn).unwrap().role, Role::Till);
        // Running it again changes nothing, and keeps the device id.
        let id = read_record(&conn).unwrap().device_id;
        ensure_device_link(&conn, true).unwrap();
        assert_eq!(read_record(&conn).unwrap().device_id, id);
        assert_eq!(read_record(&conn).unwrap().role, Role::Till);
    }

    /* ---- the whole link over loopback: pair, handshake, snapshot, ack ---- */

    fn rt() -> tokio::runtime::Runtime {
        tokio::runtime::Builder::new_multi_thread().worker_threads(2).enable_all().build().unwrap()
    }

    /// A device for the loopback test: a real schema (lib.rs's own
    /// migrations), its `device_link` row, and a `LinkState` over it.
    fn device(dir: &tempdir::Dir, name: &str, mobile: bool) -> Arc<LinkState> {
        let db = dir.path.join(format!("{name}.db"));
        crate::run_migrations(&db);
        ensure_device_link(&Connection::open(&db).unwrap(), mobile).unwrap();
        Arc::new(LinkState::new(db, mobile))
    }

    fn order_count(st: &LinkState, id: &str) -> i64 {
        Connection::open(st.data_db()).unwrap()
            .query_row("SELECT COUNT(*) FROM orders WHERE id = ?1", [id], |r| r.get(0)).unwrap()
    }

    fn add_order(st: &LinkState, id: &str, number: &str) {
        Connection::open(st.data_db()).unwrap().execute(
            "INSERT INTO orders (id, order_number, customer_name, status, total, timestamp) VALUES (?1, ?2, 'Sam', 'preparing', 950, 1)",
            [id, number],
        ).unwrap();
    }

    async fn eventually(what: &str, mut ok: impl FnMut() -> bool) {
        let start = Instant::now();
        while !ok() {
            assert!(start.elapsed() < Duration::from_secs(8), "timed out waiting for: {what}");
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
    }

    /// Worked by hand, end to end on 127.0.0.1, with no window:
    /// - a wrong code is refused and pairs nothing; the right one pairs both
    ///   sides with the same secret
    /// - a stranger that never paired is refused at hello
    /// - on connect the standby receives the till's order without asking,
    ///   holds data where it held none, and the till sees the ack
    /// - an order saved on the till afterwards reaches the standby within 2 s
    #[test]
    fn the_link_end_to_end_over_loopback() {
        let dir = tempdir::Dir::new();
        let till = device(&dir, "till", false);
        let phone = device(&dir, "phone", true);
        let stranger = device(&dir, "stranger", true);
        add_order(&till, "o-1", "01");
        Connection::open(till.data_db()).unwrap()
            .execute("INSERT INTO app_state (key, value) VALUES ('db_version', '6')", []).unwrap();
        assert!(!has_data(&phone.data_db()), "a fresh phone holds nothing");

        rt().block_on(async {
            let listener = TcpListener::bind(("127.0.0.1", 0)).await.unwrap();
            let addr = listener.local_addr().unwrap();
            let t = till.clone();
            tokio::spawn(async move {
                loop {
                    let Ok((stream, from)) = listener.accept().await else { break };
                    let t = t.clone();
                    tokio::spawn(async move {
                        let _ = till_session(t, Events(None), stream, from).await;
                    });
                }
            });

            // Pairing: closed, then a wrong code, then the right one.
            phone.live.lock().unwrap().tills.insert("till".into(), (addr, "Laptop".into(), now_ms()));
            let closed = standby_pair(&phone, "123456").await.unwrap_err();
            assert!(closed.contains("not open"), "{closed}");
            till.live.lock().unwrap().pairing =
                Some(Pairing { code: "123456".into(), expires_at: now_ms() + 60_000, failures: 0 });
            let wrong = standby_pair(&phone, "654321").await.unwrap_err();
            assert!(wrong.contains("not right"), "{wrong}");
            assert!(!phone.record().unwrap().paired() && !till.record().unwrap().paired());
            standby_pair(&phone, "123456").await.unwrap();
            let (t, p) = (till.record().unwrap(), phone.record().unwrap());
            assert!(t.paired() && p.paired());
            assert_eq!(t.peer_secret, p.peer_secret);
            assert_eq!(t.peer_id.as_deref(), Some(p.device_id.as_str()));
            assert_eq!(p.peer_id.as_deref(), Some(t.device_id.as_str()));
            assert!(till.live.lock().unwrap().pairing.is_none(), "the window closes once used");

            // A stranger on the same network is refused at hello.
            stranger.open_device().unwrap().execute(
                "UPDATE device_link SET peer_id = ?1, peer_secret = 'guess' WHERE id = 1", [&t.device_id],
            ).unwrap();
            let srec = stranger.record().unwrap();
            let refused = standby_session(&Events(None), &stranger, &srec, addr, 0).await.unwrap_err();
            assert!(refused.contains("refused"), "{refused}");
            assert!(!has_data(&stranger.data_db()), "a stranger receives nothing");

            // The paired phone connects and is sent everything at once.
            let ph = phone.clone();
            let prec = phone.record().unwrap();
            tokio::spawn(async move {
                let g = ph.generation.load(Ordering::SeqCst);
                let _ = standby_session(&Events(None), &ph, &prec, addr, g).await;
            });
            eventually("the first snapshot", || order_count(&phone, "o-1") == 1).await;
            assert!(has_data(&phone.data_db()));
            eventually("the till to see the ack", || {
                let l = till.live.lock().unwrap();
                l.acked_hash.is_some() && l.acked_hash == l.snapshot_hash
            }).await;
            assert!(till.live.lock().unwrap().connected);

            // A later order reaches the phone within 2 s, with nobody asking.
            let saved = Instant::now();
            add_order(&till, "o-2", "02");
            eventually("the second order", || order_count(&phone, "o-2") == 1).await;
            assert!(saved.elapsed() < Duration::from_secs(2), "took {:?}", saved.elapsed());
        });
    }

    /// The till's snapshot is refused when its epoch is behind the standby's:
    /// that till is from before a take over, and applying it would roll the
    /// shop back. The wrong answer is the old order appearing on the phone.
    #[test]
    fn a_snapshot_from_an_older_epoch_is_refused() {
        let dir = tempdir::Dir::new();
        let till = device(&dir, "till", false);
        let phone = device(&dir, "phone", true);
        add_order(&till, "o-old", "07");
        phone.open_device().unwrap().execute("UPDATE device_link SET epoch = 2 WHERE id = 1", []).unwrap();
        let (tables, hash) = read_snapshot(&till.data_db()).unwrap();
        let frame = json!({"t": "snapshot", "epoch": 1, "hash": hash, "tables": tables});
        let applied = rt().block_on(receive_snapshot(&Events(None), &phone, frame)).unwrap();
        assert!(!applied);
        assert_eq!(order_count(&phone, "o-old"), 0);
        // The same snapshot at the standby's own epoch is applied.
        let (tables, hash) = read_snapshot(&till.data_db()).unwrap();
        let frame = json!({"t": "snapshot", "epoch": 2, "hash": hash, "tables": tables});
        assert!(rt().block_on(receive_snapshot(&Events(None), &phone, frame)).unwrap());
        assert_eq!(order_count(&phone, "o-old"), 1);
    }

    // ---- 8B's cases, in shape only. Un-ignore and finish them in 8B. ----

    #[test]
    #[ignore = "8B: offer take over"]
    fn b_standby_with_data_offers_take_over_when_the_till_falls_silent() {}

    #[test]
    #[ignore = "8B: never offer take over without data"]
    fn b_standby_without_data_never_offers_take_over() {}

    #[test]
    #[ignore = "8B: become standby"]
    fn b_starting_up_and_hearing_the_peer_as_a_later_till_becomes_standby() {}

    #[test]
    #[ignore = "8B: warn, offer trade anyway"]
    fn b_starting_up_paired_and_hearing_nothing_warns() {}

    #[test]
    #[ignore = "8B: stay till, today's behaviour"]
    fn b_starting_up_never_paired_stays_till() {}

    #[test]
    #[ignore = "8B: stop and resolve"]
    fn b_two_tills_heard_stop_and_resolve() {}

    #[test]
    #[ignore = "8B: refuse"]
    fn b_snapshot_with_a_lower_epoch_is_refused() {}

    /// A throwaway folder for a test database, removed when dropped. Twelve
    /// lines here rather than a dev-dependency.
    mod tempdir {
        pub struct Dir {
            pub path: std::path::PathBuf,
        }
        impl Dir {
            pub fn new() -> Self {
                let path = std::env::temp_dir().join(format!("hotdads-link-test-{}", crate::link::random_hex(8)));
                std::fs::create_dir_all(&path).unwrap();
                Dir { path }
            }
        }
        impl Drop for Dir {
            fn drop(&mut self) {
                let _ = std::fs::remove_dir_all(&self.path);
            }
        }
    }
}
