# Phase 3 — The grill, in patties

**Status:** complete · 2026-12
**Base commit:** `1db94d4` — "Phase 2: Units and portions"
**Branch:** `phase-3`, off `master`
**ADRs:** 039
**Checks:** 714 → 743 in `metrics.check.ts`

---

## Goal

The grill's capacity counted tickets. A single Classic and a six-burger order
each took one slot, so the board could say *3/8* with the grill packed solid, and
refuse a Classic while there was room for four more patties. When it refused, the
Grill target simply greyed out — no reason, no number — and the grill cook went
back to shouting across the stall.

And a grill does not take a ticket or refuse it whole. With room for two patties
and a three-patty ticket, two go on now and the third when there is room. A
feature that cannot say that is one the stall switches off.

## What changed

### Task 1 — `grillLoad`, `fitOnGrill`, `grillOffer`

`src/app/lib/orders.ts`. `grillLoad(order, menu)` is a ticket's patties, Σ size ×
count over `ticketTally`'s `bySize` (1F, ADR-032): a Meal Deal of two Deluxe is
4, a Classic with an Extra patty is 2, fries are 0. `fitOnGrill({ load, loaded,
used, capacity })` is how many more fit — the smaller of what the ticket still
needs and the room left, never negative. `grillOffer` turns that into *all*,
*part* (`put` of `of`) or *full*, and `describeGrillOffer` into the target's
caption: *2 of 3 fit — put 2 on* or *Grill full*.

### Task 2 — capacity in patties, and the check in `moveOrder`

`useSettings.ts`: `grillPattiesInput` / `grillPatties` / `grillPattiesRef`,
stored as `grill_patties`, default 8. `grillCapacityInput` (tickets) is still
loaded and saved and read by nothing (D2). Settings' control is *Grill capacity,
in patties*, and its over-the-limit note counts patties (`grillOnBoard` is now
`grillUsed`).

`moveOrder` decides through the same function as the target. `BoardScreen` and
`OrderModeScreen` compute `grillRoom = { used, capacity }` once and give it to
every `Section`; each section works out every ticket's offer and passes the
ticket menu a per-ticket `disabled` and a new `labels` field
(`TicketMenuPayload.labels`, through `Ticket`'s `actionLabels`). The grill header
reads **6 / 8 patties** with a fill bar — D6, brought forward from Task 3 because
a ticket count against a patty capacity would have been wrong in between.

### Task 3 — partial loading

`Order.grillLoaded?: number`; `orders.grill_loaded INTEGER` in `lib.rs`,
`persistence.ts` and `schema.ts`. **Absent on a grill ticket means all of it** —
every ticket grilled before this column, and every one that fitted whole.

`grillPut(order, board, menu, capacity)` says what a put writes: `grillLoaded`
absent (all on), a count (part on), or `null` (none fits). `moveOrder` uses it
for a ticket moving onto the grill, and the new `loadMoreOnGrill(orderId)` for
the badge. Leaving the grill clears `grillLoaded`. Both go through
`updateOrders`, so undo restores `grillLoaded` with the status.

Under a part-loaded ticket, `PartLoadBadge` reads **2/3 on · tap to put 1 more
on** — the second half only when something would fit, because a badge that
offers to load a full grill and then does nothing teaches people to ignore it.
`commitEdit` carries `grillLoaded` through an edit; `loadedOnGrill` caps it at
the ticket's load if the edit took patties off.

## Files touched

| Path | What changed |
|---|---|
| `src/app/lib/orders.ts` | `grillLoad`, `loadedOnGrill`, `grillUsed`, `grillPut`, `fitOnGrill`, `grillOffer`, `describeGrillOffer` |
| `src/app/state/useOrders.ts` | `grillPattiesRef` dep; `moveOrder` through `grillPut`; `loadMoreOnGrill`; `commitEdit` carries `grillLoaded` |
| `src/app/state/useSettings.ts` | `grillPatties*`; `grill_patties` loaded and saved |
| `src/app/components/Section.tsx` | per-ticket offers; *N / M patties* header and bar; `PartLoadBadge` |
| `src/app/components/Ticket.tsx` | `actionLabels` → the payload |
| `src/app/components/TicketActionMenu.tsx` | `TicketMenuPayload.labels` used for the caption and label |
| `src/app/screens/BoardScreen.tsx`, `OrderModeScreen.tsx` | `grillPatties`, `grillRoom`, `onLoadMore` |
| `src/app/screens/SettingsScreen.tsx`, `settings/SettingsView.tsx` | the patty setting and its note |
| `src/app/App.tsx` | `grillPattiesRef`, `grillPatties`, `grillOnBoard` in patties |
| `src/app/ui/hints.ts` | `grillCapacity`, `grillFull` in patties |
| `src/app/types.ts`, `src/db/persistence.ts`, `src/db/schema.ts`, `src-tauri/src/lib.rs` | `grillLoaded` / `grill_loaded` |
| `demo/build.ts` | a probe write round-trips the column; the final save leaves the demo as it was |
| `src-tauri/src/sync.rs`, `smoke.check.mjs` | **not changed** |

## Invariants introduced

None in `03-INVARIANTS.md`. Held by ADR-039: **`grillLoaded` absent on a grill
ticket means all of it**, never none. Reading it as 0 would empty the grill of
every ticket put on before this phase.

## How to verify

**Checked** (29 new):

- `grillLoad` — Meal Deal 4, Classic + Extra patty 2, fries 0, a mixed ticket 4.
- `fitOnGrill` — 3-patty ticket at 6 of 8 → 2; no room → 0; part-loaded; a
  lowered capacity never goes negative; **the regression**: two four-patty
  tickets fill an eight-patty grill, and counting tickets (the wrong answer)
  would have let a three-patty ticket on.
- `grillOffer` / `describeGrillOffer` — part, full, all; fries fit a full grill.
- `grillUsed` — 4 + 1 = 5, a preparing ticket and a void excluded; not 3.
- Partial loading — `loadedOnGrill` absent → all (not 0, asserted); capped after
  an edit; `grillPut` 2 Deluxe onto 5 of 8 → 3 on; one more finishes it and
  writes *absent*, not 4; no room → nothing; fries → on.

`pnpm demo:build` round-trips `orders.grill_loaded` (2, and NULL as absent) and
leaves no order on the grill afterwards.

**By hand** (the owner, against a copy of the real database):

1. Settings → Orders. *Right:* *Grill capacity, in patties*, at 8.
2. Ring up a Meal Deal (4) and a Beef Deluxe ×2 (4) and put both on the grill.
   *Right:* the header reads **8 / 8 patties**, bar full. *Wrong:* *02/08*.
3. Ring up a Classic and press-and-hold it. *Right:* the Grill disc reads
   **Grill full** and is disabled. *Wrong:* disabled with no reason.
4. Clear the grill. Put a Meal Deal (4) and a single Beef Deluxe (2) on: **6 /
   8**. Ring up a Deluxe and a Classic together (3 patties) and hold it.
   *Right:* **2 of 3 fit — put 2 on**; release on it. *Right:* it is on the grill reading **2/3
   on**, and the header reads **8 / 8 patties**. *Wrong:* refused, or 3 put on
   and the header at 9 / 8.
5. Move something else off the grill, then tap **2/3 on · tap to put 1 more
   on**. *Right:* the badge goes and the header counts the patty. Undo. *Right:*
   back to *2/3 on*.
6. A ticket of fries only, with the grill full. *Right:* it goes on.
7. Move the part-loaded ticket to Ready, then back onto the grill. *Right:* it
   is offered afresh against the room there is — the old *2/3* is not
   remembered.

**Not run here:** `cargo test`, the Tauri build, `smoke.check.mjs`. **Schema:**
`orders.grill_loaded` has never run under the real Tauri migration.

## Bugs found and deliberately not fixed

Filed in `OPEN.md`:

- **An edit can put a grill ticket over the grill's capacity** — a fully-on
  ticket edited to add a burger counts the new patties as on.
- **The collapsed grill strip does not show a part-load.**

Found and fixed within the phase: the first `grillPut` left the ticket's own
patties out of `used`, so loading more onto a part-loaded ticket overstated the
room by what it already had on. Caught writing the checks; the board passed in
now includes the ticket.

## Carried forward

> See `docs/OPEN.md`. Nothing closed this phase.

## What the next phase can now assume

- **The grill is patties.** `grillUsed(orders, menu)` is what is on;
  `settings.state.grillPatties` is what fits. Do not read `grillCapacity` — it
  is a dead setting kept so the stored value is never misread.
- **Do not store a ticket's load.** It is derived from the current menu, like
  the tally (ADR-032); a stored load would disagree with the board as soon as a
  menu item's patties changed.
- **Do not write `grillLoaded` equal to the load.** *All of it* is absent.
  `grillPut` returns absent for a whole fit; keep it that way, or two encodings
  of *all* will disagree somewhere.
- **The target and the move share `fitOnGrill`.** A new grill rule goes there,
  not into `Section` or `moveOrder` alone.
- Phase 4 (menu settings) does not touch the grill. Phase 7 (the look) can
  restyle the *patties* bar and the badge; the collapsed strip is in `OPEN.md`.
- **Disagreements with the brief:** D6 (the header) landed in Task 2 rather
  than Task 3; `V1-PERSONAL.md`'s *needs 3, room for 2* wording is the prompt's
  *2 of 3 fit — put 2 on*; the capacity check is per ticket, so the old
  section-wide `grillIsFull` prop is gone.
