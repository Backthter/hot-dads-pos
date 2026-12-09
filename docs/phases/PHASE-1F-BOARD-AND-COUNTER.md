# Phase 1F — The board and the counter

**Status:** complete · 2026-12
**Base commit:** `d69603a` — "Phase 1C-iv: Things"
**Branch:** `phase-1f`, off `master`
**ADRs:** 030–032
**Checks:** 550 → 593 in `metrics.check.ts`

---

## Goal

Three things the stall hit every service. **Voiding was nearly impossible on the
touchscreen**: the ticket's Void button only appeared on hover, which a finger
does not have, and then wanted a second tap on the same invisible spot. **There
was no way to sell "Classic, extra cheese"** except a menu item per combination
or a note that charged nothing and took no cheese off the shelf. And **the grill
could not see what it had to cook**: a Meal Deal is two double burgers, a Classic
with an extra patty is a double, and nothing on the board said so or added it up.

The owner's direction (2026-12-09) shaped all three: no void reasons, add-ons on
menu items, and a simple program for stalls.

## What changed

### Task 1 — Void from the ticket menu

`TicketActionMenu.tsx` gains a Void disc on the ticket's **bottom-left
diagonal** (`voidTargetRect`), hit-tested as a rectangle (`isOver`) against the
pointer in the zoom-normalised space (`pointerPoint`), lit while the pointer is
over it, and voiding on release. Over the disc no direction arms, so release does
exactly what is lit. Delete/Backspace voids while the menu is open. Not a
`TicketAction`. `App.tsx` passes `onVoid`: `commitVoid`, then a toast naming
the order.

`useOrders.voidOrder` is split: `commitVoid` is the body of the old confirmed
branch, unchanged in behaviour, and returns the order number for the toast; the
hover button's arm-then-confirm still calls it. **A void takes an open edit**:
`voidInLists` (pure, `lib/orders.ts`) removes a parked session whose
`editingOrderId` is the order, and `commitVoid` restores/removes it in the same
undo entry. Order Mode shows **Void this order** beside *Cancel edit*.

`hints.ts`: nothing to delete — `HINT.costFixed` / `HINT.costVariable` were
already removed in 1C-ii-b (see *What the next phase can now assume*).

### Task 2 — Add-ons: the model

`MenuItem.addOn?: { for?: string[] }`, `MenuItem.patties?: number`,
`CartItem.addOnTo?: string`, each with the *why* on the field. Four columns in
`lib.rs`, `schema.ts` and `persistence.ts`: `menu_items.add_on` (JSON, via
`parseAddOn`: NULL → not an add-on, `'{}'` → offered on everything, unparseable
→ not an add-on), `menu_items.patties` (NULL → absent, never 0),
`order_items.add_on_to`, `parked_session_cart_items.add_on_to`.

`lib/orders.ts`: `lineKey`, `addOnsFor` (the deal test is the caller's —
`isDealItem` stays the only one), `groupLines`.

Demo: *Extra cheese* (Rs 80, one cheese slice, `addOn: {}`) and *Extra patty*
(Rs 250, one patty, `patties: 1`, Classic and Deluxe only); Classic and Chicken
1 patty, Deluxe 2. Eight tickets carry an add-on — three patties on a Classic,
five cheeses — chosen **without drawing from the random stream** and only on
undiscounted, unvoided tickets, so every other ticket is unchanged and takings
rise by exactly Rs 1,150. `demo/build.ts` now checks the four columns field by
field (a parked-cart probe exercises `parked_session_cart_items.add_on_to`, then
the final save removes it) and fails if no order carries an add-on.

### Task 3 — Add-ons in the cart

Every cart match in `useOrders` is by `lineKey`, through two pure helpers:
`withLineAdded` and `withLineRemoved` (a parent taken to zero takes its add-ons,
same update, same undo entry; 2 → 1 leaves them). `addAddOn` / `removeAddOn` go
through `addToCart` / `removeFromCart`; the sold-out prompt carries `addOnTo`.

**Verified, not assumed:** `costCart` and `deductStockForCart` needed no change.
An add-on line has its own menu item and recipe, so `unitCostFor` freezes its
cost and `stockUsageForCart` deducts its cheese — and `returnStockForCart`
returns it on a void through the same function.

Order Mode: add-ons are off the grid; cart lines render through `groupLines`
with `+1 Extra cheese Rs 80` under the burger and its own − and +; tapping a
burger's line toggles 44 px chips.

### Task 4 — Ticket, printout, Settings

`TicketFace` and `printTicket.formatTicket` group through `groupLines`. Settings'
`MenuItemRow` gains an **Add-on** toggle with **Offered on** (multi-select of
non-deal, non-add-on items, *All* when none), and a **Patties** stepper
(`— 1 2 3`) hidden on deals. Hints for all three.

### Task 5 — `ticketTally`

`ticketTally`, `sumTallies`, `describeTally` in `lib/orders.ts`, with the
round-robin rule and D10 in the comment.

### Task 6 — The tally on the board

A muted, truncated line under every ticket and a burgers-only summary in each
section header (not on the collapsed grill strip). Through `cachedTicketTally`,
a `WeakMap` on the ticket's `items` array checked against the menu, because the
board re-renders on the clock tick.

### Task 7 — The cart tally

One muted line above Cash / Transfer. Same function.

## Files touched

| Path | What changed |
|---|---|
| `src/app/types.ts` | `addOn`, `patties`, `addOnTo` |
| `src-tauri/src/lib.rs`, `src/db/schema.ts`, `src/db/persistence.ts` | the four columns; `parseAddOn` |
| `src/app/lib/orders.ts` | `voidInLists`, `lineKey`, `addOnsFor`, `groupLines`, `withLineAdded`, `withLineRemoved`, `ticketTally`, `sumTallies`, `describeTally`, `cachedTicketTally` |
| `src/app/state/useOrders.ts` | `commitVoid`, line-keyed cart, `addAddOn` / `removeAddOn` |
| `src/app/components/TicketActionMenu.tsx` | the Void target, `voidTargetRect`, `isOver`, `onVoid` |
| `src/app/components/Ticket.tsx`, `Section.tsx` | grouped add-ons; the tally |
| `src/app/screens/OrderModeScreen.tsx`, `BoardScreen.tsx`, `src/app/App.tsx` | void wiring and toast; chips; tallies |
| `src/app/settings/SettingsView.tsx`, `src/app/ui/hints.ts` | add-on toggle, offered on, patties |
| `src/print/printTicket.ts` | grouped add-ons |
| `demo/data.ts`, `demo/build.ts` | add-ons, patties, round-trip probe, measurement |
| `metrics.check.ts` | 43 checks; the D7 fingerprint now strips the demo's add-ons before comparing |
| `src/app/state/useStock.ts` | read; **checked, already correct** — `deductStockForCart` / `returnStockForCart` handle add-on lines through the recipe |
| `smoke.check.mjs` | read; no selector this phase renamed. `[data-void-order]` is untouched |

## Invariants introduced

None in `03-INVARIANTS.md`. One rule worth knowing: **cart lines are keyed by
`lineKey`, never by `menuItemId` alone.** Anything new that finds, merges or
removes a cart line must use it, or the cheese on a Deluxe lands on the Classic.

## How to verify

**Checked** (43 new): `voidInLists` (the edit goes, another cart is untouched,
void → undo → redo counts once); the Void target's geometry and hit test;
`addOnsFor`, `groupLines`, `lineKey` (and the old key's wrong answer);
`withLineRemoved` / `withLineAdded` (D6 both ways; two cheeses on two burgers);
a cheesy Classic uses **two** cheese slices; the printout puts the cheese under
its burger; **revenue**: the demo's takings are exactly Rs 400,809 + Rs 1,150;
`ticketTally` — the Meal Deal ticket is 7 items, not 4; add-ons are not items;
round-robin; triple; absent parent; unresolved; name-resolved components;
`describeTally`'s forms; `sumTallies`. The regression for the tally is
*the wrong answer counts lines*.

**Schema** ran through `pnpm demo:build`: the four columns round-trip field by
field.

**By hand** (the owner — the login gate stops an agent):

1. Touchscreen: press and hold a Preparing ticket, release on the bottom-left
   **Void** disc. *Right:* it leaves the board with a toast *Order #N voided*,
   and the nav-bar Undo brings it back after its confirm. *Wrong:* nothing
   happens, or a confirm pops up before the void.
2. Open a ticket for editing, tap **Void this order**, then Undo. *Right:* the
   order is back and its edit tab is back; Redo removes both. *Wrong:* an
   *Editing* ring or a parked edit tab left behind after the void.
3. Classic → tap the line → **+ Extra cheese**. *Right:* `+1 Extra cheese Rs 80`
   under the Classic, total up 80, the board ticket and the printed ticket show
   it under the burger, and Cheese slice on the shelf goes down by **2**.
   *Wrong:* down by 1, or the cheese printed at the bottom.
4. Classic + Extra patty. *Right:* the ticket reads `1 burger — all double`.
   *Wrong:* `2 items`, or `all single`.
5. Ring up a Meal Deal. *Right:* `4 items · 2 burgers — 2 double` under the
   ticket, and the Preparing header counts them. *Wrong:* `1 item`.
6. Settings → Extra cheese: *Add-on* is on, *Offered on* reads *All*; Meal Deal
   has neither toggle nor *Patties*.

**Not run:** `cargo test`, the Tauri build, `smoke.check.mjs`. **The four new
columns have never run under the real Tauri migration.**

## Bugs found and deliberately not fixed

- **The cart's remove button is hover-only** — the Void defect, on the cart
  (filed).
- **An oversell is stamped on every line of its item**, so the same add-on on two
  burgers double-counts it (filed).
- **Which Classic gets the cheese** is not recorded — D5's known limit (filed).
- **Introduced and fixed:** the first fingerprint comparison after the demo grew
  add-ons failed — stripping the add-on lines was not enough, because the menu
  had grown two items and `patties`. The check now strips all three, and passes
  identical.

## Carried forward

> See `docs/OPEN.md`.

The two handoff findings this phase was told to file were **already handled by
1C-iv**, which ran first: `metrics.check.ts` is never typechecked is filed there,
and *Passed B/E at names a ticket without its session* was fixed and closed.

## What the next phase can now assume

- **`MenuItem.patties` and `ticketTally` are Phase 3's.** Grill capacity in
  patties is `bySize` summed as patties; build `grillLoad` on `ticketTally`, not
  on a second count. The tally reads the current menu — do not freeze it.
- **Add-ons are menu items.** 1C-iv's Business table already gets them as rows,
  *Bought together* gets them as pairs, and **1G's Recipes screen gets them as
  items needing a recipe** — Extra cheese and Extra patty have one in the demo;
  a new add-on starts with *No recipe*, which is correct.
- **Cart lines are keyed by `lineKey`.** `withLineAdded` / `withLineRemoved` are
  the only cart mutations; add a third through them, not beside them.
- `commitVoid` is the one void path; `voidOrder` is the hover button's wrapper.
  `TicketMenuProvider` takes `onVoid`; do not put `'void'` into `TicketAction`.
- **Disagreements with the prompt:** (1) It numbered this phase's ADRs from 027
  and told it to set **Now** to 1C-iv; Part A's order ran 1C-iv first, so the
  ADRs are 030–032 and **Now** is 1G. (2) The R7 hint deletion and the two
  handoff findings were already done — above. (3) "Up from 493" checks — it was
  550 when this phase started.
