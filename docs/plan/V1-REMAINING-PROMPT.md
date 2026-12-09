# V1 — the rest of it · one execution prompt

**This is a prompt.** It is the whole remaining personal build, old plans and new,
in one document. Hand it to an implementation agent as is:

```
Read docs/plan/V1-REMAINING-PROMPT.md and execute it. It is your whole brief.
```

It is **resumable**. One session will not finish it — it is ten phases. Each
session starts at the first phase not yet in `ROADMAP.md`'s *Done* table, works
phase by phase, and stops cleanly at a phase boundary. The next session is given
the same line above and carries on.

**What it combines.** `V1-PERSONAL.md`, `PHASE-1.md` and `PHASE-1C.md` for the
phases they still own (1C-iv, 1E, 2–7); `PHASE-1-REVIEW.md` for what it changed
in them; and the two phases added on the owner's direction on 2026-12-09 (1F,
1G). Those plan files stay as the historical record and are not edited. **Where
this prompt and any of them disagree, this prompt wins** — it is the latest and
was written against the code.

**The owner's standing direction (2026-12-09), which governs every phase:**
*it is a simple program for stalls.* No void reasons. Menu items get add-ons.
Stock stays simple — no use-by dates, waste causes, count history, suppliers or
locations. When a phase below offers a choice between more and less, take less.

---

## Part A — How to work, for every phase

### A1. Before the first phase of a session

```bash
cd "E:/ProgrammerEra/Hot Dads POS/Personal V1/Pos - Phase 0"
git checkout master
git status
```

- **If `docs/plan/V1-REMAINING-PROMPT.md` (or other `docs/` changes) are
  uncommitted:** commit them on `master` alone, as
  `docs: the V1 remaining-work prompt, and the Phase 1 review`, and push.
  A fresh clone must be able to find this prompt.
- **If `package.json`'s `tauri:dev:demo` line is modified:** commit it on its
  own: `chore: tauri:dev:demo points at src-tauri/tauri.demo.conf.json`.
- Leave `src-tauri/gen/` untracked.
- `git pull`, then run the gates. If any gate fails **before you have changed
  anything, stop and report** — do not fix pre-existing failures.

```bash
pnpm typecheck && pnpm check:metrics && pnpm demo:build
```

- Open `docs/ROADMAP.md`. The **phase to start** is the first one in Part B's
  order that is not in the *Done* table.

### A2. The order

| | Phase | Why here |
|---|---|---|
| 1 | **1C-iv** Things | finishes the analytics the money model was built for |
| 2 | **1F** The board and the counter | daily-use, changes no figure; introduces `patties` and add-ons |
| 3 | **1G** A simpler stockroom | reorganises the stock screens; Recipes picks up 1F's add-ons |
| 4 | **1E** Forecasting | needs the history the tables made legible |
| 5 | **2** Units and portions | the stock screens are settled by 1G, so this edits them once |
| 6 | **3** The grill, in patties | reads 1F's `patties` |
| 7 | **4** Menu settings repair | |
| 8 | **5** Five menus to four | shell, after the screens inside it are done |
| 9 | **6** The Excel export | after every figure it exports exists |
| 10 | **7** Visual direction | last, always |

The ordering principle stands: *numbers true → numbers legible → shop floor →
shell → look.* Do not reorder. Do not run two phases on one branch.

### A3. The rhythm of one phase

1. `git checkout master && git pull && git checkout -b phase-<id>` (e.g.
   `phase-1c-iv`, `phase-2`). Record the base commit.
2. Read the phase's *Read first* list — and only that, plus the six documents
   every phase reads: `docs/ROADMAP.md`, `docs/03-INVARIANTS.md` (binding),
   `docs/01-DOMAIN.md`, `docs/OPEN.md`, `docs/phases/TEMPLATE.md`, and the most
   recent `docs/phases/*.md` (its *What the next phase can now assume*).
   `docs/02-DECISIONS.md` — skim; it is append-only.
3. Do the tasks in order. **One commit per task**, with a real message saying
   what changed and why. Gates green before every commit.
4. **The documentation task is never skipped**, even after a cut line: ADRs from
   the next free number (read it off `ROADMAP.md`), `01-DOMAIN.md`, `OPEN.md`
   (add what you found and left; remove what you closed, and say so),
   `ROADMAP.md` (phase to *Done* with its ADRs, check count, next ADR number,
   **Now** to the next phase), and a phase document
   `docs/phases/PHASE-<ID>-<NAME>.md` in `TEMPLATE.md`'s shape. Its *How to
   verify* lists the phase's hand checks **with the wrong answer spelled out**.
5. Finish the phase:

```bash
pnpm typecheck && pnpm check:metrics && pnpm demo:build
git checkout master && git merge --no-ff phase-<id> -m "Phase <id>: <name>"
git push origin master phase-<id>          # BOTH — this has been missed twice
git bundle create ../outputs/phase-<id>.bundle <base>..phase-<id>
```

6. Then decide whether to start the next phase (A6).

### A4. Working conditions

- **Runs here:** `pnpm typecheck`, `pnpm check:metrics`, `pnpm demo:build`.
- **Never runs here:** `cargo test`, the Tauri build, `smoke.check.mjs`. Do not
  attempt them; report them as outstanding. If a phase renames a `data-*`
  attribute that `smoke.check.mjs` uses, update the smoke check's selector anyway
  and say it is unrun.
- **`pnpm demo:build` is the migration check.** It parses every
  `add_column_if_missing` out of `src-tauri/src/lib.rs`, applies them to a real
  SQLite file, writes through `saveAllData` and reads back through
  `loadAllData`. Run it after every task that touches schema.
- **Sync needs no change for new columns** — `sync.rs` reads them per table via
  `get_table_columns`. `persistence.ts` names columns explicitly and *does*
  need them.
- **pnpm only.** `npm i` corrupts the layout.
- **The app has a login gate** an agent cannot pass. Screens are verified by
  hand by the owner, from the phase document. Do not try to get past the gate.

### A5. The rules

- **The six invariants and six conventions in `03-INVARIANTS.md` are binding.**
  In particular: the stock ledger is append-only; missing is `—`, never `0`;
  historical figures never move; voiding replaces deletion; anything
  money-adjacent that can be undone confirms first.
- **Gate features, never parsers.** Every new field is optional; every reader
  tolerates its absence; old rows read exactly as before.
- **Never edit an ADR.** Supersede by adding one, and cite what is superseded.
- **Flag a disagreement rather than working around it.** When the code
  disagrees with this prompt, put it in the report and the phase document. If it
  blocks a task, skip that task and do the next independent one.
- **Comments explain why** — the defect a line prevents. Preserve existing doc
  comments. Read `resolveCosts`, `moneyLedger` and `voidOrder` for the style.
- **Checks are hand-computed.** Every new assertion in `metrics.check.ts` has
  its arithmetic in a comment, worked out before running. **Check the wrong
  answer too.** A pure function is worth an awkward refactor because it can be
  checked.
- **Cite files and functions in what you write**, never layers.
- **Do not add a dependency** without flagging it first in the report and
  stopping that task.

### A6. When to stop

- **Stop at a phase boundary**, never mid-phase, when you judge the next phase
  will not fit in what you have left. Pessimism is right here: when a session
  runs short it drops the checks, which are worth the most. A phase that is
  ending short takes its **cut line** (each phase names one), writes its
  documentation, merges, and stops.
- **Stop immediately and report** if a gate fails and you cannot see why, or a
  task would break an invariant.
- **Never** push to `master` without the merge in A3, force-push, or delete a
  branch.

### A7. The report at the end of a session

- phases completed (base and final commit each), and the phase to start next;
- for the phase in progress, if any: tasks done, cut line taken, what is carried;
- check count before and after;
- **every schema change, loudly**, with its phase. Remind the owner that
  1C-ii-b's `cost_entries.applies_to` and every column since have **never run
  under the real Tauri migration**, and that `pnpm tauri:dev` once against a
  **copy** of the real database is required before trading on the build;
- what could not run;
- every disagreement with this prompt;
- the hand checks waiting for the owner, by phase.

### A8. Not in this prompt, on purpose

- `V1-PERSONAL.md`'s Block A/B items never built and not on the roadmap: the
  `edition.ts` capability seam, row versioning and soft delete (0.3), the
  mutation log (0.4), the `channel` field (0.5). Deferred since Phase 0; the
  owner decides. Where a phase below would have gated something behind a
  capability (`can.portionUnits`, `can.grillBoard`), **it ships ungated** — there
  is no seam to gate it with, and building one is not this prompt's work.
- Everything in `V2-COMMERCIAL.md`.
- V1-PERSONAL 4.1 (remove the menu cost override) — **done** in 1A-ii, ADR-015.

---

## Part B — The phases

---

## Phase 1C-iv — Things

**Goal.** The last three empty analytics surfaces: the Inventory table, the
Business table, and History · Stock. Everything they need already exists;
`DataTable` took a fourth caller unmodified in 1C-iii-b, and these should need
nothing from it but column definitions.

**Read first.** `src/app/analytics/`: `AnalyticsView.tsx`, `DataTable.tsx`,
`tabs/model.ts`, `tabs/InventoryTab.tsx`, `tabs/BusinessTab.tsx`,
`tabs/FinanceTab.tsx`, `tabs/FinanceTable.tsx`, `MoneyLedger.tsx`, `filters.ts`,
`FilterBuilder.tsx`, `RevenueLock.tsx`. In `metrics.ts`: `itemMargins`,
`inventoryValue`, `inventoryTurnover`, `deadStock`, `shrinkageValue`,
`stockPurchasesValue`, `receiptValue`, `financeRows`, `moneyLedger`,
`sessionPerformance`, `ledgerLevelsAt`, and the types `ItemPerformance`,
`CategoryPerformance`, `PopularityTrend`. `lib/inventory.ts`:
`consumptionRate`, `reorderList`, `effectiveMovements`, `MOVEMENT_LABELS`.
`docs/phases/PHASE-1C-III-A-FINANCE.md` and `PHASE-1C-III-B-MONEY.md`.

**Decisions.**

| # | Decision |
|---|---|
| D1 | The cover column is **Services of cover**, not *Days cover* (review R1). This business trades event days with dead fortnights between; `consumptionRate`'s own comment explains why a calendar denominator is wrong. Services = trading hours left ÷ the **median** trading hours of past sessions (`sessionPerformance`). Fewer than 3 past sessions → show **Hours of cover** instead, labelled so. Unreliable consumption (`rate.reliable === false`) → `—`. It is labelled a projection. |
| D2 | **Count variance** is simply the sum of effective `stocktake` rows' `delta` in the range, per item (review R2) — each count already writes *counted − expected* as its delta. No count in range → `—`. Nothing more elaborate. |
| D3 | Lock (ADR-019): quantities and cover show without the revenue PIN; money columns (*Value*, *Revenue*, *Cost*, margins, *Share of profit*, ledger cost) are `money-columns` and hide. |
| D4 | Business replaces its current KPI-and-chart arrangement with **two tables** — items, then categories — per `PHASE-1.md` C5 ("no sparklines, no donuts, no KPI grid"). Figures currently on Business that appear on no table and not on Finance (void stats, trading hours, attachment pairs) **move below the tables as plain panels**; none is deleted silently. List each in the phase document. |
| D5 | **Share of profit** = the item's gross profit ÷ gross profit of all *costed* items. An uncosted item's share is `—`, and the denominator excludes it — say so in a footnote under the table. |
| D6 | The Finance table gains **Revenue / hour**, and the *Sessions in scope* panel is deleted in the same change (`OPEN.md`, *Finance computes its per-session figures twice*). |
| D7 | `financeRows` drops its unused `now` parameter (`OPEN.md`, *takes `now`, does not use it*), following `moneyLedger`'s example. |
| D8 | An event row's *Passed B/E at* names the session as well as the ticket — `Sat 14 · #27` (unfiled handoff finding; `FinanceTable.tsx`, `crossingLabel`). |
| D9 | No new figures beyond these columns. No charts. |

**Tasks.**

1. **`inventoryRows`** — a pure function in `metrics.ts`. Input: stock items,
   movements, sessions/performance, range, and an explicit `asOf` (computed once
   per scope as `min(range.end, now)` — **not** the ticking clock; ADR-009).
   One row per stock item: `item`, `onHand`, `value` (`null` when uncosted —
   invariant 2), `used` (effective `sold` units in range), `bought` (effective
   receipt units in range), `waste` (effective `waste` + `drained` units in
   range), `countVariance` (D2), `cover` (`{ kind: 'services' | 'hours'; value }
   | null`, D1), `reorderAt` (`lowStockThreshold`), `status` (`'out' | 'low' |
   'ok'` via `isLowStock`). Checks, hand-computed, on a small fixture: a reversed
   receipt is not *bought*; an undone count is not variance; an uncosted item's
   value is `null` not `0`; cover with 2 past sessions is `hours`, with 3 is
   `services`, with unreliable consumption is `null`; and the wrong answer —
   *Days* — is not what any branch returns.
2. **The Inventory tab** — `InventoryTab.tsx` replaces its placeholder with a
   `DataTable`: *Item · On hand · Value · Used · Bought · Waste · Count variance
   · Cover · Reorder at · Status*. Default sort: cover ascending, `—` last.
   Computed once in `AnalyticsView`'s memo wall and passed as a prop — the tab
   computes nothing (ADR-009). Update the tab's lock copy, which says *days of
   cover*. Clicking *Used*, *Bought*, *Waste* or *Count variance* opens History ·
   Stock filtered to that item and reason (task 5 provides the filter).
3. **`businessRows`** — pure, from `itemMargins` and `ItemPerformance`: *Item ·
   Sold · Revenue · Cost · Margin today · Realised margin · Share of profit ·
   Trend · Ran out*. *Trend* is the existing popularity trend, labelled
   **Trend**, never prediction. *Ran out* is the item's oversold quantity in
   range from `OversellEvent` / `CartItem.oversoldQuantity`, `—` when none ever
   recorded for the item. Category rows aggregate the same. Checks: share of
   profit with one uncosted item (D5), and its wrong answer (the uncosted item
   counted at 0 and dragging the others' shares down).
4. **The Business tab** — the two tables (D4), panels below. Add-ons and deal
   lines are items like any other; do not special-case them.
5. **History · Stock** — a `stockFields()` field list for the generic
   `filters.ts` / `FilterBuilder.tsx` (do **not** build a third tree — the
   handoff says so), rows from movements: *When · Item · What happened
   (`MOVEMENT_LABELS`) · Change · Level after · Note · Cost* (cost is a money
   column). **Show undone** toggle, off by default, hiding rows with `reversed`
   (1B's rule, no pairing). A row with `referenceId` offers *Show what this
   undid / was undone by*, using adjacency on the id. This replaces the last
   empty state in the app.
6. **Finance** — D6, D7, D8. Check: `financeRows` returns identical rows for the
   demo dataset before and after D7 (record them before).
7. **Documentation.** ADRs: *Services of cover* (D1, citing `PHASE-1.md` C3 as
   what it replaces); *Count variance is the sum of count deltas* (D2); *Business
   is tables, not a dashboard* (D4, D5). Close the two `OPEN.md` entries D6 and D7
   resolve. File the unfiled handoff finding that `metrics.check.ts` is never
   typechecked (`tsconfig.json` includes only `src` and `demo/data.ts`).

**Cut line:** after task 2. **Hand checks:** Inventory tab with the PIN locked
shows quantities and cover but no Value (*wrong:* a Value column of zeros);
Napkins (uncosted) shows `—` for value (*wrong:* Rs 0); History · Stock hides the
demo's reversed delivery until *Show undone* (*wrong:* add, remove, add as three
equal rows); a Winter-Market-style event row reads `Sat · #27` (*wrong:* `#27`).

---

## Phase 1F — The board and the counter

*New, owner's direction 2026-12-09.* A void reachable on a touchscreen, with no reason recorded; add-ons for menu items (extra cheese, extra patty); a burger/item tally under each ticket and per section. Part A's rhythm applies; the sections below are phase-specific and add to it.

### 1. Working conditions

- **Runs here:** `pnpm typecheck`, `pnpm check:metrics`, `pnpm demo:build`.
- **Never runs here:** `cargo test`, the Tauri build, `smoke.check.mjs`. Do not
  try them. Report them as outstanding.
- **`pnpm demo:build` is your migration check.** It parses every
  `add_column_if_missing` call out of `src-tauri/src/lib.rs`, applies them to a
  real SQLite file, writes through the app's own `saveAllData`, and reads back
  with `loadAllData`. A column added in Rust but missing in `persistence.ts`, or
  the reverse, shows up here. Run it after every task that touches schema.
- **Sync needs no change.** `sync.rs` reads columns per table with
  `get_table_columns`, so new columns replicate as they are (see the comment
  above `SYNC_TABLES`). Do not edit `sync.rs`.
- **pnpm only.** `npm i` corrupts the layout.
- **One commit per task**, with a message saying what changed and why. Gates green
  before each commit.
- **When the code disagrees with this phase, flag it and do not work around it.**
  If it blocks a task, skip that task and carry on with the next one that
  doesn't depend on it.
- **Comments explain why.** Preserve existing doc comments. Read `voidOrder`
  and `resolveCosts` for the house style first.
- **Checks are hand-computed.** Every new assertion in `metrics.check.ts` carries
  its arithmetic in a comment, worked out before running. Check the wrong answer
  too.

### 2. Read first, and only these

1. `docs/`: `ROADMAP.md`, `03-INVARIANTS.md` (binding), `01-DOMAIN.md`,
   `02-DECISIONS.md` (skim; append-only), `OPEN.md`, `phases/TEMPLATE.md`,
   `plan/PHASE-1-REVIEW.md`.
2. `src/app/types.ts`: `MenuItem`, `Category`, `CartItem`, `DealItem`, `Order`,
   `ParkedSession`.
3. `src/app/state/useOrders.ts` in full. In particular `addToCartUnchecked`
   (≈196), `addToCart`, `removeFromCart` (≈237), the checkout costing
   (`costCart`), `voidOrder` (≈704), `cancelEdit`, `startEditingOrder`,
   `handleTicketAction`.
4. `src/app/components/TicketActionMenu.tsx` in full. `Ticket.tsx`.
   `Section.tsx`. `src/app/screens/BoardScreen.tsx`.
5. `src/app/screens/OrderModeScreen.tsx` in full (the grid filter at ≈83, the cart
   lines at ≈300, *Cancel edit* at ≈231).
6. `src/app/lib/orders.ts`, `src/app/lib/menu.ts`, and `src/app/lib/inventory.ts`
   (`resolveDealComponent`, `requirementsFor`, `unitCostFor`, `estimateAll`).
7. `src/app/settings/SettingsView.tsx`: `MenuItemRow` (≈515) and the add-item
   form (≈160).
8. `src/print/printTicket.ts`.
9. `src/db/persistence.ts`: the `menu_items`, `order_items` and
   `parked_session_cart_items` reads and writes. `src-tauri/src/lib.rs`: the
   `add_column_if_missing` block (≈250–270).
10. `src/app/ui/Toast.tsx`, `src/app/ui/hints.ts`, `src/app/lib/history.tsx`
    (the `UndoableAction` shape).
11. `demo/data.ts`, `demo/README.md`.

If a task needs a file not on this list, read it, and say so in the report.

### 3. The problem, as the stall sees it

- **Voiding is nearly impossible on the touchscreen.** The ticket's Void button
  is `opacity-0 group-hover:opacity-100` (`Section.tsx` ≈202). A touchscreen has no
  hover, so the button is invisible, and it then needs a second tap on the same
  invisible spot within 3 s. Every other ticket action lives in the press-and-hold
  menu. Void doesn't.
- **There is no way to sell "Classic, extra cheese".** Today the options are a
  separate menu item per combination, or typing it into the notes, which
  charges nothing and takes no cheese off the shelf.
- **The grill can't see what it has to cook.** *x1 Meal Deal* is two double
  burgers, and *Classic + extra patty* is a double. Nothing on the board says
  so, and nothing adds it up.

### 4. Decisions already made

Do not reopen these.

| # | Decision |
|---|---|
| D1 | **Void records no reason.** Do not build a reason picker, and do not pass `reason` to `voidOrder`. `voidStats` is unchanged. |
| D2 | **In the ticket menu, Void is a release target on the bottom-left diagonal, not a swipe direction.** Releasing on it voids at once. The safety net is undo (the nav-bar Undo button, Ctrl+Z), which already confirms per invariant 6, plus a toast naming the order. There is no extra confirm step. |
| D3 | The hover Void button stays for mouse users, unchanged. |
| D4 | **An add-on is a menu item flagged as one** (`MenuItem.addOn`), with its own price and its own recipe in Assign Stock. Extra cheese is assigned one cheese slice; extra patty is assigned one patty. Because it is an ordinary menu item, price, revenue, frozen `unitCost`, stock deduction and oversell all flow through the existing code untouched. **No add-on logic goes into `metrics.ts`, `useStock.ts` or costing.** |
| D5 | **An add-on is sold as its own cart line, attached to its parent** by `CartItem.addOnTo` = the parent line's `menuItemId`. Lines are keyed by `(menuItemId, addOnTo)`. The add-on's quantity is independent of the parent's. *2 Classic + 1 Extra cheese* means one of the two has cheese. |
| D6 | Removing a parent line entirely also removes its add-on lines, in the same action. Reducing the parent's quantity does not touch its add-ons. |
| D7 | No add-ons on deals, and no add-ons on add-ons. Add-ons never appear in the Order Mode item grid. |
| D8 | `addOn.for` lists the menu item ids an add-on is offered on. Absent or empty means every item that is not a deal and not an add-on. |
| D9 | Single vs double comes from a declared `MenuItem.patties?: number`, never from the recipe or the name. Chicken burger is `1`. **An add-on can carry `patties` too:** extra patty is `1`. |
| D10 | The tally reads the **current** menu, not a checkout snapshot. It is a kitchen display, not a historical figure. |
| D11 | **Stock is unchanged.** No lots, use-by dates, waste causes, count history or suppliers. |

### 5. Tasks, in order

> **Cut line.** If you are running short of room, stop after Task 4, go straight
> to Task 8, and list what was not done under *Carried forward*. Don't drop
> checks to fit more in.

#### Task 1 — Void from the ticket menu

- `useOrders.ts`: split `voidOrder`. Move the body of its confirmed branch into
  `commitVoid(orderId)`, unchanged in behaviour, including its `history.record`
  and its `confirm`. `voidOrder` keeps the arm-then-confirm for the hover button
  by calling `commitVoid`. Export `commitVoid`.
- **The edit-session rule.** If the order being voided has a `ParkedSession`
  whose `editingOrderId` is that order, `commitVoid` removes that parked
  session **inside the same `history.record` entry**. Undo restores both the order
  list and the parked session, and redo removes both. Clear `activeSessionId` if it
  pointed at that session. Without this, undo leaves an *Editing* ring pointing at
  nothing.
- `TicketActionMenu.tsx`:
  - Add a Void disc (`DISC` size, danger colour, lucide `Ban`, which is already
    imported) on the ticket's **bottom-left diagonal**, `TARGET_GAP` clear, and
    clamped to the viewport like the other targets.
  - It is **not** armed by `ARM_DISTANCE`. Hit-test it as a rectangle: releasing
    inside it calls a new `onVoid(orderId)` provider prop, and releasing anywhere
    else behaves exactly as today. It lights while the pointer is over it, so
    what you see is what release does, matching the existing principle.
  - Keyboard: `Delete` / `Backspace` while the menu is open calls `onVoid`.
  - **Do not add `'void'` to `TicketAction`.** It doesn't move the ticket, and
    `handleTicketAction`'s status map must not gain a key with no status.
- `App.tsx`: pass `onVoid` to `TicketMenuProvider`. It calls `commitVoid`, then
  `toast.show('Order #N voided', { detail: 'Undo is at the top if that was a mistake.' })`.
- `OrderModeScreen.tsx`: beside *Cancel edit*, add **Void this order**, shown only
  while `isEditingSession`. It calls the same handler with the session's
  `editingOrderId`.
- `hints.ts`: delete `HINT.costFixed` and `HINT.costVariable` (plan finding R7).
  Grep first, and if anything references them, flag it and leave them.
- Checks: if the list logic can be extracted as a pure
  `voidInLists(orders, parked, orderId, now)` returning
  `{ orders, parked }`, extract it and check two things: the parked session
  carrying the edit is gone, and an unrelated parked session is untouched. If
  extracting it means restructuring the hook, say so instead.

#### Task 2 — Add-ons: the model

- `types.ts`:
  ```ts
  export interface MenuItem {
    // ...
    /** Present when this item is an add-on. See ADR-0xx. */
    addOn?: { for?: string[] };
    /** Patties in one of these. Absent means not a burger (or, on an add-on, adds none). */
    patties?: number;
  }
  export interface CartItem {
    // ...
    /** The menuItemId of the line this add-on belongs to. Absent on ordinary lines. */
    addOnTo?: string;
  }
  ```
  Document D4–D9 on the fields, briefly: the *why* (an add-on is a menu item so
  every existing path prices, costs and deducts it), not the *what*.
- `lib.rs`: `menu_items.add_on TEXT` (JSON), `menu_items.patties INTEGER`,
  `order_items.add_on_to TEXT`, `parked_session_cart_items.add_on_to TEXT`.
- `persistence.ts`: add all four to the SELECTs and INSERTs. `add_on`
  round-trips as JSON (`null` → `undefined`; `'{}'` → `{}`, which is still an
  add-on offered on everything). `patties` null reads as `undefined`, never 0.
  `add_on_to` null reads as `undefined`.
- `lib/orders.ts`, pure:
  ```ts
  export const lineKey = (l: Pick<CartItem, 'menuItemId' | 'addOnTo'>) => `${l.menuItemId}|${l.addOnTo ?? ''}`;
  /** Add-ons offered on this item, in menu order. Empty for deals and add-ons. */
  export function addOnsFor(item: MenuItem, menu: MenuItem[], isDeal: (m: MenuItem) => boolean): MenuItem[];
  /** Each parent line followed by its add-ons; add-ons whose parent is absent go last, still marked. */
  export function groupLines(lines: CartItem[]): { line: CartItem; addOns: CartItem[] }[];
  ```
  Use the existing deal test from `lib/menu.ts` for `isDeal`. Do not write a
  second one.
- `demo/data.ts`: add **Extra cheese** (Rs 80, recipe 1 cheese slice,
  `addOn: {}`) and **Extra patty** (Rs 250, recipe 1 patty, `patties: 1`,
  `addOn: { for: ['m-classic', 'm-deluxe'] }`). Set patties on Classic `1`,
  Chicken `1` and Deluxe `2`. Put add-on lines on a handful of the generated orders,
  including at least one order with an extra patty on a Classic. If the build measures
  the awkward cases, add a measurement that **an order with an add-on exists**.
- Checks:
  - `addOnsFor(Classic)` → [Extra cheese, Extra patty].
    `addOnsFor(Chicken)` → [Extra cheese]. `addOnsFor(Meal Deal)` → [].
    `addOnsFor(Extra cheese)` → [].
  - `groupLines`: Classic, Coke, cheese→Classic, patty→Classic, and
    cheese→Deluxe (Deluxe absent) gives `[Classic:{cheese, patty}],
    [Coke:{}]`, then the orphan cheese last.
  - `lineKey` of cheese→Classic ≠ cheese→Deluxe. This is the wrong answer the
    old `menuItemId`-only key would give.
  - Run `pnpm demo:build`: the four columns must round-trip.

#### Task 3 — Add-ons in the cart

- `useOrders.ts`: every cart find, update and remove that matches on
  `item.menuItemId === id` must match on `lineKey` instead. Add
  `addAddOn(parentMenuItemId, addOn: MenuItem)` and
  `removeAddOn(parentMenuItemId, addOnId)`. They go through the same path as
  `addToCartUnchecked` / `removeFromCart`, including the cart undo entry, the
  sold-out check, and `logOversell` if the add-on's stock is short. Do not write a
  parallel path.
- When `removeFromCart` takes a parent line to zero, remove its add-on lines in the
  same `setParkedSessions` update and the same undo entry (D6).
- Checkout: `costCart` freezes `unitCost` per line. An add-on line is a line, so
  it needs no change. **Verify this rather than assume it**, and note it in the
  report. The same goes for `deductStockForCart`: it should deduct the cheese slice
  through the add-on's recipe with no change.
- `OrderModeScreen.tsx`:
  - The item grid excludes items with `addOn` (D7).
  - Cart lines render through `groupLines`: each add-on is indented under its
    parent as `+1 Extra cheese  Rs 80`, with its own − and +.
  - Tapping a parent line (not its −/+) toggles a chip row beneath it, with one chip per
    `addOnsFor(parent)` (`+ Extra cheese Rs 80`). Each tap adds one. The row
    doesn't appear for deals or for items with no add-ons on offer.
  - Chips are at least 44 px tall. The till is a touchscreen.
- Check: if the cart update logic can be lifted into a pure function (e.g.
  `withLineRemoved(cart, key)` honouring D6), lift it and check it. Removing the
  parent removes the add-ons, removing an add-on leaves the parent, and
  reducing the parent from 2 to 1 leaves its add-ons alone.

#### Task 4 — Add-ons on the ticket, the printout, and in Settings

- `Ticket.tsx` (`TicketFace`): render through `groupLines`. An add-on reads as
  `+1 Extra cheese` in the same style as deal components (12 px, muted, indented).
  The face's scroll area is unchanged.
- `src/print/printTicket.ts`: the same grouping, so the printed ticket shows the
  add-on directly under its burger. A printed ticket with *Extra cheese* on its own
  line at the bottom is the wrong answer.
- `SettingsView.tsx`, `MenuItemRow`:
  - An **Add-on** toggle. When on, the row shows **Offered on**: a compact
    multi-select of non-deal, non-add-on items, with *All* when none is selected
    (D8).
  - A **Patties** stepper (`— 1 2 3`) on ordinary items and on add-ons. It is hidden on
    deals, whose patties come from their components.
  - The add-item form needs nothing new. Add-ons are made as items and then
    flagged.
- `hints.ts`: one hint each for the Add-on toggle and Offered on. Explain that
  the add-on's stock use is set in Assign Stock like any item's.
- **Cut line.** Gates green, then commit.

#### Task 5 — `ticketTally`, pure and checked

In `lib/orders.ts`:

```ts
export interface TicketTally {
  items: number;                  // physical items handed over: deals expanded, add-ons not counted
  burgers: number;
  bySize: Record<number, number>; // patties → number of burgers
  unresolved: number;             // lines whose menu item no longer exists
}
export function ticketTally(lines: CartItem[], menu: MenuItem[]): TicketTally;
export function sumTallies(t: TicketTally[]): TicketTally;
export function describeTally(t: TicketTally): string;
```

- A deal line expands through `resolveDealComponent`
  (`dealItem.quantity × line.quantity`). The deal line itself is not an item.
- An ordinary line adds `quantity` items, and adds burgers when `patties ≥ 1`.
- **Add-on lines are not items.** An add-on with `patties` adds that many
  patties to its parent's burgers, **one burger at a time, round-robin**. So
  1 extra patty on *2 Classic* gives one single and one double, and 2 extra patties
  on *1 Classic* gives one triple. An add-on whose parent isn't on the ticket, or isn't a
  burger, adds nothing. State this rule in the comment, since it is a choice.
- A line whose menu item can't be resolved adds to `items` and `unresolved`, and
  never to `burgers`.
- `describeTally`: `4 items · 2 burgers — 2 double` · `3 items` when there are no
  burgers · `3 burgers — all single` when every item is a burger of one size ·
  mixed sizes ascending, as in `1 single, 2 double`. 1/2/3 read single/double/triple,
  and higher reads `N-patty`.
- Put D10 in the comment, so nobody snapshots it onto `CartItem`.
- Checks, with arithmetic in comments, against the demo menu:
  - *1 Meal Deal + 1 Classic + 2 Fries* gives items 4 + 1 + 2 = 7, burgers 3, and
    bySize `{1: 1, 2: 2}`, described as `7 items · 3 burgers — 1 single, 2 double`.
    The wrong answer: `items !== 4`, which is what counting lines would give.
  - *2 Classic + 1 Extra patty→Classic + 1 Extra cheese→Classic* gives items 2,
    burgers 2, bySize `{1: 1, 2: 1}`. Wrong answers: items 4 (counting add-ons),
    or `{1: 2}` (ignoring the patty).
  - *1 Classic + 2 Extra patty→Classic* gives bySize `{3: 1}`.
  - Extra patty→Deluxe with no Deluxe on the ticket adds nothing.
  - An unknown `menuItemId` with qty 2 gives items +2, unresolved +2, burgers +0.
  - A deal component with no `menuItemId` and a matching name still resolves.
  - `sumTallies` adds field-wise, including `bySize` keys present in one input only.

#### Task 6 — The tally on the board

- `BoardScreen.tsx`: pass `menuItems` to each `Section`.
- `Section.tsx`:
  - Under each `<Ticket>`, inside the same `motion.div`, render one muted line,
    225 px wide and truncated rather than wrapped:
    `describeTally(ticketTally(order.items, menuItems))`.
  - In the section header, when the section has burgers:
    `11 burgers — 7 single, 4 double`.
  - Memoise on `order.items` and `menuItems`. The board re-renders on the clock
    tick.
  - Not on the collapsed grill strip.

#### Task 7 — Order Mode shows the tally for the cart

One muted line above the Cash / Transfer buttons: `describeTally` of the
current cart. It is the same function, so there is no new logic. Skip this task if Task 6
ran long. It is the least important.

#### Task 8 — Documentation (always, even after the cut line)

- **ADRs from 027**, in the order the tasks landed. Write only those whose tasks
  landed:
  - *Void from the ticket menu acts on release; undo is the safety net* (D1–D3,
    invariant 6 met by undo's existing confirm).
  - *An add-on is a menu item sold as its own line, attached to its parent* (D4–D8).
    Record the rejected alternative, add-ons nested inside `CartItem` with their
    price folded into the line: every `price × quantity` reader (`metrics.ts`
    ≈136 and ≈290, `orders.ts`, `workbook.ts`, `OrdersExplorer.tsx`, the cart)
    would have had to learn about it, and a missed one under-reports revenue.
  - *`MenuItem.patties` is declared, not inferred; Phase 3 reads it as grill load;
    add-on patties go round-robin.* This complements `V1-PERSONAL.md` Phase 3's
    `grillLoad`.
- `01-DOMAIN.md`: add-on, `addOnTo`, offered on, patties, the tally.
- `OPEN.md`:
  - File the two handoff findings never filed: an event row's *Passed B/E at*
    names a ticket without its session (`FinanceTable.tsx`, `crossingLabel`), and
    `metrics.check.ts` is never typechecked (`tsconfig.json` includes only `src` and
    `demo/data.ts`).
  - File the known limitation of D5: *2 Classic + 1 Extra cheese* doesn't say
    which Classic, so the ticket says *+1 Extra cheese* under the line. That is
    acceptable at a stall. A split into separate lines is the fix if it ever is
    not.
  - Add-ons now appear as their own rows wherever items are listed in analytics
    (attachment pairs, the explorer, the export). Correct, but worth knowing.
  - Anything else you found and left. Remove anything you closed, and say so.
- `ROADMAP.md`: move 1F to *Done* with its ADRs, update the check count and next
  ADR number, and set **Now** to 1C-iv.
- Do **not** edit `plan/PHASE-1-REVIEW.md` or this phase. Disagreements go in the
  phase document.
- New `docs/phases/PHASE-1F-BOARD-AND-COUNTER.md` in the `TEMPLATE.md` shape. Its
  *How to verify* lists the hand checks below, with the wrong answers. Its *What
  the next phase can now assume* names `patties` and `ticketTally` for Phase 3,
  and says add-ons are menu items, so 1C-iv's Business table gets them as rows
  for free.

### 6. Verification

**Gates** at every commit: `pnpm typecheck`, `pnpm check:metrics` (up from 493,
none failing), `pnpm demo:build`.

**The regressions that matter:**
- **Revenue does not move.** Record `totals` for the demo dataset's *All time*
  scope before Task 2. After adding the add-on orders to the demo, the new figure
  must equal the old figure plus exactly the sum of the add-on lines'
  `price × quantity`. Work that sum out by hand from `demo/data.ts`.
- Void → undo → redo leaves `voidStats` counting the order once at every step.
- An add-on line's stock is deducted on checkout and returned on void, through
  the existing recipe path.

**Verify by hand.** The owner does this, because an agent can't pass the login gate:

1. Touchscreen: press and hold a Preparing ticket and release on the bottom-left Void
   disc. *Right:* it leaves the board with a toast, and the nav-bar Undo brings it back
   (after its confirm). *Wrong:* nothing happens, or an extra confirm pops up first.
2. Open a ticket for editing, tap *Void this order*, then Undo. *Wrong:* an
   *Editing* ring or a parked edit tab is left behind after the void.
3. Classic → tap the line → *+ Extra cheese*. *Right:* `+1 Extra cheese Rs 80` under
   the Classic, the total goes up 80, the board ticket and the printed ticket both show it
   under the burger, and the cheese slices on the shelf go down by 2 (one for the
   Classic, one for the add-on). *Wrong:* down by 1.
4. Classic + Extra patty. *Right:* the ticket reads `1 burger — all double`. *Wrong:* `2 items`, or `all single`.
5. Ring up a Meal Deal. *Right:* `4 items · 2 burgers — 2 double`, and the Preparing
   header counts them.

### 7. Out of scope

| Item | Belongs to |
|---|---|
| Void reasons | **Not wanted** (owner, 2026-12-09) |
| Use-by dates, waste causes, count history, suppliers, locations | **Not wanted**: stock stays simple |
| Inventory / Business tables, History · Stock | 1C-iv |
| Forecasting, prep list | 1E |
| Grill capacity in patties, partial grilling | Phase 3, which reads `patties` |
| Units, portions, Drain → Delete | Phase 2 |
| Add-on groups or required choices ("pick a sauce"), add-ons on deals | not planned |
| Export columns for add-ons | Phase 6 |
| Typechecking `metrics.check.ts` | file it (Task 8), don't fix it |

---

## Phase 1G — A simpler stockroom

*New, owner's direction 2026-12-09:* make the stock layout and systems far easier to navigate; fix Assign Stock's scrolling; pick ingredients from a pop-up grid. It removes and merges; it adds no stock features and no schema. Part A's rhythm applies; the sections below are phase-specific and add to it.

### 1. Working conditions

Same as 1F: `pnpm typecheck`, `pnpm check:metrics` and `pnpm demo:build` run
here. `cargo test`, the Tauri build and `smoke.check.mjs` don't. pnpm only.
One commit per task with a real message. Flag disagreements, don't work around
them. Comments explain *why*, and existing doc comments are preserved. **This
is a UI phase:** checks cover the few pure functions it adds, and the screens
are verified by hand by the owner (this phase's *6. Verification*).

**Move, don't rewrite.** Every action this phase rearranges already works:
`adjustStock`, `stockTake`, `drainStock`, `setPacket`, `saveStockItem`,
`deleteStockItem`, and their undo entries and confirms (invariant 6). Reuse
the existing components and handlers. A task that finds itself writing a new
stock handler has gone wrong. Stop and flag it.

### 2. Read first, and only these

1. `docs/03-INVARIANTS.md`, `docs/01-DOMAIN.md` (stock sections),
   `plan/PHASE-1-REVIEW.md` Part 4, `phases/TEMPLATE.md`.
2. `src/app/ui/Popover.tsx` in full, `src/app/ui/primitives.tsx` (`Select`),
   `src/app/ui/Dialog.tsx`.
3. `src/app/inventory/`: `InventoryView.tsx` in full, `AssignScreen.tsx`,
   `QuickAddPanel.tsx`, `StockEditor.tsx`, `PacketsScreen.tsx`,
   `StockTakeScreen.tsx`, `InventoryUI.tsx` (`StockTile`, `ScreenHeader`,
   `GhostButton`, `PrimaryButton`), `icons.tsx`.
4. `src/app/lib/inventory.ts`: `MOVEMENT_LABELS`, `isLowStock`, `estimateAll`,
   `estimateProduct`, `reorderList`, `formatQuantityLabel`, `familyOf`.
5. `src/app/state/useStock.ts`: the signatures of the handlers listed above.
6. `src/app/lib/navigation.tsx`: `useBackHandler`, `NavSlot` / `NavTabs`.
7. `src/app/ui/hints.ts`: the stock hints.
8. `src/app/App.tsx`: where `InventoryView` is mounted and `assignTarget` is
   passed.

### 3. The problem, as the stall sees it

**Assign Stock's ingredient list can't be scrolled.** The ingredient picker is the
shared `Select`, which opens a `Popover`. `Popover` closes itself on any scroll
event, except one from inside `hostRef` (`Popover.tsx` ≈77–91). But the panel is
rendered through `createPortal` into `document.body`, so it is **not inside
`hostRef`**. `hostRef` wraps only the trigger button. Scrolling the open list
fires a scroll on the panel, and the list closes. With more than about seven stock
items, the ones further down can't be reached. **Every `Select` in the app with a
long list has the same bug.** It is not specific to stock.

**Finding anything in Inventory means knowing where it is hidden.**

| To do this | You currently go |
|---|---|
| Write off waste | Add Stock → Manage → the item → editor → subtract → Waste |
| Set a packet size | Add Stock → Packets → find the item |
| Count one item | Add Stock → Stock take → the whole-shelf count |
| Empty the shelf after a market | Add Stock → Manage → Drain → Drain everything |
| Change an item's name or threshold | Add Stock → Manage → the item |

The tab called *Add Stock* is really the shelf. Four other screens hang off
buttons in its header. Taking stock away lives on a different screen from adding
it. The same item is edited in three places (Quick Add, Manage's editor, Packets).

### 4. Decisions already made

| # | Decision |
|---|---|
| D1 | **Three tabs: Shelf · Recipes · History.** *Add Stock* becomes *Shelf*. *Assign Stock* becomes *Recipes*. History is unchanged. |
| D2 | **One item, one place.** Tapping a stock tile on the Shelf opens an **item sheet** (a modal over the shelf) with four segments: **Add · Use up · Count · Edit**. It replaces Quick Add as the tap target, and it absorbs the Manage editor and the Packets screen for that item. |
| D3 | **Manage, Packets and Drain mode are retired as screens.** Their contents move into the item sheet (per item) and into a ⋯ menu on the Shelf header (whole shelf). |
| D4 | **Use up** offers two kinds only: **Waste** (thrown away) and **Fix the number** (correction). The editor's third option, *Stock take*, goes; counting is the **Count** segment, and it writes a real one-line `stockTake`, so the count's variance reaches shrinkage as a count should. |
| D5 | **Empty is not delete.** In Edit, **Empty to zero** (`drainStock([id])`, recorded and valued as a loss) and **Delete item** sit in a separated danger area with different copy. In the Shelf ⋯ menu, **Empty everything…** keeps the existing confirm copy. `MOVEMENT_LABELS.drained` reads **Emptied**. The stored reason stays `'drained'`. This takes `V1-PERSONAL.md` 2.2 (Drain → Delete) with the wording changed, because *Delete* would collide with deleting the item. |
| D6 | **The stock picker is a modal grid, not a dropdown.** Recipes uses it to add and swap ingredients. It is a `Dialog`, not a `Popover`, so the close-on-scroll rule doesn't apply. |
| D7 | **Recipes lists items with no recipe first,** each with a *No recipe* badge in the warning colour. This takes `V1-PERSONAL.md` 2.3's badge for this screen. The badge in Settings and Order Mode stays in Phase 2. |
| D8 | The Shelf header always shows **Reorder (N)**, not only when something is low. When N is 0 it reads *Reorder* and still opens the list. A button that appears and disappears is a button nobody learns. |
| D9 | No change to `StockSidebar`, `HistoryPanel`, `StockTakeScreen`'s whole-shelf count, units, or portions. Units and portions are Phase 2. |

### 5. Tasks, in order

> **Cut line.** Tasks 1–3 are what the owner reported broken. If you are short of
> room, stop after Task 3, go to Task 7, and carry the rest forward.

#### Task 1 — Popovers stop closing when their own list scrolls

- `Popover.tsx`: give `PopoverPanel` a `panelRef` from `Popover`, and in the
  scroll listener ignore events whose target is inside the panel **or** inside
  `hostRef`. Scrolls anywhere else still close it, which is the original intent,
  and its comment stays. Add a sentence to the comment saying why the panel
  needs its own ref: it is portalled, so it is never inside `hostRef`.
- Wheel and touch scrolling inside the panel must not scroll the page behind it.
  Add `overscroll-behavior: contain` to the panel.
- Grep every `<Select` and `<Popover` use and list them in the report. They
  all get the fix through the shared primitive. **Do not patch call sites.**

#### Task 2 — `StockPicker`, the pop-up grid

New `src/app/inventory/StockPicker.tsx`:

```tsx
<StockPicker
  open={boolean}
  stockItems={StockItem[]}
  /** Already in this recipe: shown, ticked, not pickable. */
  taken={Set<string>}
  /** For a swap, the item being replaced, which is pickable and shown as current. */
  current?: string
  onPick={(stockItemId: string) => void}
  onClose={() => void}
/>
```

- A `Dialog`, about 80% of the window, with a title (*Choose an ingredient*), a
  search field, and a scrolling grid of compact `StockTile`s (icon, name, on-hand
  via `formatQuantityLabel`, and the low colour if `isLowStock`). The grid uses
  the same `auto-fill, minmax(…)` pattern as the shelf, at a smaller minimum (≈150 px)
  so more fit.
- Sort alphabetically, with taken items last.
- Tapping an untaken tile calls `onPick` and closes. Taken tiles show *In recipe*
  and do nothing.
- Search filters by name, case-insensitive. With no match: *Nothing called "x" on
  the shelf. Add it on the Shelf tab first.* Don't create items from the
  picker. That is one screen doing two jobs.
- Escape and the backdrop close it, through `Dialog`'s own behaviour.
  Register `useBackHandler` while it is open.
- Tiles are at least 44 px tall for touch.
- Pure helper in the same file, exported and checked:
  `pickerOrder(items, taken, query)` returns the filtered, sorted list.
  Check: the query `"bu"` over the demo shelf matches *Burger bun* only, a taken
  item sorts after the untaken ones, and an empty query returns everything.

#### Task 3 — Recipes

`AssignScreen.tsx`, renamed in the UI only. Keep the file and export names so the
diff stays readable. The tab label, header and hints change.

- **Grid:** header *Recipes*, subtitle *What one of each menu item uses from the
  shelf.* Order items by `recipeOrder(menuItems, assignments)`, a pure function
  exported from `AssignScreen.tsx`: items with no recipe first, then
  alphabetical. Deals stay excluded, as today. A tile with no recipe shows a
  *No recipe* badge in `WARNING`. Add a search field when there are more than
  12 items.
  Check `recipeOrder`: on the demo menu, Water (no recipe) comes before Chicken
  Burger, and Meal Deal is absent.
- **Detail rows.** Each ingredient row becomes:
  `[icon  Beef patty ▸]   [−] 1 [+]  pcs   ✕`
  - The **ingredient is a button** (icon and name). Tapping it opens
    `StockPicker` with `current` set, and picking swaps the row's stock item
    (and its unit, as the `Select` did).
  - **Quantity:** − / + steppers around the existing `TextInput`. The step is 1 for
    `pcs`, and 10 for `g` / `ml` items. The field is still typeable for anything else.
  - **Unit:** keep the existing `Select` (at most five short options, so no
    scrolling), and show it only when the stock item's family has more than one
    unit choice (`g`/`kg`, `ml`/`L`). For `pcs`, show plain text *pcs*.
- **Add ingredient:** the button opens `StockPicker` with `taken` set to the
  row's current items. Picking appends a row with that item, quantity `1` for
  `pcs` and empty with the field focused otherwise. The old `addRow`, which
  silently pre-picked `unused[0]`, goes away, so a row can no longer appear with
  an ingredient the user didn't choose.
- An ingredient row with no stock item can no longer exist, so the
  *Choose stock item…* placeholder path goes.
- The *With current stock* panel and Save are unchanged.
- **Cut line.** Gates green, then commit.

#### Task 4 — The item sheet

New `src/app/inventory/ItemSheet.tsx`, a `Dialog` opened from a Shelf tile. Its
header shows the icon, the name, the on-hand amount in large type, and the low state.
The segments are tabs inside the sheet, defaulting to **Add**:

- **Add:** `QuickAddPanel`'s body as is: amount or packets, and the delivery cost.
  If `QuickAddPanel` is shaped as a whole screen (header and back button), split
  it into a body component and a thin wrapper, and use the body here. Don't copy
  it.
- **Use up:** the subtract section moved **out of** `StockEditor` into a
  `UseUpPanel` component. Amount, then a choice between **Waste** and **Fix the
  number** (D4), then **Take off**. Same handler (`onAdjustStock` with
  `'waste'` / `'correction'`), so the same confirm on undo.
- **Count:** *How many are actually there?* A single number field prefilled with
  the current quantity, and a live *that's 7 fewer than the app thought* line (the
  same variance wording as `StockTakeScreen`). **Save count** calls
  `onStockTake([{ stockItemId, counted, variance, item }], 'Counted on its own')`.
  Do not use `adjustStock` for this. A count is a `stocktake` row (D4).
- **Edit:** `StockEditor`'s fields (name, icon, unit, threshold, cost per unit),
  plus the per-item packet fields from `PacketsScreen` (size, label, cost),
  wired to `onSetPacket`. Below a divider is the **danger area** (D5): *Empty to zero*
  and *Delete item*, each with its own one-line explanation.
- **Footer:** the item's last five movements, in the format `HistoryPanel` uses
  (extract a row component rather than duplicating it), and a link, *All
  history*, that switches to the History tab filtered to this item if
  `HistoryPanel` already supports an item filter. Otherwise it is unfiltered,
  and you should say so in the report.
- The sheet stays open after an action, so you can add a delivery and then fix
  the threshold, and the header number updates. `useBackHandler` closes it.

#### Task 5 — The Shelf

`InventoryView.tsx`:

- Tabs: **Shelf · Recipes · History** (D1). Keep `data-inv-tab` values or update
  every reader. Grep `smoke.check.mjs` and `src/` for each `data-*` attribute you
  rename or remove, and list them in the report.
- Shelf header: title *Shelf*, subtitle *Tap anything to add, use up, count or
  edit it.* Then the search box (unchanged), then **+ New item** (the existing editor
  in its *new* mode, which can be a `Dialog` or the current full screen, whichever is
  less change), then **Count everything** (the existing `StockTakeScreen`), then
  **Reorder (N)** (D8). On the right is a **⋯** menu (a `Popover`, now fixed by Task 1)
  with **Empty everything…**.
- A tile tap opens `ItemSheet` (Task 4) instead of the Quick Add screen.
  `StockSidebar`'s `onPick` does the same from both tabs.
- `Screen` shrinks to `grid | stocktake | new`. Remove the `quickAdd`, `packets`,
  `manage` and `editor` screens, the `draining` state and its back handler, and
  the Manage and Packets header buttons. **Delete `PacketsScreen.tsx`** once nothing
  imports it. If `QuickAddPanel`'s `onSwap` (switching items inside quick add)
  has no home in the sheet, drop it and say so.
- `assignTarget` (Settings' cost read-out → Recipes on one item) must still work.
  Trace it after the rename.

#### Task 6 — Words

- `lib/inventory.ts`: `MOVEMENT_LABELS.drained` → `'Emptied'` (D5). History's
  filter label follows automatically. Check that nothing compares against the
  label string.
- `hints.ts`: rewrite the stock hints for the new names. Delete hints that no
  longer have a control (Packets, Manage, Drain) after grepping for their
  readers. Keep the voice: what the control does, and why.
- `01-DOMAIN.md`: wherever it says *Drain*, *Assign Stock*, *Manage* or
  *Packets screen*, update the UI names and keep the concepts. A packet is still a
  packet.

#### Task 7 — Documentation (always, even after the cut line)

- **ADR 0xx (the next free number after 1F's):** *One item, one place: the
  stock item sheet replaces Manage, Packets and Drain mode* (D1–D5). Record why
  *Empty* and not *Delete* (D5), and that `V1-PERSONAL.md` 2.2 and 2.3 are taken
  in part here.
- `OPEN.md`: file anything found and left. If Task 1 turns up other components that
  portal a panel and test containment against the trigger only, file them.
- `ROADMAP.md`: 1G to *Done*, the check count, the next ADR number. In Phase 2's
  row, strike *Drain → Delete* and note *the unassigned badge: Recipes done,
  Settings and Order Mode left*.
- Phase document `docs/phases/PHASE-1G-STOCKROOM.md` in the `TEMPLATE.md`
  shape, with this phase's *6. Verification* hand checks and their wrong answers.

### 6. Verification

**Gates** at every commit: `pnpm typecheck`, `pnpm check:metrics` (up by the
`pickerOrder` and `recipeOrder` checks, none failing), `pnpm demo:build`.

**The regression that matters:** no stock figure moves. Record
`shrinkageValue`, `stockPurchasesValue` and `inventoryValue` for the demo
dataset before Task 4, and assert they are unchanged at the end. This phase
moves buttons and must not move numbers.

**Verify by hand (the owner):**

1. Recipes → Classic Burger → **Add ingredient**. *Right:* a pop-up grid of the whole
   shelf that scrolls with a finger or wheel and stays open, with Beef patty, Burger
   bun and Cheese marked *In recipe*. *Wrong:* a dropdown, or anything that closes
   when you scroll.
2. Any other long dropdown in the app (the scope picker's date presets, Settings).
   *Right:* it scrolls. *Wrong:* it closes.
3. Shelf → tap Burger bun → **Use up** → 3 → Waste. *Right:* the sheet's number
   drops by 3 without leaving the sheet, History shows *Waste*, and Undo asks before
   putting them back.
4. Same sheet → **Count** → type the real number → Save. *Right:* History shows a
   *Stock take* row for that item alone.
5. **Edit** → *Empty to zero*. *Right:* the item stays on the shelf at 0, and History
   says *Emptied*. *Wrong:* the item disappears (that is Delete).
6. Settings → a menu item's cost line → it lands on **Recipes** with that item open.

### 7. Out of scope

| Item | Belongs to |
|---|---|
| Typed units (`1.5kg`), portions | Phase 2 |
| The *No recipe* badge in Settings and Order Mode | Phase 2 |
| History · Stock in Analytics | 1C-iv |
| Any new stock data (dates, causes, suppliers, locations) | **Not wanted** (owner, 2026-12-09) |
| Restyling tiles, colours, motion | Phase 7 |

---

## Phase 1E — Forecasting

**Goal.** Two horizons, two mechanisms (`PHASE-1.md` E1, E2). One answers *how is
today going*, the other *how much do I prep*. Do not make one model serve both.

**Read first.** `PHASE-1.md` §1E. `lib/sessions.ts` (`sessionTradingMs`),
`metrics.ts` (`sessionPerformance`, `breakEven`, `breakEvenCrossing`,
popularity trend), `lib/inventory.ts` (`requirementsFor`), `types.ts`
(`OversellEvent`, `CartItem.oversoldQuantity`), `analytics/tabs/FinanceTab.tsx`,
`inventory/InventoryView.tsx` (the Shelf header after 1G), and the reorder
sheet's print path (`onPrintReorder`).

**Decisions.**

| # | Decision |
|---|---|
| D1 | **Pace curve:** for each ended session, the cumulative share of its final net revenue at each 15-minute mark of *trading* time (pauses excluded via `sessionTradingMs`). |
| D2 | **Comparable sessions:** same event first; else same weekday; else all. Use the most recent 8. **Fewer than 5 → no projection**, and the panel says *"Need 5 similar sessions to project — have N."* Never extrapolate from one Saturday. |
| D3 | **Projection** = revenue so far ÷ each comparable curve's share at the current elapsed trading time, reported as **p25 / p50 / p75** — a band, never a point. It takes `now` explicitly (ADR-009) and lives only on a live session. |
| D4 | **Demand, not sales:** `demand = unitsSold + oversoldQuantity`, per menu item per session. |
| D5 | **Prep quantity** = the chosen quantile of per-session demand over the comparable sessions (D2). Default **p80**, slider p50 (lean) – p95 (never run out). Stored with `useStickyState`. |
| D6 | The prep list is **for one service**. No per-event par levels, no planned-service multipliers — the owner wants stock simple. |
| D7 | Output is a **printable table**, not a chart. |

**Tasks.**

1. **`quantile(values, p)`** — pure, linear interpolation between order
   statistics, in `metrics.ts`. Checks: `[1..5]` at p50 = 3, p80 = 4.2, p0 = 1,
   p100 = 5; empty → `null` (never 0).
2. **`paceCurves` and `projectSession`** — pure (D1–D3). Checks on synthetic
   sessions with hand-built curves: a session 50% of the way through a curve
   that historically reaches 50% at that mark projects 2× its revenue at p50;
   four comparables → `null` with the count; a pause does not advance the mark.
3. **The pace panel** — on Finance, only when the scope is a live session:
   *"Rs 14,200 so far, 2h 40m in. Similar sessions were 61% done at this point.
   Projected Rs 20,000 – 26,500. Break-even Rs 18,400 — likely passed around
   4:40pm."* The break-even time is read off the p50 curve; omit the sentence
   when break-even is blocked.
4. **`prepList`** — pure: per menu item, typical demand (p50), suggested prep
   (D5's quantile, rounded up), then ingredients via `requirementsFor` (which
   already flattens deals and, after 1F, add-ons are just items), against on-hand:
   *Item · Typical demand · Suggested prep · Ingredient · Needed · Have · Short
   by*. Checks: an item that sold out every time (oversold) suggests more than it
   sold — and the wrong answer, mean sales, is asserted against.
5. **The prep list screen** — a **Prep list** button in the Shelf header (1G)
   opening a sheet with the quantile slider, the table, and **Print** through the
   same path the reorder sheet prints with.
6. **Documentation.** ADRs: *Pace is a band from comparable sessions, never a
   point* (D2, D3); *Prep is a quantile of demand, not mean sales* (D4, D5).

**Cut line:** after task 3. **Hand checks:** a live session with fewer than 5
comparables says so (*wrong:* a projection from one session); the prep list with
the slider at p95 suggests more than at p50 (*wrong:* the same numbers).

---

## Phase 2 — Units and portions

**Goal.** `V1-PERSONAL.md` 2.1 and 2.4, plus what 1G left of 2.3. (2.2,
Drain → Delete, was done in 1G as *Empty*.)

**Read first.** `V1-PERSONAL.md` §2. `lib/inventory.ts` (`UNITS`, `toBase`,
`familyOf`, `UNIT_CHOICES`, `formatQuantity`, `formatQuantityLabel`,
`requirementsFor`), the 1G stock components (`ItemSheet.tsx`, `QuickAddPanel.tsx`,
`StockEditor.tsx`, `StockTakeScreen.tsx`, `AssignScreen.tsx`), `types.ts`
(`StockItem`), `SettingsView.tsx` (`MenuItemRow`), `OrderModeScreen.tsx` (the
item grid), `HomeScreen.tsx`, `persistence.ts` (`stock_items`), `lib.rs`.

**Decisions.**

| # | Decision |
|---|---|
| D1 | **One quantity field everywhere.** Type `1.5kg` → 1,500 g; `250 ml`; `2 L`; a bare number is the item's own unit. A live line under the field confirms the base amount (*= 1,500 g*). |
| D2 | Unit **families** — *weight / volume / count* — are chosen only when creating an item. After that, kg is a way of typing, not a different unit. The five-chip row goes. |
| D3 | **Portions:** `StockItem.portion?: { label: string; size: number }` — base units per portion. A lens for entry and display only: stock is still held and costed in the base unit, the ledger is unaffected. Ships ungated (A8). |
| D4 | With a portion set, Recipes lets quantity be entered in portions (*1 patty*), stored in base units as now. Changing the portion size **does not** rewrite existing recipes — a recipe row stores base units; say so on the field ("Recipes keep their grams"). |
| D5 | The *No recipe* `!` badge goes on the Settings menu row and the Order Mode item tile, and tapping it opens Recipes on that item through the existing `assignTarget` path. Plus a count on the Inventory home tile: *"3 menu items have no recipe."* |

**Tasks.**

1. **`parseQuantity(text, unit)`** — pure in `lib/inventory.ts`, returning
   `{ base: number; unit: string } | { error: string }`. Checks: `1.5kg` on a g
   item → 1500; `1.5 KG` → 1500; `500` on a g item → 500; `2 L` on an ml item →
   2000; `2 kg` on a pcs item → error naming the mismatch (*wrong:* 2000 pcs);
   `abc` → error; `0` → 0; negative → error.
2. **`QuantityField`** — one component using it, replacing the separate number
   input + unit select in the item sheet's Add / Use up / Count, the stock take,
   and Recipes. `formatQuantityLabel` on every display surface.
3. **Family picker** for *new* items only (D2).
4. **Portions** — the type, `stock_items.portion TEXT` (JSON) in `lib.rs` and
   `persistence.ts`, fields in the item sheet's Edit, display *"4.2 kg — about 32
   patties"*, and D4 in Recipes. Demo: none of the current items need it — add a
   *Beef mince* item in grams with a 130 g *patty* portion, unused by recipes, so
   the display has something to show. Checks: `formatWithPortion(4200, 'g',
   {label:'patty', size:130})` → `about 32 patties` (4200/130 = 32.3, floor).
5. **The badge** (D5).
6. **Documentation.** ADR: *A portion is a lens, not a unit* (D3, D4). Strike
   2.3's remainder from the roadmap.

**Cut line:** after task 2. **Schema:** `stock_items.portion`. **Hand checks:**
typing `1.5kg` into a gram item's Add shows *= 1,500 g* (*wrong:* 1.5 g);
Water in Order Mode carries a `!` (it has no recipe in the demo).

---

## Phase 3 — The grill, in patties

**Goal.** `V1-PERSONAL.md` Phase 3, reading 1F's `patties` instead of a new
`grillLoad` field (1F's ADR).

**Read first.** `V1-PERSONAL.md` §Phase 3. `useOrders.ts` (`moveOrder` — the
capacity check ≈614), `useSettings.ts` (`grillCapacityInput`,
`grillCapacityRef`), `Section.tsx`, `TicketActionMenu.tsx`, `BoardScreen.tsx`,
`lib/orders.ts` (`ticketTally`, `sumTallies` from 1F), `SettingsView.tsx` (the
grill capacity control), `persistence.ts` (`orders`), `lib.rs`.

**Decisions.**

| # | Decision |
|---|---|
| D1 | A ticket's **grill load** = its total patties: Σ over `ticketTally(...).bySize` of size × count. A ticket with no burgers has load 0 and always fits. |
| D2 | Capacity is **patties that fit**, a new setting `grillPatties` (default 8). The old `grillCapacity` (tickets) is left readable and unused — gate parsers, never data. Do not reinterpret a stored ticket count as patties. |
| D3 | **Partial loading:** `Order.grillLoaded?: number` (`orders.grill_loaded INTEGER`). Absent on a grill ticket means fully loaded — every ticket before this phase. |
| D4 | When a ticket would overflow, the Grill target in the ticket menu reads **"2 of 3 fit — put 2 on"**, and releasing loads 2 (the ticket's status becomes `grill`, `grillLoaded: 2`). It is not disabled — the current opaque disabling goes. With 0 room it reads *"Grill full"* and is disabled. |
| D5 | A part-loaded ticket shows **`2/3 on`**. Tapping that badge loads as many more as fit. Moving it to Ready clears `grillLoaded`. |
| D6 | The Grill header shows **`6 / 8 patties`** with a fill bar, replacing the ticket count. |

**Tasks.**

1. **`grillLoad(order, menu)` and `fitOnGrill({ load, loaded, used, capacity })`**
   — pure in `lib/orders.ts`, returning how many more can go on. Checks:
   3-patty ticket, 6 of 8 used → 2; 0 room → 0; a Meal Deal (two doubles) → load
   4; Classic + Extra patty → load 2; Fries → load 0 and fits when full; the wrong
   answer — counting tickets — asserted against.
2. **Settings and capacity** (D2), and `moveOrder`'s check rewritten on
   `fitOnGrill`.
3. **Partial loading** (D3–D5): the column in `lib.rs` and `persistence.ts`, the
   ticket menu's grill target, the badge, the header (D6). Undo of a partial load
   restores `grillLoaded` with the status.
4. **Documentation.** ADR: *The grill counts patties; partial loading is a
   count* (D1–D5), citing 1F's `patties` ADR.

**Cut line:** after task 2. **Schema:** `orders.grill_loaded`. **Hand checks:**
with 6 of 8 on, a 3-patty ticket offers "2 of 3 fit" (*wrong:* disabled with no
reason); after loading it reads `2/3 on`, and the header `8 / 8 patties`.

---

## Phase 4 — Menu settings repair

**Goal.** `V1-PERSONAL.md` 4.2–4.7. Small, independent; one sitting. (4.1 is done.)

**Read first.** `V1-PERSONAL.md` §Phase 4. `settings/SettingsView.tsx` in full
(`MenuItemRow`, the deal editor, `CategoryReorderList`), `lib/menu.ts`,
`state/useMenu.ts`, `ui/tokens.ts` (`ELEVATION`, `GLIDE`), `ui/primitives.tsx`.

**Tasks** — one commit each, as `V1-PERSONAL.md` describes them, with these
settled:

1. **4.2 Deals show their components inline** — remove the expand toggle.
2. **4.3** Delete *"Components total Rs X — use it"*; show *"Sold separately: Rs
   650"* as plain text beside the deal price. Pure helper
   `soldSeparately(deal, menu)` with a check, and the wrong answer (writing it
   into the price) asserted against by checking the deal's price is untouched.
3. **4.4** Remove the `× n` after the quantity stepper.
4. **4.5** `+` in a category: the new row animates in, autofocuses, lit border in
   the section colour, `+` becomes `×`; Escape cancels; Enter commits **and opens
   the next empty row**.
5. **4.6** New category / new item: Enter commits and closes; **Shift+Enter**
   commits and keeps it open. (Settles 4.5 and 4.6 against each other: inside a
   category's add row, Enter opens the next row as 4.5 says; the top-level *new
   category* and *new item* forms close on Enter.)
6. **4.7** Category reorder: a local `draft` order during the drag; `onReorder`
   **once, on Done**, as **one undo step**. A floating proxy (`position: fixed`,
   scale 1.04, `ELEVATION.high`, slight rotation, ~92% opacity), a gap animated
   open at the drop target, the origin as a dashed outline, snap with `GLIDE`.
   Honour `useReducedMotion`. Pure `reorder(ids, from, to)` with checks.
7. **Documentation.** No ADR unless something in 4.7 changes undo semantics —
   one-step reorder probably does; write it if so.

**Cut line:** after task 5. **Hand checks:** dragging a category shows a lifted
proxy and an opening gap, and nothing in Order Mode reorders until Done (*wrong:*
the tabs shuffle live while dragging).

---

## Phase 5 — Five menus to four

**Goal.** `V1-PERSONAL.md` Phase 5 exactly: Order Mode and All Orders become one
**Orders** section with `[ Take order ] [ All orders ]` tabs; Home becomes
*Orders · Inventory · Analytics · Settings*; the navbar is rebuilt.

**Read first.** `V1-PERSONAL.md` §Phase 5. `components/Navigation.tsx`,
`components/HomeScreen.tsx`, `lib/navigation.tsx` (`NavSlot`, `NavSlotTarget`,
`NavTabs`, `useBackHandler`), `App.tsx`, `screens/OrderModeScreen.tsx`, the All
Orders screen, `analytics/ExportMenu.tsx`, `ui/tokens.ts` (`SECTION_COLOR`),
`smoke.check.mjs`.

**Decisions** — as `V1-PERSONAL.md` states, and:

| # | Decision |
|---|---|
| D1 | Bar, left to right: `[‹ back] [⌂ HOME] ··· [section tabs / actions] ··· │ [↶][↷] [TITLE]`. Divider immediately left of undo/redo; nothing after the title. |
| D2 | Home is 56 px with a 28 px icon. `data-nav-orders` is removed. |
| D3 | In Order Mode the title sits flush with the sidebar's edge: `NavSlotTarget` gains a right-inset prop that Order Mode sets to the sidebar width. |
| D4 | The bar's gradient goes; flat `var(--app-bg)` with the coloured hairline kept. |
| D5 | The tab pill carries teal (`SECTION_COLOR.order`) or blue (`.orders`) by active screen. |
| D6 | Export and any other labelled nav action: icon only below `lg`, with an `aria-label`. |
| D7 | `smoke.check.mjs` clicks `[data-home-tile="order"]` and `="orders"`. Keep `order` as the Orders tile's id so the first still works; route the second through the new tab, and update the script's selectors. It stays unrun. |

**Tasks.** 1 the section merge and home; 2 the bar (D1–D4); 3 D5–D7;
4 documentation — ADR: *Orders is one section with two screens*.

**Cut line:** after task 1. **Hand checks:** Home shows four tiles; from Take
order, the All orders tab is one tap and the bar keeps undo/redo beside the title
(*wrong:* a second quick-access button still in the bar).

---

## Phase 6 — The Excel export

**Goal.** `V1-PERSONAL.md` Phase 6's **Sales report** workbook, and closing the
lock hole the export has had since 1C-i.

**Read first.** `V1-PERSONAL.md` §Phase 6. `analytics/workbook.ts`,
`analytics/ExportMenu.tsx`, `analytics/RevenueLock.tsx`, `tabs/model.ts`
(`lockFor`, `resolveLock`), `metrics.ts` (`moneyLedger`, `financeRows`,
`breakEven`, `resolveCosts`), the installed `xlsx` package's version
(`package.json`: 0.18.5) and what it supports. `OPEN.md`: *The whole nav slot is
outside the revenue lock* and *The exported workbook's break-even ignores per-unit
targeting* — both are this phase's to close.

**Decisions.**

| # | Decision |
|---|---|
| D1 | A third output, **Sales report**: *Summary* (period at a glance + an index), one sheet **per month** (per **day** when the scope is a single session or event — grain follows scope), *By item* (one row per item per month), *Stock* (receipts and consumption per item per month), *Costs* (entries grouped by basis, amounts resolved to rupees via `resolveEntryAmount` — ADR-026). |
| D2 | **Totals are real formulas** (`{ f: 'SUM(D2:D48)' }`), not baked values. Daily subtotals and month totals likewise. |
| D3 | Frozen header row, autofilter, and currency number format on money columns — **if the installed `xlsx` 0.18.5 supports them**. Where the community build does not (freeze panes may not be), do what it supports and record the gap in the report. Do not add or upgrade a dependency. |
| D4 | **The export obeys the revenue lock.** With revenue locked, Export asks for the PIN (the existing `RevenueLock` prompt) before producing any workbook containing money; cancelling exports nothing. This closes the `OPEN.md` hole. The rest of the nav slot staying outside the lock is recorded as still open. |
| D5 | The workbook's break-even uses `resolveCosts`' per-item lookup like the app does, closing the per-unit targeting entry. Check: the workbook's break-even equals `breakEven`'s for a scope with an item-targeted per-unit cost. |
| D6 | Unknowns are blank, never 0 — as the existing workbooks already do. |

**Tasks.** 1 D5, with its check; 2 the Sales report builder (D1, D2, D6) as pure
functions producing sheet arrays, with checks on a month's rows and that a total
cell carries a formula not a number; 3 formatting (D3); 4 the export menu and the
lock (D4); 5 documentation — ADR: *The export is behind the lock*; close the two
`OPEN.md` entries.

**Cut line:** after task 2. **Hand checks:** with revenue locked, Export asks for
the PIN (*wrong:* a workbook with revenue in it, no prompt); in Excel, deleting an
order row changes the month total (*wrong:* the total stays — a baked value).

---

## Phase 7 — Visual direction

**Goal.** `V1-PERSONAL.md` 7.1–7.4. The owner wanted time before committing, so
the new look ships **behind a Settings switch**: *Look: Current / Darker*,
default **Current**, so it can be tried at the stall and switched back.

**Read first.** `V1-PERSONAL.md` §Phase 7. `ui/tokens.ts`, `ui/primitives.tsx`
(`Button`, `LiftCard`, `NavTab`), `default_shadcn_theme.css` and wherever
`--app-*` variables are defined, `useSettings.ts`, `SettingsView.tsx`.

**Decisions.**

| # | Decision |
|---|---|
| D1 | *Darker* sets `--app-bg` #08080A, `--app-surface` #131316, `--app-bg-darker` #050506, and section accents +~15% saturation with slightly raised luminance — in tokens, at one place, applied by a root class. |
| D2 | **Body text ≥ 7:1** against background in both looks. A pure `contrastRatio(hexA, hexB)` with checks on the actual token values; a failing pair fails the check. |
| D3 | Bloom (7.2, mixed in `oklch`) only on controls that commit something: primary buttons, nav tabs, menu item tiles, ticket actions. Rows, list items and toggles get lift only (7.4). |
| D4 | Lift (7.3): rest 0 / hover −2 px / press +1 px, spring in, fast out. `useReducedMotion`: bloom opacity stays, transforms don't. |
| D5 | Bloom and lift apply in **both** looks (they are behaviour, not palette); only D1's palette is switched. |

**Tasks.** 1 `contrastRatio` and its checks against both palettes; 2 the
palette switch (D1); 3 bloom and lift in the primitives (D3–D5);
4 documentation — ADR: *The darker look is opt-in until the owner commits*.

**Cut line:** after task 2. **Hand checks:** switching *Look* changes the
background to near-black everywhere without a reload (*wrong:* some panels stay
grey); with reduced motion on, buttons glow but don't move.

---

*End of the prompt. When the last phase is merged, `ROADMAP.md`'s* Now *should
read "V1 complete — see `plan/V2-COMMERCIAL.md`".*
