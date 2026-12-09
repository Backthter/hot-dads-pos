import { orderMoney, quantile } from './metrics';
import { sessionTradingMs } from '../lib/sessions';
import { requirementsFor } from '../lib/inventory';
import type { MenuItem, MenuItemStockAssignment, Order, StockItem, TradingSession } from '../types';

/**
 * Forecasting (Phase 1E).
 *
 * Two horizons, two mechanisms, deliberately kept apart (`PHASE-1.md` §1E):
 *
 *  - **pace** answers "how is today going" — a live session's takings so far
 *    read against how far through their day comparable sessions were at the
 *    same point. A projection, and labelled as one (convention 5).
 *  - **prep** answers "how much do I bring" — a quantile of per-session
 *    demand. A target, so it does not depend on when it is read.
 *
 * Everything here is pure and takes `now` where it needs it (ADR-009).
 */

/** The resolution of a pace curve: one point per quarter hour of trading. */
export const PACE_MARK_MS = 15 * 60_000;
/** Fewer comparable sessions than this and nothing is projected (D2). */
export const MIN_COMPARABLE = 5;
/** Only the most recent this many are used — a stall changes over a season. */
export const MAX_COMPARABLE = 8;

/* ----------------------------------------------------------- comparables */

export type ComparableBasis =
  | { kind: 'event'; eventId: string }
  | { kind: 'weekday'; day: number }
  | { kind: 'all' };

/**
 * The most recent `MAX_COMPARABLE` sessions of `pool` that match `basis`,
 * newest first. `pool` is whatever the caller has decided can be compared at
 * all — ended, and with sales — so this function only chooses among them.
 *
 * The weekday is the local one, because that is the day the stall stood there.
 */
export function sessionsLike(pool: TradingSession[], basis: ComparableBasis): TradingSession[] {
  const matching = pool.filter(s =>
    basis.kind === 'all' ? true
      : basis.kind === 'event' ? s.eventId === basis.eventId
        : new Date(s.startedAt).getDay() === basis.day);
  return [...matching].sort((a, b) => b.startedAt - a.startedAt).slice(0, MAX_COMPARABLE);
}

export interface Comparables {
  basis: ComparableBasis;
  sessions: TradingSession[];
  /** False when even the widest tier has fewer than `MIN_COMPARABLE`. */
  enough: boolean;
}

/**
 * Sessions comparable to `target`: the same event first; else the same
 * weekday; else all of them (D2). The first tier with at least
 * `MIN_COMPARABLE` wins — three earlier days of this market are a better guide
 * than eight Thursdays, but three is not enough to draw a band from, and a
 * band from one Saturday is not a band.
 *
 * When no tier has enough, the widest is returned with `enough: false`, so the
 * caller can say how many it does have.
 */
export function comparableSessions(
  pool: TradingSession[],
  target: Pick<TradingSession, 'eventId' | 'startedAt'>,
): Comparables {
  const tiers: ComparableBasis[] = [];
  if (target.eventId) tiers.push({ kind: 'event', eventId: target.eventId });
  tiers.push({ kind: 'weekday', day: new Date(target.startedAt).getDay() });
  tiers.push({ kind: 'all' });

  for (const basis of tiers) {
    const sessions = sessionsLike(pool, basis);
    if (sessions.length >= MIN_COMPARABLE) return { basis, sessions, enough: true };
  }
  return { basis: { kind: 'all' }, sessions: sessionsLike(pool, { kind: 'all' }), enough: false };
}

/* ----------------------------------------------------------- pace curves */

/**
 * Where each moment falls on the session's *trading* clock — milliseconds since
 * it started, with its pauses taken out.
 *
 * **The pauses are placed, not known.** A session stores only the total it
 * spent paused (`pausedMs`), not when, so an order's trading offset cannot be
 * read off directly. The paused time is folded into the longest gaps between
 * consecutive orders (and the start and end), largest first, because a pause is
 * by definition a stretch with no sales in it — and the overnight gap of a
 * two-day market is far longer than anything else in the day. Without this, an
 * order taken the morning after counts the night as trading, and the curve
 * says the session was a fraction done at a point it had in fact finished.
 * `docs/OPEN.md` records that an exact answer needs a pause log.
 *
 * Returned in the order of `times`. Offsets never go below 0 and never run
 * backwards.
 */
export function tradingOffsets(session: TradingSession, times: number[]): number[] {
  const start = session.startedAt;
  const end = Math.max(session.endedAt ?? start, ...times);
  const order = times.map((t, i) => ({ t: Math.min(end, Math.max(start, t)), i }))
    .sort((a, b) => a.t - b.t);

  // Boundaries: start, every time in order, end. Gap k lies just before
  // boundary k + 1, so the k-th sorted time is preceded by gaps 0..k.
  const bounds = [start, ...order.map(o => o.t), end];
  const gaps = bounds.slice(1).map((b, k) => b - bounds[k]);
  const cut = gaps.map(() => 0);
  let remaining = Math.max(0, session.pausedMs);
  const bySize = gaps.map((g, k) => ({ g, k })).sort((a, b) => b.g - a.g || a.k - b.k);
  for (const { g, k } of bySize) {
    if (remaining <= 0) break;
    cut[k] = Math.min(g, remaining);
    remaining -= cut[k];
  }

  const out = new Array<number>(times.length);
  let cutSoFar = 0;
  order.forEach((o, k) => {
    cutSoFar += cut[k];
    out[o.i] = Math.max(0, o.t - start - cutSoFar);
  });
  return out;
}

export interface PaceCurve {
  sessionId: string;
  /** Net revenue the session finished on. Always above zero. */
  finalRevenue: number;
  /** Trading time the session ran for, pauses excluded. */
  tradingMs: number;
  /**
   * Cumulative share of `finalRevenue` at each `PACE_MARK_MS` mark of trading
   * time, from 0 at the start to 1 at the last mark (D1).
   */
  shares: number[];
}

/**
 * One ended session's pace curve (D1): how much of its final takings it had at
 * each quarter hour of trading. `orders` are that session's own; voids are
 * skipped here, as in every aggregate.
 *
 * `null` for a session that is still running or that took nothing — neither
 * has a final figure to be a share of.
 */
export function paceCurve(session: TradingSession, orders: Order[]): PaceCurve | null {
  if (session.status !== 'ended' || session.endedAt === undefined) return null;
  const live = orders.filter(o => !o.voidedAt && o.sessionId === session.id);
  const revenue = live.map(o => orderMoney(o).netRevenue);
  const finalRevenue = revenue.reduce((s, r) => s + r, 0);
  if (finalRevenue <= 0) return null;

  const offsets = tradingOffsets(session, live.map(o => o.timestamp));
  const tradingMs = sessionTradingMs(session, session.endedAt);
  const marks = Math.max(1, Math.ceil(tradingMs / PACE_MARK_MS));
  const shares: number[] = [];
  for (let k = 0; k <= marks; k += 1) {
    const at = k * PACE_MARK_MS;
    let sum = 0;
    offsets.forEach((off, i) => { if (off <= at) sum += revenue[i]; });
    shares.push(k === marks ? 1 : sum / finalRevenue);
  }
  return { sessionId: session.id, finalRevenue, tradingMs, shares };
}

/** Every ended session's curve, for those that have one. */
export function paceCurves(sessions: TradingSession[], orders: Order[]): Map<string, PaceCurve> {
  const bySession = new Map<string, Order[]>();
  for (const o of orders) {
    if (!o.sessionId) continue;
    const list = bySession.get(o.sessionId);
    if (list) list.push(o); else bySession.set(o.sessionId, [o]);
  }
  const out = new Map<string, PaceCurve>();
  for (const s of sessions) {
    const curve = paceCurve(s, bySession.get(s.id) ?? []);
    if (curve) out.set(s.id, curve);
  }
  return out;
}

/**
 * A curve's share at `ms` of trading time, straight-line between its marks.
 * Past its last mark the session had finished, so the share is 1.
 */
export function shareAt(shares: number[], ms: number): number {
  if (shares.length === 0) return 1;
  const pos = Math.max(0, ms) / PACE_MARK_MS;
  const k = Math.floor(pos);
  if (k >= shares.length - 1) return shares[shares.length - 1];
  return shares[k] + (shares[k + 1] - shares[k]) * (pos - k);
}

/* ------------------------------------------------------------ projection */

export type Projection =
  | {
      kind: 'projected';
      basis: ComparableBasis;
      comparables: number;
      revenueSoFar: number;
      /** Trading time so far, pauses excluded — the point on every curve. */
      elapsedMs: number;
      /** The p50 curve's share at `elapsedMs`: "61% done at this point". */
      shareSoFar: number;
      /** Projected final takings: a band, never a point (D3). */
      p25: number;
      p50: number;
      p75: number;
      /**
       * The pointwise median of the comparable curves, mark by mark. What the
       * break-even time is read off.
       */
      medianShares: number[];
    }
  /** Fewer than `MIN_COMPARABLE` sessions to compare with; `have` says how many. */
  | { kind: 'tooFew'; have: number }
  /** Nothing has been sold yet, so there is nothing to scale up. */
  | { kind: 'noSales'; elapsedMs: number }
  /**
   * Too early: fewer than `MIN_COMPARABLE` of the comparable sessions had sold
   * anything by this point, so dividing by their share divides by zero.
   */
  | { kind: 'tooEarly'; elapsedMs: number };

/**
 * How today is going, against sessions like it (D1–D3).
 *
 * Projection = revenue so far ÷ each comparable curve's share at the current
 * point of trading time, reported as p25 / p50 / p75 across them. `now` is a
 * parameter (ADR-009); the elapsed time is `sessionTradingMs`, so time spent
 * paused does not move the session along its curve.
 *
 * Only for a session that has not ended. Its own orders are excluded from the
 * comparables by construction — it is not ended, and so has no curve.
 */
export function projectSession(input: {
  live: TradingSession;
  orders: Order[];
  sessions: TradingSession[];
  curves: Map<string, PaceCurve>;
  now: number;
}): Projection {
  const { live, orders, sessions, curves, now } = input;
  const pool = sessions.filter(s => s.id !== live.id && curves.has(s.id));
  const similar = comparableSessions(pool, live);
  if (!similar.enough) return { kind: 'tooFew', have: similar.sessions.length };

  const elapsedMs = sessionTradingMs(live, now);
  const revenueSoFar = orders
    .filter(o => o.sessionId === live.id && !o.voidedAt)
    .reduce((sum, o) => sum + orderMoney(o).netRevenue, 0);
  if (revenueSoFar <= 0) return { kind: 'noSales', elapsedMs };

  const own = similar.sessions.map(s => curves.get(s.id)!.shares);
  const shares = own.map(c => shareAt(c, elapsedMs)).filter(s => s > 0);
  if (shares.length < MIN_COMPARABLE) return { kind: 'tooEarly', elapsedMs };

  const projections = shares.map(s => revenueSoFar / s);
  const longest = Math.max(...own.map(c => c.length));
  const medianShares: number[] = [];
  for (let k = 0; k < longest; k += 1) {
    // A curve shorter than this mark had finished: it counts at 1, not as absent.
    medianShares.push(quantile(own.map(c => c[Math.min(k, c.length - 1)]), 0.5)!);
  }

  return {
    kind: 'projected',
    basis: similar.basis,
    comparables: similar.sessions.length,
    revenueSoFar,
    elapsedMs,
    shareSoFar: shareAt(medianShares, elapsedMs),
    p25: quantile(projections, 0.25)!,
    p50: quantile(projections, 0.5)!,
    p75: quantile(projections, 0.75)!,
    medianShares,
  };
}

export type BreakEvenEta =
  | { kind: 'passed' }
  /** Trading time from the session's start at which the p50 curve crosses. */
  | { kind: 'at'; tradingMs: number }
  /** The p50 curve finishes the day short of it. */
  | { kind: 'unlikely' };

/**
 * When today is likely to pass break-even, read off the p50 curve (Task 3).
 *
 * The median curve is scaled to pass through today's takings at today's point
 * — `revenue(t) = revenueSoFar × m(t) ÷ m(now)` — and the crossing is solved
 * on the straight line between the two marks it falls between, so the answer
 * does not depend on a scanning step.
 */
export function breakEvenEta(
  projection: Extract<Projection, { kind: 'projected' }>,
  breakEvenRevenue: number,
): BreakEvenEta {
  const { revenueSoFar, elapsedMs, medianShares } = projection;
  if (revenueSoFar >= breakEvenRevenue) return { kind: 'passed' };
  const here = shareAt(medianShares, elapsedMs);
  if (here <= 0) return { kind: 'unlikely' };

  // The share the curve has to reach for the scaled takings to equal the target.
  const needed = here * (breakEvenRevenue / revenueSoFar);
  const first = Math.floor(elapsedMs / PACE_MARK_MS);
  for (let k = first; k < medianShares.length - 1; k += 1) {
    const fromMs = Math.max(elapsedMs, k * PACE_MARK_MS);
    const from = shareAt(medianShares, fromMs);
    const to = medianShares[k + 1];
    if (to >= needed && to > from) {
      const toMs = (k + 1) * PACE_MARK_MS;
      return { kind: 'at', tradingMs: fromMs + ((needed - from) / (to - from)) * (toMs - fromMs) };
    }
  }
  return { kind: 'unlikely' };
}

/* ------------------------------------------------------------------ prep */

/**
 * What each menu item was asked for in one session (D4):
 * `demand = unitsSold + oversoldQuantity`, per line, voids excluded.
 *
 * In this program an oversold unit is one rung up past what the shelf said it
 * had — "Add anyway" — so it is *inside* `quantity` as well as counted in
 * `oversoldQuantity`. The sum therefore counts it twice, and that is D4 as
 * written: each sale made past an empty shelf stands in for the customer who
 * would have been turned away had the shelf really been empty, because the
 * ones who were turned away left no record at all. An item that keeps running
 * out is the one whose sales under-state what it could sell, and this is the
 * one place that is corrected for. `PHASE-1E-FORECASTING.md` flags it for the
 * owner.
 *
 * Add-ons and deals are menu items like any other and are counted as
 * themselves; a deal's burgers are not added to the burger's demand, because
 * the prep list rolls both up to ingredients through `requirementsFor`.
 */
export function sessionDemand(orders: Order[], sessionId: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const o of orders) {
    if (o.sessionId !== sessionId || o.voidedAt) continue;
    for (const line of o.items) {
      const demand = line.quantity + (line.oversoldQuantity ?? 0);
      out.set(line.menuItemId, (out.get(line.menuItemId) ?? 0) + demand);
    }
  }
  return out;
}

export interface PrepItemRow {
  menuItem: MenuItem;
  /** p50 of per-session demand. */
  typical: number;
  /** The chosen quantile of per-session demand, rounded up to a whole one. */
  suggested: number;
}

export interface PrepIngredientRow {
  stockItem: StockItem;
  /** What the suggested prep takes, through the recipes. Base units. */
  needed: number;
  /** On the shelf now; never below zero. */
  have: number;
  /** `needed − have`, or 0 when there is enough. */
  short: number;
}

export type PrepList =
  | { kind: 'tooFew'; basis: ComparableBasis; have: number }
  | {
      kind: 'list';
      basis: ComparableBasis;
      /** How many sessions the quantiles were taken over. */
      sessions: number;
      items: PrepItemRow[];
      ingredients: PrepIngredientRow[];
    };

/**
 * How much to prep for one service (D5, D6).
 *
 * For each menu item, the `p`-quantile of its demand per session over the
 * sessions like the next one (`basis`; the newest eight). A session in which an
 * item sold nothing counts as a demand of 0 — that is an observation, and
 * leaving it out would prep for the good days only. Rounded up, because half a
 * burger cannot be made.
 *
 * A quantile, not the mean, because running out and having some left over do
 * not cost the same: leftover mince goes in the freezer, a stockout is a lost
 * sale. p80 by default; the slider runs from p50 (lean) to p95.
 *
 * Then the ingredients, through `requirementsFor` (deals flattened, add-ons
 * just items), against what is on the shelf. Fewer than `MIN_COMPARABLE`
 * sessions and there is no list, as with pace.
 *
 * This is a target, so it does not take `now` (convention 5): the same history
 * gives the same list whenever it is read.
 */
export function prepList(input: {
  menuItems: MenuItem[];
  assignments: MenuItemStockAssignment[];
  stockItems: StockItem[];
  orders: Order[];
  sessions: TradingSession[];
  basis: ComparableBasis;
  p: number;
}): PrepList {
  const { menuItems, assignments, stockItems, orders, sessions, basis, p } = input;
  const traded = new Set(orders.filter(o => o.sessionId && !o.voidedAt).map(o => o.sessionId!));
  const pool = sessions.filter(s => s.status === 'ended' && traded.has(s.id));
  const similar = sessionsLike(pool, basis);
  if (similar.length < MIN_COMPARABLE) return { kind: 'tooFew', basis, have: similar.length };

  const demands = similar.map(s => sessionDemand(orders, s.id));
  const items: PrepItemRow[] = [];
  for (const menuItem of menuItems) {
    const per = demands.map(d => d.get(menuItem.id) ?? 0);
    // Rounded to a millionth before the ceiling, so 3.0000000001 of floating
    // point dust is 3 and not 4.
    const suggested = Math.ceil(Math.round(quantile(per, p)! * 1e6) / 1e6);
    if (suggested <= 0) continue;
    items.push({ menuItem, typical: quantile(per, 0.5)!, suggested });
  }
  items.sort((a, b) => b.suggested - a.suggested || a.menuItem.name.localeCompare(b.menuItem.name));

  const needed = new Map<string, number>();
  for (const row of items) {
    for (const [stockId, qty] of requirementsFor(row.menuItem, menuItems, assignments)) {
      needed.set(stockId, (needed.get(stockId) ?? 0) + qty * row.suggested);
    }
  }
  const ingredients: PrepIngredientRow[] = [];
  for (const [stockId, need] of needed) {
    const stockItem = stockItems.find(s => s.id === stockId);
    if (!stockItem) continue;
    const have = Math.max(0, stockItem.quantity);
    ingredients.push({ stockItem, needed: need, have, short: Math.max(0, need - have) });
  }
  // What is short first, because that is the shopping; then by name. Not by
  // how short — grams and pieces do not sort against each other.
  ingredients.sort((a, b) =>
    Number(b.short > 0) - Number(a.short > 0) || a.stockItem.name.localeCompare(b.stockItem.name));

  return { kind: 'list', basis, sessions: similar.length, items, ingredients };
}
