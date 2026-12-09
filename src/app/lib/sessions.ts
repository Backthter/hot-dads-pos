import type {
  CostAppliesTo, CostBasis, CostEntry, Order, TradingEvent, TradingSession,
} from '../types';

/**
 * Trading sessions and the events that group them.
 *
 * A session is one service. It can be paused and resumed, because a market day
 * is not a calendar day: it stops at dusk and picks up in the morning, and
 * anything that infers membership from a start timestamp gets the second
 * morning wrong. Orders therefore carry their session id, stamped at checkout.
 *
 * An event is nothing but a container for sessions. Most are a single session;
 * a three-day market run as three services is one event and three sessions. The
 * grouping is stored rather than guessed, because dates cannot tell three days
 * of one market apart from three unrelated markets in the same week.
 *
 * Two rules run through all of it:
 *
 *  - **A session's true numbers are never overwritten.** `orderNumber` remains
 *    the lifetime sequence; `sessionTicket` is a second, parallel number. Ending
 *    a session reveals the former by no longer preferring the latter — nothing
 *    is rewritten, so nothing can be lost.
 *  - **Resuming continues the count.** Restarting at 1 would let two tickets in
 *    one session share a number, which makes a session's own records ambiguous.
 */

let seq = 0;
const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(seq += 1)}`;

export const newSessionId = () => newId('ses');
export const newEventId = () => newId('evt');
export const newCostId = () => newId('cost');

/** The session currently taking orders, if any. Only one can be active. */
export function activeSession(sessions: TradingSession[]): TradingSession | null {
  return sessions.find(s => s.status === 'active') ?? null;
}

/** Sessions that can be picked up again — paused, or the live one. */
export function resumableSessions(sessions: TradingSession[]): TradingSession[] {
  return sessions
    .filter(s => s.status !== 'ended')
    .sort((a, b) => b.startedAt - a.startedAt);
}

/** `Session · 17 Aug` — enough to recognise, short enough for a button. */
export function defaultSessionName(at: number, existing: TradingSession[]): string {
  const date = new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const sameDay = existing.filter(s =>
    new Date(s.startedAt).toDateString() === new Date(at).toDateString()).length;
  return sameDay > 0 ? `Session ${sameDay + 1} · ${date}` : `Session · ${date}`;
}

/**
 * A new session, optionally starting straight into an event.
 *
 * `eventId` is optional and defaults to nothing, which is the case that matters
 * most: most days are just days. A picker that demands an answer every morning
 * is a picker that gets dismissed every morning, and the session then carries
 * whatever the dismissal meant. The three-day market is the exception, and the
 * exception is the one worth typing.
 *
 * The caller is responsible for the event existing. Nothing here creates one —
 * a session pointing at an event id with no row behind it is treated as
 * ungrouped by `eventGroups`, which is the safe reading but not a useful one.
 */
export function startSession(
  sessions: TradingSession[],
  now: number,
  name?: string,
  eventId?: string,
): TradingSession {
  return {
    id: newSessionId(),
    name: name?.trim() || defaultSessionName(now, sessions),
    status: 'active',
    startedAt: now,
    ticketCounter: 0,
    pausedMs: 0,
    ...(eventId ? { eventId } : {}),
  };
}

/**
 * Pauses a session, banking the moment so the gap can be deducted later.
 *
 * Paused time is excluded from trading hours: a session that ran four hours on
 * Saturday and four on Sunday traded for eight, not for thirty-two, and revenue
 * per trading hour is meaningless if the night counts as trading.
 */
export function pauseSession(session: TradingSession, now: number): TradingSession {
  if (session.status !== 'active') return session;
  return { ...session, status: 'paused', pausedAt: now };
}

export function resumeSession(session: TradingSession, now: number): TradingSession {
  if (session.status !== 'paused') return session;
  const banked = session.pausedAt ? Math.max(0, now - session.pausedAt) : 0;
  return { ...session, status: 'active', pausedAt: undefined, pausedMs: session.pausedMs + banked };
}

export function endSession(session: TradingSession, now: number): TradingSession {
  const banked = session.pausedAt ? Math.max(0, now - session.pausedAt) : 0;
  return {
    ...session,
    status: 'ended',
    endedAt: now,
    pausedAt: undefined,
    pausedMs: session.pausedMs + banked,
  };
}

/**
 * Wall-clock milliseconds the session actually traded, pauses removed.
 *
 * A live session is measured up to `now`; an ended one to its end. Either way
 * this is elapsed time, not the distinct-hours figure used elsewhere — a
 * session that took one order an hour traded all of it, and pretending
 * otherwise would flatter revenue per hour on a slow day.
 */
export function sessionTradingMs(session: TradingSession, now: number): number {
  const end = session.endedAt ?? now;
  const paused = session.pausedMs + (session.pausedAt ? Math.max(0, now - session.pausedAt) : 0);
  return Math.max(0, end - session.startedAt - paused);
}

export function sessionTradingHours(session: TradingSession, now: number): number {
  return sessionTradingMs(session, now) / (60 * 60 * 1000);
}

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

/** How long after its last order a session is still counted as trading. */
export const IDLE_BUFFER_MS = 30 * 60_000;

/**
 * The session as the figures should see it, when it was left running.
 *
 * Sessions get forgotten: the market packs up, nobody presses *End*, and the
 * session is ended the next morning — or is still open. Read as stored, that
 * one evening traded for fourteen hours, its revenue per hour is a seventh of
 * the truth, its pace curve is mostly flat tail, and its span swallows the next
 * morning's stock movements. So: if nothing was rung up in the last
 * `IDLE_BUFFER_MS` before the session's end (or before now, or before the
 * pause in progress), it is read as having ended `IDLE_BUFFER_MS` after its
 * last order. A session with no orders at all is measured from its start.
 *
 * **For statistics only.** The returned copy is never saved: the stored
 * session keeps its real `endedAt`, its status is unchanged (a forgotten
 * session is still the open one on the till), and anything that writes a
 * session must be handed the original. Only `endedAt` and `pausedMs` change —
 * paused time after the cut is dropped, folded into the gaps the same way the
 * pace curves fold it (`tradingOffsets`), so a forgotten overnight pause in the
 * tail does not eat the hours before it.
 *
 * Provisional while the session is open: a quiet spell longer than the buffer
 * stops the clock, and the next order restarts it from where it was.
 *
 * `orderTimes` are the session's own orders, voided ones included — ringing up
 * an order and then voiding it was still someone at the till.
 */
export function sessionForStats(
  session: TradingSession, orderTimes: number[], now: number,
): TradingSession {
  const rawEnd = session.endedAt ?? session.pausedAt ?? now;
  const times = orderTimes.filter(t => t >= session.startedAt && t <= rawEnd);
  const cut = Math.max(session.startedAt, ...times) + IDLE_BUFFER_MS;
  if (cut >= rawEnd) return session;

  // Banked pauses all lie before rawEnd (a pause in progress is after it), so
  // fold them over [start … orders … cut … rawEnd] and read the cut's offset.
  const offsets = tradingOffsets(
    { ...session, endedAt: rawEnd, pausedAt: undefined }, [...times, cut]);
  const tradingAtCut = offsets[offsets.length - 1];
  return {
    ...session,
    endedAt: cut,
    pausedAt: undefined,
    pausedMs: Math.max(0, cut - session.startedAt - tradingAtCut),
  };
}

/** `sessionForStats` for every session; untouched ones are the same objects. */
export function sessionsForStats(
  sessions: TradingSession[], orders: Order[], now: number,
): TradingSession[] {
  const times = new Map<string, number[]>();
  for (const o of orders) {
    if (!o.sessionId) continue;
    const list = times.get(o.sessionId);
    if (list) list.push(o.timestamp); else times.set(o.sessionId, [o.timestamp]);
  }
  return sessions.map(s => sessionForStats(s, times.get(s.id) ?? [], now));
}

/* ------------------------------------------------------------------ events */

/** What an event can be given when it is made, beyond its name. */
export interface EventDetails {
  /** A plan, never the record. See the doc comment on `TradingEvent`. */
  plannedStart?: number;
  plannedEnd?: number;
  venue?: string;
  notes?: string;
}

export function createEvent(
  name: string,
  now: number,
  details?: EventDetails,
): TradingEvent {
  return {
    id: newEventId(),
    name: name.trim() || 'Event',
    createdAt: now,
    ...(details?.plannedStart !== undefined ? { plannedStart: details.plannedStart } : {}),
    ...(details?.plannedEnd !== undefined ? { plannedEnd: details.plannedEnd } : {}),
    ...(details?.venue?.trim() ? { venue: details.venue.trim() } : {}),
    ...(details?.notes?.trim() ? { notes: details.notes.trim() } : {}),
  };
}

/**
 * Where an event is in its life, worked out from its sessions.
 *
 * - `planned` — no sessions. Either it has not started, or its last session was
 *   taken out of it. Both are things the shop did on purpose.
 * - `active` — at least one session is active or paused. A paused session is
 *   mid-market, not finished: a market that stops at dusk and picks up in the
 *   morning is still running, and calling it ended overnight is the same
 *   calendar-day mistake invariant 4 was written against.
 * - `ended` — it has sessions and every one of them has ended.
 *
 * **Derived, never stored.** A `status` column on `trading_events` would be a
 * second source of truth about the same fact, and the first thing that would
 * break it is somebody resuming a session inside an `ended` event: the sessions
 * would say active and the column would say ended, with nothing to say which
 * was right. That is the shape of problem invariant 4 exists to prevent, so the
 * same answer applies — read it off the rows that actually know.
 */
export type EventStatus = 'planned' | 'active' | 'ended';

export function eventStatus(event: TradingEvent, sessions: TradingSession[]): EventStatus {
  const members = sessions.filter(s => s.eventId === event.id);
  if (members.length === 0) return 'planned';
  return members.some(s => s.status !== 'ended') ? 'active' : 'ended';
}

/**
 * Sessions belonging to an event, oldest first.
 *
 * An ungrouped session stands alone and is reported as its own event, so the
 * common case — one market, one service — needs no ceremony to appear on an
 * event chart.
 */
export function sessionsForEvent(sessions: TradingSession[], eventId: string): TradingSession[] {
  return sessions.filter(s => s.eventId === eventId).sort((a, b) => a.startedAt - b.startedAt);
}

export interface EventGroup {
  /** Event id, or the session's own id when it is ungrouped. */
  id: string;
  name: string;
  sessions: TradingSession[];
  startedAt: number;
  endedAt?: number;
  /** False when this group is a lone session standing in for an event. */
  grouped: boolean;
}

/**
 * Every event **that has sessions**, plus each ungrouped session presented as
 * an event of one.
 *
 * Reporting "by event" has to cover sessions nobody bothered to group, or the
 * chart silently omits most of the year's trading.
 *
 * **Session-less events are excluded, and that is the contract.** Since ADR-021
 * an event can exist with no sessions — created on Thursday for Saturday, or
 * left behind when its last session was detached — and there is nothing to
 * report on one. Every consumer here indexes `group.sessions[0]` or measures
 * `spanOf(group.sessions)`, both of which are wrong on an empty group rather
 * than merely empty; and `scopeOptions` feeds the analytics picker, which
 * should not offer a period with no orders, no costs and no hours in it. Use
 * `allEvents` for a list that includes them — the manager wants them and
 * nothing else does.
 */
export function eventGroups(
  events: TradingEvent[],
  sessions: TradingSession[],
): EventGroup[] {
  const groups: EventGroup[] = events.flatMap(ev => {
    const members = sessionsForEvent(sessions, ev.id);
    if (members.length === 0) return [];
    return [{
      id: ev.id,
      name: ev.name,
      sessions: members,
      startedAt: members[0].startedAt,
      endedAt: members.every(s => s.endedAt)
        ? members.reduce((max, s) => Math.max(max, s.endedAt ?? 0), 0) || undefined
        : undefined,
      grouped: true,
    }];
  });

  for (const s of sessions) {
    if (s.eventId && events.some(e => e.id === s.eventId)) continue;
    groups.push({
      id: s.id,
      name: s.name,
      sessions: [s],
      startedAt: s.startedAt,
      endedAt: s.endedAt,
      grouped: false,
    });
  }

  return groups.sort((a, b) => b.startedAt - a.startedAt);
}

/** An event and everything the manager needs to draw a row for it. */
export interface EventListing {
  event: TradingEvent;
  /** Members, oldest first. Empty for a `planned` event. */
  sessions: TradingSession[];
  status: EventStatus;
  /**
   * When this event actually ran, from its sessions. `null` while it has none —
   * *not* the planned dates, which are a plan and would read as a measurement
   * sitting in the column a measurement belongs in.
   */
  span: { start: number; end?: number } | null;
}

/**
 * Every event the shop has, session-less ones included, each with its derived
 * status. The manager's list.
 *
 * This is the deliberate counterpart to `eventGroups`, and the split is the
 * whole of ADR-021's mechanism. `eventGroups` answers "what can be reported
 * on", so an event with no sessions is not in it. `allEvents` answers "what
 * events exist", so it is — otherwise a plan made on Thursday is invisible
 * until it has traded, which is the one moment it needed to be visible.
 *
 * Ungrouped sessions are **not** here. They are not events, and the manager
 * shows them in a section of their own precisely so that a real event of one
 * and a lone session are told apart on screen (ADR-020). `ungroupedSessions`
 * is that list.
 *
 * Sorted newest first, on the sessions where there are any and on the plan
 * where there are not — a planned event has to sort somewhere, and its planned
 * start is the only date it has.
 */
export function allEvents(
  events: TradingEvent[],
  sessions: TradingSession[],
): EventListing[] {
  return events
    .map(event => {
      const members = sessionsForEvent(sessions, event.id);
      return {
        event,
        sessions: members,
        status: eventStatus(event, sessions),
        span: members.length === 0 ? null : {
          start: members[0].startedAt,
          end: members.every(s => s.endedAt)
            ? members.reduce((max, s) => Math.max(max, s.endedAt ?? 0), 0) || undefined
            : undefined,
        },
      };
    })
    .sort((a, b) => sortKeyOf(b) - sortKeyOf(a));
}

const sortKeyOf = (listing: EventListing) =>
  listing.span?.start ?? listing.event.plannedStart ?? listing.event.createdAt;

/**
 * Sessions belonging to no event, newest first.
 *
 * A session whose `eventId` names an event that is not in the list counts as
 * ungrouped, matching `eventGroups` — a dangling id is a broken link, and
 * hiding the session because of it would lose it from both lists at once.
 */
export function ungroupedSessions(
  events: TradingEvent[],
  sessions: TradingSession[],
): TradingSession[] {
  const known = new Set(events.map(e => e.id));
  return sessions
    .filter(s => !s.eventId || !known.has(s.eventId))
    .sort((a, b) => b.startedAt - a.startedAt);
}

/* ---------------------------------------------------------------- numbering */

/** Zero-padded, matching the lifetime order number format. */
export function formatTicket(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * The number to show on a ticket.
 *
 * While a session is live its own count is what the kitchen calls out. Once it
 * ends the true lifetime number surfaces again — the same rows, read
 * differently, with nothing rewritten in between.
 */
export function displayNumber(order: Order, liveSessionId: string | null): string {
  if (liveSessionId && order.sessionId === liveSessionId && order.sessionTicket !== undefined) {
    return formatTicket(order.sessionTicket);
  }
  return order.orderNumber;
}

/** Re-labels a list for display. Pure — the stored orders are untouched. */
export function withDisplayNumbers(orders: Order[], liveSessionId: string | null): Order[] {
  if (!liveSessionId) return orders;
  return orders.map(o => {
    const shown = displayNumber(o, liveSessionId);
    return shown === o.orderNumber ? o : { ...o, orderNumber: shown };
  });
}

/* ----------------------------------------------------------------- scoping */

export function ordersForSession(orders: Order[], sessionId: string): Order[] {
  return orders.filter(o => o.sessionId === sessionId);
}

export function ordersForSessions(orders: Order[], sessionIds: Set<string>): Order[] {
  return orders.filter(o => o.sessionId !== undefined && sessionIds.has(o.sessionId));
}

export function costsForSessions(costs: CostEntry[], sessionIds: Set<string>): CostEntry[] {
  return costs.filter(c => c.sessionId !== undefined && sessionIds.has(c.sessionId));
}

/**
 * Every cost belonging to an event: those logged against its sessions, plus
 * those attached to the event itself.
 */
export function costsForEvent(
  costs: CostEntry[],
  eventId: string,
  sessionIds: Set<string>,
): CostEntry[] {
  return costs.filter(c => (
    c.eventId === eventId
    || (c.sessionId !== undefined && sessionIds.has(c.sessionId))
  ));
}

/**
 * Costs filed against the event itself, rather than against one of its
 * sessions.
 *
 * These are what makes deleting an event more than deleting a label. A
 * `per-event` cost carries the event id and nothing else (ADR-012), so removing
 * the event leaves an amount pointing at a row that is not there: invisible to
 * `costsForEvent`, invisible to every event figure, and correct-looking
 * wherever it was typed. `costEntryFromRow` demotes such a row on the way back
 * in, which keeps the app openable but quietly restates a market's pitch fee as
 * one day's. Refusing the deletion is the honest answer, and this is the list
 * to refuse it with.
 */
export function costsFiledAgainstEvent(costs: CostEntry[], eventId: string): CostEntry[] {
  return costs.filter(c => c.eventId === eventId);
}

/* ------------------------------------------------------------------- costs */

/**
 * A per-event cost has to name its event.
 *
 * `per-event` means "paid once for the whole market", and the only thing that
 * makes such a cost findable is the event id — `costsForEvent` and
 * `resolveScope`'s `costsOf` both match on it. An entry with the basis and no
 * event is an amount attached to nothing: it is counted in no event figure, and
 * it looks correct on the form that created it.
 *
 * Checked rather than assumed, because the failure is silent. The call sites
 * are the writes — where a bad entry can still be refused — not the load, which
 * has to stay openable; `costEntryFromRow` demotes instead.
 */
export function costEntryIsCoherent(entry: CostEntry): boolean {
  return costEntryIncoherence(entry) === null;
}

/**
 * Why an entry is incoherent, or `null` when it is fine.
 *
 * Two rules, both about a field that means nothing where it sits:
 *
 *  - `per-event` requires an `eventId`, for the reasons above.
 *  - `appliesTo` requires `per-unit`. A cost charged once for a service, or per
 *    ticket, or as a share of sales, has no item to be charged against — the
 *    denominator is the period, the ticket or the rupee, not the thing sold.
 *    Storing a target on one would read as a filter that is silently ignored by
 *    every figure, which is worse than refusing it (ADR-022).
 */
function costEntryIncoherence(entry: CostEntry): string | null {
  if (entry.basis === 'per-event' && !entry.eventId) {
    return `Cost ${entry.id} is filed per-event with no event. A per-event cost is paid once `
      + 'for the whole event, so without one it belongs to nothing and appears in no figure.';
  }
  if (entry.appliesTo && entry.basis !== 'per-unit') {
    return `Cost ${entry.id} is filed ${entry.basis} and targets menu items. Only a per-unit `
      + 'cost is charged against what was sold; on any other basis the target names nothing '
      + 'the amount is divided by, and every figure would ignore it silently.';
  }
  return null;
}

/** Throws on an incoherent entry. Returns it unchanged so it can wrap a write. */
export function assertCostEntry(entry: CostEntry): CostEntry {
  const wrong = costEntryIncoherence(entry);
  if (wrong) throw new Error(wrong);
  return entry;
}

/**
 * How each basis reads around the amount.
 *
 * One table, because the form, the history list and the undo label all have to
 * say the same thing about the same number. `prefix` is empty for the one basis
 * whose amount is not money — a percentage with "Rs" in front of it is a lie
 * the eye reads faster than the label that would correct it.
 */
export const COST_BASIS_UNIT: Record<CostBasis, { prefix: string; suffix: string }> = {
  'per-session': { prefix: 'Rs', suffix: 'for this session' },
  'per-event': { prefix: 'Rs', suffix: 'for this event' },
  'per-order': { prefix: 'Rs', suffix: 'per ticket' },
  'per-unit': { prefix: 'Rs', suffix: 'per item sold' },
  'per-revenue': { prefix: '', suffix: '% of sales' },
};

/** What a basis is called on screen. */
export const COST_BASIS_LABEL: Record<CostBasis, string> = {
  'per-session': 'Per session',
  'per-event': 'Whole event',
  'per-order': 'Per ticket',
  'per-unit': 'Per item',
  'per-revenue': 'Share of sales',
};

/**
 * The target that survives a basis change. Empty when the old one cannot.
 *
 * The cost form holds its target as one string — `session:<id>` or
 * `event:<id>` — and the options it offers depend on the basis. Only events are
 * offered under `per-event`, because a `per-event` cost can attach to nothing
 * else (ADR-012), so a session target picked under another basis has to be
 * cleared when the basis changes rather than left selected: a control showing a
 * value that is not one of its own options is a control the shop cannot trust,
 * and the entry it produces is refused after the fact.
 *
 * This is a pure function rather than a line in an `onClick` because it was one
 * — added in 1A-ii (`4fd29c2`), one statement inside a handler on a `.map` over
 * the bases, checked by nothing. Any rewrite of that control that did not
 * happen to carry the line across would have dropped the rule silently. Now
 * deleting it fails a check.
 *
 * Every other basis keeps whatever was chosen: an event target is legitimate
 * under all five, since a cost logged against an event is still that event's
 * whatever it is charged per.
 */
export function targetAfterBasisChange(basis: CostBasis, target: string): string {
  if (basis !== 'per-event') return target;
  return target.startsWith('event:') ? target : '';
}

/**
 * What a cost is about to be filed against, in words.
 *
 * The form used to state the attachment only as a value in a dropdown, which
 * says what was picked and not what picking it means. "Whole event" and
 * "Winter Market" are both true and neither says that the amount is paid once
 * for three days of trading — and a shop that misreads that files a pitch fee
 * three times.
 *
 * A pure function, and checked, because this is the one place the model is
 * explained to the person typing the number. Copy that drifts away from what
 * the code does is what ADR-012 left behind in `HINT.costVariable`, still
 * describing a cost kind that no longer exists.
 */
export interface CostTargetDescription {
  basis: CostBasis;
  /** The event it is filed against, when it is one. */
  event?: { name: string; sessionCount: number; span?: string };
  /** The session it is filed against, when it is one. */
  session?: { name: string };
}

export function describeCostTarget(d: CostTargetDescription): string {
  switch (d.basis) {
    case 'per-session':
      return d.session
        ? `Charged once for this service — ${d.session.name}`
        : 'Charged once — no session running, so it is dated only';
    case 'per-event': {
      if (!d.event) return 'Charged once for the whole event — pick which one';
      // A planned event has no span, and saying so is the point of ADR-021:
      // the pitch fee is paid on Saturday morning, before Sunday exists.
      const what = d.event.sessionCount === 0
        ? 'no sessions yet'
        : `${d.event.sessionCount} session${d.event.sessionCount === 1 ? '' : 's'}`
          + (d.event.span ? `, ${d.event.span}` : '');
      return `Charged once for the whole event — ${d.event.name}, ${what}`;
    }
    case 'per-order':
      return d.session
        ? `Charged with every ticket in ${d.session.name}`
        : "Charged with every ticket in this period";
    case 'per-unit':
      return 'Charged with every item sold';
    case 'per-revenue':
      return "Taken as a share of this period's sales";
  }
}

/**
 * What a `per-unit` cost is charged against, in words (ADR-022).
 *
 * Separate from `describeCostTarget` because it answers a different question —
 * that one says which period or event owns the amount, this one says which
 * things on the menu it rides on. A cost can have both.
 *
 * Names are passed in rather than looked up: this file knows about sessions and
 * costs, not about the menu, and a lookup here would be the second place the
 * category-id-to-name join happens. See `salesMix`.
 */
export function describeCostItems(
  appliesTo: CostAppliesTo | undefined,
  names: { items: string[]; category?: string },
): string {
  if (!appliesTo) return 'Charged with every item sold';
  if (appliesTo.kind === 'category') {
    return names.category
      ? `Charged with every item in ${names.category}`
      : 'Charged with every item in a category that no longer exists';
  }
  if (names.items.length === 0) return 'Charged with nothing — no items picked';
  const shown = names.items.slice(0, 3);
  const rest = names.items.length - shown.length;
  const list = shown.length === 1
    ? shown[0]
    : `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
  return rest > 0
    ? `Charged with every ${list} sold, and ${rest} more`
    : `Charged with every ${list} sold`;
}

/** `Rs 1,200 for this session`, `18 % of sales`. Amount and unit, never apart. */
export function describeCostAmount(entry: Pick<CostEntry, 'amount' | 'basis'>): string {
  const { prefix, suffix } = COST_BASIS_UNIT[entry.basis];
  const amount = Math.round(entry.amount * 100) / 100;
  return `${prefix ? `${prefix} ` : ''}${amount.toLocaleString()} ${suffix}`;
}

/**
 * Entries the fixed/variable migration could not place, and is not going to
 * guess at.
 *
 * Everything written before Phase 1A became `per-session`, including the rows
 * filed as `variable` — deciding from a cost's name that "fuel" was really
 * per-revenue would invent information and change a figure the shop has already
 * seen. So the ones that said `variable` are marked instead, and the shop is
 * asked where they belong. A row that has since been re-filed no longer answers
 * to this, because its basis is no longer the one the migration handed it.
 */
export function needsRefiling(entry: CostEntry): boolean {
  return entry.kind === 'variable' && entry.basis === 'per-session';
}

/**
 * The window a set of sessions covers, for anything that still needs a date
 * range — stock movements and snapshots are timestamped, not session-stamped.
 *
 * Returns null for an empty set rather than a zero-width range, so callers have
 * to decide what "no sessions" means instead of silently reporting nothing.
 */
export function spanOf(sessions: TradingSession[], now: number): { start: number; end: number } | null {
  if (sessions.length === 0) return null;
  return {
    start: sessions.reduce((min, s) => Math.min(min, s.startedAt), Infinity),
    end: sessions.reduce((max, s) => Math.max(max, s.endedAt ?? now), 0) + 1,
  };
}
