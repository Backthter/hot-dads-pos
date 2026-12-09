/**
 * Writes the demo database.
 *
 *   pnpm demo:build            build it, and install it beside the real one
 *   pnpm demo:build -- --here  build it in demo/ only, install nothing
 *
 * Two things here are deliberate and worth reading before changing them.
 *
 * **The schema is read out of `src-tauri/src/lib.rs`, not copied.** The real
 * database gets its tables from `run_migrations` at startup; a demo file is
 * created by this script and never sees that function, so a second copy of the
 * DDL here would be correct exactly until the next `add_column_if_missing` and
 * then silently wrong. Parsing the Rust is less pretty and cannot drift. If the
 * parse stops finding what it expects, this script fails rather than writing a
 * database with a hole in it.
 *
 * **The rows are written by the app's own save path.** `saveAllData` needs only
 * `execute` and `select`, so a small `better-sqlite3` adapter is enough to run
 * it outside the app. The alternative was reimplementing twenty INSERT
 * statements, which is the same drift one layer down — and this way the seed is
 * proof that the save path works, not just that the script does.
 *
 * It will not write a file called `hotdads.db`. That is a real shop's takings.
 */
import { createRequire } from 'node:module';
import { existsSync, copyFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDemoSnapshot, describeDemo } from './data';
import {
  breakEvenCrossing, costSummary, itemPerformance, moneyLedger, resolveCosts,
  salesMix, totalsFor,
} from '../src/app/analytics/metrics';
import { eventGroups, ordersForSession } from '../src/app/lib/sessions';
import type { DataSnapshot } from '../src/app/state/core';
import { setDbDriver, type DbLike } from '../src/db/database';
import { loadAllData, saveAllData } from '../src/db/persistence';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');

/** The one filename this script must never produce. */
const REAL_DB = 'hotdads.db';
const DEMO_DB = 'hotdads-demo.db';

/* ------------------------------------------------- the schema, from Rust */

/**
 * Every `CREATE TABLE` and every additive column migration, in order.
 *
 * `run_migrations` is one `execute_batch` of `CREATE TABLE IF NOT EXISTS`
 * statements followed by a list of `add_column_if_missing` calls. Both are
 * simple enough to read literally, and reading them is what keeps this file
 * from being a copy that rots.
 */
function schemaFromRust(): { ddl: string; columns: [string, string, string][] } {
  const rust = readFileSync(join(ROOT, 'src-tauri', 'src', 'lib.rs'), 'utf8');

  const batch = rust.match(/conn\.execute_batch\(\s*"((?:[^"\\]|\\.)*)"\s*\)/);
  if (!batch) throw new Error('Could not find the CREATE TABLE batch in lib.rs');
  const ddl = batch[1].replace(/\\"/g, '"').replace(/\\n/g, '\n');
  if (!/CREATE TABLE IF NOT EXISTS orders/.test(ddl)) {
    throw new Error('The batch found in lib.rs does not look like the schema');
  }

  const columns: [string, string, string][] = [];
  const call = /add_column_if_missing\(\s*&conn,\s*"([^"]+)",\s*"([^"]+)",\s*"([^"]+)",?\s*\)/g;
  for (const m of rust.matchAll(call)) {
    columns.push([m[1], m[2], m[3]]);
  }
  if (columns.length < 20) {
    throw new Error(`Only found ${columns.length} column migrations in lib.rs; expected many more`);
  }

  return { ddl, columns };
}

/* ------------------------------------------- better-sqlite3 as a `DbLike` */

/**
 * The thirty lines that let the app's persistence layer run under Node.
 *
 * `undefined` is mapped to `null` because the driver refuses it outright, and
 * because at this layer they mean the same thing — *no value on file*. The
 * distinction invariant 2 protects is between `null` and `0`, and that one is
 * preserved exactly.
 */
function adapter(file: string): DbLike {
  const db = new Database(file);
  db.pragma('journal_mode = WAL');

  const clean = (params: unknown[] = []) => params.map(p => {
    if (p === undefined) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    return p;
  });

  return {
    async execute(sql: string, params: unknown[] = []) {
      return db.prepare(sql).run(clean(params));
    },
    async select<T>(sql: string, params: unknown[] = []) {
      return db.prepare(sql).all(clean(params)) as T;
    },
  };
}

/* --------------------------------------------- where the app would find it */

/**
 * The directory Tauri hands the SQL plugin, which is where the app looks.
 *
 * Windows is the platform this stall actually runs on; the other two are here
 * so the script does not simply fail on a developer's laptop.
 */
function appDataDir(): string | null {
  const id = 'com.hotdads.pos';
  if (process.platform === 'win32') {
    return process.env.APPDATA ? join(process.env.APPDATA, id) : null;
  }
  if (process.platform === 'darwin') {
    return process.env.HOME ? join(process.env.HOME, 'Library', 'Application Support', id) : null;
  }
  return process.env.HOME ? join(process.env.HOME, '.local', 'share', id) : null;
}

/* -------------------------------------------------------------------- run */

async function main() {
  const installing = !process.argv.includes('--here');
  const target = join(HERE, DEMO_DB);

  if (target.endsWith(REAL_DB)) throw new Error('Refusing to write the real database');
  for (const suffix of ['', '-wal', '-shm']) {
    rmSync(target + suffix, { force: true });
  }

  const { ddl, columns } = schemaFromRust();
  const raw = new Database(target);
  raw.pragma('journal_mode = WAL');
  raw.exec(ddl);
  for (const [table, column, definition] of columns) {
    const present = raw.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    if (present.some(c => c.name === column)) continue;
    raw.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
  const tables = (raw.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
  ).all() as { name: string }[]).map(t => t.name);
  raw.close();
  console.log(`Schema from lib.rs: ${tables.length} tables, ${columns.length} column migrations.`);

  const data = buildDemoSnapshot();
  console.log(`Generated: ${describeDemo(data)}`);

  setDbDriver(adapter(target));

  /*
   * A parked cart carrying an add-on, written once and then taken away again.
   * The demo has no parked carts — an open order would greet whoever opens it —
   * but `parked_session_cart_items.add_on_to` has to be exercised by something,
   * or a column missing from that INSERT would not show up until a real till
   * parked a cheesy Classic. The final save below drops it: `saveAllData`
   * removes parked sessions that are no longer in state.
   */
  const probe = {
    id: 'demo-probe', label: 'P', notes: '', lastModified: Date.now(),
    cart: [
      { menuItemId: 'm-classic', name: 'Classic Burger', price: 500, quantity: 1 },
      { menuItemId: 'm-xcheese', name: 'Extra cheese', price: 80, quantity: 1, addOnTo: 'm-classic' },
    ],
  };
  // Phase 3's column (ADR-039) the same way: the first order goes out once as
  // a part-loaded grill ticket and comes back as written; the final save below
  // writes it as it really is (INSERT OR REPLACE), since orders are never
  // deleted and a probe order of its own would stay in the demo for good.
  const grillProbe = { ...data.orders[0], status: 'grill' as const, grillLoaded: 2 };
  await saveAllData({
    ...data,
    orders: [grillProbe, ...data.orders.slice(1)],
    parkedSessions: [...data.parkedSessions, probe],
  });

  // Read it back through the app's own loader. A seed that writes without
  // checking is a seed that produces a database the app cannot open, and finds
  // out about it in the one place nobody is watching — startup.
  const back = await loadAllData();
  if (!back) throw new Error('Wrote the database but loadAllData refused it');

  // Phase 1F's four columns, field by field — a row count would not notice a
  // column that came back empty (ADR-031, ADR-032).
  const menuBack = new Map(back.menuItems.map(m => [m.id, m]));
  const addOnLines = (orders: { items: { addOnTo?: string }[] }[]) =>
    orders.reduce((n, o) => n + o.items.filter(i => i.addOnTo).length, 0);
  const lost = [
    ['menu_items.add_on {}', JSON.stringify(menuBack.get('m-xcheese')?.addOn), '{}'],
    ['menu_items.add_on for', JSON.stringify(menuBack.get('m-xpatty')?.addOn), JSON.stringify({ for: ['m-classic', 'm-deluxe'] })],
    ['menu_items.patties', menuBack.get('m-deluxe')?.patties, 2],
    // Not a burger reads as absent, never as 0.
    ['menu_items.patties absent', menuBack.get('m-water')?.patties, undefined],
    ['order_items.add_on_to', addOnLines(back.orders), addOnLines(data.orders)],
    ['parked_session_cart_items.add_on_to',
      back.parkedSessions.find(s => s.id === probe.id)?.cart.find(i => i.addOnTo)?.addOnTo, 'm-classic'],
    // Phase 2's column (ADR-038): a portion comes back whole, and an item
    // without one comes back without one — not as a portion of nothing.
    ['stock_items.portion', JSON.stringify(back.stockItems.find(s => s.id === 's-mince')?.portion),
      JSON.stringify({ label: 'patty', size: 130 })],
    ['stock_items.portion absent', back.stockItems.find(s => s.id === 's-bun')?.portion, undefined],
    ['orders.grill_loaded', back.orders.find(o => o.id === grillProbe.id)?.grillLoaded, 2],
    // NULL is "all of it" — absent, never 0 patties on.
    ['orders.grill_loaded absent', back.orders.find(o => o.id === data.orders[1].id)?.grillLoaded, undefined],
  ].filter(([, got, want]) => got !== want);
  if (lost.length > 0) {
    throw new Error(`Round trip changed: ${lost.map(l => `${l[0]} ${String(l[1])} ≠ ${String(l[2])}`).join(', ')}`);
  }
  await saveAllData(data);
  setDbDriver(null);

  const mismatch = [
    ['orders', back.orders.length, data.orders.length],
    ['menu items', back.menuItems.length, data.menuItems.length],
    ['stock items', back.stockItems.length, data.stockItems.length],
    ['movements', back.stockMovements?.length ?? 0, data.stockMovements.length],
    ['sessions', back.tradingSessions?.length ?? 0, data.tradingSessions.length],
    ['events', back.tradingEvents?.length ?? 0, data.tradingEvents.length],
    ['costs', back.costEntries?.length ?? 0, data.costEntries.length],
  ].filter(([, got, want]) => got !== want);
  if (mismatch.length > 0) {
    throw new Error(`Round trip lost rows: ${mismatch.map(m => `${m[0]} ${m[1]}/${m[2]}`).join(', ')}`);
  }
  console.log('Round trip through loadAllData: every row came back, add-ons, patties, portions and part-loads included.');

  report(data);

  console.log(`\nWrote ${target}`);

  if (!installing) return;
  const dir = appDataDir();
  if (!dir) {
    console.log('Could not work out the app data directory; skipping install.');
    return;
  }
  mkdirSync(dir, { recursive: true });
  const installed = join(dir, DEMO_DB);
  if (installed.endsWith(REAL_DB)) throw new Error('Refusing to overwrite the real database');
  for (const suffix of ['', '-wal', '-shm']) {
    rmSync(installed + suffix, { force: true });
    if (existsSync(target + suffix)) copyFileSync(target + suffix, installed + suffix);
  }
  console.log(`Installed  ${installed}`);
  console.log(`Left alone ${join(dir, REAL_DB)}`);
}

/**
 * What the dataset actually demonstrates, measured rather than claimed in prose.
 *
 * A demo is only worth having while it still contains the awkward cases, and
 * those are exactly what a later edit smooths away without noticing: raise the
 * delivery sizes a little and the oversells vanish, drop the staff cost and
 * every session breaks even on its second ticket. Measuring them every build
 * makes a change that flattens the dataset visible when it happens, rather than
 * the next time somebody wonders why a column is empty.
 */
function report(data: DataSnapshot) {
  const all = { start: 0, end: Number.MAX_SAFE_INTEGER, label: 'All' };
  const totals = totalsFor(data.orders);
  const mix = salesMix(
    itemPerformance(data.orders, data.menuItems, all), data.menuItems, data.categories);
  const resolved = resolveCosts(costSummary(data.costEntries), totals, 'range', mix);
  const units = mix.reduce((sum, m) => sum + m.units, 0);

  const operating = resolved.fixed
    + resolved.perOrderCost * totals.orders
    + resolved.perUnitCost * units
    + resolved.revenueRate * totals.netRevenue;
  const profit = totals.netRevenue - totals.cogs - operating;

  const ledger = moneyLedger({
    orders: data.orders, costs: data.costEntries, movements: data.stockMovements,
    stockItems: data.stockItems, sessions: data.tradingSessions, mix, range: all,
  });

  const market = eventGroups(data.tradingEvents, data.tradingSessions)
    .find(g => g.sessions.length > 1);
  const busiest = [...data.tradingSessions].sort((a, b) =>
    ordersForSession(data.orders, b.id).length - ordersForSession(data.orders, a.id).length)[0];
  const busiestOrders = ordersForSession(data.orders, busiest.id);
  const crossing = breakEvenCrossing(
    busiestOrders, data.menuItems,
    costSummary(data.costEntries.filter(c => c.sessionId === busiest.id)),
    totalsFor(busiestOrders), 'session', mix);

  const rs = (n: number) => `Rs ${Math.round(n).toLocaleString('en-IN')}`;
  const line = (label: string, value: string) => console.log(`  ${label.padEnd(30)}${value}`);

  console.log('\nWhat this dataset shows');
  line('Takings', rs(totals.netRevenue));
  line('Net profit', `${rs(profit)}  (${((profit / totals.netRevenue) * 100).toFixed(1)}%)`);
  // The lesson the costs explainer teaches, as two figures that disagree.
  line('Cash in less cash out', `${rs(ledger.moneyIn - ledger.moneyOut)}  <- profit is measured on`);
  line('', '   consumption, cash on outlay');
  line('Cost coverage', `${(totals.costCoverage * 100).toFixed(0)}% of lines carry a cost`);
  line('Unpriced deliveries', `${ledger.unpriced}  (an em dash, never Rs 0)`);
  line('Multi-day market', market ? `${market.name}, ${market.sessions.length} sessions` : 'NONE');
  line('Break-even crossing', crossing.order
    ? `${busiest.name}: ticket ${crossing.order.sessionTicket} of ${busiestOrders.length}`
    : `blocked: ${crossing.blocked}`);
  line('Oversells recorded', String(data.oversellEvents.length));
  line('Voided orders', String(totals.voided));
  const withAddOn = data.orders.filter(o => o.items.some(i => i.addOnTo)).length;
  line('Orders with an add-on', String(withAddOn));
  line('Reversed movements', String(data.stockMovements.filter(m => m.reversed).length));
  line('Below their threshold',
    `${data.stockItems.filter(s => s.quantity <= s.lowStockThreshold).length} stock items`);

  // The cases whose absence would leave a whole screen with nothing to say.
  // Worth failing the build over, because a demo that quietly stops
  // demonstrating anything is worse than no demo: it looks like evidence.
  const missing: string[] = [];
  if (!market) missing.push('a multi-day event');
  if (!crossing.order) missing.push('a break-even crossing');
  if (ledger.unpriced === 0) missing.push('an unpriced delivery');
  if (data.oversellEvents.length === 0) missing.push('an oversell');
  if (totals.voided === 0) missing.push('a voided order');
  if (withAddOn === 0) missing.push('an order with an add-on');
  if (totals.costCoverage >= 1) missing.push('an uncosted line');
  if (profit <= 0) missing.push('a shop that makes money');
  if (ledger.moneyIn - ledger.moneyOut >= profit) missing.push('cash and profit disagreeing');
  if (missing.length > 0) {
    throw new Error(`The dataset no longer demonstrates: ${missing.join(', ')}`);
  }
}

main().catch(err => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
