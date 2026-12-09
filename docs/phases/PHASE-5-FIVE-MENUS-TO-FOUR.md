# Phase 5 — Five menus to four

**Status:** complete · 2026-12
**Base commit:** `f4b48fd` — "Grill capacity has no upper limit"
**Branch:** `phase-5`, off `master`
**ADRs:** 041
**Checks:** 754 → 758 in `metrics.check.ts`

---

## Goal

Taking an order and watching the board were two destinations on the home screen
and a third way between them: a quick-swap button in every section's bar that
went to Order Mode from anywhere, and to All Orders from Order Mode. Nowhere else
in the program worked like that. Analytics, Inventory and Settings keep their
screens as tabs in the bar, and the two order screens — one job, the same board
seen from the counter and from the kitchen — were the exception that had to be
learnt separately.

The bar itself read in the wrong order. The section's title sat on the left
between Home and the tabs, undo and redo were stranded at the far end, Home was
the same size as everything else despite being the most-pressed control, and a
section-coloured gradient washed down from the top of every screen.

## What changed

### Task 1 — Orders is one section; Home has four tiles

`OrdersTabs` (`Navigation.tsx`) puts `[ Take order ] [ All orders ]` in the nav
slot of both screens (`data-orders-tab="take"` / `"all"`). Each tab is still its
own `View` (`orderMode`, `allOrders`) and switching is `navigate` — see ADR-041
for why it is not one view with tab state. Back from All orders lands on Take
order, as back from a tab does elsewhere.

`BoardScreen` always fills the nav slot now (the tabs), with the *This session /
Everything* filter after them, behind a hairline, while a session is live.

`HomeScreen` has four tiles in a 3 × 3 grid: Orders two columns wide and the
full height, Inventory, Analytics and Settings stacked beside it. The Orders tile
keeps the id `order` (teal, and the smoke check's selector), opens on Take order,
and takes the board's count and badge from the old All Orders tile through a pure
`ordersCaption(liveSessionName, openOrderCount)` — *Riverside Market · trading ·
4 on the board*, and no *0 on the board* when the board is empty.

`SECTION_LABEL` reads *Orders* for both `order` and `orders`; the back labels
read *Take order* and *All orders*. Two strings that sent people to "All Orders"
now say where things are: the scope picker's empty state (*Start one from Orders
→ All orders*) and the not-undoable note after checkout (*Void it from its ticket
on the board*).

`smoke.check.mjs` moves between the screens by tab instead of going home and
back (D7). This landed here rather than in Task 3, with the tile it depends on,
so no commit leaves the script clicking a tile that no longer exists.

### Task 2 — the bar

`Navigation` is `[‹ back] [⌂ Home] ··· tabs / actions ··· │ [↶][↷] [TITLE]`:

- the quick-swap button (`data-nav-orders`) is deleted, and its `onOtherBoard`
  prop is gone from `Navigation`, `ScreenShell`, every screen and `App.tsx`
  (`handleOrdersNavigation`);
- Home is `IconButton size="lg"` — 56 px — with a 28 px icon;
- the title pill moves to the far end, after undo/redo, with its treatment
  unchanged (`theme.soft`, `theme.color` border and text, hidden below `lg` as
  before); the divider stays immediately left of undo/redo;
- the background is flat `var(--app-bg)`; the coloured hairline stays.

### Task 3 — colours and narrow screens

**D5.** Each Orders tab carries its own screen's colour as `tone`: the lit pill is
teal on Take order and blue on All orders, and hovering the other tab shows the
colour you are about to land in.

**D6.** Labelled actions in the bar drop their words below the `lg` breakpoint:

| Control | Below `lg` |
|---|---|
| Analytics · **Export** | icon and chevron; `aria-label="Export"`. Through a new `Button` prop, `iconOnlyBelowLg`, which hides the label's wrapper so no stray gap is left |
| Analytics · **Earlier stock** toggle | a `Package` icon stands in for the words, so the switch is never bare; the `Toggle` keeps its own label |
| Inventory · **N low · reorder** | the icon and the count; the count is the warning, not the button's name |
| Analytics · scope picker | **unchanged** — its label is the period every figure covers, not an action's name |
| All orders · *This session / Everything* | **unchanged** — a tab set, not an action |

## Files touched

| Path | What changed |
|---|---|
| `src/app/components/Navigation.tsx` | `OrdersTabs`; the bar's new order; Home `lg`; no quick-swap; no gradient; `SECTION_ICON.orders` is the cart |
| `src/app/components/HomeScreen.tsx` | four tiles, 3 × 3; `ordersCaption` |
| `src/app/components/ScreenShell.tsx` | `onOtherBoard`, `isOrderMode` removed |
| `src/app/screens/OrderModeScreen.tsx` | the tabs in its own bar; `onOtherBoard` removed |
| `src/app/screens/BoardScreen.tsx` | the tabs, the session filter after them; `onOtherBoard` removed |
| `src/app/screens/AnalyticsScreen.tsx`, `InventoryScreen.tsx`, `SettingsScreen.tsx` | `onOtherBoard` removed |
| `src/app/App.tsx` | `handleOrdersNavigation` and its six props removed |
| `src/app/lib/navigation.tsx` | `VIEW_LABEL`: *Take order*, *All orders* |
| `src/app/ui/tokens.ts` | `SECTION_LABEL`: *Orders* for both |
| `src/app/ui/primitives.tsx` | `Button`'s `iconOnlyBelowLg` |
| `src/app/analytics/ExportMenu.tsx`, `AnalyticsView.tsx`, `src/app/inventory/InventoryView.tsx` | D6 |
| `src/app/analytics/ScopePicker.tsx`, `src/app/state/useOrders.ts` | the two strings |
| `smoke.check.mjs` | tab selectors (D7) — **unrun** |
| `metrics.check.ts` | 4 checks |
| `src/app/state/useOrders.ts` `navigateTo('orderMode')` | **checked, unchanged** — an edit started from All orders still lands on Take order, and back returns to All orders |
| `src/app/state/useSettings.ts` | **checked, unchanged** — it re-locks revenue on leaving Analytics by view; no view was renamed |

## Invariants introduced

None in `03-INVARIANTS.md`. ADR-041 records the shape: the two Orders tabs are two
views, and switching is `navigate`.

## How to verify

**Checked** (4 new): `ordersCaption` — trading with 4 on the board; no session
with 2; an empty board says *Take an order* alone; and **the regression**, the
wrong answer *… · 0 on the board*, is not what it returns.

**By hand** (the owner):

1. **Home.** *Right:* four tiles — Orders (large, teal, with the board's count
   as a badge when there are open tickets), Inventory, Analytics, Settings.
   *Wrong:* an All Orders tile, or a gap in the grid.
2. **Orders → All orders.** From Take order, *All orders* is one tap in the bar
   and its pill turns blue; *Take order* is teal. *Wrong:* a second quick-access
   button still in the bar beside Home.
3. **Back.** Take order → All orders → back. *Right:* Take order. Back again:
   the main menu. *Wrong:* back from All orders goes straight to the main menu.
4. **The bar, any section.** *Right:* back, a larger Home, the section's tabs,
   then a divider, undo, redo, and the section title last at the far right.
   *Wrong:* the title between Home and the tabs, or anything after the title.
   On Take order the title sits against the parked sidebar, not over the cart.
5. **No gradient.** *Right:* the bar is the same flat black as the page with a
   coloured line under it. *Wrong:* a coloured wash fading down from the top.
6. **Narrow window** (below 1024 px wide, or a high display scale). Analytics:
   *Export* is a download icon and a chevron; *Earlier stock* (a session scope)
   is a box icon and its switch. Inventory with low items: the clipboard and the
   count. *Wrong:* labels clipped mid-word, or the tabs pushed off the bar.
7. **Start an edit from All orders** (press and hold a ticket, release on
   **Edit**, to the left). *Right:* it lands on Take order with the ticket in
   the cart, the *Take order* tab lit; back returns to All orders. *Wrong:* it
   stays on All orders, or back goes to the main menu.

**Not run here:** `cargo test`, the Tauri build, `smoke.check.mjs` (whose
selectors were updated for the tabs). No schema changes this phase.

## Bugs found and deliberately not fixed

- **Switching tab in Orders fades the whole page** — filed in `OPEN.md`. The
  two tabs are two views, so `App.tsx`'s page transition runs between them; a
  tab in any other section swaps only the content under a bar that stays. Not a
  regression: the quick-swap button did the same.

## Carried forward

> See `docs/OPEN.md`. Nothing closed this phase. *The whole nav slot is outside
> the revenue lock* is untouched and is Phase 6's first job.

## What the next phase can now assume

- **`OrdersTabs`** is how anything reaches the other Orders screen. Do not add a
  shortcut back into the bar; ADR-041 removed the one that was there.
- **`View` still has `orderMode` and `allOrders`.** Code that sends somebody to
  Take order (`useOrders` on starting an edit) navigates to `orderMode`, as
  before.
- **`Button` has `iconOnlyBelowLg`.** Any new labelled control in the bar
  should use it (with an `aria-label`) rather than hand-rolling `hidden lg:`.
  Phase 6's export changes should keep it on the Export trigger.
- **The bar's background is flat.** Phase 7's bloom is where the section warmth
  is meant to go; do not bring the gradient back.
- **Disagreements with the brief:**
  - **D3 not built.** The brief asks for a right-inset on `NavSlotTarget` set to
    the sidebar width, so the title sits against the parked sidebar and not over
    the cart. In this code the bar is rendered *inside* Take order's board
    column (`OrderModeScreen`), so its far end already is the sidebar's edge and
    the cart is never under it. An inset of the sidebar's width would push the
    title that far *off* the edge. The intent holds by construction.
  - **D7 moved to Task 1**, with the tile it depends on.
  - **Two Orders `View`s, not one.** The brief says "one section"; it is one
    section to the user (one tile, one title, tabs), and two views in the code.
    ADR-041 says why.
