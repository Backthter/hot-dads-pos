# Phase 1C-iv — Things

**Status:** complete · 2026-12
**Base commit:** `85ec100` — "chore: tauri:dev:demo points at src-tauri/tauri.demo.conf.json"
**Branch:** `phase-1c-iv`, off `master`
**ADRs:** 027–029
**Checks:** 493 → 550 in `metrics.check.ts`

---

## Goal

Three analytics surfaces were still empty or still the wrong shape. The
Inventory tab was a placeholder promising this phase; History · Stock was the
last empty state in the app; Business was a dashboard — KPI cards over a chart
over ranked lists — that answered "how is it going" at a glance and made the
question a shop actually asks of it, *which of these earns and which is falling
off*, a matter of reading four panels and assembling the answer.

The stock questions had a specific trap. `PHASE-1.md` C3 asked for *days* of
cover, and this stall trades event days with dead fortnights between. A box of
patties that will see out two markets is "0.2 days" by the calendar, which is
true of nothing anybody plans with. The review (`PHASE-1-REVIEW.md` R1) said so;
this phase measures cover in **services** instead.

## What changed

### Task 1 — `inventoryRows`

```ts
export function inventoryRows(input: {
  stockItems: StockItem[]; movements: StockMovement[]; sessions: TradingSession[];
  range: DateRange; asOf: number;
}): InventoryRow[];
```

One row per stock item: `onHand` (the ledger level at `asOf`, every row —
convention 6), `value` (`null` when uncosted), `used` (`sold` net of `returned`,
so a void's stock coming back is not counted as eaten), `bought` (receipts),
`waste` (`waste` + `drained`), `countVariance` (ADR-028), `cover` (ADR-027),
`reorderAt`, `status`. Economic columns read effective rows only.

A decision inside it: the brief said *used = effective `sold` units*. That
would count a voided order's patties as used, because the void writes a
separate `returned` line rather than reversing the sale. `used` is therefore
`sold + returned`, and the column's tap opens both reasons so the lines add up.

`asOf` is passed, not read. `AnalyticsView` computes `min(range.end, now)` in a
memo keyed on the **range and the ledger**, not on `now` — so a live scope's
table rebuilds when a sale lands and not every five seconds.

### Task 2 — the Inventory tab

A `DataTable`: *Item · On hand · Value · Used · Bought · Waste · Count variance ·
Cover · Reorder at · Status*. Default sort cover ascending, `—` last. *Value* is
the only money column; under the revenue PIN it goes and quantities and cover
stay. Tapping *Used*, *Bought*, *Waste* or *Count variance* opens History · Stock
on that item and reasons. A footnote says cover is a projection and which unit
it is in.

`DataTable` needed three optional props, none of which changes an existing
caller — the brief expected none:

- `defaultDescending` — every previous table sorted descending; this one wants
  the smallest cover first.
- `DataColumn.display(row)` — quantities format per row (`6.75 kg`, `24 pcs`),
  and `format` only sees the value. It is consulted only when `value` is not
  null, so it cannot turn `—` into a figure.
- `onPickCell` / `pickableColumns` — a cell that opens something, without
  firing the row's handler.

### Task 3 — `businessRows`

Items and categories from `itemPerformance`, `itemMargins` and
`popularityTrend`, which it only lines up. Share of profit over costed items
only (ADR-029). A category is only as costed as its least costed item. *Ran out*
distinguishes *never* (`null`) from *not this period* (`0`) using the oversell
log.

### Task 4 — the Business tab

Two tables, then panels. **Where every removed figure went:**

| Was on Business | Now |
|---|---|
| Net revenue, Gross profit, Gross, Break-even revenue cards | Finance table columns (Net, Gross profit, Sales, Break-even), per session and event |
| Gross margin card | *Takings* panel |
| Revenue per trading hour card | *When you trade* panel; per session on Finance's new column |
| Discount rate, Collected cards | *Takings* panel |
| Void rate card | *Voids* panel (count, value, both rates) |
| Food cost, Actual food cost, Food cost variance cards | *Food cost* panel |
| The prior-period arrows on the cards | **gone** — the Finance table's rows are the comparison |
| Break-even by item | unchanged, below the tables |
| Revenue chart — by period / by event | Finance table rows |
| Revenue chart — by hour | *When you trade*: busiest hour and the top five hours, as a list |
| Payment mix | *Takings* panel (cash, transfer) |
| Bought together | unchanged panel |
| Items by revenue, Items by units, Categories, Popularity trend (sparklines) | the two tables |

`popularityTrend` is now called for every item rather than the top eight,
because a column that stops after eight rows reads as *no trend* below them.
`AnalyticsView` dropped the memos only the old layout read — `categories`,
`buckets`, `byEvent` — and with `byEvent` one computation that ran on every tick.

### Task 5 — History · Stock

`StockHistory.tsx`. *When · Item · What happened · Change · Level after · Note ·
Cost*. The shared filter language through a new `stockFields()` — no third
builder. **Show undone** off by default. A line that is half of an undo pair
offers *Show what this undid* / *Show what undid this* (`undoPartner`, adjacency
on `referenceId`) and shows the pair on its own. An Inventory tap arrives as
`presetGroup` — two ordinary conditions in the builder — applied once.

The Stock source's lock changed from `none` to `money-columns`: it has a Cost
column now. Under the PIN quantities stay and cost goes, exactly as Inventory.

### Task 6 — Finance

- **D6** *Revenue / hour* column, and the *Sessions in scope* panel deleted.
  Hours sit **beside** the rows (`financeHours` in `AnalyticsView`) because a
  live session's hours move with the clock and `financeRows` must not.
- **D7** `financeRows` has no `now`. The demo dataset's rows were fingerprinted
  before and are identical after.
- **D8** an event row's crossing reads `Sat 14 · #27 · 3:45 pm`. The crossing
  carries an optional `sessionId`; `crossingLabel` takes a lookup for the day.

## Files touched

| Path | What changed |
|---|---|
| `src/app/analytics/metrics.ts` | `inventoryRows`, `Cover`, `InventoryRow`; `businessRows`, `BusinessRow`; `financeRows` loses `now`; crossing order carries `sessionId` |
| `src/app/analytics/AnalyticsView.tsx` | memos for `asOf`, inventory rows, business rows, stock history rows, Finance hours; the stock preset; removed `categories`, `buckets`, `byEvent`, `bySession` |
| `src/app/analytics/DataTable.tsx` | `defaultDescending`, `display`, `onPickCell` / `pickableColumns` |
| `src/app/analytics/tabs/InventoryTab.tsx` | the table; `COLUMN_REASONS`, `coverLabel`, `StockHistoryPreset` |
| `src/app/analytics/tabs/BusinessTab.tsx` | two tables, `Facts` panels; chart and sparkline removed; `BreakEvenByItem` kept verbatim |
| `src/app/analytics/StockHistory.tsx` | new |
| `src/app/analytics/filters.ts` | `stockFields` |
| `src/app/analytics/tabs/HistoryTab.tsx` | Stock renders `StockHistory` |
| `src/app/analytics/tabs/model.ts` | Stock source `money-columns`, `arriving` dropped |
| `src/app/analytics/tabs/FinanceTab.tsx`, `FinanceTable.tsx` | revenue/hour, panel removed, `sessionDay`, `crossingLabel` lookup |
| `metrics.check.ts` | 57 checks |
| `smoke.check.mjs` | read; uses no selector this phase touched |

## Invariants introduced

None new. Two existing ones were applied at new layers and are worth knowing:
convention 6 inside `inventoryRows` (level from every row, economics from
effective rows — both asserted), and invariant 2 in *Value*, *Cost*, *Share of
profit* and History · Stock's *Cost*.

## How to verify

**Checked** (57 new):

- `inventoryRows`: used net of a return (18); an undone delivery not bought
  (50, not 80); an undone count not variance (−4, not −3); level at `asOf`;
  uncosted value `null`, never 0; cover with 2 past sessions is hours (4.35),
  with 3 is services (1.09), with unreliable consumption `null`; **no branch
  returns days** — the regression for ADR-027.
- `businessRows`: share of profit 0.6 / 0.4 / `null`, and **not** 600 ÷ 1,300
  (the uncosted item counted at cost 0) — the regression for ADR-029; category
  aggregation, weighted margin today, partly uncosted category unknown; ran out
  never / 0 / 2.
- History · Stock: undone hidden by default, partner both ways, an Inventory
  preset opens exactly the lines that sum to the cell, receipts-only cost, the
  Stock source hides money, the demo's reversed pair is hidden.
- Finance: event crossing names its day (and does not start at `#`); the demo's
  rows identical before and after D7.

**By hand** (the owner — the login gate stops an agent):

1. Set the revenue PIN, open Analytics · Inventory. *Right:* quantities, cover,
   status; no Value column. *Wrong:* a Value column of zeros, or the lock screen.
2. Find Napkins (uncosted) with the PIN off. *Right:* Value `—`. *Wrong:* `Rs 0`.
3. Inventory's cover column on the demo: values in *services* (12 sessions have
   ended). *Wrong:* anything in days, or `0.2`-sized numbers for an item that
   clearly lasts several markets.
4. Tap Beef patty's *Used*. *Right:* History · Stock opens with *Stock item is
   Beef patty and What happened is one of Used by order, Returned from edit* in
   the builder. *Wrong:* the whole ledger, or only sales.
5. History · Stock on *All time*, toggle off. *Right:* the demo's undone delivery
   does not appear. Toggle on: it appears with its reversal, and *Show what this
   undid* shows the two alone. *Wrong:* add, remove, add as three equal rows with
   the toggle off.
6. Finance, scope *Riverside Market*: the event row's *Passed B/E at* reads like
   `Sat 14 · #NN · …`. *Wrong:* `#NN · …` with no day. The *Revenue / hour* column is filled
   for every session and the event; there is no *Sessions in scope* panel.
7. Business: two tables and panels below; no KPI grid, no chart, no sparklines.
   If any item has no cost, a footnote under Items says share of profit excludes
   it. *Wrong:* an uncosted item with a share.

**Not run:** `cargo test`, the Tauri build, `smoke.check.mjs`. No schema changed
in this phase.

## Bugs found and deliberately not fixed

- **`metrics.check.ts` is never typechecked** (filed; it was a 1C-iii-b handoff
  finding never filed). Met in this phase: five check call sites kept passing
  `now` to `financeRows` after it was removed, silently.
- **The D7 fingerprint holds only in UTC+5**, the zone it was taken in (filed).
- **History · Stock cannot widen past the period** (filed). Deliberate, so a
  tapped figure and its lines cover the same range.
- **Introduced and fixed:** `used` as sales alone would have counted a voided
  order's ingredients as used — the brief's wording. Caught writing the fixture;
  `used` is `sold + returned`.
- Inventory *On hand* for an item with **no ledger at all** reads its current
  `quantity` even on a past scope. Not filed: such an item has never moved, so
  its quantity has never changed.

## Carried forward

> See `docs/OPEN.md`.

Closed and removed there: *`financeRows` takes `now`*, *Finance computes its
per-session figures twice*, the unfiled *Passed B/E at names a ticket without its
session*, and History · Stock's empty state.

## What the next phase can now assume

- `inventoryRows` and `businessRows` are pure and checked. **1E** (forecasting)
  should read `InventoryRow.cover` for what the shelf supports, not recompute
  it; *services* is the unit the business plans in.
- `DataTable` has `defaultDescending`, `display(row)` and `onPickCell`. Use them
  before adding a fourth prop.
- **Add-ons (1F) need nothing here.** An add-on is a menu item, so it becomes a
  Business row, a pair in *Bought together*, and an explorer row for free. Do
  not special-case it in `businessRows`.
- `financeRows` takes no `now`. Anything live on the Finance table goes beside
  the rows as `financeHours` does — **do not** add `now` back to get one column.
- History · Stock's lock is `money-columns`. A new money column there is hidden
  under the PIN automatically; a quantity is not.
- `MOVEMENT_LABELS` is what History · Stock filters on, by label. **1G renames
  `drained` to *Emptied*** — saved searches using the old label will stop
  matching, which is acceptable (sticky state is in memory) but say so there.
- **Disagreements with the prompt:** (1) *used* as `sold` only — above. (2)
  the Inventory lock copy said "days of cover"; replaced. (3) 1F's section says its
  ADRs start at 027 and that it sets **Now** to 1C-iv; both were written for an
  order where 1F ran first. Part A's order put 1C-iv first, so **1F's ADRs start
  at 030** and 1F sets **Now** to 1G.
