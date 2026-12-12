# Open

Everything found and deliberately not fixed, in one place.

Phase documents record a finding **in context**, at the moment it was found.
This register is where it lives afterwards. A phase document should say
*"Carried forward: see `docs/OPEN.md`"* rather than re-listing what earlier
phases found — by 1C-ii-a the same five items had been restated across five
documents, which is duplication waiting to drift.

**Every phase updates this file.** Add what you found and left alone; remove
what you closed, and say so in your report so the register is not quietly
shorter by accident.

Ordered by what happens if nobody fixes it.

---

> **Verified against the tree at `d969b9b`** by the docs-scaffold session, and
> maintained since. The register was seeded by the planner from phase reports
> rather than from the code; every entry was checked against the file it names,
> six were added from phase documents that had never reached the register, one
> entry's stated consequence was wrong, and two rows of the Closed table were
> attributed to the wrong phase.
>
> **Line numbers are as at the phase that last touched the entry.** They are
> given because "somewhere in `useStock.ts`" costs the next reader ten minutes,
> not because they are guaranteed current — check the name, not the number.

---

## The shipped database carries the sign-in and the money PIN in plain text

**Found:** after Phase 7, when the shop's database was committed to ship with
the program · **Take it:** before the repository or an installer goes to anyone
outside the shop
**Where:** `login_username`, `login_password` and `revenue_pin` in `app_state`,
read and written by `src/app/state/useSettings.ts`; the shipped copy is
`src-tauri/data/hotdads.db`.

**What happens if it is not fixed:** anyone with a copy of the source or the
installer can read the till's username, password and money PIN straight out of
the file, along with every sale and cost in it. It was always so on the till's
own disk; shipping the file widens it to everyone who gets a copy. The
repository is meant to be private for this reason. The fix is to store a hash
of the password and the PIN rather than the values, which touches sign-in, the
PIN pad and the settings that change them.

## The standby phone holds the same plain-text sign-in

**Found:** Phase 8A, from the plan's risks · **Take it:** with the entry above
**Where:** every snapshot carries `app_state` whole, so the phone's copy of
`hotdads.db` (in the app's private storage) holds `login_username`,
`login_password` and `revenue_pin` as the laptop does.

**What happens if it is not fixed:** a personal phone, which leaves the stall
in someone's pocket, carries the till's sign-in and money PIN. Android's app
storage is private to the app, so reading it needs the phone unlocked and a
debug build (which these are) or root. Fixed by the entry above; nothing to do
on the link's side.

---

## The Android build does not run as `pnpm tauri android build` on this laptop

**Found:** Phase 8A, Task 1 · **Take it:** when Developer Mode is turned on
**Where:** `android-toolchain\build-apk.sh` (outside the repository).

**What happens if it is not fixed:** Tauri's Android build symlinks the Rust
library into `gen/android/app/src/main/jniLibs`, and Windows refuses symlinks
without Developer Mode. Turning it on needs administrator rights, which the
agent does not have (`reg add` returned *Access is denied*). `build-apk.sh`
does the same steps with a copy instead of a link: builds the front end,
`cargo build --target aarch64-linux-android`, copies the `.so` into `jniLibs`,
and runs Gradle with Tauri's Rust step skipped. It works, but it is a script
outside the repository that must be kept in step with Tauri's own build. Once
Developer Mode is on, use `pnpm tauri android build --apk --target aarch64
--debug` and the script can go.

---

## The phone's notification text can lag when the WebView is paused

**Found:** Phase 8A, Task 5 · **Take it:** if the owner relies on the
notification rather than opening the app
**Where:** `src/app/phone/androidBridge.ts` sends the text; `StandbyService.kt`
shows it.

**What happens if it is not fixed:** the background link is Rust and keeps
receiving snapshots with the screen off. The notification's *Updated N s ago*
text is set from the front end, which Android pauses with the screen off, so
the text can be older than the data. The data is not stale; the label is.
Opening the app shows the true figure. A fix moves the text into Rust, which
needs a Tauri mobile plugin.

---

## The laptop light only appears once a phone is paired

**Found:** Phase 8A, Task 6 · **Take it:** only if the owner wants it
**Where:** `StandbyLight` in `src/app/components/StandbyIndicators.tsx`.

**What happens if it is not fixed:** nothing. A laptop that has never paired
shows no light at all rather than a permanent red one, so a shop that does not
use a phone sees no change. Noted because the plan describes the light without
saying so.

---

## The nav slot is outside the revenue lock

**Found:** 1C-i (the export), 1C-ii-b (the slot) · **Narrowed:** Phase 6, ADR-042
**Where:** Analytics' `NavSlot` in `src/app/analytics/AnalyticsView.tsx` — the
`NavActions` begin at `:677`; the `lock.hidden` branch begins at `:725`, after
the slot has closed — so **nothing rendered in that slot is locked by the
tab's lock**.

**What is left:** the export, which was the hole, is closed: the menu declares
its own lock (`EXPORT_LOCK`) and asks for the PIN before it opens. What remains
in the slot is the scope picker and the *Earlier stock* toggle, neither of which
shows money today. `ScopePicker` leaves money out of its list on purpose (1C-ii-b
said so in the component); the obvious way to draw a hierarchical scope list is
with each session's takings beside it, and in this slot that would put revenue
in front of a user with no PIN without anybody noticing.

**Why it was not closed at the slot:** locking the slot would hide the period
picker from somebody on Inventory or History · Orders, which the lock leaves
open on purpose (ADR-042, *Rejected*).

**Urgent when:** anything showing a rupee figure is added to the slot. Whoever
adds it declares a lock for it the way `EXPORT_LOCK` does. Still a **V2
concern** — roles will need the slot to inherit per-role visibility, not a
per-control declaration.

---

## `sync_now` uploads whenever the local database has any rows at all

**Found:** Phase 0 · **Take it:** V2, Phase C
**Where:** `src-tauri/src/sync.rs`, `sync_now` — the `local_has_data` loop and
the branch on it.

**What happens if it is not fixed:** the direction is not a comparison of row
counts. It is a boolean: the loop breaks on the **first** table with a non-zero
count, so a device holding a single menu item uploads, and only a genuinely
empty database downloads. A second device that has been offline and has diverged
will therefore always push its state over the cloud's, never reconcile with it,
and it will do so without reading what is on the other side first.

**Why it was deferred:** the sync layer is replaced wholesale in V2 and patching
its heuristic now means writing code that gets deleted. Phase 0 fixed the part
that was losing data outright — the three missing tables — and left the rest.

**Urgent when:** a second device is used in earnest. Today this is one person on
one machine with a backup, and the failure mode is bounded by that.

---

## Undoing a costed receipt leaves the averaged cost where the delivery moved it

**Found:** 1B · **Take it:** unassigned — a cost-model decision
**Where:** `src/app/state/useStock.ts:127`, the weighted average inside
`applyStockChanges`.

**What happens if it is not fixed:** receive mince at a higher price, undo the
receipt, and `StockItem.costPerUnit` stays at the blended figure rather than
returning to what it was. Every subsequent recipe cost is slightly wrong until
the next real delivery re-averages it.

**Why it was deferred:** bounded and self-correcting, and reversing an average
properly means deciding what a historical unit cost *is* — whether the ledger
should carry the pre-receipt cost so it can be restored, which is a change to
the cost model rather than a fix.

**Urgent when:** someone undoes a receipt at a materially different price and
then reads margins before the next delivery. Low frequency, small magnitude.

---

## `stockPurchasesValue` counts an unpriced delivery as Rs 0

**Found:** 1C-iii-b · **Take it:** whichever phase next touches food cost or
break-even's stock handling
**Where:** `stockPurchasesValue` at `src/app/analytics/metrics.ts:777`, via
`receiptValue(m, stockItems) ?? 0`.

**What happens if it is not fixed:** a delivery entered with no price at all —
no `totalCost`, no `unitCost`, and an item with no `costPerUnit` on file — adds
nothing to what the shop is told it spent on stock. That is invariant 2's exact
failure, in the flattering direction: *not known* read as *free*. It reaches
break-even through `earlierStockCost` when **Count stock bought before this
market** is on, so fixed costs come out too low and the day looks like it paid
for itself sooner than it did.

**Why it was deferred:** the `?? 0` is unchanged behaviour, not new — 1C-iii-b
only extracted `receiptValue` and made the unknown *expressible*, which is what
let the ledger report it honestly. Changing the aggregate changes a historical
figure for anybody with an unpriced delivery, and the honest replacement is not
a different number but a coverage figure beside it, the way `Totals.costCoverage`
sits beside `cogs`. That is a change to what break-even returns, not a one-line
fix.

**Urgent when:** a shop starts entering deliveries without prices. The money
ledger now shows exactly how many, which is the first time anyone can tell.

---

## `useSettings.hydrate` gives up on the first failure

**Found:** Phase 0 · **Take it:** unassigned
**Where:** `src/app/state/useSettings.ts:77` — a flat sequence of awaited
`getAppSetting` calls with no `try`/`catch` around any of them.

**What happens if it is not fixed:** one unreadable settings key stops every
later key from loading. The program starts with defaults for things the user set,
silently. The keys are read in source order, so *which* settings survive depends
on where in that list the failure lands.

**Why it was deferred:** Phase 0 was a pure refactor and changing failure
behaviour is not refactoring.

**Urgent when:** a settings key is ever written malformed — which is most likely
during a migration, i.e. exactly when the user is least able to diagnose it.

---

## `useMenu.addAssignment` and `removeAssignment` record no undo entry

**Found:** 1A-ii · **Take it:** whichever phase first calls them
**Where:** `src/app/state/useMenu.ts:205` and `:220`. Both are exported on
`actions`; neither has a caller anywhere in `src/`.

**What happens if it is not fixed:** nothing today — nothing calls them. Both
mutate a single assignment and save immediately, and neither touches
`history.record`. A screen that wired its per-row controls through them would
make every recipe change silently un-undoable, against ADR-004 and against
Phase 0's rule that the site of a change records its own reversal.

**Why it was deferred:** 1A-ii was briefed to wire them into the new Assign Stock
navigation and found that doing so would be a regression — `AssignDetail` is a
draft-then-save editor that commits through `saveAssignments`, which records one
undo entry for the whole recipe change. The bulk save was kept and these were
left alone.

**Urgent when:** anything calls them. Whoever does must give them an undo entry
**first**, not afterwards.

---

## `deleteEvent` returns a refusal that only the manager reads

**Found:** 1C-ii-a · **Take it:** whichever phase adds a second caller
**Where:** `src/app/state/useSessions.ts:349`. The one caller is
`src/app/components/SessionBar.tsx:592`, which surfaces the reason.

**What happens if it is not fixed:** nothing today — the manager is the only
caller and it surfaces the refusal. A second caller that discards the result is
a deletion that silently does nothing, and the user presses the button again.

**Why it was deferred:** correct as written; the risk is in the next call site,
not this one.

**Urgent when:** anything else calls it. Whoever adds that caller owns this.

---

## `adjustStock` reports nothing when the item id is not on the shelf

**Found:** 1B · **Take it:** unassigned
**Where:** `src/app/state/useStock.ts:305` — `applyStockChanges` runs
unconditionally, two lines above the `if (item && delta !== 0)` guard that wraps
`history.record`.

**What happens if it is not fixed:** a call with an id that is not in
`stockItems` writes no movement, records no undo entry, and returns without
error. The caller cannot tell a change that was applied from one that was
dropped.

**Why it was deferred:** not reachable from the UI, which always passes an id it
has just rendered. Pre-existing and unrelated to the phase that found it.

**Urgent when:** anything calls `adjustStock` with an id it did not just render —
an import, a sync reconciliation, or a scripted correction.

---

## `plannedEnd` is the start of the last day, not the end of it

**Found:** 1C-ii-a · **Take it:** whichever phase first computes on it
**Where:** `src/app/types.ts:197` (`TradingEvent`); parsed by `fromDateInput` at
`src/app/components/SessionBar.tsx:382`, which builds the date from a
`T00:00:00` string — local midnight.

**What happens if it is not fixed:** the value **is** read today — `rangeLabel`
at `SessionBar.tsx:703` renders it as a plan on the event row — but nothing
sorts, filters or ranges on it, so nothing is wrong yet. The first thing that
does will treat a three-day market as ending at midnight on day three, i.e.
excluding day three.

**Why it was deferred:** the field is a plan, not a measurement, and 1C-ii-a was
explicit that the sessions remain the record. No computing consumer exists.

**Urgent when:** any computing consumer exists.

---

## Convention 3's undo recording is repeated at five sites in `useStock`

**Found:** 1B · **Take it:** unassigned — a judgement call, not a defect
**Where:** `src/app/state/useStock.ts` — `adjustStock` (:293), `saveStockItem`
(:330), `undoMovement` (:425), `stockTake` (:484), `drainStock` (:525). Each
holds its own mutable `standing` list and is responsible for reversing it.

**What happens if it is not fixed:** nothing today; all five are correct. But the
correctness of undo now depends on every *future* ledger-writing site
remembering the same pattern, and nothing enforces it.

**Why it was deferred:** convention 3 says a central recorder would be worse, and
that is still true. This is the kind of repetition that eventually earns a
helper — but a helper designed against six call sites in one file usually turns
out wrong, so it was named rather than built.

**Urgent when:** a sixth site is added, or one of the five is copied.

---

## Sticky state is in-memory, so the tab migration cannot fire in production

**Found:** 1C-i · **Take it:** whoever gives sticky state a disk
**Where:** `src/app/lib/screenState.ts:20` — the store is a module-level `Map`.
The migration it would feed is `migrateTabId` at
`src/app/analytics/tabs/model.ts:187`, consumed in
`src/app/analytics/AnalyticsView.tsx:161`.

**What happens if it is not fixed:** nothing — the old tab ids cannot survive a
restart, so there is nothing to migrate. The migration is correct and checked,
and is dead code.

**Why it was deferred:** it is not a defect. It is recorded because it becomes
load-bearing the moment sticky state persists, and at that point a *silently*
dead migration would be a real bug.

**Urgent when:** sticky state is persisted. Whoever does that must check this.

---




## A `per-unit` cost can only be pointed at one item at a time

**Found:** 1C-ii-b · **Take it:** whichever phase next touches the cost form
**Where:** `src/app/analytics/CostsPanel.tsx` — the `Charged on` select. The
type and the resolver both take a list: `CostAppliesTo` is
`{ kind: 'items'; ids: string[] }` and `resolveCosts` walks every id.

**What happens if it is not fixed:** a cost that genuinely rides on three items
has to be logged as three costs, or as a category that also catches things it
does not ride on. Neither is wrong in the figures — three entries of Rs 12 each
targeted at one item resolve exactly as one entry targeting three — but the
ledger reads as three purchases of the same thing.

**Why it was deferred:** the storage and the arithmetic are the part that is
hard to change later, and both handle the list already; a multi-select is a
control, and the control is cheap to add once somebody knows whether the shop
wants one. Building the picker first and finding the shape wrong is the more
expensive order.

**Urgent when:** the shop asks for it. There is no correctness pressure here.

---

## `metrics.check.ts` is never typechecked

**Found:** 1C-iii-b (handoff, unfiled until 1C-iv) · **Take it:** unassigned —
a tooling change
**Where:** `tsconfig.json` — `"include": ["src", "demo/data.ts"]`. The check file
is run by `tsx`, which strips types without checking them.

**What happens if it is not fixed:** a check can pass an argument a function no
longer takes, or build a fixture of the wrong shape, and still run. 1C-iv met
exactly this: removing `now` from `financeRows` left five call sites in the
check file passing it, and nothing complained. They were removed by hand. A
fixture cast with `as` hides worse.

**Why it was deferred:** adding the file to `include` will surface every
pre-existing loose fixture at once, which is a session of its own, not a line in
a phase about tables.

**Urgent when:** a signature used by the checks changes. Grep the check file by
hand until then.

---

## The demo finance fingerprint only holds in the zone it was taken in

**Found:** 1C-iv · **Take it:** nothing to take unless it fails elsewhere
**Where:** `metrics.check.ts`, *finance, after 1C-iv* — `identical to before D7`.

**What this is:** the check that `financeRows` lost `now` without changing a row
compares a hash of the demo dataset's rows. The demo is anchored to local
midnight, so in another time zone the orders land at other hours, the rows
differ, and that one check fails while the row count beside it passes. It was
taken in UTC+5.

**Urgent when:** the checks are run anywhere else. Re-take the fingerprint there
from the commit before 1C-iv's Task 6 rather than deleting the check.

---

## History · Stock has no *Show everything*

**Found:** 1C-iv · **Take it:** whoever is asked for it
**Where:** `src/app/analytics/StockHistory.tsx`; rows bounded in
`AnalyticsView`'s `stockHistoryRows`.

**What this is:** History · Money can widen past the period; Stock cannot. It is
bounded by the period on purpose, so a figure tapped on Inventory and the lines it
opens cover the same range and add up. A year of one item's movements means
setting the period to the year.

**Urgent when:** somebody asks. Not a correctness issue.

---


---


## *2 Classic + 1 Extra cheese* does not say which Classic

**Found:** 1F (the known limit of ADR-031's D5) · **Take it:** only if a stall
asks
**Where:** `CartItem.addOnTo` names the parent *item*, not one of its units.

**What happens if it is not fixed:** the ticket says *x2 Classic, +1 Extra
cheese*, and the grill decides which burger gets it. At a stall that is the
normal way to say it. The fix, if it is ever needed, is to split the line — one
Classic with cheese, one without — not to give add-ons a unit index.

---

## The cart's remove button is hover-only, like Void was

**Found:** 1F · **Take it:** Phase 4 or 7, with the cart's layout
**Where:** `src/app/screens/OrderModeScreen.tsx` — the trash button on a cart
line is `opacity-0 group-hover:opacity-100`.

**What happens if it is not fixed:** the same defect 1F fixed for Void: on the
touchscreen the button is invisible until tapped blind. It still works when hit,
and add-on lines have visible − and + of their own. Not fixed here because the
brief scoped this phase to the board's void and the add-on lines.

---

## An oversell is attached to every line of its item, add-ons included

**Found:** 1F · **Take it:** unassigned — low impact
**Where:** `linkOversellsToOrder` in `src/app/state/useOrders.ts` — maps the
pending oversells by `menuItemId` and stamps the count on every line with that
id.

**What happens if it is not fixed:** an order with *Extra cheese* on two burgers
that ran out of cheese gets the oversold count on both cheese lines, so
`itemPerformance.oversold` and *Ran out* count it twice. Only reachable with the
same add-on on two burgers in one order, while the shelf is short.

---

## Add-ons appear as their own rows wherever items are listed

**Found:** 1F · **Take it:** nothing to take — recorded so it is not mistaken for
a bug
**Where:** Business table, *Bought together* (`attachmentPairs`), the orders
explorer, the export.

**What this is:** correct by design (ADR-031) — *Extra cheese* sold 140 times is
a fact worth seeing, and a pair *Classic + Extra cheese* with high lift is the
expected result, not a finding. Phase 6 decides whether the export marks them.

---

## Two reorder buttons, counting different things

**Found:** 1G-ii · **Take it:** Phase 5, with the navbar rebuild
**Where:** `InventoryView.tsx` — the nav bar's pulsing *N low · reorder* counts
`isLowStock`; the Shelf header's *Reorder (N)* (D8) counts `reorderList`, which
also includes items about to run out by their consumption rate.

**What happens if it is not fixed:** the bar can say *2 low* while the header
says *Reorder (3)*, both opening the same list. Left because the nav-bar button
is the alert that shows on every Inventory tab, and the bar is rebuilt in
Phase 5.

---

## An item that genuinely needs no stock is flagged *No recipe* for ever

**Found:** Phase 2 · **Take it:** when the owner meets one
**Where:** `itemsWithoutRecipe` in `src/app/lib/inventory.ts`; the badge is
`src/app/components/NoRecipeBadge.tsx`, shown in Settings and on Order Mode tiles.

**What happens if it is not fixed:** a menu item that uses nothing from the
shelf on purpose — a service charge, a donation, a tap-water cup — wears the
*No recipe* tab on the till and is counted on the home tile for ever, and a badge that is
always there stops being read. There is no way to say *this needs no recipe*.
Left because the demo's only such item, Water, is meant to be flagged, and the
fix (a per-item *no recipe needed* flag, which is schema) is more than the
stall has asked for.

---

## A recipe row typed in portions reads back in grams

**Found:** Phase 2 · **Take it:** if the owner asks
**Where:** `AssignDetail` in `src/app/inventory/AssignScreen.tsx`.

**What happens if it is not fixed:** a row typed as *1 patty* is saved as
130 g (ADR-038) and shows as `130` when the recipe is reopened; the *or patties*
under the unit says it can be typed that way, but the row does not say how many
patties 130 g is. Showing it would be display only — `formatWithPortion` beside
the field — and was left to keep the row narrow.

---

## The prep sheet does not show portions

**Found:** Phase 2 (named in 1E's handoff) · **Take it:** Phase 6, if the
export carries the prep list, or when asked
**Where:** `PrepSheet.tsx` shows ingredient amounts through
`formatQuantityLabel`.

**What happens if it is not fixed:** a prep list for mince says *6.0 kg* where
*about 46 patties* would be what the kitchen counts. Nothing is wrong; it is the
lens not yet applied there. No demo recipe uses mince, so nothing shows it.

---

## An edit can put a grill ticket over the grill's capacity

**Found:** Phase 3 · **Take it:** if it happens at the stall
**Where:** `commitEdit` in `src/app/state/useOrders.ts` carries `grillLoaded`
through; `loadedOnGrill` in `src/app/lib/orders.ts`.

**What happens if it is not fixed:** a ticket fully on the grill
(`grillLoaded` absent — *all of it*) that is edited to add a burger counts the
new patties as on the grill too, so the header can read *10 / 8 patties*. Nothing
is lost: the grill simply refuses more until it drops back. The fix — on edit,
pin `grillLoaded` to the old load when the new one is larger — was left because
the edit path settles money and is deliberately not touched for a display rule.

---

## The collapsed grill strip does not show a part-load

**Found:** Phase 3 · **Take it:** Phase 7, with the look
**Where:** the `collapsed` branch of `Section` in `src/app/components/Section.tsx`.

**What happens if it is not fixed:** scrolled down with the grill collapsed to
its strip, a ticket with only 2 of 3 patties on looks like any other. The full
section shows *2/3 on*; the strip is a reminder, not a workspace.

---

## A session's pauses are stored as a total, not as times

**Found:** 1E · **Take it:** unassigned — only if the pace band proves wrong in use
**Where:** `TradingSession.pausedMs` / `pausedAt` in `src/app/types.ts`;
`pauseSession` and `resumeSession` in `src/app/lib/sessions.ts` bank the length
and forget the moment. `tradingOffsets` in `src/app/analytics/forecast.ts`
works around it.

**What happens if it is not fixed:** a past session's pace curve has to *guess*
where its pauses were. It folds the paused total into the longest gaps between
orders, which is right for the overnight gap of a two-day market and for a lunch
break with no sales in it. It is wrong when a session paused during a stretch
that was not its longest gap — a short pause in a busy afternoon of a session
that also had a long quiet spell — and the curve is then shifted by the pause's
length around that point. Fixing it is a pause log (`{ at, ms }[]` on the
session, a JSON column) and `tradingOffsets` reading it when present; old
sessions keep the guess.

---

## Prep demand counts an oversold unit twice, and a walk-away not at all

**Found:** 1E · **Take it:** the owner decides
**Where:** `sessionDemand` in `src/app/analytics/forecast.ts`;
`linkOversellsToOrder` in `src/app/state/useOrders.ts`; the sold-out prompt's
*Cancel* in `src/app/components/StockNotices.tsx`.

**What this is:** the brief's `demand = unitsSold + oversoldQuantity` (1E, D4)
was written as though an oversold unit were a customer turned away. Here it is a
unit **sold** after the shelf said it was out — it is in `quantity` as well — so
the formula counts it twice. That is built as written and argued in ADR-036: the
extra count stands in for the customer who would have walked had the shelf
really been empty. The customers who did walk, by pressing *Cancel* on the
sold-out prompt, are not recorded anywhere.

**What happens if it is not fixed:** items that keep running out are prepped for
one more per oversell than they sold, which is the direction the brief wanted.
The alternative is `quantity` alone, plus a logged cancellation as the turned-away
demand. Either is one line in `sessionDemand`.

---

## The pace band's widest tier mixes evenings with market days

**Found:** 1E · **Take it:** nothing to take unless it misleads in use
**Where:** `comparableSessions` in `src/app/analytics/forecast.ts`.

**What this is:** when neither the event nor the weekday has five sessions, the
band is drawn from the newest eight of everything. On the demo, a four-hour
Tuesday evening is then compared with nine-hour market days, and the band is
wide (about Rs 23,000 – 31,500 at 7 pm). That is the band being honest about
having little to go on, not a defect; it narrows as same-weekday history
accumulates.

---

## Actual food cost fell for periods containing positive corrections

**Found:** 1A · **Take it:** nothing to take — recorded so it is not mistaken
for a regression
**Where:** `foodCost` at `src/app/analytics/metrics.ts:1754`.

**What this is:** ADR-014 made a purchase a receipt, so positive corrections
stopped counting as purchases. That was the fix. The consequence is that the
figure steps down at that commit for any historical period containing one.

**Why it matters:** if you have been tracking food cost across weeks, expect a
step change rather than a trend, and do not go looking for the cause. The old
number was the wrong one.

---

## Switching between Take order and All orders fades the whole page

**Found:** 5 · **Take it:** Phase 7, if the owner minds
**Where:** `src/app/App.tsx`, the `AnimatePresence` keyed on `currentView`;
`OrdersTabs` in `src/app/components/Navigation.tsx`.

The two Orders tabs are separate views (ADR-041), so switching between them is a
section change as far as `App.tsx` is concerned: the whole page, bar included,
cross-dissolves, where a tab in Analytics or Inventory swaps only the content
under a bar that stays put. It is quick (`DURATION.base`) and is exactly what
the old quick-swap button did, so nothing regressed; it is just not the same
feel as the other sections' tabs.

**What happens if it is not fixed:** nothing breaks. The bar flickers through a
fade on every tab press in Orders and nowhere else.

**The fix if wanted:** key the page on the section (`orderMode` and `allOrders`
both → `orders`) so the page stays and only its content swaps — then check that
the two screens' different bars do not jump, which is why it was not done here.

---

## Muted text is 4.1:1 against the page

**Found:** Phase 7 · **Take it:** if the owner commits to Darker, with it
**Where:** `--app-text-muted` (#71717b) in `src/styles/index.css`, used for
captions, hints and secondary labels across the app.

**What happens if it is not fixed:** on the page it is 4.12:1 (4.15:1 under
Darker). Body text clears 7:1 (Phase 7, D2), but muted text is below even
WCAG's 4.5:1 for small text, and it carries real information: the hint under
a setting, a ticket's tally, the empty-state copy. In daylight with grease on
the screen it is the first thing to disappear. `metrics.check.ts` pins the
4.12 as the pair that *would* fail, to show the 7:1 rule bites.

**Why it was not fixed:** D2 is about body text, and moving the muted grey
changes every caption in both looks, which is a palette decision for the
owner, not a side effect of a switch they have not committed to.

**Urgent when:** someone reads a hint at the stall and cannot.

---

## Darker does not boost the section accents

**Found:** Phase 7 · **Take it:** only if the owner commits to Darker and
still wants the accents brighter
**Where:** `SECTION_COLOR` in `src/app/ui/tokens.ts`; read directly at 15
sites, and through module-level `ACCENT` constants (`analytics/AnalyticsUI.tsx`,
`inventory/InventoryUI.tsx`, `RevenueLock.tsx`, `SessionBar.tsx`,
`OrderModeScreen.tsx`) at about a hundred more.

**What happens if it is not fixed:** Darker darkens the surfaces but keeps the
accents as they are. `V1-PERSONAL.md` 7.1 expected teal and purple to go
muddy against near-black and asked for +15% saturation.

**Why it was not done:** the plan's premise was that the section palette is
"six values" in one place. It is for anything reading the section theme
(`useSection`, `var(--sec)`), but not for the references above. A boost at the
one place would show two shades of each section colour on one screen
(ADR-043, *Rejected*).

**The fix if wanted:** move the module-level `ACCENT` constants onto
`useSection().color` (each is its section's own colour, and every component
using one renders inside that section's `SectionTheme`), then make
`SectionTheme` look-aware.

---

## The exported workbooks have no frozen header

**Found:** Phase 6 · **Take it:** only with a different spreadsheet library
**Where:** `src/app/analytics/workbook.ts`, `addSheet` and
`buildSalesReportWorkbook`.

**What happens if it is not fixed:** on a long sheet the header scrolls away
and the owner reads column letters. The filter buttons are on that header, so
they scroll away with it.

**Why:** the community build of `xlsx` (0.18.5) writes no pane into the sheet
view, so a frozen row cannot be asked for. `addSheet` set a `!freeze` key from
the baseline until Phase 6 and it did nothing — removed, with a comment where it
stood. The brief forbids adding or upgrading a dependency for it.

**Urgent when:** never, alone. View → Freeze Top Row in Excel takes two clicks
and is remembered with the file.

---

## Closed

Kept so that a later reading knows the register got shorter on purpose.

| | Found | Closed by |
|---|---|---|
| `CostEntry.eventId` was never persisted — event costs vanished on reload | Phase 0 | 1A-i, commit `86540af` — the `event_id` column, written at `db/persistence.ts:525` |
| `MenuItem.unitCostOverride` was never persisted | Phase 0 | 1A-ii, ADR-015, commit `879d475` — by removing the field **from the menu**. Nothing writes it and no column exists; `types.ts:43` and `lib/inventory.ts:173` still read it as a deprecated parser concern |
| `stock_movements`, `inventory_snapshots`, `oversell_events` missing from `SYNC_TABLES` | Phase 0 planning | Phase 0 — all three present as `append` at `sync.rs:83`–`:87`, with Rust tests on ordering and strategy |
| `foodCost` and `stockPurchasesValue` disagreed about the same delivery | 1A | 1A-ii, ADR-014, commit `b998577` |
| A delivery undone through `reverseStockChanges` stayed counted | 1A-ii | 1B, ADR-016 — `'reversal'` is its own reason at `types.ts:396` |
| `per-event` unavailable for a lone session with no route forward | 1A-ii | 1C-i (ADR-018) and 1C-ii-a (ADR-020) |
| The cost basis picker kept a stale session target across a switch to `per-event` | **1A-ii** | **1A-ii**, commit `4fd29c2` — the clear is in the basis button's `onClick` at `CostsPanel.tsx:239`. A later review re-reported this as a fresh finding; it had been fixed for four phases. See `BUG-FIXES.md` §2 |
| `editEvent` overwrote unsent details with empty — silent loss of notes | 1C-ii-a | the **review pass after** 1C-ii-a's phase document, commit `8dede70`. Not "the same session": `8dede70` lands after `2151f8b`, and 1C-ii-a's phase document does not mention it |
| `metrics.check.ts` fixtures built date labels from UTC against local-day logic | review | review, commit `8b3dbfd` — present since the baseline, genuinely found by the review |
| `HINT.costFixed` / `HINT.costVariable` described the pre-ADR-012 model | 1C-i | 1C-ii-b — deleted, with a note in their place saying where per-basis wording now lives |
| The break-even KPI definition said "per-sale costs", a category ADR-012 removed | 1A-ii | 1C-ii-b — it now names the three scaling bases. A fourth instance of the phrase, in a doc comment on `ItemBreakEven`, went with it |
| A per-event cost on an event of one read as though the figure were hiding money from itself | 1C-ii-a | 1C-ii-b, **ADR-023** — in the panel's words, not in `breakEven`. Three checks pin the arithmetic so a later session cannot fix the pedantry in the engine |
| The basis-switch guard was one line in an `onClick` that nothing checked | review (mis-reported as open) | 1C-ii-b — extracted as `targetAfterBasisChange` in `lib/sessions.ts`, twelve checks, **before** the component was rewritten. The defect itself closed in 1A-ii by `4fd29c2`; see the correction note at the end of `BUG-FIXES.md` |
| `financeRows` took `now`, did not use it, and rebuilt every five seconds | 1C-iii-b | 1C-iv, Task 6 — the parameter is gone (following `moneyLedger`); the demo's rows are checked identical before and after. Revenue per hour takes its hours beside the rows in `AnalyticsView` |
| Finance computed its per-session figures twice | 1C-iii-a | 1C-iv, Task 6 — *Sessions in scope* deleted; its one distinctive figure is the table's *Revenue / hour* column |
| An event row's *Passed B/E at* named a ticket without its session | 1C-iii-b (handoff, never filed) | 1C-iv, Task 6 — `crossingLabel` prefixes the session's day on an event row; the crossing carries `sessionId` |
| History · Stock was an empty state | 1C-i | 1C-iv, Task 5 |
| Use up and the item sheet's correction could take an item below zero | 1G-ii | Phase 2 — `takeOffRefusal` in `ItemSheet.tsx` refuses more than is on the shelf and points at Count; five checks |
| `setPacket` had no caller | 1G-ii | Phase 2 — deleted from `useStock.ts`; packets are saved with the item through `saveStockItem` |
| A user with no revenue PIN could press Export and receive every figure the lock hides | 1C-i | Phase 6, ADR-042 — `EXPORT_LOCK` is `'all'`; locked, Export raises the PIN pad and cancelling exports nothing (`afterExportPin`, six checks). The rest of the nav slot stays open — see *The nav slot is outside the revenue lock* |
| The exported workbook's break-even ignored per-unit targeting | 1C-ii-b | Phase 6, Task 1 — `buildSummaryWorkbook` passes `salesMix` to `breakEven`; checked equal to the screen's figure (1,161.29 against the unmixed 1,384.62) |
