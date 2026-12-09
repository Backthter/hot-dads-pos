# Phase 6 — The Excel export

**Status:** complete · 2026-12
**Base commit:** `ae3868e` — "Phase 5: Five menus to four"
**Branch:** `phase-6`, off `master`
**ADRs:** 042
**Checks:** 758 → 798 in `metrics.check.ts`

---

## Goal

The owner lives in Excel, and neither workbook the program wrote was one a
spreadsheet person keeps. *Every record* is raw rows for PivotTables, and the
*Worked-out summary* is figures already calculated. Neither has a sheet per
month with the orders down it and totals that move when a row is deleted.

The export also had a hole in it since 1C-i. The Export menu sat in Analytics'
nav slot, outside the revenue lock, so anyone without the PIN could press
Export and get every figure the lock hides. And the summary's break-even
disagreed with the screen for a shop that targets a per-unit cost (ADR-022).

## What changed

### Task 1 — the summary's break-even takes the sales mix (D5)

`buildSummaryWorkbook` passes `salesMix(items, menuItems, menuCategories)` to
`breakEven`, as `AnalyticsView` does. A targeted per-unit cost is then charged
on the items it targets. `WorkbookInput` and `ExportMenuProps` gain
`menuCategories`. Before this, `resolveCosts` had no mix and fell back to
charging the cost in full: the export was cautious but disagreed with the
screen.

### Task 2 — the Sales report (D1, D2, D6)

`salesReport.ts` is new and pure: it builds sheets as arrays of cells and does
not import `xlsx`. `buildSalesReportWorkbook` in `workbook.ts` writes them.

- **Sheets.** *Summary*, then one sheet per period, then *By item*, *Stock* and
  *Costs*. The period is a **month** for a date scope and a **day** for a
  session or an event (`reportGrain`). A month sheet is named `2026-08` and a
  day sheet `2026-08-17`.
- **A period sheet** has one row per live order:
  - columns: *Date, Time, Order, Session, Payment, Items, Gross, Discount, Net
    revenue, Tax, Collected, Cost, Gross profit*;
  - a *Day total* row under each day;
  - on a month sheet, a *Month total* at the bottom.
- **Totals are formulas** with their value cached (`FormulaCell`).
  - A day total is `SUM(I2:I3)`.
  - A month total adds the day-total cells by reference (`SUM(I4,I6)`), not
    the whole column, which would count every order twice.
  - The Summary's figures point at each period sheet's grand total
    (`SUM('2026-08'!I7,'2026-09'!I4)`), and *Orders* is a `COUNTA` over the
    order-number columns.
- **Blank, never 0.**
  - An order with no costed line has empty *Cost* and *Gross profit* cells.
  - A total over nothing but blanks is itself blank, and the Summary leaves
    that period out of its sum.
  - In *Stock*, *Received cost* is blank when a delivery in the period had no
    price, and *Unpriced deliveries* says how many.
- **Costs** are grouped by basis and resolved to rupees through
  `resolveEntryAmount` (ADR-026) against the period's totals and sales mix. A
  total under each basis and an *All costs* row are formulas.
- **Voided orders** are on no sheet. The Summary counts them.

### Task 3 — formatting (D3)

This is what `xlsx` 0.18.5's community build can write:

- **Rupee format.** Money cells carry `"Rs "#,##0` (`RUPEE_FORMAT`). This
  changes the display only: the cell keeps its exact value, so a sum adds the
  real figures. `SheetSpec.money` names the money columns. The Summary's value
  column also holds counts (*Orders*, *Items*), so only its rupee rows take the
  format (`moneyRows`).
- **Filter buttons** on the header of every data sheet (period sheets, *By
  item*, *Stock*, *Costs*). The Summary has none.
- **No frozen header.** The library writes no pane into the sheet view.
  `addSheet` (used by the two older workbooks) set a `!freeze` key from the
  baseline onwards, and it never did anything. It is removed, with a comment
  where it stood, and the gap is filed in `OPEN.md`. No dependency was added
  or upgraded.

### Task 4 — the menu, and the lock (D4)

- **The Sales report** is the menu's first option. Its description names the
  period on screen and the grain. The two record workbooks follow under the
  existing note, and *Save both* still saves only those two.
- **The lock.**
  - `EXPORT_LOCK = 'all'` in `tabs/model.ts`, resolved through `resolveLock`
    like a tab's declaration.
  - When locked, the Export button shows a padlock. Pressing it raises the
    existing PIN pad instead of opening the menu (`ExportTrigger` in
    `ExportMenu.tsx`).
  - When the PIN is given, the menu opens. When the pad closes without it,
    nothing happens and nothing is exported.
  - The rule is `afterExportPin(padSeen, padOpen, revenueLocked)`, so it can be
    checked. `padSeen` is needed because the render straight after the press
    can still show the pad closed and revenue locked, which looks exactly like
    a cancel.
  - The menu is not opened first, with the PIN asked for from inside it: the
    menu (z-200) sits above the pad (z-130) and would hide it.
  - `run` refuses while locked, as a backstop.
  - `AnalyticsScreen` passes `pinPadOpen` (`settings.state.showRevenuePin`)
    through `AnalyticsView`.

## Files touched

| Path | What changed |
|---|---|
| `src/app/analytics/salesReport.ts` | **new** — the Sales report's sheets, pure |
| `src/app/analytics/workbook.ts` | `menuCategories`, the mix in the summary's break-even; `buildSalesReportWorkbook`, `fitRows`; `exportFileName('sales')`; the dead `!freeze` removed |
| `src/app/analytics/ExportMenu.tsx` | the Sales report option; `ExportTrigger` and the lock; `run` refuses while locked |
| `src/app/analytics/tabs/model.ts` | `EXPORT_LOCK`, `afterExportPin` |
| `src/app/analytics/AnalyticsView.tsx` | `pinPadOpen`; `reportScope` from the stabilised scope; passes both to Export |
| `src/app/screens/AnalyticsScreen.tsx` | `pinPadOpen` |
| `src/app/analytics/ScopePicker.tsx` | comment only — the export has left the hole it described |
| `metrics.check.ts` | 40 checks |
| `docs/02-DECISIONS.md`, `docs/OPEN.md`, `docs/01-DOMAIN.md`, `docs/ROADMAP.md` | ADR-042; two entries closed, one narrowed, one filed; *The exports*; Phase 6 done |

## Invariants introduced

None in `03-INVARIANTS.md`. The Sales report holds invariant 2 (missing is
blank, never 0) in a new place, and the checks pin it.

## How to verify

**Checked** (40 new):

- **D5** (4): the workbook's break-even, with a per-unit cost targeted at one
  item, is 1,161.29 — worked by hand and equal to `breakEven` with the mix.
  The **wrong answer** is 1,384.62, the unmixed figure: it is not what comes
  back, and it is what you get without the mix.
- **The Sales report** (19), on five orders over two months (one voided, two
  uncosted):
  - the sheet names for a date scope and for a session scope;
  - August's seven rows, with no row for the void;
  - the 3 Aug total `SUM(I2:I3)` = 1,100;
  - the month total `SUM(I4,I6)` = 1,550. **Wrong answers:** a plain number in
    the cell, and 3,100 (the column summed whole);
  - the cost total counts only the costed order (400);
  - 2 Sep's cost total is blank, not 0, and so is September's;
  - the Summary's net revenue `SUM('2026-08'!I7,'2026-09'!I4)` = 1,750, and
    its cost is August's alone;
  - *By item*: Burger is 3 units, and Coke's cost is blank;
  - *Costs*: Rs 4 × 4 tickets = 16, with the basis total as a formula;
  - written to a file and read back, `I7` still carries its formula and `L3`
    is absent.
- **Formatting** (11), read back from the written file:
  - net revenue and the month total read `Rs 1,550`;
  - units are not rupees. **Wrong answer:** 2 burgers shown as *Rs 2*;
  - the header is not formatted;
  - August's filter covers `A1:M7`;
  - the Summary's Orders and Items are counts, and its net revenue is rupees;
  - the Summary has no filter;
  - the *Costs* amount column is rupees.
- **The lock** (6): locked hides the menu, unlocked opens it, and the four
  states of `afterExportPin`. **Wrong answer:** a pad closed while still
  locked opening the menu.

**By hand** (the owner):

1. **Locked, press Export.** *Right:* the Export button shows a padlock, and
   pressing it raises the PIN pad. The menu does not open. *Wrong:* the menu
   opens, or a workbook is written with no PIN asked.
2. **Close the pad** (✕ or Escape). *Right:* nothing opens, nothing is
   written, and the screen stays locked. *Wrong:* the menu opens anyway.
3. **Give the PIN.** *Right:* the menu opens by itself, and the screen behind
   it is unlocked too.
4. **Sales report, a date scope covering two months** (e.g. *Last 90 days*).
   *Right:* `pos-sales-….xlsx` with *Summary*, one sheet per month, *By item*,
   *Stock*, *Costs*. On a month sheet, delete one order row. *Right:* that
   day's total and the month total both drop by that order, and so does the
   Summary. *Wrong:* a total stays where it was, because it was written as a
   plain number.
5. **Sales report, one session scoped.** *Right:* one sheet per day, named
   like `2026-08-17`.
6. **Formatting.** *Right:* money reads `Rs 1,234`, and *Items* and *Units*
   are plain numbers. Every data sheet has filter buttons on its header row.
   The header does **not** stay put when you scroll down (that is the known
   gap: View → Freeze Top Row).
7. **Blanks.** Find an order whose items have no cost on file. *Right:* its
   Cost and Gross profit cells are empty, not 0.

**Not run here:** `cargo test`, the Tauri build, `smoke.check.mjs`. The smoke
script does not drive Export, so no selector changed. Writing a file goes
through the Tauri `write_export` command, so the export itself can only be
tried in the installed app. **No schema changes this phase.**

## Bugs found and deliberately not fixed

- **The exported workbooks have no frozen header.** Filed in `OPEN.md`. The
  community build of `xlsx` cannot write one, and the `!freeze` key that
  claimed to do it was a no-op from the baseline onwards.

## Carried forward

> See `docs/OPEN.md`. **Closed this phase:**
>
> - *A user with no revenue PIN could press Export…*
> - *The exported workbook's break-even ignored per-unit targeting*
>
> **Narrowed:** *The nav slot is outside the revenue lock*. The export is out
> of it, while the scope picker and the *Earlier stock* toggle remain, neither
> showing money.

## What the next phase can now assume

- **A control in Analytics' nav slot is not locked by the tab's lock.** If it
  shows money, declare a lock for it as `EXPORT_LOCK` does.
- **`salesReport.ts` is pure.** A new sheet or column goes there, with its
  money columns named in `SheetSpec.money`, and the checks read the arrays
  directly. `workbook.ts` only writes them.
- **`xlsx` 0.18.5 writes `z` (number formats), `!autofilter` and formulas, but
  not panes or styles.** Do not add a `!freeze` key, bold or fills expecting
  them to appear.
- **Disagreements with the brief, and calls it left open:**
  - **D3's frozen header is not possible** with the installed library, and the
    brief forbids changing it. Recorded rather than worked around.
  - **D4 is enforced at the button, not per workbook.** All three workbooks
    carry money, so asking before the menu opens is the same rule. It also
    cannot be hidden by the menu's z-order.
  - **Giving the PIN for an export unlocks the screen too.** It is the same pad
    and the same `unlockRevenue`, and the screen relocks on leaving Analytics.
    ADR-042 says why there is no one-shot PIN.
  - **The Sales report covers the period on screen**, whereas the other two
    workbooks write everything. The brief did not say which. A report is of a
    period, and the Summary prints which.
  - **D1's *By item* and *Stock* follow the grain**: per month for a date scope,
    per day for a session or an event, like the period sheets. The brief says
    "per month".
  - **The rupee format is on the Sales report only.** The two older workbooks
    are for PivotTables and were left as they were.
