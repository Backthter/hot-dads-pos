export interface DealItem {
  /**
   * The component this line refers to. Names used to be the only link, which
   * broke every deal — retroactively, including for stock estimates — the moment
   * a menu item was renamed. Optional only so pre-migration rows still parse;
   * resolution always prefers the id and falls back to the name.
   */
  menuItemId?: string;
  /** Snapshot of the component's name, for display and as the legacy fallback. */
  name: string;
  quantity: number;
}

export interface MenuItem {
  id: string;
  name: string;
  price: number;
  showInOrderMode: boolean;
  category: string;
  dealItems?: DealItem[]; // For deals category - what the deal comprises of
  /**
   * @deprecated Removed from the menu in Phase 1A (ADR-015). Nothing writes it.
   *
   * An ingredient cost typed in by hand, used instead of the one the recipe
   * implies. **It never had a column.** `menu_items` has no
   * `unit_cost_override` and `persistence.ts` neither selects nor writes it, so
   * every override that was ever typed worked in memory and was lost on the
   * next reload — silently, with the item quietly reverting to its recipe cost.
   *
   * It is resolved by removing the feature rather than by adding the column. A
   * menu screen should not invite the thought that price follows cost, and an
   * override belongs at the ingredient rather than at the dish: `StockItem.
   * costPerUnit` is editable in the Stock Editor and is what the recipe reads.
   * The ready-made case the field existed for — a bottled drink, a packet of
   * crisps — is a `pcs` stock item with a cost per unit, assigned like any
   * other ingredient.
   *
   * The field stays on the type and `unitCostFor` still reads it. Gate
   * features, never parsers: in-memory rows and any legacy object still
   * carrying one have to keep parsing, and a `CartItem.unitCost` frozen while
   * an override was live stays exactly as it is (invariant 3).
   */
  unitCostOverride?: number;
  /**
   * Present when this item is an add-on — extra cheese, an extra patty (ADR-031).
   *
   * An add-on is an ordinary menu item on purpose: it has a price, a recipe in
   * Assign Stock and a frozen `unitCost`, so revenue, costing, stock deduction
   * and oversell already handle it and nothing in the analytics knows it is
   * one. `for` lists the item ids it is offered on; absent or empty means every
   * item that is neither a deal nor an add-on. No add-ons on deals, and none on
   * add-ons.
   */
  addOn?: { for?: string[] };
  /**
   * Patties in one of these — 1 single, 2 double (ADR-032).
   *
   * Declared, never inferred from the recipe or the name: a recipe can change
   * its grams without the burger changing size, and a name is a label. Absent
   * means not a burger. On an add-on it is what the add-on puts on its parent
   * burger, so *Extra patty* is 1. Deals have none; theirs come from their
   * components.
   */
  patties?: number;
}

export interface Category {
  id: string;
  name: string;
  order: number;
  /**
   * Marks a category the program itself depends on.
   *
   * Only one exists: `deals`. Deleting it used to take the ability to build a
   * deal with it — the editor for a deal's contents only appeared for items
   * sitting in a category called "Deals", so once it was gone there was no
   * route back to the feature. It can be renamed to whatever the shop calls
   * them; it simply cannot be removed.
   */
  system?: 'deals';
}

export interface CartItem {
  menuItemId: string;
  name: string;
  price: number;
  quantity: number;
  dealItems?: DealItem[]; // For deals - what the deal comprises of
  /**
   * Ingredient cost of ONE of this line, resolved from the recipe and the stock
   * costs in force at the moment the order was taken. Written once at checkout
   * and never recomputed, so historical margin cannot drift when a supplier
   * price or a recipe changes. Undefined on carts and on orders taken before
   * costing existed — which is not the same as zero, and must not be read as it.
   */
  unitCost?: number;
  /** Units the kitchen could not actually make. Demand that exceeded stock. */
  oversoldQuantity?: number;
  /**
   * The `menuItemId` of the line this add-on belongs to. Absent on ordinary
   * lines (ADR-031).
   *
   * An add-on is its own line rather than something folded into its parent's
   * price, so every reader of `price × quantity` stays correct without knowing
   * add-ons exist. Lines are therefore keyed by `(menuItemId, addOnTo)` — see
   * `lineKey` — and *Extra cheese* on a Classic and on a Deluxe are two lines.
   * Its quantity is its own: *2 Classic + 1 Extra cheese* is one cheesy Classic.
   */
  addOnTo?: string;
}

export type OrderStatus = 'preparing' | 'grill' | 'ready' | 'completed' | 'parked';

/** Board statuses a ticket can be moved between via the ticket action menu. */
export type BoardStatus = 'preparing' | 'grill' | 'ready' | 'completed';

export type DiscountKind = 'flat' | 'percent';

export interface Discount {
  kind: DiscountKind;
  /** Rupees when kind === 'flat', percentage points when kind === 'percent'. */
  value: number;
}

export interface Order {
  /** Immutable identity. Never renumbered — used as the order_items foreign key. */
  id: string;
  /** 1..N display sequence, recomputed whenever an order is deleted. */
  seq: number;
  orderNumber: string;
  customerName: string;
  items: CartItem[];
  notes: string;
  status: OrderStatus;
  /** Pre-discount sum of line items. */
  subtotal: number;
  discount?: Discount;
  /** Resolved rupee value of the discount. */
  discountAmount: number;
  /** Percentage rate in force when the order was taken, 0 when tax is off. */
  taxRate: number;
  /** Resolved rupee value of the tax. */
  taxAmount: number;
  /** subtotal - discountAmount + taxAmount */
  total: number;
  timestamp: number;
  editedAt?: number;
  /** How many times this order has been edited after being taken. */
  editCount?: number;
  paid?: 'cash' | 'transfer';

  /**
   * The trading session this order was taken in, stamped at checkout.
   *
   * Membership is stored rather than derived from the timestamp, because a
   * session can pause overnight: everything between last night and this morning
   * falls inside the session's span without belonging to it. Orders taken
   * before sessions existed carry nothing, and are excluded from session-scoped
   * figures rather than guessed into one.
   */
  sessionId?: string;
  /**
   * 1..N within the session, assigned once at checkout and never recomputed.
   * The kitchen's number. `orderNumber` remains the true lifetime sequence.
   */
  sessionTicket?: number;

  /**
   * Voiding replaces deletion. The row stays — it is a historical fact that a
   * sale was rung up and then cancelled — but it leaves the board, is excluded
   * from every revenue figure, and returns its stock. Without this, yesterday's
   * takings change whenever someone tidies the board, and the stock ledger keeps
   * a deduction whose order no longer exists.
   */
  voidedAt?: number;
  voidReason?: string;

  /**
   * When the ticket entered each stage. Nullable because they are stamped going
   * forward only — nothing can be back-filled — and because a ticket can skip
   * stages. These are what make kitchen throughput measurable at all.
   */
  grilledAt?: number;
  readyAt?: number;
  completedAt?: number;

  /**
   * Patties of this ticket on the grill, when only some of them fit (Phase 3,
   * ADR-039). **Absent on a grill ticket means all of it** — which is every
   * ticket put on the grill before this existed, and every one that fitted
   * whole. Cleared when the ticket leaves the grill. A count, not a flag,
   * because a grill that takes two of a ticket's three patties is what
   * actually happens at the stall.
   */
  grillLoaded?: number;
}

/**
 * A trading event — a market, a festival, a private booking.
 *
 * An event is a container for one or more sessions and nothing else: it holds
 * no orders of its own. Most events are a single session, but a three-day
 * market run as three separate services needs one event and three sessions, and
 * the alternative — inferring the grouping from dates — cannot tell that apart
 * from three unrelated markets in the same week.
 *
 * An event may exist before any of its sessions do, and an event of one session
 * is legitimate when a person declares it (ADR-020). What it may not be is
 * invented by the program to make a basis available — that is still refused,
 * and ADR-018 stands alongside ADR-020 rather than under it.
 *
 * There is no `status` field here on purpose. Status is derived from the
 * sessions by `eventStatus` in `src/app/lib/sessions.ts`; storing it would be a
 * second source of truth that drifts the first time somebody resumes a session,
 * which is the class of problem invariant 4 exists to prevent.
 */
export interface TradingEvent {
  id: string;
  name: string;
  /**
   * When the market is *meant* to run. Optional, and only ever a plan — the
   * sessions are the record.
   *
   * What an event actually spans comes from its sessions and nothing else, as
   * it always has: `eventGroups` reads `startedAt` and `endedAt` off the
   * members, `spanOf` measures the members, and every figure scoped to an event
   * resolves through them. These two fields are never consulted for any of
   * that, and a plan that says Saturday to Monday over sessions that ran Friday
   * and Saturday is a wrong plan, not a wrong event.
   *
   * They exist so an event can be created on Thursday for Saturday — before any
   * session exists to say when it ran — and so the manager can sort and label a
   * `planned` event that has nothing to measure yet. Said this plainly because
   * the next reader will assume they are the truth; deriving membership or a
   * window from them re-introduces exactly the guess invariant 4 exists to
   * prevent.
   */
  plannedStart?: number;
  plannedEnd?: number;
  /** Where it is held. Display and recognition only; nothing computes on it. */
  venue?: string;
  /** Free text about the event. Whatever the shop wants to remember. */
  notes?: string;
  createdAt: number;
}

export type TradingSessionStatus = 'active' | 'paused' | 'ended';

/**
 * One service. Starting a session renumbers its tickets from 1 for the kitchen,
 * and — far more usefully — gives every order, cost and stock movement taken
 * during it a common key, which is what makes per-event analytics possible.
 *
 * Sessions are saveable and resumable because a market day is not a calendar
 * day: it pauses overnight and picks up in the morning, and any model that
 * derives membership from a start timestamp gets the second morning wrong.
 */
export interface TradingSession {
  id: string;
  /** Set when this session has been grouped into an event. */
  eventId?: string;
  name: string;
  status: TradingSessionStatus;
  startedAt: number;
  /** Set when the session was ended for good. Paused sessions have no end. */
  endedAt?: number;
  /**
   * Highest ticket number issued so far. Resuming continues from here rather
   * than restarting, so no two tickets in one session share a number.
   */
  ticketCounter: number;
  /**
   * Total milliseconds the session spent paused. Subtracted from elapsed time
   * so revenue per trading hour is not diluted by the night in between.
   */
  pausedMs: number;
  /** When the current pause began. Only set while status is `paused`. */
  pausedAt?: number;
  notes?: string;
}

/**
 * @deprecated Superseded by `CostBasis` in Phase 1A (ADR-012).
 *
 * Kept because rows written before that phase carry it, and it is the only
 * record of how a cost was filed under the old model. Nothing new is filed as
 * a kind; the migration reads it once to offer those rows for re-filing.
 */
export type CostKind = 'fixed' | 'variable';

/**
 * How a cost scales — what it is charged *per*.
 *
 * The old model had two answers, fixed and variable, and neither said what a
 * variable cost varied with. Break-even then divided a typed rupee total by
 * revenue-so-far and treated the result as a rate, so the target moved as sales
 * came in: log Rs 200 of boxes in the morning and the day's break-even was one
 * number at ten o'clock and another at four, on identical facts. A basis says
 * what the amount is charged per, and that is what makes it resolvable to money
 * for a period rather than guessed from whatever has sold so far. See ADR-012.
 */
export type CostBasis =
  | 'per-session'   // paid once per service: pitch fee, a staff shift
  | 'per-event'     // paid once for the whole event: a three-day market pitch
  | 'per-order'     // scales with tickets: bags, receipt roll, cutlery
  | 'per-unit'      // scales with items sold
  | 'per-revenue';  // a true percentage: delivery commission, card fees

/**
 * Which menu items a `per-unit` cost is charged against (ADR-022).
 *
 * A category is stored by **id**, not by name, even though `MenuItem.category`
 * holds a name — the two are joined through `Category.name` at the moment the
 * cost is resolved. Storing the name here instead would look tidier and would
 * break silently: renaming a category rewrites `MenuItem.category` on every
 * item (`useMenu.renameCategory`) and would not rewrite this, so the cost would
 * quietly stop matching anything and the items it paid for would get cheaper
 * overnight with nothing on screen to say why.
 *
 * Resolution is against the item's category **now**, not the one it was in when
 * the cost was logged. That is deliberate: this is a standing rule the shop
 * typed — *boxes are a burger cost* — and moving an item into Burgers is a
 * statement that it now takes a box. It is not a frozen sale figure, so
 * invariant 3 does not govern it; what invariant 3 protects is
 * `CartItem.unitCost`, which this never touches.
 */
export type CostAppliesTo =
  | { kind: 'items'; ids: string[] }
  | { kind: 'category'; id: string };

/**
 * A cost the POS cannot observe: stall fee, staff, fuel, packaging.
 *
 * Ingredient cost comes from the stock ledger and needs no typing. Everything
 * else has to be logged by hand, so this is deliberately a short form.
 *
 * The basis is not bookkeeping pedantry — break-even revenue is committed costs
 * ÷ contribution margin, and filing a per-ticket cost as a flat one inflates
 * both sides of that division silently.
 */
export interface CostEntry {
  id: string;
  /** The session in force when it was logged. Undefined for out-of-session costs. */
  sessionId?: string;
  /**
   * An event this cost belongs to as a whole.
   *
   * Some costs are not a session's: the pitch fee for a three-day market is
   * paid once, for the market, and splitting it across the three days by hand
   * is both tedious and wrong. Attaching it to the event lets event-level
   * profit be worked out without pretending it happened on a particular
   * afternoon. A cost carries a session id or an event id, never both.
   */
  eventId?: string;
  /**
   * Always positive — this is a cost, the sign is implied.
   *
   * **The unit depends on `basis`, and this is the only field in the app whose
   * meaning does.** Rupees for `per-session`, `per-event`, `per-order` and
   * `per-unit`; percentage points for `per-revenue`.
   *
   * It is not two fields because the four rupee bases would then need a rate
   * column that is null on all of them, and the one percentage basis a rupee
   * column that is null on it — a shape where every row has a hole in it, and
   * where "no amount recorded" and "an amount of zero" stop being tellable
   * apart for whichever column happens to be the empty one. Invariant 2 is
   * about exactly that distinction, so the field stays single and the basis
   * says how to read it. Nothing may total these amounts across bases: Rs 4 a
   * ticket and 18% of sales are not addable, and code that adds them produces a
   * plausible number that is not money.
   */
  amount: number;
  note: string;
  /**
   * What the amount is charged per. Required — an amount with no basis cannot
   * be resolved to money for a period.
   *
   * `per-event` requires `eventId` to be set: the amount is paid once for the
   * whole event, so a per-event cost with no event is an amount attached to
   * nothing. That is asserted at the write sites rather than assumed, in
   * `assertCostEntry` (`src/app/lib/sessions.ts`).
   */
  basis: CostBasis;
  /**
   * Which menu items this cost is charged against. Absent means all of them.
   *
   * **Only meaningful for `per-unit`** — a period cost has no item to attach
   * to, and the other three rate bases were considered and rejected (ADR-022).
   * `assertCostEntry` refuses it on any other basis at the write sites; the
   * load path drops it instead of throwing, the same way a per-event cost with
   * no event is demoted rather than fatal.
   *
   * Absent is not the same as `{ kind: 'items', ids: [] }`. Absent means "every
   * item", which is what a cost with no target has always meant; an empty list
   * means "these items, of which there are none", and resolves to nothing. That
   * is invariant 2's distinction — the flattering reading of a missing value is
   * the one that must not happen by default — so nothing here ever defaults an
   * absent target to an empty one.
   */
  appliesTo?: CostAppliesTo;
  /**
   * @deprecated The pre-Phase-1A fixed/variable model (ADR-012).
   *
   * Present only on rows written before the migration. Never set on a new
   * entry, never read by any figure: it survives so the migration can show a
   * shop what a row used to say while asking where it really belongs, and so
   * that the pre-migration interpretation of historical rows stays recoverable.
   */
  kind?: CostKind;
  timestamp: number;
}

export interface ParkedSession {
  id: string;
  label: string; // A, B, C, etc. — or the order number for edit sessions
  cart: CartItem[];
  notes: string;
  lastModified: number;
  discount?: Discount;
  /**
   * Set when this session is an in-progress edit of an existing order. The order
   * keeps its own status and board position throughout; this is the only marker
   * that it is being edited, so the two can never disagree.
   */
  editingOrderId?: string;
}

export interface StockItem {
  id: string;
  name: string;
  /** Held in the item's base unit: pcs, g or ml. */
  quantity: number;
  unit: string;
  lowStockThreshold: number;
  /**
   * Cost of one base unit. Maintained two ways, deliberately: it can still be
   * typed in by hand from the item editor, and it is recalculated as a moving
   * average whenever stock is received with a delivery cost attached. Receipts
   * win, because they are measured rather than remembered.
   */
  costPerUnit: number;
  /** Set when costPerUnit last came from a receipt rather than being typed in. */
  costUpdatedAt?: number;
  /** 1 packet = this many base units. Undefined when the item has no packet. */
  packetSize?: number;
  /** What a packet is called for this item — Packet, Crate, Tray. */
  packetLabel?: string;
  /**
   * What one packet costs.
   *
   * Receiving N packets then implies the delivery cost without anyone typing
   * it, which is the ordinary case. The per-lot cost field stays as a manual
   * override for the delivery that came in at a different price.
   */
  packetCost?: number;
  /** Key into the stock icon library. */
  iconId?: string;
  /**
   * A named portion, for something counted in the kitchen but bought by
   * weight: beef mince held in grams, portioned as 130 g patties. `size` is
   * in base units per portion.
   *
   * A lens for entry and display only (ADR-038). Stock is still held and
   * costed in the base unit, and the ledger never sees a portion. A recipe row
   * typed as *1 patty* is stored as 130 g, so changing the size later does not
   * rewrite any recipe — a recipe keeps its grams.
   */
  portion?: { label: string; size: number };
}

/**
 * Why a line was written.
 *
 * `correction` and `reversal` look alike on the shelf and mean opposite things
 * (ADR-016). A **correction** is a person saying the shelf disagrees with the
 * book: a measurement, carrying no cost, of stock that was already there. A
 * **reversal** is the program undoing something it did: bookkeeping, never a
 * purchase and never a count. Reading one as the other is how an undone
 * delivery went on being counted as money spent.
 */
export type StockMovementReason =
  | 'added'       // typed in by hand
  | 'packet'      // added as N packets
  | 'sold'        // consumed by an order
  | 'returned'    // given back when an order was edited down
  | 'waste'       // spillage, spoilage
  | 'correction'  // manual fix
  | 'reversal'    // the program undoing itself — bookkeeping, never an event
  | 'edit'        // amount changed from the stock editor
  | 'drained'     // deliberately emptied — end of a market, a spoiled batch
  | 'stocktake';  // set during a count

/** What a movement was caused by. `referenceId` is always an immutable id. */
export type MovementReferenceType = 'order' | 'movement' | 'stocktake';

/**
 * One line in a stock item's ledger. Every change to `quantity` writes one.
 *
 * The ledger is append-only. Nothing ever deletes a row: reversing a movement
 * appends a compensating one pointing back at it via `referenceId`. Historical
 * stock levels cannot be reconstructed if lines can vanish, and undo/redo is
 * free to be reworked as long as it respects that.
 */
export interface StockMovement {
  id: string;
  stockItemId: string;
  /** Signed change in base units. */
  delta: number;
  /** Level after the change, so history reads correctly even if items are edited later. */
  resulting: number;
  reason: StockMovementReason;
  /** Order number, packet count, or a short free note. Display only. */
  note?: string;
  /** What caused this — never a display string like an order number. */
  referenceType?: MovementReferenceType;
  /** The immutable id of the cause: order.id, or the movement being reversed. */
  referenceId?: string;
  /** Cost of one base unit for a receipt. Absent on consumption. */
  unitCost?: number;
  /** What the whole delivery cost, as typed in. */
  totalCost?: number;
  /**
   * Set on the reversal, and on the line it reverses, so both can be hidden.
   *
   * Set centrally, in `buildMovement` for the reversal itself and in
   * `useStock`'s append path for the row it points at — never at a call site
   * (ADR-016). Because both halves carry it, a reader excluding reversed rows
   * needs no pairing logic and stays correct when the ledger cap trims one half
   * away. This is the one mutable field on a movement; see invariant 1.
   */
  reversed?: boolean;
  timestamp: number;
}

/**
 * End-of-day stock level per item. Written on the first launch of each day so
 * historical inventory value never depends on replaying the entire ledger.
 */
export interface InventorySnapshot {
  /** Local date, YYYY-MM-DD. One row per item per day. */
  date: string;
  stockItemId: string;
  quantity: number;
  unitCost: number;
  value: number;
}

/**
 * A sale that the stock on hand could not support, recorded at the moment it
 * happened. This is a direct measurement of censored demand — normally it has
 * to be inferred from suspicious runs of zeroes.
 */
export interface OversellEvent {
  id: string;
  menuItemId: string;
  menuItemName: string;
  quantity: number;
  /** The ingredient that had run out, when one was identifiable. */
  bottleneckStockItemId?: string;
  orderId?: string;
  timestamp: number;
}

export interface MenuItemStockAssignment {
  menuItemId: string;
  stockItemId: string;
  quantityPerItem: number;
}
