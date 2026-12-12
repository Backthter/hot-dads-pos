# Invariants

These are properties the code already has and depends on. They are not
aspirations, and they are not style preferences. Each one exists because
breaking it corrupts data that cannot be recovered — not with an error, but
quietly, so that the figures on screen stay plausible while ceasing to be true.

A change that would violate one of these is not a change to be made carefully.
It is a change to stop and raise, because the invariant is almost certainly
load-bearing for something the change's author has not looked at yet.

Each entry says what the rule is, why it exists, what breaks without it, and
where in the code it is actually held up.

---

## 1 — The stock ledger is append-only

**The rule.** Nothing deletes or edits a `StockMovement`. Reversing a movement
appends a compensating row that points back at the original through
`referenceId`. The one field that may change on an existing row is `reversed`,
which is a marker for display and does not alter what the row says happened.

**Why it exists.** Every movement records `resulting` — the level it left
behind. That is what makes it possible to answer "what was on the shelf at 3pm
last Saturday" by finding the last line at or before that moment, with no
accumulation and no drift from summing rounded deltas. A ledger with holes in it
cannot answer that question at all, and every stock-derived figure in the
analytics layer is built on the ability to answer it.

**What breaks.** `foodCost` reconstructs opening and closing stock value by
replaying the ledger to an instant; delete lines and both ends move, silently.
`shrinkageValue`, `stockPurchasesValue`, `inventoryTurnover`, `deadStock` and
`consumptionRate` all read the ledger directly. Worse than any single wrong
figure: the count on the shelf stops agreeing with the sum of the lines that
produced it, and there is then no way to tell which of the two is lying.

**Where it is enforced.**

- `src/app/types.ts` — `StockMovement`, in the doc comment on the interface.
- `src/db/schema.ts` — `stockMovements`, same note on the table.
- `src/db/persistence.ts` — the `stock_movements` block in `runSave`. Rows
  already on disk are skipped entirely; the only write against an existing row
  is `UPDATE ... SET reversed = ?`.
- `src/app/lib/inventory.ts` — `postMovements` is the only way a line reaches
  the ledger. It appends, trims from the oldest end, and marks the row a
  reversal points at. That `UPDATE ... SET reversed` is the sole write against
  an existing row anywhere in the program.
- `src/app/state/useStock.ts` — `undoMovement` and `reverseStockChanges` both
  append a `reversal` line carrying `referenceType: 'movement'` and the id of
  the row it cancels, rather than removing anything. A redo appends a fresh line
  duplicating the original's meaning; it does not un-append the reversal
  (ADR-016).
- `src/app/lib/history.tsx` — the reason undo stores actions rather than
  snapshots at all. A snapshot restore would overwrite the ledger.
- `src-tauri/src/sync.rs` — `stock_movements`, `inventory_snapshots` and
  `oversell_events` are marked append-only in `SYNC_TABLES`: they are written
  with `INSERT OR IGNORE`, and the download path does not clear them first.

**Deliberate exceptions.** `clearTransactionalData` and `clearAllData` in
`persistence.ts` do delete the table. Those are the explicit "wipe my history"
actions, taken from a confirmed panel, and the user is told the data is gone.

---

## 2 — Missing cost is not zero cost

**The rule.** `undefined` and `0` are different claims about the world and must
stay distinguishable at every layer — in the type, in the column, in the parser,
and in every aggregate. Nothing is ever defaulted to `0` to satisfy a type.

**Why it exists.** "This line has no cost on file" and "this line cost nothing
to make" are opposite statements. Costing arrived after the app was already in
use, so a large number of real historical lines genuinely have no cost. Reading
those as zero reports a 100% margin on them, which is not a small error — it is
the most flattering possible answer, produced automatically, on exactly the data
nobody can check.

**What breaks.** Gross margin, food cost percentage, contribution margin and
break-even all divide cost by revenue. Fill the missing costs with zero and each
of them improves; nothing warns, because zero is a perfectly valid cost.

**Where it is enforced.**

- `src/app/types.ts` — `CartItem.unitCost`, `MenuItem.unitCostOverride`,
  `StockMovement.unitCost`, all optional and all documented as such.
- `src/db/schema.ts` — `order_items.unit_cost` is a nullable `real` with no
  default. The neighbouring `oversold_quantity` defaults to 0 because zero
  oversells is a true statement; a missing cost is not.
- `src/db/persistence.ts` — `parseCartItems`:
  `unitCost: r.unit_cost == null ? undefined : Number(r.unit_cost)`.
- `src/app/lib/inventory.ts` — `unitCostFor` returns a `complete` flag beside
  the number, and lists what is `missing`. A partial recipe still produces a
  `cost`, but it must not be stored.
- `src/app/state/useOrders.ts` — `costCart` writes `unitCost` only when
  `resolved.complete`.
- `src/app/analytics/metrics.ts` — `orderMoney` carries `costedRevenue` and
  `costCoverage` beside `cogs`, so margin is taken over a like-for-like base
  rather than dividing partial cost by complete revenue.

---

## 3 — Historical figures never move

**The rule.** `CartItem.unitCost` is frozen at checkout and never recomputed.
The same holds for `Order.taxRate` and `Order.discountAmount`: they record what
was in force at the moment of sale, not what is in force now.

**Why it exists.** Margin on a sale is a fact about a past transaction. If it is
recalculated from today's recipe and today's supplier prices, then correcting a
recipe rewrites last month's profit, and a supplier price rise makes a market
you already traded look as though it lost money. Nobody can reconcile a figure
that changes when they were not looking.

**What breaks.** Every historical comparison. Session-over-session and
event-over-event margin become meaningless, because the earlier period is being
re-priced at the later period's costs each time the screen is opened.

**Where it is enforced.**

- `src/app/types.ts` — `CartItem.unitCost`, `Order.taxRate`, `Order.taxAmount`.
- `src/app/state/useOrders.ts` — `costCart` opens with
  `if (item.unitCost !== undefined) return item;`, so a line that already
  carries a cost is never restated, including on the edit path.
- `src/app/analytics/metrics.ts` — `foodCost`'s theoretical figure is the sum of
  the frozen line costs (`totals.cogs`), never a fresh recipe lookup.
- `src/app/analytics/metrics.ts` — `ledgerValueAt`'s neighbouring comment
  records the one place today's cost is deliberately used for a historical
  level, and why: so that this figure and the inventory value on the same screen
  do not disagree about what a kilo of mince is worth.

---

## 4 — Session membership is stored, not derived

**The rule.** An order belongs to the session stamped on it at checkout, in
`Order.sessionId`. Membership is never inferred from timestamps.

**Why it exists.** A session is one service, and a service is not a calendar
day. A market pauses at dusk and resumes in the morning, so the session's span
covers a whole night that does not belong to it. Any rule of the form "orders
between the session's start and end" sweeps in everything taken overnight — and
on a quiet stall, that is a genuinely different set of orders, not an empty one.

**What breaks.** Session and event analytics, entirely. Revenue per trading
hour, ticket counts, per-session cost attribution and the event comparisons all
read membership. Orders taken before sessions existed carry no session id at
all, and are correctly excluded rather than guessed into one.

**Where it is enforced.**

- `src/app/types.ts` — `Order.sessionId` and `Order.sessionTicket`.
- `src/db/schema.ts` — `orders.session_id`, with the same note.
- `src/app/state/useSessions.ts` — `claimTicket` stamps both at checkout,
  reading the counter from a ref so two orders rung up in one React tick cannot
  be handed the same number.
- `src/app/state/useOrders.ts` — `commitEdit` carries `sessionId` and
  `sessionTicket` through an edit explicitly. It has been lost here before; the
  visible symptom was a ticket falling back to its lifetime number, and the
  quiet one was a sale disappearing out of the session's takings.
- `src/app/lib/sessions.ts` — `ordersForSession`, `ordersForSessions`,
  `costsForSessions`, all matching on stored ids.
- `src/app/analytics/scope.ts` — `ordersOf` filters by session id set.
  `spanOf` exists only for the records that genuinely are timestamped — stock
  movements and snapshots — and its use is confined to those.

---

## 5 — Voiding replaces deletion for orders

**The rule.** A cancelled order keeps its row. `voidedAt` and `voidReason` are
set; the ticket leaves the board, its ingredients go back on the shelf, and
every money figure excludes it. Nothing removes the row.

**Why it exists.** That a sale was rung up and then cancelled is itself a fact
worth keeping, and it is the only record that the ingredients came back. Before
this, deleting a ticket changed yesterday's takings whenever somebody tidied the
board, and left the stock ledger holding a deduction whose order no longer
existed.

**What breaks.** Revenue reconciliation, the void rate — which is a real
operational signal, not bookkeeping — and the link between the ledger's `sold`
lines and the orders that caused them.

**Where it is enforced.**

- `src/app/types.ts` — `Order.voidedAt`, with the reasoning.
- `src/db/persistence.ts` — the orders block in `runSave` never issues a
  `DELETE`. Its comment says why: a row that disappears from state can only mean
  a bug, and deleting it would take the day's revenue with it.
- `src/app/state/useOrders.ts` — `voidOrder` returns the stock, renumbers the
  live orders around the gap, and records an undo entry that moves all three
  back together.
- `src/app/lib/orders.ts` — `renumberOrders` skips voids rather than closing
  over them, so the number on a printed receipt stays readable;
  `liveOrderCount` excludes them from the sequence.
- `src/app/analytics/metrics.ts` — every aggregate opens with
  `if (order.voidedAt) continue;`. `voidStats` is the one function that looks
  at them on purpose.

---

## 6 — Anything money-adjacent that can be undone must confirm first

**The rule.** An `UndoableAction` that moves money, stock value or a
measurement carries a `confirm` string. Undo and redo show it and wait, rather
than acting on a keystroke.

**Why it exists.** Undo is bound to Ctrl+Z, which is pressed reflexively. The
stack is shared across every kind of state, so the step at the top is not
necessarily the one the user is thinking about. Reversing a stock count or
un-voiding an order on a reflex is not a recoverable mistake; a stock count in
particular is a *measurement*, and the variance against the books is the entire
finding.

**What breaks.** Not the data model — the reversals are all correct. What breaks
is trust: a till operator who loses a count to a stray keystroke stops using
undo, and then stops using the count.

**Where it is enforced.**

- `src/app/lib/history.tsx` — `UndoableAction.confirm`, and the `ConfirmDialog`
  the provider renders. Cancelling puts the step back on the stack it came from,
  so declining once does not quietly lose the ability to undo it later.
- `src/app/state/useOrders.ts` — `voidOrder` confirms.
- `src/app/state/useStock.ts` — `stockTake`, `drainStock` and waste
  adjustments confirm.
- `src/app/state/useOrders.ts` — checkout and `commitEdit` are deliberately
  *not* on the stack at all, and say so once through
  `explainNotUndoable`. Taking money is the one thing in the app with a
  consequence outside it; the supported reversal is voiding the ticket, which
  keeps the record.

---

## 7 — `device_link` never replicates

**The rule.** The `device_link` table is not in `SYNC_TABLES`, not in
`PersistedData`, and not in any snapshot. Nothing copies it off the device it
was made on. *(Phase 8A, ADR-047)*

**Why it exists.** It says who this device is: its role, its epoch, its peer
and the secret they share. Those are different on every device by definition.

**What breaks.** The first snapshot overwrites the phone's role with the
laptop's: two tills, both taking orders, each believing the other is a
standby. The secret travels in the clear inside the snapshot.

**Where it is enforced.**

- `src-tauri/src/link.rs` — `ensure_device_link` creates it in Rust, outside the
  front end's schema; the test `device_link_never_replicates` fails if
  `SYNC_TABLES` ever names it.
- `src-tauri/src/replicate.rs` — `SYNC_TABLES` is the only list a snapshot reads.

---

## 8 — A standby never writes domain tables, except by applying a snapshot

**The rule.** On a device whose role is `standby`, the front end saves nothing:
the save coordinator, the debounced background save, settings saves and the
undo stack are all off. The only writer is `link::apply_snapshot`, in one
transaction. *(Phase 8A)*

**Why it exists.** A standby holds whatever its last reload put in memory. If it
wrote that back it would move `data_version` and, after a hand back (8B), carry
a stale copy over the till's newer one.

**What breaks.** Orders taken on the laptop after the standby's last reload
vanish on hand back, or come back in the wrong stage.

**Where it is enforced.**

- `src/db/persistence.ts` — `setPersistenceReadOnly`; `saveAllData`,
  `setAppSetting`, `clearTransactionalData` and `clearAllData` return without
  writing while it is set.
- `src/app/state/core.ts` — `useDataCore(initial, readOnly)` and
  `useDataPersistence(..., readOnly)`.
- `src/app/lib/history.tsx` — `HistoryProvider disabled`.
- `src/app/App.tsx` — sets all of the above from `device_link.role` at boot,
  before the first load.

---

## 9 — A device never becomes the till with an empty database

**The rule.** A device becomes the till only after it has applied at least one
snapshot, or by being the laptop's original install. *(Phase 8A)*

**Why it exists.** A till's snapshot replaces the standby's `Replace` tables
wholesale. An empty till would send an empty menu, an empty shelf and no open
orders, and the standby would apply it.

**What breaks.** Everything not in an `Append` log, on every paired device.

**Where it is enforced.**

- `src-tauri/src/link.rs` — a fresh phone seeds `device_link` as `standby`;
  `has_data` (the `db_version` row in `app_state`) is carried in `LocalView` for
  8B's *offer take over*, which must never be offered without it.
- In 8A nothing can make a phone the till at all. 8B adds take over, and must
  check `has_data` first.

---

## 10 — Only the laptop talks to the cloud

**The rule.** SCSP cloud sync is compiled out of the Android build. *(Phase 8A)*

**Why it exists.** Cloud sync decides direction by whether the local database
has rows (`OPEN.md`). Two devices uploading full tables to one cloud database
would each overwrite the other's `Replace` tables.

**What breaks.** The cloud copy flips between the laptop's and the phone's
state on every sync.

**Where it is enforced.**

- `src-tauri/src/lib.rs` — `#[cfg(desktop)] mod sync;` and the two `handlers()`,
  the mobile one without any sync command.
- `src-tauri/Cargo.toml` — the TLS crates SCSP needs are under
  `cfg(not(any(target_os = "android", target_os = "ios")))`.
- `src/app/settings/SettingsView.tsx` — the sync panel is not rendered on
  mobile.

---

# Conventions

Weaker than the invariants above. Breaking one of these does not corrupt data on
its own; it makes the next thing that reads the code arrive at a wrong
conclusion, which is how the invariants get broken by someone acting carefully.

They were established a phase at a time and lived only in the phase documents
until Phase 1B, where a sixth needed a home that a later session would actually
find. They are consolidated here; the phase documents remain the record of why
each one arrived.

1. **`now` is a parameter, never a call.** Anything that needs the current time
   takes it. `useNow` is the only subscriber to a timer. *(Phase 0)*

2. **A hook reads the snapshot ref, not its closure**, for anything it is about
   to write back. *(Phase 0)*

3. **Undo recording stays at the mutation site; no hook gets its own save.**
   Undo is asymmetric (ADR-004) and only the site of a change knows how to
   reverse it, so a central recorder would have to be told — the same thing with
   more indirection. `saveImmediate` exists so a multi-table action is one
   write; splitting it produces partial writes, and the ones that matter are
   exactly the money-adjacent ones. *(Phase 0)*

4. **Amounts are only comparable within their basis.** Nothing totals across
   them. A function that returns money must say which volumes it resolved the
   rates against. *(Phase 1A-i)*

5. **A target may not depend on when it is read.** Any figure a shop is meant to
   aim at has to be a function of the facts in force, not of how far through the
   period the reader happens to be, and not of anything that happened after the
   period it describes. Progress against a target moves; the target does not.
   *(Phase 1A-ii)*

   This governs **targets** — break-even, prep quantities, reorder points — and
   not **projections**. A within-day projection *is* deliberately a function of
   how far through the session the reader is; that is what makes it a
   projection. It must be labelled as one and must never be presented as a
   target. See Phase 1B's *What the next phase can now assume*.

6. **Effective for economics, every row for levels.** *(Phase 1B, ADR-017)*

   Every figure about money or usage reads the stock ledger through
   `effectiveMovements`, which drops rows marked `reversed`:
   `stockPurchasesValue`, `foodCost`'s purchases and its `basis`,
   `shrinkageValue`, `deadStock`, `consumptionRate`. A delivery that was undone
   is not an outlay, and a sale that was undone consumed nothing.

   Historical **levels** read every row. `ledgerLevelsAt` must not filter: it
   reads `resulting`, the physical level a row left behind, and a reversal
   genuinely moved the shelf. Filter it and the last surviving line at or before
   the mark is the wrong one, so every historical level shifts by the reversed
   amount and takes both ends of `foodCost` with it. Nothing errors.

   Two functions reading the same table, one filtering and one not, looks like
   an inconsistency to anyone who has not read ADR-017. A comment at both sites
   says which rule applies and why, and `metrics.check.ts` asserts both the
   correct level and the wrong one the filter would have produced — so making
   them "consistent" fails a check rather than passing review.
