import {
  inventoryRows, isReceipt, itemPerformance, orderMoney, receiptValue, resolveEntryAmount,
  salesMix, totalsFor, type DateRange,
} from './metrics';
import { effectiveMovements } from '../lib/inventory';
import { COST_BASIS_LABEL, describeCostAmount } from '../lib/sessions';
import type {
  Category, CostBasis, CostEntry, MenuItem, Order, StockItem, StockMovement, TradingEvent,
  TradingSession,
} from '../types';

/**
 * The Sales report — the third export, and the one a spreadsheet-native owner
 * keeps (Phase 6, `V1-PERSONAL.md` Phase 6).
 *
 * The data workbook is one row per record for PivotTables; the summary workbook
 * is figures already worked out. Neither is what somebody who lives in Excel
 * opens to see how August went: a sheet per month, the orders down it, a total
 * under each day and one at the bottom — totals that move when a row is
 * deleted, because that is the whole point of exporting to a spreadsheet rather
 * than a PDF.
 *
 * **Pure.** This file produces sheets as arrays of cells and knows nothing of
 * the `xlsx` package; `buildSalesReportWorkbook` in `workbook.ts` writes them.
 * So every row and every formula here can be checked without opening a file.
 *
 * Three rules, each the reason for something below:
 *
 *  - **Totals are formulas** (D2). A total cell is `{ t: 'n', f: 'SUM(I2:I9)', v }`
 *    — the formula, with the value it comes to cached beside it for previewers
 *    that do not calculate. Excel recalculates on open (the library writes no
 *    `calcPr`, which makes Excel treat the file as needing a full recalc).
 *  - **Unknown is blank, never 0** (D6, invariant 2). An order with no cost on
 *    file has an empty Cost cell, and a total over nothing but empty cells is
 *    itself empty rather than a formula that comes to 0.
 *  - **Grain follows scope** (D1). A session or an event is a few days, so its
 *    sheets are days; anything else is months.
 *
 * Unlike the other two exports, this one covers **the scope on screen**, not
 * everything. A report is a report *of a period*; which period is printed at
 * the top of its first sheet, so the problem the other two avoid by always
 * writing everything — nobody remembering which filter was on — does not arise.
 */

/** A number that is the result of a formula. Written to the sheet as is. */
export interface FormulaCell {
  t: 'n';
  /** The cached result, for readers that do not calculate. */
  v: number;
  /** Without the leading `=`, as the `xlsx` package wants it. */
  f: string;
}

/** `null` is a blank cell: nothing is written there at all. */
export type SheetCell = string | number | null | FormulaCell;

export interface SheetSpec {
  /** At most 31 characters, as Excel requires. */
  name: string;
  /** The first row is the header. */
  rows: SheetCell[][];
  /**
   * Columns (0-based) that hold rupees. Their numbers are written with
   * `RUPEE_FORMAT`; a units column beside them is not, so 3 burgers never
   * reads as Rs 3.
   */
  money?: number[];
  /** Only these rows (0-based) of the money columns — for the Summary, whose
   *  one value column holds counts and rupees both. Absent: every row. */
  moneyRows?: number[];
  /** Filter buttons on the header row. Data sheets only; not the Summary. */
  filter?: boolean;
}

/**
 * How a rupee cell displays (D3): `Rs 1,161`, rounded to the rupee as the app
 * shows money (`money` in `AnalyticsUI.tsx`). Display only — the cell keeps its
 * exact value, so a sum is of the real figures.
 */
export const RUPEE_FORMAT = '"Rs "#,##0';

export type ReportGrain = 'month' | 'day';

export interface SalesReportInput {
  /** What the screen is showing — `ResolvedScope`'s fields, nothing more. */
  scope: {
    kind: 'range' | 'session' | 'event';
    label: string;
    range: DateRange;
    /** Orders in scope, voids included; the report leaves voids out itself. */
    orders: Order[];
    costs: CostEntry[];
  };
  menuItems: MenuItem[];
  menuCategories: Category[];
  stockItems: StockItem[];
  movements: StockMovement[];
  sessions: TradingSession[];
  events: TradingEvent[];
  generatedAt: number;
}

/* ---------------------------------------------------------------- helpers */

const r2 = (n: number) => Math.round(n * 100) / 100;
const pad = (n: number) => String(n).padStart(2, '0');

/** Sheet columns are A…M here; nothing in this report is wider than 26. */
const col = (index: number) => String.fromCharCode(65 + index);

/**
 * Local time throughout. A trading day is a thing that happens where the stall
 * is standing, which is also why `moneyLedger` buckets loose orders by local day.
 */
function dayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function clock(ms: number): string {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** A session or an event is days long; a sheet a month would be one sheet. */
export function reportGrain(kind: SalesReportInput['scope']['kind']): ReportGrain {
  return kind === 'range' ? 'month' : 'day';
}

/** `2026-08` or `2026-08-17` — also the sheet's name. */
export function periodKey(ms: number, grain: ReportGrain): string {
  return grain === 'month' ? dayKey(ms).slice(0, 7) : dayKey(ms);
}

/** The local window a period key names, clipped to the scope's own. */
function periodRange(key: string, grain: ReportGrain, within: DateRange): DateRange {
  const [y, m, d] = key.split('-').map(Number);
  const start = grain === 'month' ? new Date(y, m - 1, 1).getTime() : new Date(y, m - 1, d).getTime();
  const end = grain === 'month' ? new Date(y, m, 1).getTime() : new Date(y, m - 1, d + 1).getTime();
  return { start: Math.max(start, within.start), end: Math.min(end, within.end), label: key };
}

/**
 * A `SUM` over cells, or a blank when none of them holds a value.
 *
 * `refs` and `values` correspond. A total over cells that are all blank is
 * blank (D6): a formula there would come to 0, and 0 is a claim — *this day's
 * food cost nothing* — that no row made.
 */
function sumOf(refs: string, values: (number | null)[]): FormulaCell | null {
  const known = values.filter((v): v is number => v !== null);
  if (known.length === 0) return null;
  return { t: 'n', v: r2(known.reduce((a, b) => a + b, 0)), f: `SUM(${refs})` };
}

/** The value a cell holds, whatever kind of cell it is. */
function valueOf(cell: SheetCell): number | null {
  if (cell === null || typeof cell === 'string') return null;
  return typeof cell === 'number' ? cell : cell.v;
}

/* ------------------------------------------------------- the period sheets */

/** One order per row, and these columns. F onwards are summed. */
export const PERIOD_HEADER = [
  'Date', 'Time', 'Order', 'Session', 'Payment', 'Items',
  'Gross', 'Discount', 'Net revenue', 'Tax', 'Collected', 'Cost', 'Gross profit',
] as const;
const FIRST_SUMMED = 5;
/** Columns holding rupees — for the formatting pass. */
export const PERIOD_MONEY_COLUMNS = [6, 7, 8, 9, 10, 11, 12];

function orderRow(order: Order, sessions: TradingSession[]): SheetCell[] {
  const m = orderMoney(order);
  // Over the costed lines, as everywhere else: an order with no costed line has
  // no cost and no profit on file, and says so by leaving both empty.
  const costed = m.costCoverage > 0;
  return [
    dayKey(order.timestamp),
    clock(order.timestamp),
    order.orderNumber,
    sessions.find(s => s.id === order.sessionId)?.name ?? null,
    order.paid ?? null,
    m.units,
    r2(m.gross),
    r2(m.discount),
    r2(m.netRevenue),
    r2(m.tax),
    r2(m.collected),
    costed ? r2(m.cogs) : null,
    costed ? r2(m.costedRevenue - m.cogs) : null,
  ];
}

/** A total row: a label in A and B, a formula (or a blank) under each summed column. */
function totalRow(
  label: [string, string],
  cellsFor: (column: number) => { refs: string; values: (number | null)[] },
): SheetCell[] {
  const row: SheetCell[] = [label[0], label[1], null, null, null];
  for (let c = FIRST_SUMMED; c < PERIOD_HEADER.length; c++) {
    const { refs, values } = cellsFor(c);
    row.push(sumOf(refs, values));
  }
  return row;
}

export interface PeriodSheet {
  spec: SheetSpec;
  /** The Excel row (1-based) of the sheet's grand total, for the Summary to point at. */
  totalRow: number;
}

/**
 * One period's orders: a row each, a *Day total* under each day, and — on a
 * month sheet — a *Month total* at the bottom that sums the day totals.
 *
 * The month total sums the day-total cells by reference rather than taking a
 * `SUM` over the whole column, which would count every order twice (once
 * itself, once in its day's total). `SUBTOTAL(9, …)` would avoid that by
 * skipping nested subtotals, but only cells whose formula *is* a `SUBTOTAL`,
 * and a blank-or-sum total is not always one — references say exactly what is
 * added and survive a deleted row just the same.
 */
export function periodSheet(
  key: string,
  grain: ReportGrain,
  orders: Order[],
  sessions: TradingSession[],
): PeriodSheet {
  const rows: SheetCell[][] = [[...PERIOD_HEADER]];
  const sorted = [...orders].sort((a, b) => a.timestamp - b.timestamp);

  const days = new Map<string, Order[]>();
  for (const order of sorted) {
    const k = dayKey(order.timestamp);
    const bucket = days.get(k);
    if (bucket) bucket.push(order); else days.set(k, [order]);
  }

  /** Excel rows of each day's total, for the month total to add up. */
  const dayTotals: number[] = [];
  for (const [day, taken] of days) {
    const first = rows.length + 1;
    for (const order of taken) rows.push(orderRow(order, sessions));
    const last = rows.length;
    rows.push(totalRow([day, 'Day total'], c => ({
      refs: `${col(c)}${first}:${col(c)}${last}`,
      values: rows.slice(first - 1, last).map(r => valueOf(r[c])),
    })));
    dayTotals.push(rows.length);
  }

  const spec = (): SheetSpec => ({ name: key, rows, money: PERIOD_MONEY_COLUMNS, filter: true });

  // A day sheet is one day: its day total is the sheet's total.
  if (grain === 'day') {
    return { spec: spec(), totalRow: rows.length };
  }

  rows.push(totalRow([key, 'Month total'], c => {
    const held = dayTotals.filter(r => valueOf(rows[r - 1][c]) !== null);
    return {
      refs: held.map(r => `${col(c)}${r}`).join(','),
      values: held.map(r => valueOf(rows[r - 1][c])),
    };
  }));
  return { spec: spec(), totalRow: rows.length };
}

/* ----------------------------------------------------------- the workbook */

const BASIS_ORDER: CostBasis[] = ['per-session', 'per-event', 'per-order', 'per-unit', 'per-revenue'];

/** Rupees with thousands separators, the same in every locale. */
const rs = (n: number) => `Rs ${Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;

/**
 * Every sheet of the Sales report, in order: Summary, one per period, By item,
 * Stock, Costs.
 */
export function salesReportSheets(input: SalesReportInput): SheetSpec[] {
  const { scope, menuItems, stockItems, movements, sessions, events, generatedAt } = input;
  const grain = reportGrain(scope.kind);
  const live = scope.orders.filter(o => !o.voidedAt);

  /* ---- one sheet per period */

  const byPeriod = new Map<string, Order[]>();
  for (const order of live) {
    const k = periodKey(order.timestamp, grain);
    const bucket = byPeriod.get(k);
    if (bucket) bucket.push(order); else byPeriod.set(k, [order]);
  }
  const periods = [...byPeriod.keys()].sort();
  const sheets = periods.map(k => periodSheet(k, grain, byPeriod.get(k)!, sessions));

  /* ---- By item: one row per item per period, for pivoting */

  const unitLabel = grain === 'month' ? 'Month' : 'Day';
  // No total row: a total inside the data is a row a PivotTable counts as one
  // more item. The period sheets carry the totals.
  const byItem: SheetCell[][] = [[unitLabel, 'Item', 'Category', 'Units', 'Net revenue', 'Cost', 'Gross profit']];
  for (const k of periods) {
    const items = itemPerformance(byPeriod.get(k)!, menuItems, periodRange(k, grain, scope.range))
      .filter(i => i.units !== 0 || i.netRevenue !== 0)
      .sort((a, b) => b.netRevenue - a.netRevenue || a.name.localeCompare(b.name));
    for (const item of items) {
      byItem.push([
        k, item.name, item.category || null, r2(item.units), r2(item.netRevenue),
        item.costed ? r2(item.cogs) : null,
        item.costed ? r2(item.grossProfit) : null,
      ]);
    }
  }

  /* ---- Stock: what came in and what went out, per item per period */

  // Movements carry no session, so stock is by date within the scope's window —
  // a delivery the morning of a market is on that day's row whether or not the
  // session had started. Effective rows only (convention 6): an undone delivery
  // was never received.
  const effective = effectiveMovements(movements)
    .filter(m => m.timestamp >= scope.range.start && m.timestamp < scope.range.end);
  const stockPeriods = [...new Set(effective.map(m => periodKey(m.timestamp, grain)))].sort();
  const stock: SheetCell[][] = [[
    unitLabel, 'Item', 'Unit', 'Received', 'Received cost', 'Unpriced deliveries', 'Used', 'Waste',
  ]];
  for (const k of stockPeriods) {
    const range = periodRange(k, grain, scope.range);
    const rows = inventoryRows({
      stockItems, movements, sessions: [], range, asOf: Math.min(range.end, generatedAt),
    });
    for (const row of rows) {
      if (row.used === 0 && row.bought === 0 && row.waste === 0) continue;
      const receipts = effective.filter(m =>
        m.stockItemId === row.item.id && isReceipt(m) && m.timestamp >= range.start && m.timestamp < range.end);
      const values = receipts.map(m => receiptValue(m, stockItems));
      const unpriced = values.filter(v => v === null).length;
      stock.push([
        k, row.item.name, row.item.unit, r2(row.bought),
        // Nothing received → nothing to price, so blank. One delivery with no
        // price → the total is unknown, so blank too; *Unpriced deliveries*
        // says which of the two it is. A sum that skipped it would be low.
        receipts.length === 0 || unpriced > 0
          ? null
          : r2(values.reduce<number>((a, v) => a + (v ?? 0), 0)),
        unpriced,
        r2(row.used),
        r2(row.waste),
      ]);
    }
  }

  /* ---- Costs: every entry, grouped by basis, in rupees */

  // Resolved exactly as `moneyLedger` resolves them — the period's totals and
  // its sales mix through `resolveEntryAmount` (ADR-026) — so this sheet and
  // History · Money cannot disagree about what a rate came to.
  const totals = totalsFor(scope.orders);
  const mix = salesMix(
    itemPerformance(scope.orders, menuItems, scope.range), menuItems, input.menuCategories);
  const costs: SheetCell[][] = [['Basis', 'Date', 'What', 'Charged on', 'Rate', 'Rs']];
  const basisTotals: number[] = [];
  for (const basis of BASIS_ORDER) {
    const entries = scope.costs
      .filter(e => e.basis === basis)
      .sort((a, b) => a.timestamp - b.timestamp);
    if (entries.length === 0) continue;
    const first = costs.length + 1;
    for (const entry of entries) {
      const { amount, charge } = resolveEntryAmount(entry, totals, mix);
      let chargedOn: string | null = null;
      if (basis === 'per-session') chargedOn = sessions.find(s => s.id === entry.sessionId)?.name ?? null;
      else if (basis === 'per-event') chargedOn = events.find(e => e.id === entry.eventId)?.name ?? null;
      else if (charge && basis === 'per-order') chargedOn = `${charge.base} tickets`;
      else if (charge && basis === 'per-unit') {
        chargedOn = charge.covered !== null
          ? `${r2(charge.covered)} of ${r2(charge.base)} items`
          : `${r2(charge.base)} items`;
      } else if (charge && basis === 'per-revenue') chargedOn = `${rs(charge.base)} of sales`;
      costs.push([
        COST_BASIS_LABEL[basis],
        dayKey(entry.timestamp),
        entry.note || 'Cost',
        chargedOn,
        // A session's and an event's amount already is the rupees; the rate
        // column is for the three bases where it is not (convention 4).
        basis === 'per-session' || basis === 'per-event' ? null : describeCostAmount(entry),
        r2(amount),
      ]);
    }
    const last = costs.length;
    costs.push([
      `${COST_BASIS_LABEL[basis]} — total`, null, null, null, null,
      sumOf(`F${first}:F${last}`, costs.slice(first - 1, last).map(r => valueOf(r[5]))),
    ]);
    basisTotals.push(costs.length);
  }
  if (basisTotals.length > 0) {
    // Every amount above is rupees by now, so this total is money; it is the
    // rates (`CostEntry.amount`) that are never added across bases.
    costs.push([
      'All costs', null, null, null, null,
      sumOf(basisTotals.map(r => `F${r}`).join(','), basisTotals.map(r => valueOf(costs[r - 1][5]))),
    ]);
  }

  /* ---- Summary: the period at a glance, and what each sheet holds */

  const first = live.length ? Math.min(...live.map(o => o.timestamp)) : null;
  const lastAt = live.length ? Math.max(...live.map(o => o.timestamp)) : null;
  const voided = scope.orders.length - live.length;
  const across = (c: number): SheetCell => {
    const held = sheets.filter(s => valueOf(s.spec.rows[s.totalRow - 1][c]) !== null);
    return sumOf(
      held.map(s => `'${s.spec.name}'!${col(c)}${s.totalRow}`).join(','),
      held.map(s => valueOf(s.spec.rows[s.totalRow - 1][c])),
    );
  };
  const summary: SheetCell[][] = [
    ['Sales report', scope.label],
    ['Covers', first === null || lastAt === null ? 'No sales in this period' : `${dayKey(first)} to ${dayKey(lastAt)}`],
    ['One sheet per', grain],
    ['Exported', `${dayKey(generatedAt)} ${clock(generatedAt)}`],
    [],
    ['Figure', 'Value'],
    // Counted from the sheets, so deleting an order row takes it off here too.
    ['Orders', sheets.length === 0 ? 0 : {
      t: 'n',
      v: live.length,
      f: `COUNTA(${sheets.map(s => `'${s.spec.name}'!C2:C${s.totalRow - 1}`).join(',')})`,
    }],
    ['Items', across(5)],
    ['Gross', across(6)],
    ['Discount', across(7)],
    ['Net revenue', across(8)],
    ['Tax', across(9)],
    ['Collected', across(10)],
    ['Cost (costed lines only)', across(11)],
    ['Gross profit (costed lines only)', across(12)],
    ['Cost coverage', `${Math.round(totals.costCoverage * 100)}% of sold lines carry a recorded cost`],
    ['Voided orders', voided],
    [],
    ['Sheet', 'What it holds'],
    ...sheets.map(s => [
      s.spec.name,
      grain === 'month'
        ? 'Orders taken that month, a total under each day, and the month total'
        : 'Orders taken that day, and the day total',
    ] as SheetCell[]),
    ['By item', `One row per menu item per ${grain}: units, revenue, cost and profit`],
    ['Stock', `Per stock item per ${grain}: what came in, what it cost, what was used and wasted`],
    ['Costs', 'Every cost logged in the period, grouped by basis, in rupees as History · Money shows them'],
    [],
    ['Voided orders are in none of the sheets. Cost and gross profit cover the lines that carry a cost; a blank is unknown, not zero.'],
  ];

  // The Summary's value column holds counts (Orders, Items) as well as rupees,
  // so only the rupee rows take the format.
  const RUPEE_FIGURES = new Set([
    'Gross', 'Discount', 'Net revenue', 'Tax', 'Collected',
    'Cost (costed lines only)', 'Gross profit (costed lines only)',
  ]);
  const summaryMoneyRows = summary.flatMap((r, i) => RUPEE_FIGURES.has(r[0] as string) ? [i] : []);

  return [
    { name: 'Summary', rows: summary, money: [1], moneyRows: summaryMoneyRows },
    ...sheets.map(s => s.spec),
    { name: 'By item', rows: byItem, money: [4, 5, 6], filter: true },
    { name: 'Stock', rows: stock, money: [4], filter: true },
    { name: 'Costs', rows: costs, money: [5], filter: true },
  ];
}
