import { resolveDealComponent } from './inventory';
import type {
  CartItem,
  Discount,
  MenuItem,
  MenuItemStockAssignment,
  Order,
  ParkedSession,
  StockItem,
} from '../types';

/** Pre-discount sum of a cart. */
export function cartSubtotal(cart: CartItem[]): number {
  return cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
}

/** Resolve a discount against a subtotal, clamped to [0, subtotal]. */
export function discountAmountFor(subtotal: number, discount?: Discount): number {
  if (!discount || subtotal <= 0) return 0;
  const raw = discount.kind === 'percent'
    ? (subtotal * discount.value) / 100
    : discount.value;
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  return Math.min(Math.round(raw * 100) / 100, subtotal);
}

export interface Totals {
  subtotal: number;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  total: number;
}

/** Tax is charged on the discounted amount, which is the usual order of operations. */
export function taxAmountFor(taxableBase: number, taxRate?: number): number {
  if (!taxRate || taxRate <= 0 || taxableBase <= 0) return 0;
  return Math.round(((taxableBase * taxRate) / 100) * 100) / 100;
}

export function computeTotals(cart: CartItem[], discount?: Discount, taxRate = 0): Totals {
  const subtotal = cartSubtotal(cart);
  const discountAmount = discountAmountFor(subtotal, discount);
  const taxable = subtotal - discountAmount;
  const taxAmount = taxAmountFor(taxable, taxRate);
  return {
    subtotal,
    discountAmount,
    taxRate: taxAmount > 0 ? taxRate : 0,
    taxAmount,
    total: taxable + taxAmount,
  };
}

export type DiscountParse =
  | { ok: true; discount: Discount; amount: number }
  | { ok: false; reason: string }
  | { ok: 'empty' };

/**
 * Parse the discount field.
 *   "100"  -> Rs 100 off
 *   "%5"   -> 5% off   (leading % is the documented form)
 *   "5%"   -> 5% off   (trailing % accepted too)
 */
export function parseDiscount(input: string, subtotal: number): DiscountParse {
  const raw = input.trim();
  if (raw === '') return { ok: 'empty' };

  const isPercent = raw.startsWith('%') || raw.endsWith('%');
  const numberPart = raw.replace(/%/g, '').trim();

  if (numberPart === '' || !/^\d*\.?\d+$/.test(numberPart)) {
    return { ok: false, reason: 'Numbers only' };
  }

  const value = parseFloat(numberPart);
  if (!Number.isFinite(value) || value <= 0) {
    return { ok: false, reason: 'Must be over 0' };
  }

  if (isPercent) {
    if (value > 100) return { ok: false, reason: 'Max 100%' };
    const discount: Discount = { kind: 'percent', value };
    return { ok: true, discount, amount: discountAmountFor(subtotal, discount) };
  }

  if (subtotal > 0 && value > subtotal) {
    return { ok: false, reason: 'Over the total' };
  }
  const discount: Discount = { kind: 'flat', value };
  return { ok: true, discount, amount: discountAmountFor(subtotal, discount) };
}

export function formatDiscount(discount: Discount): string {
  return discount.kind === 'percent'
    ? `${discount.value}%`
    : `Rs ${discount.value.toFixed(0)}`;
}

/** Order numbers are the padded sequence number. */
export function formatOrderNumber(seq: number): string {
  return String(seq).padStart(2, '0');
}

/**
 * Reassign seq/orderNumber across the live orders so they run 1..N with no
 * gaps, in creation order. `id` is never touched.
 *
 * Voided orders keep whatever number they had and are skipped by the count.
 * They are history rather than a gap to close, and renumbering them would make
 * the ledger lines and receipts that quote their number unreadable.
 */
export function renumberOrders(orders: Order[]): Order[] {
  let live = 0;
  const numbered = new Map<string, number>();
  for (const order of [...orders].sort((a, b) => a.timestamp - b.timestamp || a.seq - b.seq)) {
    if (order.voidedAt) continue;
    live += 1;
    numbered.set(order.id, live);
  }
  return orders.map(order => {
    const seq = numbered.get(order.id);
    return seq === undefined ? order : { ...order, seq, orderNumber: formatOrderNumber(seq) };
  });
}

/**
 * The order list and the parked list after a void, computed together.
 *
 * A ticket open for editing has a parked session pointing at it through
 * `editingOrderId`. Voiding the order and leaving that session behind left an
 * *Editing* ring on a ticket that was no longer on the board, and a parked tab
 * whose checkout would have written the voided order back as live. The two
 * lists change in one step, so the undo entry that restores one restores both.
 * Any other parked session — another customer's cart — is untouched.
 */
export function voidInLists(
  orders: Order[],
  parked: ParkedSession[],
  orderId: string,
  now: number,
  reason?: string,
): { orders: Order[]; parked: ParkedSession[] } {
  return {
    orders: renumberOrders(
      orders.map(o => (o.id === orderId ? { ...o, voidedAt: now, voidReason: reason } : o)),
    ),
    parked: parked.filter(s => s.editingOrderId !== orderId),
  };
}

/* ------------------------------------------------------------------ add-ons */

/**
 * A cart line's identity: which item, and what it is an add-on to.
 *
 * Lines used to be found by `menuItemId` alone, which is one line per item.
 * With add-ons that is wrong: *Extra cheese* on a Classic and on a Deluxe are
 * two lines, and a key of `menuItemId` would merge them — the cheese on the
 * Deluxe silently counted against the Classic (ADR-031).
 */
export const lineKey = (l: Pick<CartItem, 'menuItemId' | 'addOnTo'>) =>
  `${l.menuItemId}|${l.addOnTo ?? ''}`;

/**
 * Add-ons offered on this item, in menu order. Empty for deals and add-ons.
 *
 * `isDeal` is the caller's, so the one deal test in `lib/menu.ts`
 * (`isDealItem`) stays the only one — it needs the categories, which this file
 * does not have.
 */
export function addOnsFor(
  item: MenuItem,
  menu: MenuItem[],
  isDeal: (m: MenuItem) => boolean,
): MenuItem[] {
  if (item.addOn || isDeal(item)) return [];
  return menu.filter(m => {
    if (!m.addOn) return false;
    const offeredOn = m.addOn.for;
    return !offeredOn || offeredOn.length === 0 || offeredOn.includes(item.id);
  });
}

/**
 * Each parent line followed by its add-ons, for anything that draws a ticket.
 *
 * Add-ons whose parent is not on the ticket — the Classic was taken off and the
 * cheese was not — go last, still carrying `addOnTo`, so a screen can mark them
 * rather than lose them. Removing a parent removes its add-ons (`withLineRemoved`),
 * so this is a fallback for edited or legacy carts, not the normal case.
 */
export function groupLines(lines: CartItem[]): { line: CartItem; addOns: CartItem[] }[] {
  const parents = lines.filter(l => !l.addOnTo);
  const parentIds = new Set(parents.map(l => l.menuItemId));
  const grouped = parents.map(line => ({
    line,
    addOns: lines.filter(l => l.addOnTo === line.menuItemId),
  }));
  const orphans = lines
    .filter(l => l.addOnTo && !parentIds.has(l.addOnTo))
    .map(line => ({ line, addOns: [] as CartItem[] }));
  return [...grouped, ...orphans];
}

/**
 * The cart with one more of this item on the line it belongs to.
 *
 * `addOnTo` decides the line: the same add-on on two different burgers is two
 * lines (`lineKey`). Pure, so the cart's rules can be checked without React.
 */
export function withLineAdded(cart: CartItem[], item: MenuItem, addOnTo?: string): CartItem[] {
  const key = lineKey({ menuItemId: item.id, addOnTo });
  if (cart.some(l => lineKey(l) === key)) {
    return cart.map(l => (lineKey(l) === key ? { ...l, quantity: l.quantity + 1 } : l));
  }
  return [...cart, {
    menuItemId: item.id,
    name: item.name,
    price: item.price,
    quantity: 1,
    dealItems: item.dealItems,
    ...(addOnTo ? { addOnTo } : {}),
  }];
}

/**
 * The cart with one fewer on the line `key` names (ADR-031, D6).
 *
 * A line that reaches zero goes. When that line is a parent, its add-on lines
 * go with it in the same step — a cheese with no burger under it is not
 * something the kitchen can make, and leaving it would charge for it. Taking a
 * parent from 2 to 1 leaves its add-ons alone: *2 Classic + 1 Extra cheese* to
 * *1 Classic + 1 Extra cheese* is still a cheesy Classic.
 */
export function withLineRemoved(cart: CartItem[], key: string): CartItem[] {
  const line = cart.find(l => lineKey(l) === key);
  if (!line) return cart;
  if (line.quantity > 1) {
    return cart.map(l => (lineKey(l) === key ? { ...l, quantity: l.quantity - 1 } : l));
  }
  const goneParent = line.addOnTo ? null : line.menuItemId;
  return cart.filter(l => lineKey(l) !== key && !(goneParent && l.addOnTo === goneParent));
}

/* -------------------------------------------------------------- the tally */

export interface TicketTally {
  /** Physical items handed over: deals expanded into what is in them, add-ons not counted. */
  items: number;
  burgers: number;
  /** Patties → how many burgers of that size. */
  bySize: Record<number, number>;
  /** Lines whose menu item no longer exists. Counted as items, never as burgers. */
  unresolved: number;
}

/**
 * What the grill has to make for these lines: how many things, how many
 * burgers, and of what size (ADR-032).
 *
 * **It reads the current menu, not a checkout snapshot** (D10). It is a kitchen
 * display, not a historical figure: if the Deluxe is changed to a triple, the
 * tickets still waiting should say triple. Do not freeze it onto `CartItem` —
 * nothing about it is money, so invariant 3 does not apply, and a frozen copy
 * would be a second source of truth for a number the menu already holds.
 *
 * - A deal line is not an item. It expands through `resolveDealComponent`, each
 *   component counting `dealItem.quantity × line.quantity`.
 * - An ordinary line adds `quantity` items, and that many burgers when its
 *   item declares `patties ≥ 1`.
 * - **Add-on lines are not items.** An add-on that declares `patties` adds them
 *   to its parent's burgers **one burger at a time, round-robin** — a choice,
 *   stated here because it is one: *2 Classic + 1 Extra patty* is one single and
 *   one double, not two burgers of one-and-a-half; *1 Classic + 2 Extra patty*
 *   is one triple. An add-on whose parent is not on the ticket, or is not a
 *   burger, adds nothing.
 * - A line whose item cannot be resolved adds to `items` and `unresolved`, and
 *   never to `burgers`: a guess at its size would be a wrong instruction to the
 *   person at the grill.
 */
export function ticketTally(lines: CartItem[], menu: MenuItem[]): TicketTally {
  const byId = new Map(menu.map(m => [m.id, m]));
  const tally: TicketTally = { items: 0, burgers: 0, bySize: {}, unresolved: 0 };
  /** Each burger's size, per parent line, so add-on patties can land on them. */
  const sizesByParent = new Map<string, number[]>();
  const loose: number[] = [];

  for (const line of lines) {
    if (line.addOnTo) continue;
    if (line.dealItems && line.dealItems.length > 0) {
      for (const component of line.dealItems) {
        const count = component.quantity * line.quantity;
        const sub = resolveDealComponent(component, menu);
        tally.items += count;
        if (!sub) { tally.unresolved += count; continue; }
        const patties = sub.patties ?? 0;
        if (patties >= 1) for (let i = 0; i < count; i += 1) loose.push(patties);
      }
      continue;
    }
    const item = byId.get(line.menuItemId);
    tally.items += line.quantity;
    if (!item) { tally.unresolved += line.quantity; continue; }
    const patties = item.patties ?? 0;
    if (patties >= 1) {
      sizesByParent.set(line.menuItemId, Array.from({ length: line.quantity }, () => patties));
    }
  }

  // Round-robin, one burger at a time, carried across every add-on line on the
  // same parent so a cheese line in between does not restart the count.
  const next = new Map<string, number>();
  for (const line of lines) {
    if (!line.addOnTo) continue;
    const extra = byId.get(line.menuItemId)?.patties ?? 0;
    const sizes = sizesByParent.get(line.addOnTo);
    if (extra < 1 || !sizes || sizes.length === 0) continue;
    for (let i = 0; i < line.quantity; i += 1) {
      const at = next.get(line.addOnTo) ?? 0;
      sizes[at % sizes.length] += extra;
      next.set(line.addOnTo, at + 1);
    }
  }

  for (const size of [...loose, ...[...sizesByParent.values()].flat()]) {
    tally.burgers += 1;
    tally.bySize[size] = (tally.bySize[size] ?? 0) + 1;
  }
  return tally;
}

/**
 * `ticketTally`, remembered per line list.
 *
 * The board re-renders on the clock tick and every ticket asks again. A
 * ticket's `items` array keeps its identity until the order is edited, so it is
 * the right key — and a different menu is a different answer (D10), so the menu
 * it was worked out against is kept beside it and checked.
 */
const tallyCache = new WeakMap<CartItem[], { menu: MenuItem[]; tally: TicketTally }>();
export function cachedTicketTally(lines: CartItem[], menu: MenuItem[]): TicketTally {
  const hit = tallyCache.get(lines);
  if (hit && hit.menu === menu) return hit.tally;
  const tally = ticketTally(lines, menu);
  tallyCache.set(lines, { menu, tally });
  return tally;
}

/** Field by field, including sizes present in only one of them. */
export function sumTallies(tallies: TicketTally[]): TicketTally {
  const out: TicketTally = { items: 0, burgers: 0, bySize: {}, unresolved: 0 };
  for (const t of tallies) {
    out.items += t.items;
    out.burgers += t.burgers;
    out.unresolved += t.unresolved;
    for (const [size, n] of Object.entries(t.bySize)) {
      out.bySize[Number(size)] = (out.bySize[Number(size)] ?? 0) + n;
    }
  }
  return out;
}

const SIZE_WORD: Record<number, string> = { 1: 'single', 2: 'double', 3: 'triple' };
const sizeWord = (patties: number) => SIZE_WORD[patties] ?? `${patties}-patty`;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * One line for a ticket or a section.
 *
 * `4 items · 2 burgers — 2 double` · `3 items` with no burgers · `3 burgers —
 * all single` when everything is a burger of one size · sizes ascending when
 * mixed, `1 single, 2 double`.
 */
export function describeTally(t: TicketTally): string {
  const sizes = Object.keys(t.bySize).map(Number).filter(s => t.bySize[s] > 0).sort((a, b) => a - b);
  if (t.burgers === 0) return plural(t.items, 'item');
  const allBurgers = t.items === t.burgers;
  const head = allBurgers
    ? plural(t.burgers, 'burger')
    : `${plural(t.items, 'item')} · ${plural(t.burgers, 'burger')}`;
  const detail = allBurgers && sizes.length === 1
    ? `all ${sizeWord(sizes[0])}`
    : sizes.map(s => `${t.bySize[s]} ${sizeWord(s)}`).join(', ');
  return `${head} — ${detail}`;
}

/* --------------------------------------------------------------- the grill */

/**
 * A ticket's grill load: its patties (Phase 3, D1).
 *
 * Σ size × count over `ticketTally`'s `bySize`, so a Meal Deal of two Deluxe
 * doubles is 4 and a Classic with an extra patty is 2 — the add-on's patty
 * lands on its burger round-robin, as the tally already decides (ADR-032).
 * Read from the **current** menu, like the tally: it is the grill's working
 * load, not a historical figure. A ticket with no burgers loads 0, and a load
 * of 0 always fits.
 */
export function grillLoad(order: Pick<Order, 'items'>, menu: MenuItem[]): number {
  const { bySize } = ticketTally(order.items, menu);
  return Object.entries(bySize).reduce((n, [size, count]) => n + Number(size) * count, 0);
}

/**
 * Patties of this ticket on the grill. Off the grill, none. On it, its
 * `grillLoaded` when only part went on, else all of it — absent means all
 * (ADR-039), which is every ticket grilled before partial loading existed.
 * Capped at the load, so an edit that took a patty off a part-loaded ticket
 * cannot leave more on the grill than the ticket has.
 */
export function loadedOnGrill(
  order: Pick<Order, 'items' | 'status' | 'grillLoaded'>,
  menu: MenuItem[],
): number {
  if (order.status !== 'grill') return 0;
  const load = grillLoad(order, menu);
  return order.grillLoaded === undefined ? load : Math.min(load, order.grillLoaded);
}

/**
 * Patties on the grill right now, across every ticket in the grill section.
 * Voided tickets are not on the board and are not counted.
 */
export function grillUsed(
  orders: Pick<Order, 'items' | 'status' | 'voidedAt' | 'grillLoaded'>[],
  menu: MenuItem[],
): number {
  return orders.reduce((n, o) => (o.voidedAt ? n : n + loadedOnGrill(o, menu)), 0);
}

/**
 * What putting a ticket on the grill writes (Phase 3, D3–D5). `null` when
 * nothing can go on. Otherwise the ticket's new `grillLoaded`: `undefined`
 * when all of it is on — the absent value that means *all* — or the count
 * when only part is. Used both for a ticket moving onto the grill and for
 * tapping a part-loaded ticket's badge to put more on.
 */
export function grillPut(
  order: Pick<Order, 'items' | 'status' | 'grillLoaded'>,
  /** The whole board, this ticket included: its own patties on the grill take room too. */
  board: Pick<Order, 'items' | 'status' | 'voidedAt' | 'grillLoaded'>[],
  menu: MenuItem[],
  capacity: number,
): { grillLoaded: number | undefined; put: number } | null {
  const load = grillLoad(order, menu);
  const loaded = loadedOnGrill(order, menu);
  if (load === 0) return order.status === 'grill' ? null : { grillLoaded: undefined, put: 0 };
  const used = grillUsed(board, menu);
  const put = fitOnGrill({ load, loaded, used, capacity });
  if (put === 0) return null;
  const after = loaded + put;
  return { grillLoaded: after >= load ? undefined : after, put };
}

/**
 * How many more of a ticket's patties can go on the grill now.
 *
 * `load` is the ticket's patties, `loaded` how many of them are already on,
 * `used` the patties on the grill across every ticket, `capacity` how many fit.
 * The smaller of what the ticket still needs and the room left; never negative,
 * even when the capacity was lowered under a full grill.
 *
 * Counts patties, never tickets: two four-patty tickets fill an eight-patty
 * grill, where counting tickets would call it a quarter full.
 */
export function fitOnGrill({ load, loaded, used, capacity }: {
  load: number; loaded: number; used: number; capacity: number;
}): number {
  const left = Math.max(0, load - loaded);
  const room = Math.max(0, capacity - used);
  return Math.min(left, room);
}

/**
 * What the Grill target can do for a ticket (Phase 3, D4).
 *
 * `all` — everything it still needs fits (or it needs nothing: no burgers).
 * `part` — `put` of the `of` it still needs fit; releasing puts those on.
 * `full` — no room at all; the target is disabled and says so.
 *
 * One function decides both what the target says and what releasing on it
 * does, so the label cannot promise what the move will not do.
 */
export type GrillOffer =
  | { kind: 'all'; put: number }
  | { kind: 'part'; put: number; of: number }
  | { kind: 'full'; of: number };

export function grillOffer(args: { load: number; loaded: number; used: number; capacity: number }): GrillOffer {
  const left = Math.max(0, args.load - args.loaded);
  const put = fitOnGrill(args);
  if (put >= left) return { kind: 'all', put };
  if (put === 0) return { kind: 'full', of: left };
  return { kind: 'part', put, of: left };
}

/** The Grill target's caption when it is not simply *Grill*. */
export function describeGrillOffer(offer: GrillOffer): string | null {
  if (offer.kind === 'part') return `${offer.put} of ${offer.of} fit — put ${offer.put} on`;
  if (offer.kind === 'full') return 'Grill full';
  return null;
}

/** How many orders count towards the sequence. Voids do not. */
export function liveOrderCount(orders: Order[]): number {
  return orders.reduce((n, order) => (order.voidedAt ? n : n + 1), 0);
}

/** Unique, non-sequential order id — sequence lives in `seq` instead. */
export function newOrderId(): string {
  return `o-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Flatten a cart into stock deltas, expanding deals into their component items.
 * Returns a map of stockItemId -> quantity consumed.
 */
export function stockUsageForCart(
  cart: CartItem[],
  menuItems: MenuItem[],
  assignments: MenuItemStockAssignment[],
): Map<string, number> {
  const usage = new Map<string, number>();

  const consume = (menuItemId: string, multiplier: number) => {
    for (const assignment of assignments) {
      if (assignment.menuItemId !== menuItemId) continue;
      const prev = usage.get(assignment.stockItemId) ?? 0;
      usage.set(assignment.stockItemId, prev + assignment.quantityPerItem * multiplier);
    }
  };

  for (const cartItem of cart) {
    if (cartItem.dealItems && cartItem.dealItems.length > 0) {
      for (const dealItem of cartItem.dealItems) {
        const sub = resolveDealComponent(dealItem, menuItems);
        if (sub) consume(sub.id, dealItem.quantity * cartItem.quantity);
      }
    } else {
      consume(cartItem.menuItemId, cartItem.quantity);
    }
  }

  return usage;
}

/**
 * Apply the difference between two carts to stock levels. Items removed during
 * an edit are added back; items added are deducted.
 */
export function applyStockDelta(
  stockItems: StockItem[],
  previousCart: CartItem[],
  nextCart: CartItem[],
  menuItems: MenuItem[],
  assignments: MenuItemStockAssignment[],
): StockItem[] {
  const before = stockUsageForCart(previousCart, menuItems, assignments);
  const after = stockUsageForCart(nextCart, menuItems, assignments);

  const ids = new Set<string>([...before.keys(), ...after.keys()]);
  if (ids.size === 0) return stockItems;

  return stockItems.map(item => {
    if (!ids.has(item.id)) return item;
    const delta = (after.get(item.id) ?? 0) - (before.get(item.id) ?? 0);
    if (delta === 0) return item;
    return { ...item, quantity: Math.max(0, item.quantity - delta) };
  });
}

/*
 * Session display numbering used to live here, derived from a start timestamp.
 * It moved to `lib/sessions.ts` and became a stored `sessionTicket` on the
 * order, because a session that pauses overnight spans hours it does not own,
 * and a timestamp cannot tell the difference.
 */
