# Phase 2 — Units and portions

**Status:** complete · 2026-12
**Base commit:** `bc85cb9` — "Sessions left running end 30 minutes after their last order (ADR-037)"
**Branch:** `phase-2`, off `master`
**ADRs:** 038
**Checks:** 665 → 714 in `metrics.check.ts`

---

## Goal

Every stock screen asked for an amount the same awkward way: a number box and a
row of unit chips — `pcs / g / kg / ml / L` — five buttons that read as five
unrelated units when there are three scales and a shorthand. Each screen laid
them out a little differently. A kilo of potatoes typed on the wrong chip went
in as a gram, and nothing said so until the next stock take.

Mince is bought in grams and counted in patties, and nothing let the shelf say
*about 32 patties*. And a menu item with no recipe sold without taking anything
off the shelf and without a cost; the only sign was cost coverage under 100%
somewhere in Analytics — that *something* was uncosted, not what. The Recipes
grid badged it after 1G, but only on a screen you had to think of visiting.

## What changed

### Task 1 — `parseQuantity`

`src/app/lib/inventory.ts`:

```ts
parseQuantity(text: string, unit: string, portion?: Portion)
  : { base: number; unit: string } | { error: string }
```

`1.5kg` on a gram item → 1,500; `2 L` on an ml item → 2,000; a bare number is
the item's own unit; any case and spacing, a thousands comma tolerated. A unit
from the wrong family is an **error naming both units** (`2 kg` on a pcs item —
not 2,000 pieces). A negative is an error: taking stock away is its own action
with its own reason. With a portion, its label (singular or plural) is a unit.
`unit` in the result is the unit *typed*, which is what the confirmation line
needs to decide whether to show itself.

Also `formatBase` (*1,500 g*, never *1.5 kg*: it shows what is stored),
`pluralLabel`, and `formatWithPortion` — floored, because 4,250 g is 32.7
patties and the thirty-third is not on the shelf.

### Task 2 — `QuantityField`

`src/app/inventory/QuantityField.tsx`, one component in three sizes (`large`
for the item sheet, `compact` for rows, `inline` for the editor's labelled
boxes). It holds **text**, not a number — converting on every keystroke would eat
the `k` of `1.5kg` before the `g` arrived — and callers read it with
`quantityFrom`. Under it: *= 1,500 g* when the typed unit is not the stored one,
or the error in red.

It replaced the number box and unit chips in the item sheet's **Add**, **Use
up** and **Count**, each row of the whole-shelf **stock take**, and each
**Recipes** row (the unit `Select` went; the unit is shown as text). A Recipes
stepper now steps the amount the field means: `0.13kg` + 10 → `140`.

Two display surfaces printed a raw base amount and now use
`formatQuantityLabel`: the money ledger's receipt label (`metrics.ts`,
*Potatoes — 25000 g* → *25 kg*) and the reorder sheet's per-hour rate
(`InventoryView.tsx`).

### Task 3 — the family, chosen once

`StockEditor.tsx`. A new item chooses **Weight · Volume · Count**; the five chips
are gone. An existing item's family is shown as text (*Weight · g*) and cannot
change — switching pieces to grams would relabel its whole ledger without
converting a movement, which the old embedded editor already prevented by
filtering the chips. Starting amount, threshold and packet size are
`QuantityField`s.

### Task 4 — portions

`StockItem.portion?: { label; size }`; `stock_items.portion TEXT` in `lib.rs`;
`persistence.ts` reads it through `parsePortion` (NULL, size 0, no label, or bad
JSON → no portion) and writes JSON; `src/db/schema.ts` too. The Edit segment has
*1 [patty] = [130] g* for weighed or poured items only, with the hint *Recipes
keep their grams*. The shelf tile and the sheet header show *about 32 patties*.
Every quantity field passes the portion, so *2 patties* works in Add, Use up,
Count, the stock take and Recipes. Recipes says *g, or patties* under the unit.

Demo: **Beef mince**, grams, 130 g patty, in no recipe, bought once (4,200 g for
Rs 6,720, three days ago). `demo/build.ts` round-trips the column for an item with
a portion and one without.

### Task 5 — the no-recipe badge

`itemsWithoutRecipe(menuItems, assignments)` in `lib/inventory.ts`: not a deal,
nothing assigned. An add-on is on it (an extra cheese with no cheese assigned is
the same problem); a deal never is. `recipeOrder` sorts by it, and — in a
follow-up commit — `dataQuality`'s Analytics notice narrows it to items on the
till instead of keeping its own copy of the rule, so four surfaces cannot drift.

`src/app/components/NoRecipeBadge.tsx`: a 36 px button around a 24 px `!` in the
warning colour. In Settings it sits after the item's name; in Order Mode in the
tile's top-right corner, as a **sibling** of the tile, not inside it, so tapping
it opens Recipes and does not ring the item up. Both call `handleAssignStock`
in `App.tsx` — the `assignTarget` path the Settings cost read-out already uses.
The Inventory home tile reads `inventoryCaption(low, noRecipe)`: *2 running low ·
1 menu item has no recipe*.

### Not in the prompt: two register items this phase owned

- **Use up stops at the shelf.** `takeOffRefusal` refuses waste or a correction
  larger than what is on hand: *Only 10 pcs on the shelf. If there are really
  more, Count it first.* Writing off 12 of 10 used to leave −2.
- **`setPacket` deleted** from `useStock.ts`: no caller since 1G.

## Files touched

| Path | What changed |
|---|---|
| `src/app/lib/inventory.ts` | `parseQuantity`, `formatBase`, `pluralLabel`, `Portion`, `formatWithPortion`, `itemsWithoutRecipe` |
| `src/app/inventory/QuantityField.tsx` | new |
| `src/app/inventory/QuickAddPanel.tsx` | Add's amount is a `QuantityField` |
| `src/app/inventory/ItemSheet.tsx` | Use up, Count as `QuantityField`s; portion in the header; `takeOffRefusal` |
| `src/app/inventory/StockTakeScreen.tsx` | per-row `QuantityField`; unit chips gone |
| `src/app/inventory/AssignScreen.tsx` | rows as `QuantityField`; unit `Select` gone; portion parsing; `recipeOrder` on `itemsWithoutRecipe` |
| `src/app/inventory/StockEditor.tsx` | family picker for new items; typed amount, threshold, packet; portion fields |
| `src/app/inventory/InventoryUI.tsx` | `StockTile` shows the portion |
| `src/app/inventory/InventoryView.tsx` | the reorder rate through `formatQuantityLabel` |
| `src/app/components/NoRecipeBadge.tsx` | new |
| `src/app/components/HomeScreen.tsx` | `inventoryCaption`, `noRecipeCount` prop |
| `src/app/screens/OrderModeScreen.tsx` | the badge on tiles; `onOpenRecipe` prop; the tile fills its cell |
| `src/app/settings/SettingsView.tsx` | the badge in `MenuItemRow` |
| `src/app/App.tsx` | `noRecipeCount`, `onOpenRecipe={handleAssignStock}` |
| `src/app/analytics/metrics.ts` | money-ledger receipt label; `dataQuality` on `itemsWithoutRecipe` |
| `src/app/state/useStock.ts` | `setPacket` deleted |
| `src/app/types.ts` | `StockItem.portion` |
| `src/app/ui/hints.ts` | `quantityField`, `portion`, `noRecipe`; `newStockItem` reworded |
| `src/db/persistence.ts` | `portion` read and written; `parsePortion` |
| `src/db/schema.ts` | `portion` |
| `src-tauri/src/lib.rs` | `add_column_if_missing(&conn, "stock_items", "portion", "TEXT")` |
| `demo/data.ts`, `demo/build.ts`, `demo/README.md` | Beef mince; the round-trip probe |
| `src-tauri/src/sync.rs` | **not changed** — it reads columns per table |
| `smoke.check.mjs` | **not changed** — it selects only `data-home-tile`, which this phase did not touch |

## Invariants introduced

None new in `03-INVARIANTS.md`. One rule worth holding, recorded in ADR-038:
**a portion never reaches the ledger or the costing.** A recipe row and every
movement are in base units; a portion is how an amount is typed and read.

## How to verify

**Checked** (49 new):

- `parseQuantity` — 20, including **the regression**: `2 kg` on a pcs item is an
  error, and the wrong answer (2,000 pieces) is asserted against.
- `formatWithPortion` — 4,200 g → *about 32 patties*; 4,250 g floors to 32 where
  rounding says 33; singular at exactly one; none on a pcs item.
- `parsePortion` — whole round trip, NULL, size 0, empty label, bad JSON; and
  *1 patty* stored as 130, not re-read as 145 after the size changes.
- The demo: mince reads *4.2 kg* / *about 32 patties* and is in no recipe.
- `itemsWithoutRecipe` on the demo → `['Water']`, not the deal (the wrong
  answer, 2, asserted against); an add-on with no recipe is on it.
- `inventoryCaption` — four wordings. `takeOffRefusal` — five.
- 1G's *no stock figure moves* checks now read **1G's figure plus exactly the
  mince delivery** (bought 205,257 + 6,720; shelf 33,890.07 + 6,720), and the
  picker's alphabetical check gains *Beef mince* first. Any other difference is
  a stock figure that moved.

`pnpm demo:build` round-trips `stock_items.portion` for an item with one and an
item without.

**By hand** (the owner, against a copy of the real database):

1. Shelf → **Potatoes** → Add → type `1.5kg`. *Right:* *= 1,500 g* under the
   field, and the before → after line goes up by 1.5 kg. *Wrong:* 1.5 g, or the
   letters refused.
2. Shelf → **Burger bun** → Add → type `2 kg`. *Right:* red *This item is
   counted in pcs, not kg.* and Add disabled. *Wrong:* 2,000 buns.
3. Shelf → **Beef mince**. *Right:* the tile and the sheet read *4.2 kg — about
   32 patties*. Use up → `3 patties` → Waste. *Right:* *= 390 g*, and the shelf
   drops to 3.81 kg — about 29 patties. *Wrong:* 3 g off.
4. Beef mince → Edit → change the patty to 145 g → Save. Then Recipes → any item
   → Add ingredient → Beef mince → type `1 patty` → Save, reopen. *Right:* the row
   reads 145. Change the patty back to 130: *Right:* the row still reads 145.
   *Wrong:* it follows the size. Remove the row afterwards.
5. Order Mode, Drinks. *Right:* **Water** carries an orange `!` in its corner.
   Tap the `!`. *Right:* Inventory opens on Recipes with Water open, and nothing
   was added to the cart. Tap the tile itself. *Right:* Water is in the cart.
   *Wrong:* tapping the `!` also rings Water up.
6. Settings → Menu → Water. *Right:* `!` after the name, opening Recipes.
7. Home. *Right:* the Inventory tile reads *… 1 menu item has no recipe*.
8. **+ New item** on the Shelf. *Right:* *Weight · Volume · Count*, not five
   unit chips. An existing item's Edit shows *Weight · g* as text.
9. Use up on Burger bun, more than on hand. *Right:* *Only N pcs on the shelf …
   Count it first*, Take off disabled. *Wrong:* the shelf goes negative.

**Not run here:** `cargo test`, the Tauri build, `smoke.check.mjs`. **Schema:**
`stock_items.portion` has never run under the real Tauri migration — run
`pnpm tauri:dev` once against a **copy** of the real database before trading.

## Bugs found and deliberately not fixed

Filed in `OPEN.md`:

- **An item that genuinely needs no stock carries a `!` for ever.** There is no
  *no recipe needed* flag; it would be schema the stall has not asked for.
- **A recipe row typed in portions reads back in grams.** Display only.
- **The prep sheet does not show portions.** The lens is not applied there yet;
  no demo recipe uses mince.

Found and fixed within the phase: `src/db/schema.ts` was missed in Task 4 and
added in Task 5's commit — the drizzle schema is not read at runtime, which is
why no gate caught it.

## Carried forward

> See `docs/OPEN.md`.

**Closed** this phase, and removed from the register: *Use up and the item
sheet's correction can take an item below zero* and *`setPacket` has no caller*
— both filed by 1G-ii for Phase 2.

## What the next phase can now assume

- **Phase 3 reads `MenuItem.patties` and `ticketTally`** (1F); nothing here
  touches either. A *portion* named *patty* on a stock item is unrelated to a
  menu item's `patties` — one is how mince is counted, the other is how many go
  on the grill. Do not join them.
- **Every amount a person types goes through `parseQuantity`.** A new amount
  field should be a `QuantityField`, not a number box: `quantityFrom` returns
  null for text that means nothing yet, which is not zero.
- **Do not store portions.** A recipe row, a movement and a threshold are in
  base units. `formatWithPortion` is for display, `parseQuantity`'s portion is
  for entry.
- **`itemsWithoutRecipe` is the one list.** A surface that wants a narrower one
  (as `dataQuality` wants items on the till) filters it; it does not restate the
  rule.
- **Disagreements with the brief**, settled here: the prompt's D4 reverses
  `V1-PERSONAL.md` 2.4 (*every recipe follows*) — the prompt is followed, and
  ADR-038 says why; `QuantityField` also went into the stock editor's amount,
  threshold, packet and portion, beyond the task's list, because D1 says
  *everywhere*; and adding the demo item meant restating 1G's pinned stock
  figures as *1G's plus the mince*.
