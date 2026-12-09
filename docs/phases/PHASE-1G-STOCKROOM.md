# Phase 1G — A simpler stockroom

**Status:** complete · 2026-12 — in two sessions: **1G-i** (Tasks 1–3, to the cut
line) and **1G-ii** (Tasks 4–7)
**Base commits:** 1G-i `e5ae4a1` — "Phase 1F: The board and the counter";
1G-ii `629145c` — "Phase 1G-i: A simpler stockroom, to the cut line"
**Branches:** `phase-1g` and `phase-1g-ii`, each off `master`
**ADRs:** 033–034
**Checks:** 593 → 605 in `metrics.check.ts` (all in 1G-i; 1G-ii added none)

---

## Goal

The owner reported two things broken and one thing hard. **Assign Stock's
ingredient list could not be scrolled** — it closed the moment it moved, so any
shelf longer than about seven items had items nobody could pick. **Choosing an
ingredient** was a dropdown of names, when building a recipe is a matter of
looking at the shelf. And **finding anything in Inventory meant knowing where it
was hidden**: waste three screens deep under *Add Stock → Manage*, packets on
their own screen, one item edited in three places.

The brief's cut line is after Task 3 — the two reported breakages and the screen
they were on. 1G-i took it: that session had already run two full phases, and
Tasks 4–6 rebuild `InventoryView` (a thousand lines) around a new item sheet,
which is a session's work on its own. 1G-ii did them.

## What changed

### Task 1 — Popovers stop closing when their own list scrolls

`Popover` closes on any scroll outside its trigger, because a panel positioned
once cannot follow a moved trigger. The panel is portalled to `document.body`,
so it was **never inside `hostRef`**, and scrolling the list itself closed it.
`PopoverPanel` now hands its element to a `panelRef`, and the listener ignores
scrolls inside the trigger **or** the panel; anything else still closes it. The
panel gets `overscroll-behavior: contain`. Fixed in the primitive only.

Every user gets the fix: `<Select>` in `CostsPanel.tsx`, `AssignScreen.tsx`,
`SettingsView.tsx`; `<Popover>` in `ExportMenu.tsx`, `ScopePicker.tsx`,
`SessionBar.tsx` and `Select` itself (`primitives.tsx`). The other portals —
`Dialog`, `Toast`, `Tooltip`, `TicketActionMenu`, the nav slot — were checked:
only `Tooltip` closes on scroll, and it holds no list, so nothing else has this
defect.

### Task 2 — `StockPicker`

`src/app/inventory/StockPicker.tsx`: a `Dialog` about 80% of the window, a search
field, a scrolling grid (`auto-fill, minmax(150px, 1fr)`) of compact tiles —
icon, name, on hand, the low colour — at least 56 px tall. Alphabetical, taken
items last and marked *In recipe*; for a swap the current item stays pickable.
No match: *Nothing called "x" on the shelf. Add it on the Shelf tab first.* It
never creates items. `useBackHandler` while open. `pickerOrder` is pure and
checked.

The tiles are the picker's own, not `StockTile`: `StockTile` is 112–146 px tall
with a layout animation, built for the shelf grid; reusing it at this size meant
overriding most of it. Same icon, same quantity formatting, same low colour.

### Task 3 — Recipes

`AssignScreen.tsx` (file and export names kept): tab, header and hints read
*Recipes*. The grid follows `recipeOrder` — no recipe first, badged *No recipe*
in `WARNING`, then alphabetical; deals absent; a search past twelve items. Rows:
the ingredient is a button that opens the picker to swap; − / + around the
quantity (1 for pieces, 10 for g/ml, 0.01 for kg/L); a unit `Select` only for
mass and volume, plain *pcs* otherwise. *Add ingredient* opens the picker with
the recipe's items taken; picking appends a row — `1` for pieces, empty and
focused for a weight. `addRow` and the *Choose stock item…* placeholder are gone.

Visible *Assign Stock* text elsewhere now says *Recipes*: the two `dataQuality`
messages in `metrics.ts`, the break-even note in `BusinessTab.tsx`, the shelf
sidebar's empty line in `InventoryView.tsx`, and the add-on hint from 1F.

### Task 4 — The item sheet (1G-ii)

`src/app/inventory/ItemSheet.tsx`, a `Dialog` opened by tapping a Shelf tile or
a row in the shelf sidebar. Its header is the icon, the name, the on-hand amount
in large type and *Low*; it reads the **live** item by id, so the number moves
as you act and the sheet closes itself when the item is deleted. Segments,
defaulting to Add, each mounted when chosen (not hidden), with one scrolling
region:

- **Add** — `QuickAddBody`, split out of `QuickAddPanel` (the full-screen wrapper
  was then deleted in Task 5).
- **Use up** — `UseUpPanel`, the subtract section moved out of `StockEditor`:
  amount (with the family's unit chips), **Waste** or **Fix the number**, *Take
  off*. `adjustStock` with `'waste'` / `'correction'`, so waste still asks before
  undo.
- **Count** — *How many are actually there?*, prefilled with the live quantity,
  a line *That's 7 pcs fewer than the app thought*, and **Save count** →
  `stockTake([{ stockItemId, counted, variance }], 'Counted on its own')`. Saving
  is disabled when the count matches: `stockTake` records nothing for a zero
  variance, and a button that does nothing is worse than a greyed one. The
  brief's line passes `item` in the `StockTakeLine`; the type has no such field
  (the whole-shelf screen adds it locally), so it is left out.
- **Edit** — `StockEditor` with a new `embedded` mode: no header, no preview
  column, no lot cost, and **no amount field**. The quantity saved is always the
  item's live one. Without that, a delivery added in the sheet followed by a
  threshold fix would save the pre-delivery amount and post an `edit` taking the
  delivery back off — a defect this phase would have introduced. The unit can
  only be restated within its family, and the item is spread first so a field the
  form does not edit survives a save. The packet fields were already in
  `StockEditor`; they save with the item (see *Disagreements*). Below, the
  **danger area**: *Empty to zero* (`drainStock([id], 'Emptied <name>')`,
  disabled at 0) and *Delete item* (tap twice, as the editor's delete did), each
  with one sentence.
- **Footer** — the item's last five **standing** movements, through
  `MovementRow`, extracted from the History tab so both draw the same line. *All
  history* switches to History with its existing item filter set to this item —
  the filter was lifted from `HistoryPanel` into `InventoryView` for this.

### Task 5 — The Shelf (1G-ii)

Tabs **Shelf · Recipes · History** — labels only; `data-inv-tab` values stay
`add`, `assign`, `history`. The Shelf header: search, **New item** (the existing
editor as a full screen in new mode, the smaller change), **Count everything**
(the existing `StockTakeScreen`), **Reorder (N)** always (D8; *Reorder* at zero),
and **⋯** — a `Popover` with *Empty everything…*, which opens a `ConfirmDialog`
in the old Drain mode's words and then calls `drainStock` on every item, as Drain
everything did. The old flow was a mode and then a button — two steps — so the
dialog keeps it two.

`Screen` is `grid | stocktake | new`. Gone: the `quickAdd`, `packets`, `manage`
and `editor` screens, `draining` and its back handler, the Manage and Packets
buttons, `PacketsScreen.tsx`, and `QuickAddPanel`'s wrapper with its *Switch to*
row (`onSwap` — no home in a one-item sheet; the shelf is directly behind it).
`onSetPacket` is no longer passed to `InventoryView`.

`assignTarget` traced: Settings sets it → `InventoryScreen` → `InventoryView`'s
effect sets the `assign` tab → `AssignScreen`'s `openOn`. Nothing on the path
changed.

**`data-*` removed**, grepped in `src/`, `smoke.check.mjs`, `hometest.mjs` and
`demo/` — no readers: `data-open-manage`, `data-drain-mode`, `data-drain-all`,
`data-quick-close`, and Packets' `data-packet-row` and friends.
`data-add-new-stock` moved to the header's New item. New: `data-item-sheet`,
`data-sheet-segment`, `data-use-up`, `data-count`, `data-danger-area`,
`data-empty-item`, `data-delete-item`, `data-shelf-more`, `data-empty-all`,
`data-open-reorder-shelf`, `data-movement-row`.

### Task 6 — Words (1G-ii)

`MOVEMENT_LABELS.drained` → **Emptied**; the reason stays `'drained'`. Nothing
compares against the label: `filters.ts` and `StockHistory.tsx` build options and
presets from `MOVEMENT_LABELS` at run time, and no stock query is persisted.
`drainStock`'s history label and notes say *Emptied* (strings only). Finance's
shrinkage definition says *emptied*. Hints: `packets` and `manageStock` deleted
(no readers), `shelf` and `newStockItem` added, four rewritten to say where things
now are. `01-DOMAIN.md`: the Shelf and the sheet, empty vs delete, where a packet
is set, *Emptied*.

## Files touched

| Path | What changed |
|---|---|
| `src/app/ui/Popover.tsx` | `panelRef`, the scroll rule, `overscroll-behavior` |
| `src/app/inventory/StockPicker.tsx` | new; `pickerOrder` |
| `src/app/inventory/AssignScreen.tsx` | `recipeOrder`, badge, search, picker-driven rows, steppers |
| `src/app/inventory/InventoryView.tsx` | the tab label only |
| `src/app/ui/hints.ts` | `assignStock`, the add-on hint |
| `src/app/analytics/metrics.ts`, `tabs/BusinessTab.tsx` | wording |
| `metrics.check.ts` | 12 checks |
| `src/app/inventory/ItemSheet.tsx` | new (1G-ii): the sheet, `UseUpPanel`, the count, the danger area |
| `src/app/inventory/MovementRow.tsx` | new (1G-ii): one history line, shared |
| `src/app/inventory/QuickAddPanel.tsx` | now only `QuickAddBody`; the screen wrapper deleted |
| `src/app/inventory/StockEditor.tsx` | subtract section out; `embedded` mode |
| `src/app/inventory/InventoryView.tsx` | Shelf header, ⋯ menu, `Screen` reduced, sheet wired, History filter lifted |
| `src/app/inventory/PacketsScreen.tsx` | **deleted** |
| `src/app/screens/InventoryScreen.tsx` | `onSetPacket` no longer passed |
| `src/app/lib/inventory.ts` | `MOVEMENT_LABELS.drained` |
| `src/app/state/useStock.ts` | `drainStock`'s strings only — no handler written or changed |
| `src/app/analytics/tabs/FinanceTab.tsx`, `src/app/ui/hints.ts` | wording |
| `docs/01-DOMAIN.md`, `02-DECISIONS.md`, `OPEN.md`, `ROADMAP.md` | ADR-034 and the rest |

`data-inv-tab` values are unchanged (`add`, `assign`, `history`); no `data-*`
attribute was renamed or removed; `smoke.check.mjs` uses none of them.

## Invariants introduced

None.

## How to verify

**Checked** (12 new, all in 1G-i): `pickerOrder` — *"bu"* finds Burger bun only, case
ignored, taken last, the rest alphabetical, empty query is the shelf;
`recipeOrder` — Water first, the Meal Deal absent, the rest alphabetical; and
**the regression for the carried tasks**: the demo's waste (Rs 1,564.22), count
variance (Rs 215.93), stock bought (Rs 205,257) and shelf value (Rs 33,890.07,
one uncosted item), pinned now so Tasks 4–6 can prove they moved no number.

**1G-ii added no checks.** It moves screens and has no pure function worth the
name; the regression it is held to — **no stock figure moves** — was pinned in
1G-i and passes unchanged at every 1G-ii commit: waste Rs 1,564.22, count
variance Rs 215.93, stock bought Rs 205,257, shelf value Rs 33,890.07.

**By hand** (the owner). 1G-ii's first:

A. Shelf → tap Burger bun → **Use up** → 3 → Waste → *Take off*. *Right:* the
   sheet's number drops by 3 without leaving the sheet, History shows *Waste*,
   and Undo asks before putting them back. *Wrong:* the sheet closes, or Undo
   puts them back without asking.
B. Same sheet → **Count** → type the real number → *Save count*. *Right:* History
   shows a *Stock take* row for that item alone, noted *Counted on its own*.
   *Wrong:* a *Correction* row, or a row for every item.
C. **Edit** → *Empty to zero*. *Right:* the item stays on the shelf at 0, and
   History says *Emptied*. *Wrong:* the item disappears (that is Delete), or
   History says *Drained*.
D. **Add** 10 buns in the sheet, then **Edit** → change the threshold → *Save
   changes*. *Right:* the shelf keeps the 10. *Wrong:* the 10 vanish and History
   shows an *Edited* line of −10.
E. Shelf header with nothing low: *Reorder* is still there and opens the list.
   ⋯ → *Empty everything…* asks first. *Wrong:* no Reorder button, or the shelf
   empties on the first tap.
F. Settings → a menu item's cost line → it lands on **Recipes** with that item
   open.

Then 1G-i's:

1. Recipes → Classic Burger → **Add ingredient**. *Right:* a pop-up grid of the
   whole shelf that scrolls with a finger or wheel and stays open, with Beef
   patty, Burger bun and Cheese slice marked *In recipe*. *Wrong:* a dropdown, or
   anything that closes when you scroll.
2. Any other long dropdown — Settings' category select, the cost form's
   *Charged on*. *Right:* it scrolls. *Wrong:* it closes.
3. Recipes → Classic Burger → tap *Beef patty*. *Right:* the grid opens with Beef
   patty marked current; picking Chicken fillet swaps the row.
4. Recipes grid: Water first with a *No recipe* badge. *Wrong:* Water somewhere
   in the alphabet with *No stock assigned*.
5. Settings → a menu item's cost line → it lands on **Recipes** with that item
   open (`assignTarget` is unchanged and was not traced further).

**Not run:** `cargo test`, the Tauri build, `smoke.check.mjs`. No schema change
in either session. `smoke.check.mjs` reads none of the attributes 1G-ii removed.

## Bugs found and deliberately not fixed

1G-i: none new. The cart's hover-only remove button (1F) is the same class of
defect as the Popover's and is already filed.

1G-ii, filed in `OPEN.md`:

- **Use up can take an item below zero** — as the old *Subtract* could. Moved
  unchanged; Phase 2's quantity field is the place to refuse it.
- **Two reorder buttons counting different things** — the nav bar's *N low*
  (`isLowStock`) and the header's *Reorder (N)* (`reorderList`). Phase 5.
- **`setPacket` has no caller** since the Packets screen went.

Found and fixed inside 1G-ii:

- **The History tab offered Undo on a row already undone**, which did nothing
  (`undoMovement` ignores a reversed row). `MovementRow` now hides it. Never
  filed; pre-existing.
- **A stale amount in the embedded editor would have reversed a delivery** — see
  Task 4. Introduced by the first draft of the sheet, caught before commit, and
  the reason the embedded editor has no amount field.

## Carried forward

> See `docs/OPEN.md`.

Nothing of 1G. The register closed nothing this phase.

**Disagreements with the prompt:**

- *Edit's packet fields "wired to `onSetPacket`"* — `StockEditor` already carried
  the packet fields and saved them with the item through `saveStockItem`. Wiring
  them to `setPacket` as well would have made one *Save changes* two undo entries,
  or meant writing a second save path for fields already handled. Reused as they
  were (ADR-034, *Rejected*); `setPacket` is filed as callerless.
- *Count passes `item` in the line* — `StockTakeLine` has no `item`; left out.
- *Recent "in the format `HistoryPanel` uses"* — the format is shared
  (`MovementRow`), but the sheet lists **standing** lines only, as the old quick
  add did by default; History lists every row.

## What the next phase can now assume

- **1G is complete; start 1E.** Its prep-list button goes in the Shelf header,
  `ScreenHeader`'s `actions` in `InventoryView.tsx`, beside *Reorder*; its print
  path is the reorder sheet's (`onPrintReorder`).
- **One item's actions belong in `ItemSheet`.** Do not add a stock screen; add a
  segment or a row in a segment. Every segment calls an existing `useStock`
  handler — keep it that way.
- **The embedded `StockEditor` must never save a quantity.** Phase 2's
  `QuantityField` replaces inputs in Add, Use up and Count, not in Edit.
- **Empty is `'drained'` on disk.** Do not add a reason; do not rename the stored
  value. Show `MOVEMENT_LABELS[reason]`.
- **Phase 2's unit work edits** `QuickAddBody`, `UseUpPanel` and the count in
  `ItemSheet.tsx`, `StockEditor`, `StockTakeScreen` and `AssignScreen` — the
  brief's list for Phase 2 is right after 1G, except `QuickAddPanel` is now only
  `QuickAddBody`.
- `StockPicker` exists and is the way to choose a stock item anywhere — the item
  sheet does not need it, but anything that does should not build a dropdown.
- `Popover` is safe to put long lists in.
- The stock regression is in `metrics.check.ts` (*no stock figure moves*).
- Tab ids are still `'add'`, `'assign'`, `'history'`; the labels are *Shelf*,
  *Recipes*, *History*. The sticky key `inventory.tab` holds the ids.
- **Disagreement with the prompt:** it says to hint *Add-on* stock use is set in
  *Assign Stock* (1F Task 4); that hint now says *Recipes*, following this
  phase's rename.
