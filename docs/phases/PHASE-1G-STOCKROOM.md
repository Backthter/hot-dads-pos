# Phase 1G — A simpler stockroom (to the cut line)

**Status:** **partial** — Tasks 1–3 and the documentation; Tasks 4–6 carried · 2026-12
**Base commit:** `e5ae4a1` — "Phase 1F: The board and the counter"
**Branch:** `phase-1g`, off `master`
**ADRs:** 033
**Checks:** 593 → 605 in `metrics.check.ts`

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
they were on. This session took it: the session had already run two full phases,
and Tasks 4–6 rebuild `InventoryView` (a thousand lines) around a new item sheet,
which is a session's work on its own and the kind of change that loses its
checks when rushed.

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

`data-inv-tab` values are unchanged (`add`, `assign`, `history`); no `data-*`
attribute was renamed or removed; `smoke.check.mjs` uses none of them.

## Invariants introduced

None.

## How to verify

**Checked** (12 new): `pickerOrder` — *"bu"* finds Burger bun only, case
ignored, taken last, the rest alphabetical, empty query is the shelf;
`recipeOrder` — Water first, the Meal Deal absent, the rest alphabetical; and
**the regression for the carried tasks**: the demo's waste (Rs 1,564.22), count
variance (Rs 215.93), stock bought (Rs 205,257) and shelf value (Rs 33,890.07,
one uncosted item), pinned now so Tasks 4–6 can prove they moved no number.

**By hand** (the owner):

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

**Not run:** `cargo test`, the Tauri build, `smoke.check.mjs`. No schema change.

## Bugs found and deliberately not fixed

None new. The cart's hover-only remove button (1F) is the same class of defect as
the Popover's and is already filed.

## Carried forward

> See `docs/OPEN.md`.

**1G's Tasks 4–6 are not done**, and are the next session's: the item sheet
(`ItemSheet.tsx` — Add · Use up · Count · Edit), the Shelf (tabs *Shelf · Recipes ·
History*, ⋯ menu with *Empty everything…*, *Reorder (N)* always, Manage /
Packets / Drain retired, `PacketsScreen.tsx` deleted), and the words
(`MOVEMENT_LABELS.drained` → *Emptied*, stock hints, `01-DOMAIN.md`). Then 1G's
Task 7: the ADR *One item, one place* (next free number: 034), the phase
document's completion, and the ROADMAP row.

## What the next phase can now assume

- **Start at 1G's Task 4.** `ROADMAP.md` says so; Tasks 1–3 are merged.
- `StockPicker` exists and is the way to choose a stock item anywhere — the item
  sheet does not need it, but anything that does should not build a dropdown.
- `Popover` is safe to put long lists in.
- The stock regression is already in `metrics.check.ts` (*no stock figure
  moves*); Tasks 4–6 must leave it passing untouched.
- The tab id for Recipes is still `'assign'` in `InventoryView`; the label is
  what changed. Task 5 may rename the Add Stock tab's label to *Shelf* the same
  way and keep `data-inv-tab` values.
- **Disagreement with the prompt:** it says to hint *Add-on* stock use is set in
  *Assign Stock* (1F Task 4); that hint now says *Recipes*, following this
  phase's rename.
