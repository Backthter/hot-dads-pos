# Phase 1 — Review, and three additions

**Status:** planned · written 2026-12-09 against `master` at `2f8fd9f`
**Supersedes:** nothing. `PHASE-1.md` and `PHASE-1C.md` stay as written. Where
this file disagrees with them it says so and why. The plans are not edited.
**Adds:** a void you can reach on a touchscreen, a burger/item tally under every
ticket, and a stock-control plan that goes further than Phase 2.

> **Revised 2026-12-09 on the owner's direction.** *No void reasons; add-ons for
> menu items (extra cheese, extra patty); stock doesn't need to be so
> sophisticated — it's a simple program for stalls.* So the void reason sheet,
> R8 and the stock tiers of Part 4 are **withdrawn**, and add-ons (Part 2b) are
> added. The executable version is `V1-REMAINING-PROMPT.md` (Phase 1F), which wins where the two
> differ. Withdrawn items are summarised, not deleted, so nobody re-proposes them.

---

## Part 1 — Where Phase 1 actually stands

### Done, and holding

| Planned | Built as | Verdict |
|---|---|---|
| 1A, the money model (A1–A7) | 1A-i, 1A-ii · ADR-012–015 | Done as planned. The cost-basis migration, the non-circular break-even, two margins, and one definition of a purchase all landed. |
| 1B, truthful ledger reads (B1–B7) | 1B · ADR-016–017 | Done as planned, including the cap-safe `effectiveMovements` and the split between *effective for economics* and *every row for levels*. |
| 1C, "the three tables" | 1C-i shell, 1C-ii-a/b events, 1C-iii-a Finance, 1C-iii-b Money · ADR-018–026 | Resequenced (see `PHASE-1C.md`). Finance and History · Money exist. **Inventory, Business and History · Stock do not.** |
| 1D, history and money ledger | absorbed into 1C-iii-b | Money ledger done. **Stock history (D2) is still not built.** It moved to 1C-iv. |
| 1E, forecasting | not started | Untouched. |

`PHASE-1.md` said *"if Phase 1 has to stop somewhere, stop after 1C"*, and
`PHASE-1C.md` said *"stop after 1C-iii"*. **That point has been reached.**
What is left (1C-iv and 1E) is additive. That matters for this review, because
the three additions below fit into that additive space and don't compete with
anything that makes the numbers true.

### What the review found

These are numbered so a brief can cite them. Each one is a disagreement between
a plan and the code, or a risk the plans don't mention.

**R1. `Days cover` in `PHASE-1.md` C3 contradicts the code's own reasoning.**
C3 defines it as *on hand ÷ consumption per trading hour × expected trading
hours*. But `consumptionRate` (`lib/inventory.ts:422`) explains at length why a
per-day figure is wrong for this business: it trades in event days with dead
fortnights between them, so any calendar-day denominator makes the busiest item
look like it lasts a month. `reorderList` already reports **hours of trading
left**, not days. The column should be **Services of cover**: hours left ÷ the
typical service length, which is computable from past sessions. Fall back to
*Hours of cover* when there are too few sessions. The label "projection" in the
handoff still applies. **1C-iv should build this, not C3's formula.** An ADR is
needed, because a later reader will find C3 and "fix" the column back to days.

**R2. `Count variance` (C3) has no definition anywhere.** The Inventory column
list includes it, but no plan says what it is measured against. The honest
version is *expected on-hand at the last stock take* (from the ledger) minus
*counted*, in units and in rupees, over the interval between two counts. This
is the most useful number for food-cost control, and it is specified in S3
below. 1C-iv should either build it to that definition or leave the column out.
It should not invent a third definition.

**R3. The `applies_to` migration has never run.** 1C-ii-b added a column in
`src-tauri/src/lib.rs`, and no session since has had a Rust toolchain. Every
addition below except the void needs at least one new column. **Before any
of them, the owner should run `pnpm tauri:dev` once against a copy of the real
database and confirm it opens.** Otherwise three unexecuted migrations pile up,
and the first failure will be hard to attribute.

**R4. New columns reach sync without a change to `sync.rs`.** *(Corrected
while writing the 1F brief.)* `sync.rs` reads each table's columns with
`get_table_columns` (`PRAGMA table_info`), so a column added by
`add_column_if_missing` replicates as is, as the comment above `SYNC_TABLES`
says of 1C-ii-a's columns. The work that is needed is `persistence.ts`: its
SELECTs and INSERTs name columns explicitly, so a field missing there never
reaches the table in the first place.

~~**R5. 1E's prep forecast and stock control overlap.**~~ Moot: stock control
was withdrawn (Part 4).

**R6. Two findings from the handoff are still unfiled.** They are the event row's
*Passed B/E at* naming a ticket without its session, and `metrics.check.ts`
never being typechecked. Neither is in `OPEN.md`. The next phase's
documentation task should file both. The second one also matters for this plan:
every check added below runs untyped until it is fixed.

**R7. `HINT.costFixed` / `HINT.costVariable` are still there** (`ui/hints.ts:90–91`),
still unreferenced, and still describe the pre-ADR-012 model. Two lines to
delete. Whichever phase next opens `hints.ts` should delete them. The void work
below opens it.

~~**R8. The void UI never passes a reason.**~~ Withdrawn: the owner does not
want reasons recorded.

### Recommended sequence after this review

```
1C-iv   Things                   ← as planned, with R1 and R2 applied
1F      The board and counter    ← NEW: void, add-ons, tally. Daily-use, no analytics risk
1E      Forecasting              ← as planned
2       Inventory and units      ← as planned (units, Drain → Delete, portions)
3       The grill, in patties    ← reads A2's field instead of adding its own
```

**Why 1F comes before 1E:** it changes no figure, so the ordering principle (*numbers true →
legible → shop floor*) is not violated by doing it early, and the person at the
till uses both features every service. It could even run before 1C-iv. The only
reason not to is the convention of one phase in flight at a time.

**Why it is 1F and not 1D:** 1D is retired and is not reused (see `ROADMAP.md`).

---

## Part 2 — A1: a void you can actually reach

The problem stands: the Void button is hover-only (`Section.tsx` ≈202), so it is
invisible on a touchscreen. The fix is a Void disc in the press-and-hold menu
that **voids on release**, plus *Void this order* in the edit panel. Undo, which
already confirms, is the safety net, and a toast names the order.

~~A reason sheet as the confirmation, `voidStats.byReason`.~~ Withdrawn. No
reasons are recorded. Detail is in `V1-REMAINING-PROMPT.md` (Phase 1F), Task 1.

---

## Part 2b — A4: add-ons (extra cheese, extra patty)

**An add-on is a menu item flagged as one, sold as its own cart line attached
to its parent line.** Its price, recipe (Assign Stock: extra cheese uses one
cheese slice), frozen cost, stock deduction and oversell all go through the
existing code. Nothing in `metrics.ts` or `useStock.ts` changes.

The alternative was nesting add-ons inside `CartItem` and folding their price
into the line. It was rejected because every `price × quantity` reader would have
to learn about it (`metrics.ts`, `orders.ts`, `workbook.ts`, `OrdersExplorer`,
the cart), and one missed reader silently under-reports revenue.

The accepted limitation: *2 Classic + 1 Extra cheese* doesn't say which Classic.
That's fine for a stall. Extra patty carries `patties: 1`, so the tally reads
Classic + Extra patty as a double. Detail is in `V1-REMAINING-PROMPT.md` (Phase 1F), Tasks 2–4.

---

## Part 3 — A2: a burger and item tally under every ticket

### What it is for

At the grill, the question is not "how many tickets" but "how many patties, and
which are doubles". A ticket reading *x1 Meal Deal* hides two double burgers.
The tally puts the answer under the ticket:

```
┌──────────────────────────┐
│  #34   x1 Meal Deal      │
│        • 2x Beef Deluxe  │
│        • 2x Coke         │
└──────────────────────────┘
  4 items · 2 burgers — 2 double
```

### Where single and double come from — the decision

Nothing in the model says what a burger is or how many patties it has. There are
three ways to find out, and only one is acceptable:

- ~~**Infer from the recipe**~~ by counting `quantityPerItem` on the stock item
  that is a patty. This is fragile: it depends on which stock item is "the patty", and it
  breaks the day mince replaces bought patties (Phase 2.4's portions). It also
  silently returns nothing for an item with no recipe, which the demo data
  deliberately includes.
- ~~**Parse the name**~~ ("Double", "Deluxe"). No.
- **Declare it on the menu item.** One optional field:

  ```ts
  export interface MenuItem {
    // ...
    /**
     * Patties in one of these. Absent means it is not a burger.
     *
     * Declared rather than inferred from the recipe: the recipe is about cost
     * and stock, and changes when the supplier does (bought patties → pressed
     * from mince), while how many patties the grill cooks for this item does
     * not. Phase 3 reads the same number as grill load.
     */
    patties?: number;
  }
  ```

  Set in Menu Settings beside the price as a small `— / 1 / 2 / 3` stepper. A
  chicken burger is `1`: it occupies the grill and is a single burger.

**This is the same number Phase 3 needs.** `V1-PERSONAL.md` Phase 3 planned
`MenuItem.grillLoad`. Introducing `patties` now and having Phase 3 read it,
not adding a second field, is why 1F is sequenced before Phase 3.
Phase 3 can still add a separate `grillLoad` later for non-burger grill items
(halloumi, a hot dog) if one ever exists. Until then, one field. **ADR
candidate**, because Phase 3's plan names a different field.

### The function

A pure function in `lib/orders.ts`, with no React and no `now`:

```ts
export interface TicketTally {
  /** Every physical item handed over, deals expanded into their components. */
  items: number;
  burgers: number;
  /** Burgers by patty count: { 1: 3, 2: 1 } → "3 single, 1 double". */
  bySize: Record<number, number>;
  /** Lines whose menu item no longer exists — counted in items, not in burgers. */
  unresolved: number;
}

export function ticketTally(lines: CartItem[], menu: MenuItem[]): TicketTally
```

- **Deals expand** through `resolveDealComponent`, which already resolves by id
  and falls back to name. *1 Meal Deal* gives 2 Beef Deluxe and 2 Coke, so 4 items
  and 2 doubles. The deal line itself is not counted as an item.
- **Quantities multiply** the same way the ticket already displays them
  (`dealItem.quantity * item.quantity`, `Ticket.tsx`).
- **A deleted menu item** counts as an item, and as `unresolved`, never as a
  burger. Guessing its patties would put a number on the grill that nobody
  declared.
- **It reads the menu as it is now**, not as it was at checkout. That's
  acceptable and deliberate: this is a kitchen display, not a historical figure,
  so invariant 3 (frozen money) doesn't apply. It's still worth a sentence in
  the function's comment so nobody "fixes" it by snapshotting onto `CartItem`.

### Display

- **Under each ticket**, in `Section.tsx` beneath `<Ticket>`. The ticket face is
  a fixed 225 × 108 SVG with no spare room, and squeezing a line into it would
  push items out of the 85 px scroll area. One line, muted, in the board's
  existing small type: `4 items · 2 burgers — 2 double`. With no burgers it reads
  just `3 items`. With one size only, `3 burgers — all single`.
- **Size words:** 1 → single, 2 → double, 3 → triple, otherwise "4-patty".
- **In each section header**, the sum: `PREPARING · 11 burgers — 7 single,
  4 double`. This is the number the grill actually works from, and it costs
  nothing once the per-ticket tally exists. It's included because a per-ticket
  count alone makes the cook add up six tickets in their head.
- **Not** on the collapsed grill strip, and not in Order Mode's cart, in this
  phase. Both are easy later and neither was asked for.

### Schema

`menu_items.patties INTEGER` (nullable): the Rust `add_column_if_missing`,
`persistence.ts` read and write, the sync path (R4), and the demo dataset
(Classic and Chicken `1`, Deluxe `2`). **R3 applies: this is the column that
should not land before the owner has confirmed the `applies_to` one runs.**

### Checks

- `ticketTally` on the demo menu: *1 Meal Deal + 1 Classic + 2 Fries* gives
  items 2 + 2 + 1 + 2 = 7, burgers 3, bySize `{1: 1, 2: 2}`. Work it out on paper
  first, house style.
- A line whose `menuItemId` matches nothing: items +n, unresolved +n, burgers +0.
- A deal component referenced by name only, from a pre-`linkDealItems` row: it
  still resolves.

### Verify by hand

Ring up a Meal Deal. **The wrong answer** is `1 item` or `1 burger`. The right
answer is `4 items · 2 burgers — 2 double`.

---

## Part 4 — Stock: stays simple

~~S1 waste causes · S2 lots and use-by dates · S3 count history · S4 par per
service · S5 suppliers · S6 van and store.~~ **Withdrawn** (owner, 2026-12-09):
*it's a simple program for stalls.* They were withdrawn as unwanted, not
deferred, so do not re-propose them. The one stock change that remains is
indirect: add-ons consume stock through their own recipe.

R1 still stands for 1C-iv's existing *Days cover* column. R2 now reads: build
*Count variance* only if it is just the latest stock-take row's `delta` per item.
Otherwise drop the column.

---

## Decisions

All settled. See `V1-REMAINING-PROMPT.md` (Phase 1F) §4.
