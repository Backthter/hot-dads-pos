# Phase 4 — Menu settings repair

**Status:** complete · 2026-12
**Base commit:** `75967ee` — "Phase 3: The grill, in patties"
**Branch:** `phase-4`, off `master`
**ADRs:** 040
**Checks:** 743 → 754 in `metrics.check.ts`

---

## Goal

The menu screen is edited on the same touchscreen the orders are taken on, and
several of its controls either hid what they held or did something nobody meant.
A deal's contents were behind a toggle, so finding the deal you meant meant
opening each one. A button offered to write the sum of a deal's parts into its
price — the one price a deal is, by definition, not sold at. The `+` on a
category opened a form elsewhere on the page with no transition, so it read as
dead. And dragging a category wrote the real order on every pointer move: the
till's tabs shuffled under the finger, and one drag took a dozen undos.

## What changed

### Task 1 — deals inline (4.2)

`MenuItemRow` in `SettingsView.tsx`: the *N items inside* toggle and its
`openDeal` state are gone; a deal's contents always show under it
(`data-deal-contents`).

### Task 2 — *Sold separately* (4.3)

The *Components total Rs X — use it* button is deleted. Beside a deal's price:
*Sold separately: Rs 1,740*, as text. `soldSeparately(deal, menu)` in
`lib/menu.ts` replaces `componentsTotal`, resolves components through
`resolveDealComponent` (id first, then name), and returns **null** when a
component no longer resolves — a total that skipped it would read as the real
comparison and be low.

### Task 3 — no `×` (4.4)

The `×` between a deal line's quantity stepper and its item is gone.

### Task 4 — the category's own add row (4.5)

`CategoryPanel` has an add row of its own: it animates open (`Collapse`),
focuses the name, is lit in the section colour, and the `+` becomes an `×` that
closes it. Enter adds the item (name, then price — Enter with no price moves to
the price) and leaves the row empty and focused for the next. Escape and Back
close it. The page-level *Menu item* form is unchanged and still there.

### Task 5 — Enter and Shift+Enter (4.6)

The page-level *New category* and *New menu item* forms commit and close on
Enter, and commit and stay open on Shift+Enter; their subtitles say so. The two
rules were settled against each other as the prompt asked: a category's own row
is for adding several, so its Enter opens the next; the page forms are for
adding one.

### Task 6 — the category drag (4.7)

`MenuSettings` holds a **draft** order while reordering. `CategoryReorderList`
reorders the draft with the pure `reorder(items, from, to)` (`lib/menu.ts`) as
the pointer passes other rows' middles; **Done** commits it once through
`useMenu.setCategoryOrder(ids)` — one undo step, none if unchanged — and Back
discards it. `reorderCategory` is gone (ADR-040).

The drag: a copy of the row, **portalled** to `document.body` and positioned
`fixed` in `pointerPoint` space (the zoom is on `<html>`, so the body is still
in it; a transformed ancestor would otherwise capture `fixed`), at 1.04×,
`ELEVATION.high`, turned −1.5°, 92% opaque. The row's place in the list is a
dashed outline at 45% opacity that moves to the drop target, the other rows
gliding aside with `GLIDE` to open the gap. On release the copy settles into the
outline with `GLIDE`. With reduced motion there is no turn, no scale and no glide.

## Files touched

| Path | What changed |
|---|---|
| `src/app/settings/SettingsView.tsx` | deals inline; *Sold separately*; no `×`; the category add row; Enter / Shift+Enter; the draft and the new `CategoryReorderList` |
| `src/app/lib/menu.ts` | `soldSeparately` (replacing `componentsTotal`), `reorder` |
| `src/app/state/useMenu.ts` | `setCategoryOrder` replaces `reorderCategory` |
| `src/app/screens/SettingsScreen.tsx` | wires `setCategoryOrder` |
| `smoke.check.mjs` | **not changed** — it does not touch Settings |

## Invariants introduced

None in `03-INVARIANTS.md`. ADR-040 records the undo rule: one reordering
session, one step.

## How to verify

**Checked** (11 new):

- `soldSeparately` — the Meal Deal is 2 × 750 + 2 × 120 = 1,740; **the
  regression**: the deal's price is still 1,200 afterwards (the old button's
  wrong answer); not a deal → null; an unresolved component → null, not the
  1,500 that skipping it would give.
- `reorder` — 0 → 2 and 3 → 0 by hand; unchanged for same place and out of
  range; the input not mutated; and a swap (the wrong answer) is not what it does.

**By hand** (the owner):

1. Settings → Menu → the Meal Deal. *Right:* its contents show under it with no
   toggle, and *Sold separately: Rs …* beside the price. *Wrong:* a button that
   changes the price.
2. A deal line reads `[− 2 +] [Beef Deluxe]`. *Wrong:* a `×` between them.
3. The `+` on Drinks. *Right:* a lit row opens in Drinks, focused, and the `+` is
   an `×`. Type *Lemonade*, Tab, *150*, Enter. *Right:* Lemonade appears and the
   row is empty and focused again. Escape closes it. *Wrong:* the form at the top
   of the page opens.
4. **Menu item** at the top: type a name and price, press Enter. *Right:* added
   and closed. Again with Shift+Enter: *Right:* added, still open.
5. **Reorder**, drag Drinks above Food. *Right:* a lifted copy follows the
   finger, a dashed outline opens where it will land, and the till's tabs (in
   Order Mode) have **not** changed. Press **Done**. *Right:* the order applies;
   one Undo puts it back. *Wrong:* the tabs shuffle live while dragging, or
   undo takes several presses.
6. Reorder, drag, then press Back. *Right:* nothing changes.

**Not run here:** `cargo test`, the Tauri build, `smoke.check.mjs`. No schema
changes this phase.

## Bugs found and deliberately not fixed

None filed. Two things a reader might take for bugs: the page-level *Menu item*
form still exists beside each category's own row (it is how an item goes into a
category chosen from a list), and the drop index is read against the other rows'
*animated* positions, so a very fast drag can land one row off — the old drag
read positions the same way.

## Carried forward

> See `docs/OPEN.md`. Nothing closed this phase.

## What the next phase can now assume

- **`useMenu.setCategoryOrder(ids)`** is the only way to reorder categories, and
  it is one undo step. Do not reintroduce a per-move write.
- **`soldSeparately` is display.** Nothing writes a deal's price from it; keep
  it that way.
- **`reorder`** is generic and pure — Phase 5 or 7 can use it for any draft list.
- Phase 5 (the navbar and the merge of Order Mode and All Orders) does not touch
  Settings' contents; Phase 7 may restyle the drag copy and the add row.
- **Disagreements with the brief:** none of substance. 4.4's "`× n` after the
  quantity stepper" is, in this code, a bare `×` between the stepper and the
  item — it is what was removed.
