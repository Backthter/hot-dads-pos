# The domain

What the words mean, and where each one is defined in code.

Most of this already existed as doc comments on the types themselves. Those
comments are the primary source and stay where they are — they are read at the
point of use, which is where they do the most good. This file consolidates them
so that a reader who has never opened the tree can follow a conversation about
it, and so that concepts which live across several files have somewhere to be
described whole.

Every type in this document is declared in **`src/app/types.ts`** unless stated
otherwise. The SQLite shape of each is in **`src/db/schema.ts`**, and the
translation between the two is **`src/db/persistence.ts`**.

---

## Order

`Order` · `src/app/types.ts` · table `orders` + `order_items`

A completed sale. It is created at checkout and never deleted (ADR-002).

It carries three different numbers, and they are not interchangeable:

- **`id`** — immutable identity, never renumbered, used as the `order_items`
  foreign key and as `referenceId` on the stock movements the order caused.
- **`seq` / `orderNumber`** — the lifetime sequence, 1..N across all trading.
  Recomputed by `renumberOrders` when an order is voided, so the live orders run
  without gaps. Voided orders keep whatever number they had.
- **`sessionTicket`** — the kitchen's number within the current service, 1..N,
  assigned once at checkout and never recomputed.

An order's money fields record what was in force at the time: `taxRate`,
`discountAmount` and each line's `unitCost` are frozen (invariant 3). `total` is
`subtotal − discountAmount + taxAmount`. Tax is not revenue; `orderMoney` in
`src/app/analytics/metrics.ts` keeps `netRevenue` and `collected` apart for
exactly that reason.

`grilledAt`, `readyAt` and `completedAt` are stamped the *first* time a ticket
reaches each stage. First, not last — a ticket bounced back to Preparing and
forward again should not read as having been cooked twice as fast. They are
nullable because they are stamped going forward only and nothing can be
back-filled, and they are what makes kitchen throughput measurable at all.

`OrderStatus` is where the ticket sits: `preparing`, `grill`, `ready`,
`completed`, or `parked`. `BoardStatus` is the subset a ticket can be dragged
between.

**Voiding** sets `voidedAt` and `voidReason`. The row stays, the ticket leaves
the board, the ingredients go back, and every money figure excludes it.

---

## Add-on

`MenuItem.addOn` · `CartItem.addOnTo` · `lineKey`, `addOnsFor`, `groupLines`,
`withLineAdded`, `withLineRemoved` in `src/app/lib/orders.ts`

An extra that goes on something else — extra cheese, an extra patty. **It is an
ordinary menu item, flagged** (ADR-031): its own price, its own recipe in Assign
Stock, so revenue, costing, stock and oversell need nothing new and nothing in
the analytics knows it is one. It appears as its own row wherever items are
listed — Business, Bought together, the orders explorer, the export.

- **Offered on** — `addOn.for`, a list of menu item ids. Absent or empty means
  every item that is neither a deal nor an add-on. Never on a deal, never on an
  add-on.
- **Sold as its own line**, attached to its parent by `addOnTo` (the parent
  line's `menuItemId`). A line is identified by `lineKey` = item + parent, so the
  same cheese on a Classic and on a Deluxe is two lines. Its quantity is its own:
  *2 Classic + 1 Extra cheese* is one cheesy Classic, and the ticket cannot say
  which (`OPEN.md`).
- Taking a parent line to zero takes its add-ons with it, in the same undo step;
  taking it from 2 to 1 does not.
- Not on the item grid. Tapping a burger's line in the cart shows a chip per
  add-on on offer. The ticket, the printout and the cart draw add-ons under their
  burger through `groupLines`.

## Patties, and the tally

`MenuItem.patties` · `ticketTally`, `sumTallies`, `describeTally` in
`src/app/lib/orders.ts`

**Patties** is how many patties are in one of an item — declared in Settings,
never inferred (ADR-032). Absent is not a burger. An add-on can carry it.

**The tally** is what the grill has to make: items (deals expanded, add-ons not
counted), burgers, and burgers by size. An add-on's patties land on its parent's
burgers one burger at a time. Shown under each ticket, in each board section's
header, and above the pay buttons in Take order — `7 items · 3 burgers — 1
single, 2 double`. It reads the **current** menu: a kitchen display, not a
historical figure, so it is never stored.

**Grill load (Phase 3, ADR-039).** A ticket's load is its patties — Σ size ×
count over the tally (`grillLoad`): a Meal Deal of two doubles is 4, a Classic
with an extra patty is 2, fries are 0. The grill's capacity is **patties that
fit** (`grillPatties`, default 8, in Settings); the header reads *6 / 8 patties*.
When a ticket does not fit whole, the Grill target says *2 of 3 fit — put 2 on*
and releasing puts those on: the ticket is on the grill with
`Order.grillLoaded = 2` and shows **2/3 on**; tapping that puts on as many more
as fit. **Absent `grillLoaded` on a grill ticket means all of it.** Leaving the
grill clears it. With no room, the target reads *Grill full* and is disabled; a
ticket with no burgers always fits. The old ticket-count setting
(`grill_capacity`) is still stored and read by nothing.

---

## Cart item

`CartItem` · `src/app/types.ts` · table `order_items`

One line: a menu item, a quantity, the price it was sold at. The same shape
serves a cart being built and a line on a finished order — which is what lets an
order be pulled back into the ordering panel for editing without a second type.

`unitCost` is the ingredient cost of **one** of this line, resolved from the
recipe and the stock costs in force at the moment the order was taken. Written
once, never recomputed (invariant 3). `undefined` on carts, and on orders taken
before costing existed — which is not the same as zero and must not be read as
it (invariant 2).

`oversoldQuantity` is how many of this line the kitchen could not actually make.

---

## Parked session

`ParkedSession` · `src/app/types.ts` · tables `parked_sessions` +
`parked_session_cart_items`

An order in progress. The stall runs several at once — labelled A, B, C — so a
customer who is still deciding does not block the queue. A parked session owns
its cart, its notes and its discount together, which is why one snapshot of the
parked list covers every change that can be made in the ordering panel.

`editingOrderId` is set when this session is an in-progress **edit** of an
already rung-up order. The order keeps its own status and board position
throughout; this field is the only marker that it is being edited, so the two
can never disagree. Deleting an edit session cancels the edit — it never deletes
the order behind it.

Note the collision of vocabulary: a *parked* session is an unfinished order, and
a *trading* session is a service. They are unrelated, and both are called
"session" in the code. Trading sessions are always `TradingSession`.

---

## Trading session

`TradingSession` · `src/app/types.ts` · table `trading_sessions` ·
logic in `src/app/lib/sessions.ts`

One service. Starting a session renumbers the kitchen's tickets from 1 and — far
more usefully — gives every order, cost and stock movement taken during it a
common key, which is what makes per-event analytics possible.

Status is `active`, `paused` or `ended`. Only one session can be active at a
time; starting a second pauses the first rather than refusing, because the till
must never be blocked by a session somebody forgot to close.

Sessions are pausable and resumable because a market day is not a calendar day:
it stops at dusk and picks up in the morning. `pausedMs` banks the total time
spent paused, and `sessionTradingMs` deducts it, so a session that ran four
hours on Saturday and four on Sunday traded for eight and not for thirty-two.

`ticketCounter` is the highest ticket issued so far. Resuming continues from
there rather than restarting, so no two tickets in one session share a number.

A session can be **started into an event** — an existing one, a new one named on
the spot, or none. None is the default and the common case: most days are just
days, and a picker that demands an answer every morning gets dismissed every
morning. A session can also be moved into an event, or out of one, afterwards
(`moveSessionToEvent`), which is what makes a three-day market groupable while
it is still running rather than only once it is over.

Membership is stored on the order, never derived from the session's span
(invariant 4).

---

## Trading event

`TradingEvent` · `src/app/types.ts` · table `trading_events`

A container for sessions: a market, a festival, a private booking. It holds no
orders of its own. Most events are a single session; a three-day market run as
three services is one event and three sessions.

The grouping is stored rather than guessed, because dates cannot tell three days
of one market apart from three unrelated markets in the same week.

**An event may exist before any of its sessions do** (ADR-020). It is created
directly, or by grouping sessions after the fact, or by a session being started
into it. The three routes produce the same row.

### The plan is not the record

`plannedStart`, `plannedEnd` and `venue` are optional, and the first two are
**only ever a plan**. What an event actually spans still comes from its
sessions, exactly as it always has: `eventGroups` reads the members' timestamps,
`spanOf` measures the members, and every figure scoped to an event resolves
through them. Nothing consults the planned dates for any of that.

They exist so an event can be created on Thursday for Saturday — before any
session exists to say when it ran — and so the manager can sort and label
something that has not traded. A plan that says Saturday to Monday over sessions
that ran Friday and Saturday is a wrong plan, not a wrong event.

Said at length because the next reader will assume they are the truth. Deriving
membership or a reporting window from them re-introduces exactly the guess
invariant 4 exists to prevent.

### Status is derived

`eventStatus(event, sessions)` in `src/app/lib/sessions.ts` returns one of three
words, and there is no column behind it:

| Status | When |
|---|---|
| `planned` | no sessions |
| `active` | at least one session is active **or paused** |
| `ended` | it has sessions and all of them have ended |

Paused counts as active because a market that stops at dusk and picks up in the
morning is still running; calling it ended overnight is the calendar-day mistake
invariant 4 was written against.

Storing the status would create a second source of truth that drifts the first
time somebody resumes a session inside an ended event — the sessions would say
one thing and the column another, with nothing to say which was right.

### An event of one

One session is enough, **when a person declares it** (ADR-020). A Saturday
market run as one service is one event and one session, and saying so is what
lets the pitch fee be charged to the market rather than to the day.

This complements ADR-018 and does not supersede it. What ADR-018 forbids is *the
program* inventing an event so a basis stops being disabled; a person naming one
is a different act. Read the two entries together — both stand.

**A real event of one and a lone ungrouped session are presented similarly and
are not the same thing.** `eventGroups` reports `grouped: true` and the event's
id for the first, and `grouped: false` and the *session's* id for the second.
`ResolvedScope.eventId` is the honest test in code, and the manager distinguishes
them visibly: events are listed as events with a status, and ungrouped sessions
sit in a section headed **Not in an event**.

### Events are never auto-deleted

Detaching the last session used to delete the event. It does not now (ADR-021):
a session-less event is what "created Thursday for Saturday" produces, and it is
also what correcting a mis-grouping produces one keystroke before the right
sessions go back in. Removal is explicit, through `deleteEvent`, and undoable.

`deleteEvent` **refuses while a cost is filed against the event itself**. A
`per-event` cost carries the event id and nothing else, so deleting the event
would leave the amount pointing at a row that is gone — invisible to
`costsForEvent` and to every event figure, and correct-looking wherever it was
typed.

### `eventGroups` and `allEvents`

Two functions over the same data, answering different questions. They must not
be merged.

- **`eventGroups(events, sessions)`** — *what can be reported on*. Every event
  **that has sessions**, plus each ungrouped session presented as an event of
  one, so reporting "by event" covers sessions nobody bothered to group.
  Session-less events are excluded, which is what keeps them out of
  `ScopePicker`: there is nothing to report on a period that has not traded.
  It never returns a group with zero sessions, and several consumers depend on
  that — they index `group.sessions[0]` or hand the list to `spanOf`.
- **`allEvents(events, sessions)`** — *what events exist*. Every event,
  session-less ones included, each with its members, its derived status, and its
  real span or `null`. This is the manager's list. Ungrouped sessions are not in
  it, because they are not events; `ungroupedSessions` is that list.

---

## Cost entry

`CostEntry` · `src/app/types.ts` · table `cost_entries`

A cost the POS cannot observe: stall fee, staff, fuel, packaging. Ingredient
cost comes from the stock ledger and needs no typing, so this is deliberately a
short form.

`basis` says what the amount is charged **per**, and is the field the rest of
the money model turns on (ADR-012):

| Basis | Paid | Example |
|---|---|---|
| `per-session` | once per service | pitch fee, a staff shift |
| `per-event` | once for the whole event | a three-day market pitch |
| `per-order` | with every ticket | bags, receipt roll, cutlery |
| `per-unit` | with every item sold | a portion cup |
| `per-revenue` | as a true percentage | delivery commission, card fees |

`amount` is **rupees for the first four bases and percentage points for
`per-revenue`**. It is the only field in the app whose meaning depends on a
sibling field, and it is one field rather than two because a rupee column and a
rate column would each be null on most rows — which stops "no amount recorded"
from being tellable apart from "an amount of zero", and that distinction is
invariant 2.

Amounts are commensurable *within* a basis and nowhere else. Two per-ticket
costs of Rs 4 and Rs 2 are Rs 6 a ticket; Rs 6 a ticket and 18% of sales have no
sum. `costSummary` in `src/app/analytics/metrics.ts` therefore returns a total
per basis, and its `total` is the rupees actually committed — `per-session` plus
`per-event` — because a rate becomes money only once the period's tickets, units
or revenue are known.

The predecessor was `kind: 'fixed' | 'variable'`, which never said what a
variable cost varied with; ADR-012 records what that cost. The column is
retained on historical rows and the field survives on the type as deprecated, so
what a row used to say stays recoverable. Nothing writes it.

A cost carries a **session id or an event id, never both**. Some costs are not a
session's — the pitch fee for a three-day market is paid once, for the market,
and splitting it across three days by hand is both tedious and wrong. Attaching
it to the event lets event-level profit be worked out without pretending it
happened on a particular afternoon. A cost entered outside any session carries
neither, and counts only towards date-scoped figures.

`basis: 'per-event'` **requires** `eventId`. It is asserted at the write sites
by `assertCostEntry` in `src/app/lib/sessions.ts` rather than assumed: a
per-event cost with no event is an amount attached to nothing, invisible to
every event figure and correct-looking on the form that created it. The load
path demotes such a row to `per-session` instead of throwing, because a shop
with one malformed row still has to be able to open its till.

### What a `per-unit` cost is charged against

`appliesTo` names the menu items a `per-unit` cost rides on — a list of item ids
or a single category. **Absent means every item**, which is what every row
written before Phase 1C-ii-b means, so there was nothing to migrate.

It exists because most per-unit costs are not per-*every*-unit: a burger box is
a burger cost, a portion cup is a chips cost, a lid is a drink cost. Charging
one against everything understates the margin of whatever does not incur it and
overstates the margin of whatever does. On a menu spanning a Rs 350 burger and a
Rs 50 bottle of water, Rs 12 of packaging is 3% of one and 24% of the other.

Three properties, each of which is a distinction something would otherwise
collapse:

- **`per-unit` only.** A cost charged once for a service, or per ticket, or as a
  share of takings, has no item for the amount to be divided by. Asserted at the
  write sites; dropped on load, like the per-event demotion above (ADR-022).
- **A category is stored by id**, while `MenuItem.category` holds a *name*. The
  join happens in `salesMix` and nowhere else. Storing the name would read more
  naturally and break silently — renaming a category rewrites every item's
  category and would not rewrite the cost.
- **Absent is not empty.** Absent is every item; `{ kind: 'items', ids: [] }` is
  these items, of which there are none. Everything unreadable — an older build's
  row, malformed JSON, an unknown kind — reads as *absent*, never as a target of
  nothing, because that is the reading which cannot silently shrink a figure.

Resolution is against the category an item is in **now**, not the one it was in
when the cost was logged. Moving an item into Burgers is the shop saying it now
takes a box. Invariant 3 does not govern this — what invariant 3 freezes is
`CartItem.unitCost`, a fact about a past transaction, which this never touches.

---

## Stock item

`StockItem` · `src/app/types.ts` · table `stock_items`

Something on the shelf. Quantity is always held in the item's **base unit** —
`pcs`, `g` or `ml` — so the arithmetic never has to reason about mixed units.
Larger units (`kg`, `L`) exist only for typing in and for display; `toBase` and
`formatQuantity` in `src/app/lib/inventory.ts` do the conversion at the edges.

**One quantity field (Phase 2).** Every amount is typed into one field,
`QuantityField` (`src/app/inventory/QuantityField.tsx`), read by
`parseQuantity`: `1.5kg`, `250 ml`, `2 L`, or a bare number in the item's own
unit. A line under it says what will be stored (*= 1,500 g*). A unit from the
wrong family (`2 kg` on a pcs item) is an error, never a conversion, and a
negative is an error. The **family** — weight, volume or count — is chosen only
when the item is made; after that, kg is a way of typing grams.

**Portion (Phase 2, ADR-038).** `StockItem.portion` — `{ label, size }`, size in
base units — names an amount of something bought by weight: beef mince in grams,
portioned as 130 g **patties**. A lens for entry and display only: the shelf
reads *4.2 kg — about 32 patties* (`formatWithPortion`, floored), and any
quantity field takes `2 patties`. Stock, cost and the ledger never see it. A
count item has no portion; a piece is its own.

**No recipe (Phase 2).** `itemsWithoutRecipe` — a menu item that is not a deal
and has nothing assigned. It sells without touching the shelf and cannot be
costed. One list behind four surfaces: the Recipes badge, the *No recipe*
warning in Settings (a chip in the item's row) and on the Take order item tile (a
tab that is the tile's top-right corner — both open Recipes on the item), and
the Inventory home tile's *N menu items have no recipe*. Add-ons are on it when they have no
recipe; deals never are.

`costPerUnit` is the cost of one base unit, maintained two ways on purpose. It
can be typed in by hand from the item editor, and it is recalculated as a moving
average whenever stock is received with a delivery cost attached: what is
already on the shelf at the old cost, plus what just arrived at the new one, over
the combined quantity. Receipts win, because they are measured rather than
remembered. `costUpdatedAt` records when a receipt last set it.

**Where an item is worked on (1G, ADR-034).** Inventory's first tab is the
**Shelf** (it was *Add Stock*). Tapping an item opens its **item sheet**,
`src/app/inventory/ItemSheet.tsx`, with four segments: **Add** (a delivery,
by amount or packet, with its cost), **Use up** (`waste`, or *Fix the number*
— a `correction`), **Count** (a one-line `stocktake`), and **Edit** (name,
icon, threshold, cost per unit, packet, portion), with *Empty
to zero* and *Delete item* in a separate danger area. Whole-shelf actions are
the Shelf header's: *New item*, *Count everything*, *Reorder*, and *Empty
everything…* under ⋯. The old Manage, Packets and Drain screens are gone; the
concepts are not.

**Empty is not delete.** *Empty to zero* writes the shelf off as `drained`
movements, valued as a loss, and the item stays at 0; *Delete item* removes
the item and its recipe links. The stored reason is still `drained`; it reads
**Emptied** everywhere it is shown.

---

## Packet

`StockItem.packetSize` / `packetLabel` / `packetCost`

The unit stock actually arrives in — a crate of buns, a tray of eggs. One packet
is `packetSize` base units, and `packetLabel` is what this shop calls it.

`packetCost` is what one packet costs, which means receiving N packets implies
the delivery cost without anyone typing it — the ordinary case. The per-lot cost
field on the receipt form stays as a manual override for the delivery that came
in at a different price.

A packet is set in the item sheet's **Edit** segment, saved with the rest of
the item (there is no Packets screen since 1G).

---

## Stock movement

`StockMovement` · `src/app/types.ts` · table `stock_movements`

One line in an item's ledger. Every change to `quantity` writes one. The ledger
is append-only (invariant 1).

- **`delta`** — signed change in base units.
- **`resulting`** — the level after the change. This is what makes a past level
  readable directly off the last line at or before a moment, with nothing to
  accumulate and no drift from summing rounded deltas.
- **`reason`** — `added`, `packet`, `sold`, `returned`, `waste`, `correction`,
  `reversal`, `edit`, `drained` (shown as **Emptied**) or `stocktake`. The
  distinction matters:
  `consumptionRate` counts only `sold` and `waste`, or restocking would read as
  consumption, and a **purchase is a receipt** — `added` and `packet`, nothing
  else (ADR-014). `stockPurchasesValue` is the only place that decides this, and
  `foodCost` calls it rather than keeping a second list; when it kept its own,
  it counted `correction` too and the two figures disagreed about the same
  delivery.

  **`correction` and `reversal` are not the same event** (ADR-016), though they
  look alike on the shelf:

  - A **correction** is a person saying the shelf disagrees with the book. It is
    a *measurement* of stock that was already there, it carries no cost, and it
    is not money moving. Under ADR-014 it is definitively not a purchase.
  - A **reversal** is the program undoing itself. It is *bookkeeping*, and it
    should be read as neither a purchase nor a count. It shows as **"Undone"**,
    which is what the user did.

  One word for both is what let an undone delivery go on being counted as money
  spent: the original stayed a purchase and the line cancelling it, being a
  correction, counted as nothing.
- **`referenceType` / `referenceId`** — what caused this. `referenceId` is
  always an immutable id: `order.id`, or the id of the movement being reversed.
  Never a display string like an order number. A reversal always carries
  `referenceType: 'movement'` and the id of the row it cancels; so does the line
  a redo appends, pointing at the original it restores.
- **`unitCost` / `totalCost`** — present on receipts, absent on consumption. A
  redo carries the original's, so a restored delivery is a receipt again rather
  than a costless line the purchase figures cannot see.
- **`reversed`** — set on a reversal and on the line it reverses, so the pair
  can be hidden from the activity list without either row leaving the ledger.
  This is the one field that may change on a row already on disk.

  It is set **centrally** (ADR-016) — by `buildMovement` for the reversal
  itself, and by `postMovements` for the row it points at — never at a call
  site. Because both halves carry it, a reader excluding reversed rows needs no
  pairing logic. That matters more than it sounds: the ledger caps at 20,000
  lines and a trim drops the oldest, so a reversal routinely outlives the row it
  reverses. An orphaned half is still marked and still excluded, where a rule
  that matched a negative row against a prior positive one would see a live
  line.

**Who reads what.** `effectiveMovements` drops reversed rows and every
*economic* figure reads through it — purchases, food cost, shrinkage, dead
stock, consumption rate. Historical *levels* do not: `ledgerLevelsAt` reads
every row, because a reversal genuinely moved the shelf and `resulting` records
where it left it. Convention 6 and ADR-017: **effective for economics, every row
for levels.**

**Stock history.** History · Stock in Analytics (1C-iv) hides reversed pairs by
default, with a **Show undone** toggle; the item sheet's *Recent* (1G) shows only
an item's last five standing lines and links to the Inventory History tab, which
lists every row, reversed ones included. The ledger stays append-only, but add / remove / add is one
event that did not stand, not three deliveries. On History · Stock a line that is
half of a pair offers its partner (*Show what this undid* / *Show what undid
this*), found by adjacency on `referenceId`, and shows the two on their own.
History · Stock filters with the shared condition language through
`stockFields`; its Cost column is receipts only, `—` for an unpriced one.

---

## Assignment (the recipe)

*Shown as **Recipes** in Inventory since 1G (it was Assign Stock). Ingredients
are chosen from `StockPicker`, a grid of the shelf; items with no recipe are
listed first with a* No recipe *badge (ADR-033).*

`MenuItemStockAssignment` · `src/app/types.ts` · table `stock_assignments`

"One of this menu item uses this much of this stock item." Together, the
assignments for a menu item are its recipe.

`requirementsFor` in `src/app/lib/inventory.ts` flattens a menu item into stock
requirements, expanding deals through their components — so a deal containing
two burgers requires twice everything a burger does. A deal can also carry
assignments of its own, for the things that belong to the deal rather than to
its contents: a bag, a napkin, a tray.

A row's quantity is always stored in base units. Typed as *1 patty* against an
item with a portion, it is saved as 130 g — so changing the patty to 145 g
later changes no recipe. **A recipe keeps its grams** (ADR-038).

---

## Deal

`MenuItem.dealItems` / `DealItem` · `src/app/types.ts`

A menu item that is composed of other menu items. `DealItem.menuItemId` is the
link and `name` is a display snapshot plus the legacy fallback (ADR-006).

A deal's price is **not** the sum of its components, and is never recalculated
from them. Settings shows the sum as text beside the price — *Sold separately:
Rs 1,740* — because the discount is the useful comparison; it is never written
anywhere (Phase 4, 4.3). `soldSeparately` in `src/app/lib/menu.ts` computes it,
and is null when a component no longer resolves. A deal's contents are shown
under it in Settings, never behind a toggle (4.2).

**Category order** (Phase 4, ADR-040). Dragging categories in Settings reorders
a draft; the till sees nothing until **Done**, which commits the whole new order
as one undo step (`useMenu.setCategoryOrder`).

`MenuItem.unitCostOverride` was a hand-typed ingredient cost used instead of the
one the recipe implies. **It is gone from the menu** (ADR-015). Nothing writes
it, the field beside the price has been replaced by a read-only *"Rs 84 to make
· 61% margin"* that comes from the recipe and taps through to Recipes, and
the field itself survives on the type marked deprecated so that in-memory and
legacy rows still parse — features are gated, parsers are not.

It never worked. `menu_items` has no `unit_cost_override` column and
`persistence.ts` neither read nor wrote it, so every override typed in was lost
on the next reload and the item quietly reverted to its recipe cost. There is
nothing to migrate for the same reason: no override has ever been on disk. Sales
rung up while one was live in memory carry a frozen `CartItem.unitCost`
reflecting it, and those stay exactly as they are (invariant 3).

**Where an override belongs now.** At the ingredient, not at the dish:
`StockItem.costPerUnit` is editable in the Stock Editor, and correcting it there
fixes every menu item that uses it at once rather than one dish at a time. The
case the field existed for — something bought in ready-made, a bottled drink, a
packet of crisps — is a `pcs` stock item with a cost per unit, assigned to the
menu item like any other ingredient. A deal containing one inherits it through
its components.

---

## Oversell

`OversellEvent` · `src/app/types.ts` · table `oversell_events`

A sale the stock on hand could not support, recorded at the moment it happened.

This is a direct measurement of censored demand. Normally it has to be inferred
from suspicious runs of zero sales, and a forecast trained on the raw numbers
systematically under-predicts exactly the items that keep running out. Here it
is measured.

The till never blocks a sale — the shop may well have stock the app does not
know about — but tapping a sold-out item asks first, names the ingredient that
ran out, and logs the event if the sale goes ahead. `bottleneckStockItemId` is
that ingredient, when one was identifiable. Oversells logged while a cart was
being built are attached to the resulting order at checkout, and the count is
stamped onto the line as `CartItem.oversoldQuantity`.

The prompt can be told **not to ask again for this item**. The mute is held in
memory, and an item leaves it the first time it is in stock again; a muted add
still logs the oversell, exactly as *Add anyway* does, because that is the
demand the prep list reads.

An oversold unit was sold: it is inside the line's `quantity` as well as its
`oversoldQuantity`. Prep demand adds the two, counting it twice on purpose
(ADR-036).

---

## Inventory snapshot

`InventorySnapshot` · `src/app/types.ts` · table `inventory_snapshots`

End-of-day stock level and value, one row per item per day, written on the first
launch of each day.

Historical inventory value is otherwise obtainable only by replaying the whole
ledger, which stops being reliable the moment old lines are trimmed — and the
ledger *is* capped at 20,000 lines. The snapshot is what makes that cap safe,
and what makes "what was my stock worth in March" answerable at all.

A snapshot describes the shelf at breakfast, so it is the *fallback*, not the
primary source: asking it what a session that ran from noon to eight closed on
gets an answer a whole trading day stale. `foodCost` replays the ledger first
and falls back to snapshots only where the ledger cannot reach.

---

## Scope

`Scope` / `ResolvedScope` · `src/app/analytics/scope.ts`

What the analytics screens are currently looking at. One choice with three
shapes, and only one is ever in force: a date `range`, an `event`, or a
`session`.

There used to be one control — a date range in the corner — and adding events to
it would have meant two filters that disagree: pick "Winter Market" and "last 7
days" and the screen either shows nothing or quietly ignores one of them.

Dates still matter underneath, because stock movements and snapshots are
timestamped rather than session-stamped. Every scope therefore resolves to a
window as well; for a session scope that window is simply the session's own span.
`sessionScoped` says which kind of figure the screen is showing, and the
`tradingHours` denominator differs accordingly (ADR-008).

`eventId` is the grouped event a scope resolves to, and is `undefined` for a
lone session — which is *presented* as an event of one and is not one.
`perEvent` says whether a `per-event` cost has anywhere to go from here, and
what to tell the shop when it has not (ADR-018). It also carries `makeable`, the
lone session this scope is looking at when there is one, so the form can offer
to make an event of it — the resolver decides, the form asks, and neither works
the answer out twice.

### The break-even crossing

`breakEvenCrossing` · `src/app/analytics/metrics.ts`

The ticket and the clock time a period covered its costs. Break-even revenue
says *how much* has to be taken; this says *when it was*, and it is the question
a shop actually asks at the end of a market.

**It is a measurement, not a target and not a projection**, and that distinction
is the whole of its design. Each ticket is charged its own frozen ingredient
cost, its own share of takings, one per-order charge and its own per-unit costs
— all from the cost **rates**, never from a period average. So the running total
after ticket *N* depends on tickets 1..N and nothing else, and the afternoon
cannot move a crossing that happened at lunchtime.

Convention 5 governs it in its strong form: not merely "does not depend on how
far through the period the reader is", but *does not move at all* as the period
fills up. The one thing that moves it is the shop **logging a cost afterwards**,
which is correct — the day cost more than was recorded, so it was paid for later
than was thought. See ADR-024.

A ticket with any uncosted line contributes **nothing** rather than counting at
zero cost, so the crossing reported is never earlier than the truth. `coverage`
says how much was left out, which is what lets the column say *"or earlier"*
instead of presenting a floor as an exact answer.

---

### The two pickers do not offer the same events

This looks like an inconsistency and is not, so it is written down.

**`ScopePicker` excludes a session-less event. The cost target picker includes
it.** They are built from the two functions above: `ScopePicker` runs
`eventGroups`, which drops an event with no sessions; the cost form runs
`allEvents`, which keeps it.

The reason is that they answer different questions. `ScopePicker` asks *what can
I look at* — and there is nothing to report on a market that has not traded, so
offering it would scope the screen to an empty period. The cost form asks *what
can I file this against* — and a market that has not traded yet is the single
most important answer it has, because the pitch fee is paid on Saturday morning
for a market that starts on Sunday. That case is the whole reason Phase 1C-ii-a
existed (ADR-021).

Both pickers are hierarchical as of 1C-ii-b, and an event shows the sessions it
contains in each. What differs is only which events appear at all.

One consequence worth knowing: `ScopePicker` shows **no money**. It renders in
the nav slot, which is outside the revenue lock, so per-session takings there
would hand every figure the lock hides to a user with no PIN. Dates and counts
only. Phase 6 closed the export menu's half of that gap with a lock of its own
(ADR-042) and left the slot open; see `OPEN.md`.

---

## The money ledger

`moneyLedger` · `resolveEntryAmount` · `accumulate` ·
`src/app/analytics/metrics.ts` · shown at History · Money

**What left the till, and when.** Finance measures *consumption* — what the
things you sold cost to make. This measures *outlay* — what actually left the
till, on the day it left. They are the two halves of the split the costs
explainer teaches, and they do not agree about the same delivery on purpose: a
Rs 8,000 mince delivery and Rs 900 of mince eaten answer different questions.

Three sources, one column:

| Row | From | Placed at |
|---|---|---|
| **Stock bought** | one row per receipt — `added` and `packet` only (ADR-014), effective rows only (ADR-017) | the movement's timestamp |
| **Cost** | one row per `CostEntry` | when it was logged |
| **Sales** | one row per **session**, not per ticket | the session's end, or its last order while it is live |

Orders belonging to no session roll up **per calendar day**. They are never
swept into a session whose span happens to contain them — invariant 4 — so a day
is the only grouping available that is not an invention.

**A cost row's amount is always rupees.** `CostEntry.amount` is a rate on three
of the five bases, so the ledger resolves it against the period's own volumes
before it reaches the column, and shows what it resolved from underneath. The
consequence is that a rate row's figure **moves when the period does** while a
one-off fee's never does; the screen says so once at the top. See ADR-026, and
`resolveEntryAmount`, which is the only place an entry becomes money and is
checked to agree with `resolveCosts` per basis.

**A per-event cost appears where it was paid**, in full, marked *Whole event* —
and is still held out of that session's row on Finance. Both are right; ADR-025
has the argument, and the check asserts both sides together so the disagreement
is not mistaken for a defect.

**An unpriced delivery shows `—` and is skipped by the running total**, which
makes that column a floor rather than a figure. The count is reported so the
screen can say so. This is invariant 2 at the last row it can be broken at.

**The running balance is over the rows shown, not over the whole ledger.**
Filtering to *stock bought* and reading a balance that still included every sale
would be arithmetic the reader cannot check against what is in front of them, so
`accumulate` runs it again over whatever survives the filter — and is the one
place it is worked out either way.

**No `now`.** Nothing on the ledger is a live figure: a session that is still
trading sits at its last order, which is a fact rather than a reading of the
clock. That is what keeps the whole table out of the clock tick (ADR-009).

### Where it sits relative to Finance

The nav period picker drives it, like every other table, and a Finance row
drills through by setting the scope to that row's session or event and switching
here. A **Show everything** toggle widens it to every row on record, because
*where has the money gone* is sometimes a question about the year and stepping
the period picker through twelve months is not an answer. Widened, the sales mix
is recomputed over every order — a targeted per-unit cost spread over the wrong
denominator is a wrong number, not a conservative one.

It is closed entirely with the revenue PIN set (`locked: 'all'`). Unlike
Inventory there is no quantity underneath to leave visible: every row on it is
money.

---

## The inventory table

`inventoryRows` · `src/app/analytics/metrics.ts` · shown at Analytics · Inventory

One row per stock item, read at an explicit **`asOf`** — `min(range.end, now)`,
computed in `AnalyticsView` and keyed on the ledger rather than the clock, so a
past scope reads the past and a live one rebuilds when a sale lands, not every
tick (ADR-009).

- **On hand** is `ledgerLevelsAt(asOf)` — every row, never filtered (convention
  6). An item with no ledger at all reads its own `quantity`.
- **Value** is on hand × today's `costPerUnit`, and `null` for an item with no
  cost (invariant 2). It is the one money column; the revenue PIN hides it and
  nothing else (ADR-019).
- **Used** is sales net of what voids and edits put back (`sold` + `returned`).
  **Bought** is receipts. **Waste** is `waste` + `drained`. All effective rows
  only: an undone delivery was never bought.
- **Count variance** is the sum of the range's `stocktake` deltas, `null` when
  nothing was counted (ADR-028).
- **Cover** is in **services** — trading hours left over the median length of a
  past service — or in **hours** while fewer than three sessions have ended, and
  `null` when consumption is unreliable. Never days (ADR-027). A projection, not
  a target (convention 5).
- **Status** is *out* at or below zero, *low* at or below the threshold.

Tapping *Used*, *Bought*, *Waste* or *Count variance* opens History · Stock on
that item and the reasons behind the figure, over the same range, so the lines
add up to the cell.

## The business table

`businessRows` · `src/app/analytics/metrics.ts` · shown at Analytics · Business

Items, then categories: *Sold · Revenue · Cost · Margin today · Realised margin ·
Share of profit · Trend · Ran out*. Nothing new is computed — it lines up
`itemPerformance`, `itemMargins` and `popularityTrend`, so it cannot disagree
with them.

**Share of profit** is over **costed** items only: an uncosted item's share is
`—` and it is left out of the whole (ADR-029). **Trend** is the change in units
between the last two sessions — a fact, labelled as one. **Ran out** is `—` for
an item that never oversold, `0` for one that did but not in this period.

A deal carries its whole price; its components carry the units. Add-ons and deal
lines are rows like any other.

---

## The exports (Phase 6, ADR-042)

`buildDataWorkbook` · `buildSummaryWorkbook` · `buildSalesReportWorkbook` in
`src/app/analytics/workbook.ts` · `salesReportSheets` in `salesReport.ts` ·
Analytics · **Export**

Three workbooks, all behind the revenue PIN — every one carries takings.

- **Every record** and **Worked-out summary** always cover everything on
  record, whatever the screen shows: a file opened weeks later should not
  depend on a filter nobody remembers.
- The **Sales report** covers **the period on screen**, and says which on its
  first sheet. A sheet per month, or per day for a session or an event, with
  the orders down it, a total under each day and a month total; then *By item*,
  *Stock* and *Costs*. Its totals are **formulas** — delete a row in Excel and
  they move — and a total over nothing but blanks is blank, not 0. Voided
  orders are in none of its sheets.

---

## Orders: one section, two screens (Phase 5, ADR-041)

**Orders** is the section the shop spends its day in. It has two tabs, like
Analytics and Inventory: **Take order** (the code's `OrderModeScreen`, view
`orderMode`, teal) — the board beside the menu and the cart — and **All orders**
(`BoardScreen`, view `allOrders`, blue) — the whole board with the session
controls. Until Phase 5 they were two home tiles and a quick-swap button in every
section's bar. Each tab is still its own view, so switching tab is a step back
can undo, exactly as a tab change is elsewhere. The section's title reads
*Orders* on both; its colour, and the lit tab's, say which screen you are on.

## The two order lists (*The two order screens* until Phase 5)

**All orders (a tab of Orders) and History · Orders (inside Analytics) are
deliberately two screens over the same rows, and neither is a duplicate of the
other.** All orders is operational: it is the board, it is what a till operator
works from during service, it moves tickets between stages and voids them, and
it is usable without the revenue PIN because a kitchen cannot stop working
because the manager is out. History · Orders is reporting: it searches every
order ever taken, with a filter tree, saved searches and money on every row, and
it changes nothing. The same order appears on both and means something different
on each.

Said here because the resemblance is close enough to look like an oversight. A
later session tidying the app will otherwise notice two order lists, merge them,
and produce one screen that is either a board with reporting bolted on or a
report that a cashier cannot open.

Phase 5's merge is **not** this one. It put Take order and All orders — two
operational screens of the same board — into one section. History · Orders stays
in Analytics, behind the lock, for the reasons above.

---

## Trading hours

`sessionTradingHours` · `src/app/lib/sessions.ts` ·
`activeTradingHours` · `src/app/analytics/metrics.ts`

Two different measurements, deliberately.

For a **session scope**, trading hours are elapsed session time with pauses
deducted. Quiet hours count — an empty hour at a market is still an hour of
standing there paying for the pitch.

Except the tail. A session left running after its last order — forgotten, not
closed — is read by analytics as having ended **30 minutes after its last
order** (ADR-037, `sessionForStats`). Quiet hours *between* orders still count;
only the idle time after the last one is trimmed. Statistics only: the stored
session and the session bar are unchanged.

For a **date scope**, trading hours are the number of distinct clock hours in
which anything sold at all, because there is nothing better to go on.

Both are live figures and both take `now` explicitly (ADR-009).

---

## Pace and prep

`src/app/analytics/forecast.ts` · ADR-035, ADR-036

Two forecasts, kept apart because they answer different questions.

**Pace** — *how is today going*. A **pace curve** is an ended session's
cumulative share of its final net revenue at each quarter hour of trading time.
A live session is compared with **comparable sessions**: the same event's
earlier days, else the same weekday, else all — the first tier with at least
five, the newest eight. The projection is a **band**, p25 – p75 of takings so far
÷ each curve's share at this point. It is a projection, moving with the clock,
and never a target. Finance shows it for a session that has not ended.

**Prep** — *how much do I bring*. **Demand** is `quantity + oversoldQuantity`
per item per session. The **prep list** suggests the chosen quantile (p80 by
default) of demand over sessions like the next one, rounded up, and rolls it up
to ingredients against the shelf. It is a target: the same history gives the
same list whenever it is read. Shelf → *Prep list*.

A session's pauses are stored as a total, so a past curve places them in its
longest gaps between orders (`tradingOffsets`); a live session's elapsed trading
time is exact (`sessionTradingMs`).
