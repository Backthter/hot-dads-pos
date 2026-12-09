# Phase 1E — Forecasting

**Status:** complete · 2026-12
**Base commit:** `4fbf8bd` — "Sold-out prompt: ignore for this item"
**Branch:** `phase-1e`, off `master`
**ADRs:** 035–036
**Checks:** 605 → 654 in `metrics.check.ts`

---

## Goal

Two questions the stall asks and the app could not answer. **During service:**
*how is today going* — will it pay, and when. Revenue per trading hour says how
it has gone; drawn forward as a straight line it is wrong in the shape of every
day this business trades, because nobody's takings arrive at a constant rate.
**Before service:** *how much do I bring*. That was memory. The obvious formula,
mean sales, under-preps exactly the items that sell out — they sold what was
brought, not what was wanted — and treats a leftover and a stockout as equal
when the first goes in the freezer and the second is a lost sale.

The two are kept apart (`PHASE-1.md` §1E): one model serving both would either
move the prep target with the clock or freeze the projection.

**Also on `master` just before this phase**, at the owner's request in the same
session: the sold-out prompt in Order Mode gained *Add anyway, and don't ask
again for <item>* (`fix-sold-out-ignore`, merged as `4fbf8bd`). Every tap on a
sold-out item used to open the prompt again. The mute is in memory, an item
leaves it the first time it is in stock again, and a muted add still logs the
oversell — the demand this phase's prep list reads. `useOrders.ts`
(`ignoredSoldOut`, `ignoreSoldOutFor`, `addToCart`), `StockNotices.tsx`
(`SoldOutPrompt`'s `onIgnore`), `OrderModeScreen.tsx`.

## What changed

### Task 1 — `quantile`

`quantile(values, p)` in `metrics.ts`, `p` in 0..1, interpolating between order
statistics (R-7, the spreadsheet `PERCENTILE.INC` rule). Interpolated because the
samples are five to eight sessions, and nearest-rank would make the prep slider a
staircase. Empty is `null`.

### Task 2 — `paceCurves` and `projectSession`

New file, `src/app/analytics/forecast.ts`. The brief puts `quantile` in
`metrics.ts` and names no home for the rest; `PHASE-1.md`'s table named a
`forecast.ts`, and `metrics.ts` is 3,100 lines, so the forecasts went there.

```ts
paceCurve(session, orders): PaceCurve | null      // shares at each 15-min mark
paceCurves(sessions, orders): Map<id, PaceCurve>
comparableSessions(pool, target): { basis, sessions, enough }
projectSession({ live, orders, sessions, curves, now }): Projection
breakEvenEta(projection, breakEvenRevenue): BreakEvenEta
tradingOffsets(session, times): number[]          // pauses folded into gaps
```

`Projection` is `projected` (p25 / p50 / p75, the p50 curve's share so far, the
pointwise-median curve) or one of three refusals: `tooFew` with the count,
`noSales`, and `tooEarly` — fewer than five of the comparables had sold anything
by this point, so dividing by their share divides by zero. The brief names only
the first refusal; the other two are what its formula does at the edges.

Comparable tiers: the first with at least five wins. So three earlier days of
this market give way to five Thursdays. When no tier has five, the widest is
reported with its count.

**Pauses.** `sessionTradingMs` gives a session's *total* trading time, and the
live session's elapsed time is exact. But a past curve needs each order's
position on the trading clock, and a session stores only how long it was paused,
not when. `tradingOffsets` folds the paused total into the longest gaps between
consecutive orders (and the start and end), largest first. See *Bugs found*.

### Task 3 — The pace panel

`tabs/PacePanel.tsx`, on Finance above everything else, only when the scope is a
session whose status is not `ended` (so a paused session shows it too):

> Rs 14,200 so far, 2h 40m in. Similar sessions were 61% done at this point.
> **Projected Rs 20,000 – 26,500.** Break-even Rs 18,400 — likely passed around
> 4:40 pm.

Its subtitle names the comparison: *A projection, from 8 recent Saturdays*.
Variants: *already passed*; *similar sessions finished short of it*; and, while
paused, *likely passed after about 40m more trading* — a clock time needs the
pause's length, which is not known. Blocked break-even omits the sentence.

`AnalyticsView` resolves it: `paceCurves` is keyed on orders and sessions (a
past curve does not change with the time), the projection on `now` (it is meant
to). `FinanceTab` and `PacePanel` compute nothing (ADR-009). `describePace` is
pure and checked against the brief's own sentence.

### Task 4 — `prepList`

In `forecast.ts`: `sessionDemand(orders, sessionId)` and
`prepList({ menuItems, assignments, stockItems, orders, sessions, basis, p })`.
Items with a suggested prep of 0 are left out. Ingredients are sorted with the
short ones first and then by name — not by how short, since grams and pieces do
not sort against each other.

**Basis.** D2's tiers need a *target* session to compare with, and before a
service there is none. The sheet asks instead: *Like* — recent sessions, a
weekday, or an event, each listed only when it has ended sessions, with the
count. No fallback between tiers: what is chosen is what is used, and under five
it says so.

### Task 5 — The prep list sheet

`inventory/PrepSheet.tsx`, opened by **Prep list** in the Shelf header beside
*Reorder*. The *Like* picker, a p50–p95 slider (step 5) labelled *run lean /
most days / rarely run out*, the item table (*Item · Typical demand · Suggested
prep*) and the ingredient table (*Ingredient · Needed · Have · Short by*), and
**Print list**. Both choices are sticky (`inventory.prepQuantile`,
`inventory.prepBasis`).

The brief's one table with all seven columns is two here: ingredients are shared
between items (a patty serves the burger and the deal), so one row per item
cannot carry them.

Print goes through `printReorderList` in `useSettings.ts`, which now takes a
title (default `REORDER LIST`). Its heading is centred by computation now; the
reorder list's heading moved one space right (15 spaces instead of 14). Nothing
else on the printed reorder list changed.

`orders`, `sessions` and `events` are threaded `App` → `InventoryScreen` →
`InventoryView` — the first stock screen to read sales.

### Task 6 — Documentation

ADR-035, ADR-036; `01-DOMAIN.md` (*Pace and prep*, and the oversell's mute and
double count); `OPEN.md` (three entries); `ROADMAP.md`; this document.

## Files touched

| Path | What changed |
|---|---|
| `src/app/analytics/metrics.ts` | `quantile` |
| `src/app/analytics/forecast.ts` | **new** — pace curves, comparables, projection, break-even time, demand, prep list |
| `src/app/analytics/tabs/PacePanel.tsx` | **new** — the panel and its pure sentences |
| `src/app/analytics/tabs/FinanceTab.tsx` | `pace` prop; the panel at the top |
| `src/app/analytics/AnalyticsView.tsx` | curves, the live-scoped session, the pace memo |
| `src/app/inventory/PrepSheet.tsx` | **new** — the sheet, `prepPrintLines`, the basis key |
| `src/app/inventory/InventoryView.tsx` | *Prep list* button, the sheet, its back step; `orders`/`sessions`/`events` props |
| `src/app/screens/InventoryScreen.tsx`, `src/app/App.tsx` | thread those three through |
| `src/app/state/useSettings.ts` | `printReorderList(lines, title?)` |
| `src/app/ui/hints.ts` | `HINT.prepList` |
| `metrics.check.ts` | 49 checks |
| `lib/sessions.ts` | read, unchanged — `sessionTradingMs` is right for a live session; the gap is the stored data, not the function |
| `lib/inventory.ts` | read, unchanged — `requirementsFor` already flattens deals, and add-ons are items |

No schema change. No new dependency.

## Invariants introduced

None in `03-INVARIANTS.md`. Convention 5 already draws the line this phase sits
on — pace is a projection (moves with the clock, labelled), prep is a target
(takes no `now`) — and both functions are written to it.

## How to verify

**Checked** (`pnpm check:metrics`, 49 new):

- `quantile`: `[1..5]` at p50 = 3, p80 = 4.2, p0 = 1, p100 = 5; empty is `null`;
  nearest-rank's 4 asserted against.
- Pace: the curve at each quarter hour; a void is not in it; a session 50% into
  curves at 50% projects 2×; four comparables → `tooFew` with 4; **a pause does
  not advance the mark** — resumed or in progress — with the wall-clock answer
  (Rs 300 instead of 600) asserted against; an overnight pause folds into the
  longest gap, so the curve is 2 hours, not 12; tiers (3 event days → weekday,
  5 → event); the newest eight; break-even read off the p50 curve at 82.5 min,
  *passed*, *unlikely*.
- The panel: the brief's sentence verbatim; a point (the p50) is not shown;
  blocked break-even omitted; paused gives trading time; fewer than five.
- Prep: **the regression** — an item that sold out every time (10 sold, 3
  oversold, five sessions) suggests 13, and mean sales (10) is asserted against;
  ingredients through a deal; p50/p80/p95 = 6/9/10 for a spread item; a weekday
  with no sessions → too few; on the demo, p95's total above p50's; the printed
  lines.

**By hand**, against a **copy** of the real database:

1. Start a session, sell something, and open Analytics → Finance scoped to that
   session. With fewer than five earlier sessions on the same weekday and fewer
   than five overall, it reads *Need 5 similar sessions to project — have N.*
   *Wrong:* a range drawn from one or two sessions.
2. With five or more, it reads *Rs … so far, …h …m in. … Projected Rs A – B.*
   *Wrong:* a single projected figure; or the panel on a finished session, or on
   a date range.
3. Pause the session, wait a few minutes, reopen Finance. The *h m in* has not
   moved, and break-even reads *after about … more trading*. *Wrong:* the elapsed
   time growing while paused, or a clock time.
4. Inventory → Shelf → **Prep list**. Note the suggested prep, slide to p95: the
   numbers rise or stay. Slide to p50: they fall or stay. *Wrong:* the same
   numbers at every position, or p95 lower than p50.
5. On an item you know ran out (an *Add anyway* in its history), the suggested
   prep at p50 is above what it typically sold. *Wrong:* exactly its average
   sales.
6. **Print list** prints *PREP LIST* on the receipt printer. Reorder's print still
   reads *REORDER LIST*.
7. Order Mode: with an item out of stock, tap it, choose *Add anyway, and don't
   ask again*, then tap it again — it goes straight into the cart. Restock it,
   use it to zero again, tap it: the prompt is back. *Wrong:* the prompt on every
   tap after muting, or never again after a restock.

**Not run:** `cargo test`, the Tauri build, and `smoke.check.mjs` do not run in
this environment. No `data-*` attribute used by the smoke check was renamed; new
ones are `data-pace-panel`, `data-prep-sheet`, `data-open-prep`,
`data-prep-slider`, `data-prep-quantile`, `data-prep-items`,
`data-prep-ingredients`, `data-prep-too-few`, `data-sold-out-ignore`. The screens
were not looked at: the app's login gate is not passable by an agent.

## Bugs found and deliberately not fixed

All three are in `OPEN.md`.

- **A session's pauses are stored as a total.** `tradingOffsets` places them in
  the longest gaps; wrong when a short pause fell in a busy stretch of a session
  that also had a long quiet one. The fix is a pause log.
- **Prep demand counts an oversold unit twice.** D4 as written, against how
  `oversoldQuantity` works here. Argued in ADR-036; the owner decides.
- **The widest comparable tier mixes evenings with market days**, so the band is
  wide until same-weekday history builds. Recorded so it is not taken for a bug.

## Carried forward

> See `docs/OPEN.md`. This phase closed nothing in the register.

## What the next phase can now assume

- **Phase 2 is next.** It does not touch anything here, except that the prep
  sheet shows quantities through `formatQuantityLabel` — if Phase 2 adds
  `formatWithPortion`, the ingredient table is a natural place for *about 32
  patties*, but the brief does not ask for it.
- **Phase 3 (the grill, in patties)** can read prep demand per item; patties per
  item are `MenuItem.patties`, and `prepList`'s items carry the menu item.
- **Do not make prep depend on `now`**, and do not make the projection a single
  figure. The first turns a target into something that moves as it is read; the
  second turns a projection into a promise. Both are convention 5.
- **Do not compare a live session with itself.** `projectSession` excludes it by
  id *and* by having no curve (it has not ended); keep both.
- **Do not reuse `comparableSessions` for prep without a target.** Its tiers are
  relative to a session; the prep sheet picks a basis explicitly through
  `sessionsLike` and does not fall back.
- Phase 6 (the export) may want the prep list as a sheet; `prepList` is pure and
  takes everything it needs.
- **Disagreements with the brief**, settled here and open to the owner: D4's
  formula double-counts oversells in this codebase (built as written); the brief's
  single seven-column table is two tables; *Similar sessions* needed two more
  refusals (`noSales`, `tooEarly`) than the brief names; prep has no target
  session, so the sheet asks which sessions the next one is like.
