/**
 * Hand-computed checks for the analytics added alongside the session system.
 *
 * Not a test suite — the project has no runner — but every figure below was
 * worked out on paper first, so a change that quietly alters a formula has
 * something to fail against. Run with `npx tsx metrics.check.ts`.
 */
import {
  BREAK_EVEN_BLOCKED, attachmentPairs, breakEven, breakEvenByItem, breakEvenCrossing, costSummary,
  accumulate, businessRows, deadStock, financeRows, isReceipt, moneyLedger, perUnitChargeOf,
  foodCost, inventoryRows, inventoryTurnover, inventoryValue, itemMargins, itemPerformance, ledgerLevelsAt, queueBands,
  receiptValue, resolveCosts, resolveEntryAmount, resolveRange, salesMix, shrinkageValue,
  quantile, stockPurchasesValue, stockoutStats, totalsFor, voidStats,
} from './src/app/analytics/metrics';
import {
  breakEvenEta, comparableSessions, paceCurve, paceCurves, projectSession, sessionsLike, shareAt,
  tradingOffsets, prepList, sessionDemand,
} from './src/app/analytics/forecast';
import type { ComparableBasis, Projection } from './src/app/analytics/forecast';
import { describeBasis, describePace } from './src/app/analytics/tabs/PacePanel';
import { basisFromKey, basisKey, prepPrintLines } from './src/app/inventory/PrepSheet';
import {
  buildMovement, effectiveMovements, formatBase, formatQuantityLabel, formatWithPortion, itemsWithoutRecipe, parseQuantity, pluralLabel, postMovements,
} from './src/app/lib/inventory';
import {
  allEvents, costEntryIsCoherent, costsFiledAgainstEvent, costsForEvent, describeCostItems,
  describeCostTarget, endSession, eventGroups, eventStatus, needsRefiling, pauseSession,
  resumeSession, sessionForStats, sessionsForStats, sessionTradingHours, startSession, targetAfterBasisChange, ungroupedSessions,
} from './src/app/lib/sessions';
import {
  COST_ENTRY_COLUMNS, costEntryFromRow, costEntryToRow, parseCostAppliesTo,
} from './src/db/costEntryRows';
import {
  TRADING_EVENT_COLUMNS, tradingEventFromRow, tradingEventToRow,
} from './src/db/tradingEventRows';
import { parsePortion } from './src/db/persistence';
import { renderCell, visibleColumns } from './src/app/analytics/DataTable';
import {
  applyFilter, describeGroup, fieldsFor, moneyFields, stockFields,
  type Condition, type Group, type Operator,
} from './src/app/analytics/filters';
import { chargeDetail, kindLabel } from './src/app/analytics/MoneyLedger';
import { crossingLabel, sessionDay } from './src/app/analytics/tabs/FinanceTable';
import { presetGroup, undoPartner, visibleStockRows } from './src/app/analytics/StockHistory';
import { buildDemoSnapshot } from './demo/data';
import {
  addOnsFor, describeGrillOffer, describeTally, fitOnGrill, grillLoad, grillOffer, grillPut, grillUsed, groupLines,
  lineKey, loadedOnGrill,
  stockUsageForCart, sumTallies, ticketTally,
  voidInLists, withLineAdded, withLineRemoved,
} from './src/app/lib/orders';
import { isDealItem, reorder, soldSeparately } from './src/app/lib/menu';
import { formatTicket } from './src/print/printTicket';
import { pickerOrder } from './src/app/inventory/StockPicker';
import { recipeOrder } from './src/app/inventory/AssignScreen';
import { inventoryCaption, ordersCaption } from './src/app/components/HomeScreen';
import * as XLSX from 'xlsx';
import { readFileSync } from 'node:fs';
import {
  batteryBanner, freshness, selfTest, standbyLight, updatedAgo,
  FRESH_FOR_MS, STALE_FOR_MS, SELF_TEST_WAIT_MS,
} from './src/app/lib/standby';
import {
  DEFAULT_LOOK, LOOK_CLASS, contrastRatio, parseLook, readableOn,
} from './src/app/ui/tokens';
import { LIFT } from './src/app/ui/motion';
import { buildSalesReportWorkbook, buildSummaryWorkbook } from './src/app/analytics/workbook';
import { RUPEE_FORMAT, salesReportSheets, type SalesReportInput } from './src/app/analytics/salesReport';
import { takeOffRefusal } from './src/app/inventory/ItemSheet';
import { isOver, voidTargetRect } from './src/app/components/TicketActionMenu';
import type { DataColumn } from './src/app/analytics/DataTable';
import { resolveScope, type Scope } from './src/app/analytics/scope';
import {
  DEFAULT_TAB, EXPORT_LOCK, TABS, afterExportPin, lockFor, migrateTabId, resolveLock,
  type HistorySource,
} from './src/app/analytics/tabs/model';
import {
  categoryIndex, matchesSearch, parseSearch, searchHaystack, sessionIndex,
} from './src/app/analytics/search';
import type {
  CostScope, CostSummary, ItemMargin, ItemPerformance, PopularityTrend, SalesMixEntry,
} from './src/app/analytics/metrics';
import type {
  CartItem, Category, CostBasis, CostEntry, InventorySnapshot, MenuItem, MenuItemStockAssignment, Order,
  OversellEvent, StockItem, StockMovement, TradingEvent, TradingSession,
} from './src/app/types';

let failures = 0;
const near = (a: number | null, b: number, tol = 0.01) =>
  a !== null && Math.abs(a - b) <= tol;

function check(label: string, actual: unknown, expected: unknown) {
  const ok = typeof actual === 'number' && typeof expected === 'number'
    ? near(actual, expected)
    : JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures += 1;
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label.padEnd(46)} ${JSON.stringify(actual)}${ok ? '' : `  expected ${JSON.stringify(expected)}`}`);
}

const HOUR = 3_600_000;
const T = 1_700_000_000_000;
const ALL = resolveRange('all', undefined, T + 100 * HOUR);

// Snapshot dates are keyed by the app in *local* time (localDateKey in
// metrics.ts), so a fixture that builds them with toISOString() hands the
// aggregates UTC strings and drops rows whenever the two calendars disagree —
// which they do at T's hour of day for any zone east of about UTC+2. Format
// through the same local calendar the production code reads back.
const localDay = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function order(over: Partial<Order>): Order {
  return {
    id: 'o', seq: 1, orderNumber: '01', customerName: 'C', items: [], notes: '',
    status: 'completed', subtotal: 0, discountAmount: 0, taxRate: 0, taxAmount: 0,
    total: 0, timestamp: T, ...over,
  };
}
const line = (id: string, name: string, qty: number, price: number, unitCost?: number) =>
  ({ menuItemId: id, name, quantity: qty, price, unitCost });
const cost = (over: Partial<CostEntry>): CostEntry => ({
  id: 'c', amount: 0, note: '', basis: 'per-session', timestamp: T, ...over,
});

/* ------------------------------------------------------------- break-even */
// Two tickets of 5 burgers at Rs 100 with a Rs 40 ingredient cost each:
// revenue 1000, COGS 400, 10 units, a basket of 5, an average price of 100.
//
// Every case below sets exactly one basis against a Rs 1,000 per-session cost,
// so a rate leaking into the wrong denominator shows up as a wrong figure
// rather than a right one reached by accident.
console.log('\nBreak-even');
const beOrders = [
  order({ id: 'be1', items: [line('a', 'Burger', 5, 100, 40)], subtotal: 500, total: 500 }),
  order({ id: 'be2', items: [line('a', 'Burger', 5, 100, 40)], subtotal: 500, total: 500 }),
];
const beTotals = totalsFor(beOrders);
const costsOf = (over: Partial<Record<CostBasis, number>>): CostSummary => costSummary(
  (Object.entries(over) as [CostBasis, number][])
    .map(([basis, amount], i) => cost({
      id: `k${i}`, amount, basis, eventId: basis === 'per-event' ? 'e1' : undefined,
    })),
);

// Per-session alone. 100 − 40 = 60 left on each, so 0.6 of every rupee, and
// 1000 ÷ 0.6 = 1666.67 to take.
const beSession = breakEven(beTotals, costsOf({ 'per-session': 1000 }));
check('per-session · contribution per unit', beSession.contributionPerUnit, 60);
check('per-session · contribution ratio', beSession.contributionRatio, 0.6);
check('per-session · break-even revenue', beSession.revenue, 1000 / 0.6);
check('per-session · break-even units', beSession.units, 1000 / 60);
check('per-session · progress', beSession.progress, 1000 / (1000 / 0.6));

// Per-unit is charged on every item: Rs 10 an item takes contribution to 50.
const beUnit = breakEven(beTotals, costsOf({ 'per-session': 1000, 'per-unit': 10 }));
check('per-unit · contribution per unit', beUnit.contributionPerUnit, 50);
check('per-unit · break-even revenue', beUnit.revenue, 2000);
check('per-unit · break-even units', beUnit.units, 20);

// Per-order is charged on every ticket, and a ticket here is 5 units: Rs 20 a
// ticket is Rs 4 an item. This is the one that has a denominator of its own.
const beOrder = breakEven(beTotals, costsOf({ 'per-session': 1000, 'per-order': 20 }));
check('per-order · basket size', beOrder.averageBasket, 5);
check('per-order · contribution per unit', beOrder.contributionPerUnit, 56);
check('per-order · break-even revenue', beOrder.revenue, 1000 / 0.56);

// Per-revenue is a true rate: 20% of a Rs 100 sale is Rs 20, leaving 40.
const beRate = breakEven(beTotals, costsOf({ 'per-session': 1000, 'per-revenue': 20 }));
check('per-revenue · rate is a fraction', beRate.revenueRate, 0.2);
check('per-revenue · contribution per unit', beRate.contributionPerUnit, 40);
check('per-revenue · break-even revenue', beRate.revenue, 2500);

// Per-event joins the committed rupees in a date or event scope...
const beEvent = breakEven(beTotals, costsOf({ 'per-session': 1000, 'per-event': 500 }), 'event');
check('per-event · committed rupees', beEvent.fixedCosts, 1500);
check('per-event · break-even revenue', beEvent.revenue, 1500 / 0.6);
check('per-event · nothing held back', beEvent.heldEventCosts, 0);

// ...and is held back from a single session out of that event (ADR-013).
// Apportioning it would make this session's target move when a later session
// trades well, which is the moving target this whole part exists to remove.
const beInSession = breakEven(beTotals, costsOf({ 'per-session': 1000, 'per-event': 500 }), 'session');
check('a session is not charged the event', beInSession.fixedCosts, 1000);
check('and is told what the event carries', beInSession.heldEventCosts, 500);
check('so its target is the session alone', beInSession.revenue, 1000 / 0.6);

// An event of one is held back exactly like a market of three (ADR-023). The
// temptation is to allocate when there is only one session to allocate to,
// because both scopes then cover the same trading and the figure reads as
// though it were hiding money from itself. It is not a narrow special case: a
// second session joining the market later would move this session's break-even
// retroactively, which is what ADR-013 forbids. The difference is explained in
// the panel; the arithmetic below must be identical either way.
check('an event of one holds its cost back too', beInSession.heldEventCosts, 500);
check('and its fixed costs are the session\'s alone', beInSession.fixedCosts, 1000);
check('so the figure cannot move when a day joins',
  breakEven(beTotals, costsOf({ 'per-session': 1000, 'per-event': 500 }), 'session').revenue,
  beInSession.revenue ?? 0);

/* ------------------------- the property that was broken: the target holds still */
// This is the regression that matters. The old formula divided the typed rupee
// total of the variable costs by revenue-so-far and called the answer a rate,
// so a Rs 1,200 cost was a 30% drag at Rs 4,000 of sales and a 6% drag at
// Rs 20,000 — one break-even figure in the morning and another in the
// afternoon, on identical facts, drifting in the flattering direction.
//
// Same mix, same prices, same costs; only the volume differs. The target must
// not move by a rupee.
console.log('\nBreak-even does not move with volume');
const ticket = (id: string) =>
  order({ id, items: [line('a', 'Burger', 5, 100, 40)], subtotal: 500, total: 500 });
const heldCosts = costsOf({ 'per-session': 1200, 'per-order': 20, 'per-revenue': 20 });
const atFourThousand = totalsFor(Array.from({ length: 8 }, (_, i) => ticket(`s${i}`)));
const atTwentyThousand = totalsFor(Array.from({ length: 40 }, (_, i) => ticket(`l${i}`)));
check('the smaller day took', atFourThousand.netRevenue, 4000);
check('the larger day took', atTwentyThousand.netRevenue, 20000);
const beSmall = breakEven(atFourThousand, heldCosts);
const beLarge = breakEven(atTwentyThousand, heldCosts);
check('break-even revenue at Rs 4,000', beSmall.revenue, 1200 / 0.36);
check('break-even revenue at Rs 20,000', beLarge.revenue, 1200 / 0.36);
check('the target did not move', (beLarge.revenue ?? 0) - (beSmall.revenue ?? 0), 0);
check('nor did contribution', (beLarge.contributionRatio ?? 0) - (beSmall.contributionRatio ?? 0), 0);
// Progress is the figure that is *supposed* to move with the day.
check('progress did move', (beLarge.progress ?? 0) > (beSmall.progress ?? 0), true);

/* ------------------------------------------------- all four blocked reasons */
// Each is reported rather than papered over with a zero, and each says
// something different, because they are different problems.
console.log('\nBreak-even · blocked');
const noCosts = breakEven(beTotals, costSummary([]));
check('nothing logged is not breaking even at zero', noCosts.blocked, BREAK_EVEN_BLOCKED.noFixedCosts);
check('and reports no revenue figure', noCosts.revenue, null);

const uncosted = totalsFor([order({ items: [line('a', 'Burger', 5, 100)], subtotal: 500 })]);
check('no costed sales, no contribution',
  breakEven(uncosted, costsOf({ 'per-session': 1000 })).blocked, BREAK_EVEN_BLOCKED.noCostedSales);

const drowning = breakEven(beTotals, costsOf({ 'per-session': 1000, 'per-unit': 200 }));
check('costs past the margin never break even', drowning.blocked, BREAK_EVEN_BLOCKED.negativeContribution);
check('and offer no volume that would', drowning.revenue, null);

// A per-ticket cost with no tickets to spread it over is unanswerable, not
// enormous: left alone the division is an infinity and the screen would report
// a margin problem, which is the wrong explanation for a missing denominator.
const ticketless = breakEven(
  { ...beTotals, orders: 0 }, costsOf({ 'per-session': 1000, 'per-order': 20 }));
check('no tickets to spread a per-ticket cost', ticketless.blocked, BREAK_EVEN_BLOCKED.noBasket);
check('and the basket is unknown, not zero', ticketless.averageBasket, null);

/* ------------------------------------------- margin today vs realised margin */
// One burger, Rs 100 on the menu, made of Rs 30 of beef and Rs 10 of bun. The
// two tickets above sold ten of them with Rs 40 frozen onto each line.
//
// These two figures used to be one, derived as netRevenue ÷ units — the
// realised historical average, which cannot respond to a price change by
// construction and reports a blend of the two prices after a few sales at the
// new one. Each half is checked here for the property the blend could not have.
console.log('\nMargin today vs realised');
const burger: MenuItem = {
  id: 'a', name: 'Burger', price: 100, showInOrderMode: true, category: 'Food',
};
const recipe: MenuItemStockAssignment[] = [
  { menuItemId: 'a', stockItemId: 'st-beef', quantityPerItem: 1 },
  { menuItemId: 'a', stockItemId: 'st-bun', quantityPerItem: 1 },
];
const kitchen = (bunCost: number): StockItem[] => [
  { id: 'st-beef', name: 'Beef', quantity: 500, unit: 'pcs', lowStockThreshold: 0, costPerUnit: 30 },
  { id: 'st-bun', name: 'Buns', quantity: 500, unit: 'pcs', lowStockThreshold: 0, costPerUnit: bunCost },
];
const perItem = itemPerformance(beOrders, [burger], ALL);
const marginsAt = (menuItem: MenuItem, bunCost = 10) =>
  itemMargins(perItem, [menuItem], recipe, kitchen(bunCost), costsOf({ 'per-session': 1000 }), beTotals);

const atOldPrice = marginsAt(burger)[0];
check('margin today · price', atOldPrice.today?.price, 100);
check('margin today · cost from the recipe', atOldPrice.today?.unitCost, 40);
check('margin today · %', atOldPrice.today?.marginPct, 60);
check('realised margin · price actually got', atOldPrice.realised?.price, 100);
check('realised margin · cost frozen on the line', atOldPrice.realised?.unitCost, 40);
check('the two agree', atOldPrice.diverged, false);

// Put the burger up by Rs 50. Margin today moves at once — that is the whole
// point of it. Realised margin must not: it is a fact about sales that already
// happened, and re-pricing it would rewrite last month's profit (invariant 3).
const dearer = marginsAt({ ...burger, price: 150 })[0];
check('a price rise moves margin today', dearer.today?.marginPct, (110 / 150) * 100);
check('and does not move realised margin', dearer.realised?.marginPct, 60);
check('realised price is still what was charged', dearer.realised?.price, 100);
check('the gap is flagged', dearer.diverged, true);
check('and quantified', dearer.divergencePct, (Math.abs(110 - 60) / 60) * 100);

// A recipe that is only partly costed produces no margin at all. A cost taken
// over the ingredients that happen to have one is the flattering answer, on
// exactly the data nobody can check — invariant 2, in the place it matters.
const partly = marginsAt(burger, 0)[0];
check('no margin from a partial cost', partly.today, null);
check('and it names what is missing', partly.missing, ['Buns']);
check('while realised margin stands', partly.realised?.marginPct, 60);

// Break-even per item follows today's margin, because a target is about what to
// do next. Rs 1,000 to cover at Rs 110 a burger is ten burgers, not sixteen.
const beItems = breakEvenByItem(marginsAt({ ...burger, price: 150 }), costsOf({ 'per-session': 1000 }), beTotals);
check('break-even by item uses today', beItems[0].contributionPerUnit, 110);
check('and so it moved with the price', beItems[0].units, 1000 / 110);
check('an uncosted item is absent, not estimated',
  breakEvenByItem(marginsAt(burger, 0), costsOf({ 'per-session': 1000 }), beTotals).length, 0);

/* -------------------------------- a per-unit cost charged to some items only */
// ADR-022. Ten burgers at Rs 100 and ten drinks at Rs 50, so burgers are
// exactly half the units sold and the blend arithmetic can be read off by eye.
// Ingredients: burger 30 + 10 = 40, drink 20.
console.log('\nTargeted per-unit costs');

const drink: MenuItem = {
  id: 'd', name: 'Cola', price: 50, showInOrderMode: true, category: 'Drinks',
};
const foodCategory: Category = { id: 'cat-food', name: 'Food', order: 0 };
const drinkCategory: Category = { id: 'cat-drinks', name: 'Drinks', order: 1 };

const mixedOrders = [
  order({ id: 'm1', items: [line('a', 'Burger', 10, 100, 40)], subtotal: 1000, total: 1000 }),
  order({ id: 'm2', items: [line('d', 'Cola', 10, 50, 20)], subtotal: 500, total: 500 }),
];
const mixedTotals = totalsFor(mixedOrders);
const mixedItems = itemPerformance(mixedOrders, [burger, drink], ALL);
const bothRecipes: MenuItemStockAssignment[] = [
  { menuItemId: 'a', stockItemId: 'st-beef', quantityPerItem: 1 },
  { menuItemId: 'a', stockItemId: 'st-bun', quantityPerItem: 1 },
  { menuItemId: 'd', stockItemId: 'st-syrup', quantityPerItem: 1 },
];
const bothKitchens = (bunCost = 10): StockItem[] => [
  ...kitchen(bunCost),
  { id: 'st-syrup', name: 'Syrup', quantity: 500, unit: 'pcs', lowStockThreshold: 0, costPerUnit: 20 },
];

const theMix = salesMix(mixedItems, [burger, drink], [foodCategory, drinkCategory]);
check('the mix carries every item that sold', theMix.length, 2);
check('with the units it sold', theMix.find(m => m.menuItemId === 'a')?.units, 10);
check('and the category it is in now', theMix.find(m => m.menuItemId === 'a')?.categoryId, 'cat-food');

const boxOnBurgers = costSummary([
  cost({ id: 'k-fixed', amount: 1000, basis: 'per-session' }),
  cost({
    id: 'k-box', amount: 12, basis: 'per-unit',
    appliesTo: { kind: 'items', ids: ['a'] },
  }),
]);

// The blend: burgers are half the units, so a Rs 12 box on them is Rs 6 across
// the average sale. Hand-computed, because this is the number the headline
// break-even divides by.
const blended = resolveCosts(boxOnBurgers, mixedTotals, 'range', theMix);
check('a cost on half the units blends to half its rate', blended.perUnitCost, 6);
check('nothing is charged to every item', blended.perUnitCostUntargeted, 0);
check('the burger carries the whole box', blended.perUnitCostFor('a'), 12);
check('and the drink carries none of it', blended.perUnitCostFor('d'), 0);

// The same cost with no target is charged to everything, which is what every
// row written before ADR-022 means.
const boxOnEverything = costSummary([
  cost({ id: 'k-fixed', amount: 1000, basis: 'per-session' }),
  cost({ id: 'k-box', amount: 12, basis: 'per-unit' }),
]);
const flat = resolveCosts(boxOnEverything, mixedTotals, 'range', theMix);
check('an untargeted cost is the whole rate', flat.perUnitCost, 12);
check('and every item carries it', flat.perUnitCostFor('d'), 12);

/* --- the regression that matters: the headline must not move ------------- */
// Every figure below is computed with a mix and without one. For a cost set
// that targets nothing the two must be identical — if this ever fails, ADR-022
// has changed a number for every shop that never used it.
const withMix = breakEven(mixedTotals, boxOnEverything, 'range', theMix);
const withoutMix = breakEven(mixedTotals, boxOnEverything, 'range');
check('break-even · untargeted, unchanged by the mix', withMix.units, withoutMix.units ?? 0);
check('break-even · same contribution', withMix.contributionPerUnit, withoutMix.contributionPerUnit ?? 0);
check('break-even · same revenue', withMix.revenue, withoutMix.revenue ?? 0);
check('break-even · same per-unit cost', withMix.perUnitCost, withoutMix.perUnitCost ?? 0);

// And a caller that knows no mix charges a targeted cost in full rather than
// spreading it to nothing. Pessimistic on purpose: spreading to zero would be
// the flattering answer produced automatically on data nobody looked at.
const unknownMix = resolveCosts(boxOnBurgers, mixedTotals, 'range');
check('no mix charges a targeted cost in full', unknownMix.perUnitCost, 12);
check('to every item alike', unknownMix.perUnitCostFor('d'), 12);

/* --- the per-item column ------------------------------------------------- */
// A Rs 12 box on burgers moves the burger's margin today by exactly Rs 12 and
// leaves the drink's alone. Against no per-unit cost at all: burger 100 − 40 =
// 60, drink 50 − 20 = 30.
const marginsFor = (costs: CostSummary, bunCost = 10) =>
  itemMargins(mixedItems, [burger, drink], bothRecipes, bothKitchens(bunCost),
    costs, mixedTotals, 'range', theMix);

const noPerUnit = costSummary([cost({ id: 'k-fixed', amount: 1000, basis: 'per-session' })]);
const before = marginsFor(noPerUnit);
check('burger contribution before the box', before.find(m => m.menuItemId === 'a')?.today?.contributionPerUnit, 60);
check('drink contribution before the box', before.find(m => m.menuItemId === 'd')?.today?.contributionPerUnit, 30);

const after = marginsFor(boxOnBurgers);
check('the box comes off the burger', after.find(m => m.menuItemId === 'a')?.today?.contributionPerUnit, 48);
check('and not off the drink', after.find(m => m.menuItemId === 'd')?.today?.contributionPerUnit, 30);
// Both sides of the margin carry the same rate, so a targeted cost cannot read
// as a divergence between today's margin and the realised one.
check('realised margin carries it too', after.find(m => m.menuItemId === 'a')?.realised?.contributionPerUnit, 48);
check('and the item is not flagged as diverged', after.find(m => m.menuItemId === 'a')?.diverged, false);

/* --- a category, and an item that has moved out of it -------------------- */
const lidsOnDrinks = costSummary([
  cost({ id: 'k-fixed', amount: 1000, basis: 'per-session' }),
  cost({
    id: 'k-lid', amount: 3, basis: 'per-unit',
    appliesTo: { kind: 'category', id: 'cat-drinks' },
  }),
]);
const byCategory = resolveCosts(lidsOnDrinks, mixedTotals, 'range', theMix);
check('a category reaches the items in it', byCategory.perUnitCostFor('d'), 3);
check('and not the ones outside it', byCategory.perUnitCostFor('a'), 0);
check('blending over half the units', byCategory.perUnitCost, 1.5);

// Move the burger into Drinks. Resolution is against the category the item is
// in *now* — the shop saying "this is a drink" is the shop saying it takes a
// lid — so the cost reaches it, and the blend follows.
const burgerIsADrink = { ...burger, category: 'Drinks' };
const movedMix = salesMix(
  itemPerformance(mixedOrders, [burgerIsADrink, drink], ALL),
  [burgerIsADrink, drink], [foodCategory, drinkCategory]);
const afterMove = resolveCosts(lidsOnDrinks, mixedTotals, 'range', movedMix);
check('an item that changed category is reached', afterMove.perUnitCostFor('a'), 3);
check('and the blend follows it to every unit', afterMove.perUnitCost, 3);

// A category id nothing answers to reaches nothing, and is not read as "all".
const goneCategory = costSummary([
  cost({
    id: 'k-gone', amount: 9, basis: 'per-unit',
    appliesTo: { kind: 'category', id: 'cat-deleted' },
  }),
]);
const dangling = resolveCosts(goneCategory, mixedTotals, 'range', theMix);
check('a target that matches nothing charges nothing', dangling.perUnitCost, 0);
check('and no item picks it up', dangling.perUnitCostFor('a'), 0);

/* --- invariant 2 holds through a targeted cost --------------------------- */
// A cost you can resolve does not make an ingredient cost you cannot. The bun
// has no price, so margin today is null however cleanly the box resolves.
const incomplete = marginsFor(boxOnBurgers, 0).find(m => m.menuItemId === 'a');
check('a targeted cost does not complete a recipe', incomplete?.today, null);
check('and the missing ingredient is still named', incomplete?.missing, ['Buns']);
check('while the drink beside it is unaffected',
  marginsFor(boxOnBurgers, 0).find(m => m.menuItemId === 'd')?.today?.contributionPerUnit, 30);

/* ------------------------------- when the period paid for itself (ADR-024) */
// Six tickets, each five burgers at Rs 100 with Rs 40 frozen on every line:
// Rs 500 of revenue and Rs 200 of ingredients, so Rs 300 of contribution each.
// Against Rs 1,000 of fixed costs the running total is 300 / 600 / 900 / 1200,
// so ticket 4 is the one that pays for the day. Every figure below is chosen so
// the crossing lands on a nameable ticket rather than near a boundary.
console.log('\nBreak-even crossing');

const crossTicket = (n: number, over: Partial<Order> = {}) => order({
  id: `x${n}`,
  orderNumber: String(n).padStart(2, '0'),
  sessionTicket: n,
  timestamp: T + n * 60_000,
  items: [line('a', 'Burger', 5, 100, 40)],
  subtotal: 500,
  total: 500,
  ...over,
});
const crossOrders = [1, 2, 3, 4, 5, 6].map(n => crossTicket(n));
const crossTotals = totalsFor(crossOrders);
const crossMix = salesMix(
  itemPerformance(crossOrders, [burger, drink], ALL),
  [burger, drink], [foodCategory, drinkCategory]);
const crossingOf = (
  orders: Order[],
  costs: CostSummary,
  scope: CostScope = 'range',
  mix: SalesMixEntry[] | null = crossMix,
) => breakEvenCrossing(orders, [burger, drink], costs, totalsFor(orders), scope, mix);

const fixedOnly = costsOf({ 'per-session': 1000 });
const plain = crossingOf(crossOrders, fixedOnly);
check('the crossing names a ticket', plain.order?.number, '04');
check('and the kitchen number beside it', plain.order?.sessionTicket, 4);
check('and when it happened', plain.order?.at, T + 4 * 60_000);
check('with the contribution banked by then', plain.contributionAt, 1200);
check('nothing left to cover', plain.remaining, 0);
check('every ticket carried a cost', plain.coverage, 1);
check('and it is not blocked', plain.blocked, undefined);

/* --- the regression: a crossing is a measurement and does not move -------- */
// This is the check that fails if a period average gets back into the
// contribution. Break-even revenue is a target and may move as the day's
// average sale changes; a crossing is a fact about a moment that has already
// happened, and an afternoon of trading must not slide it.
const afterFour = crossingOf(crossOrders.slice(0, 4), fixedOnly);
const afterSix = crossingOf(crossOrders, fixedOnly);
check('the crossing does not move as the day fills up', afterSix.order?.id, afterFour.order?.id ?? '');
check('nor does the moment it happened', afterSix.order?.at, afterFour.order?.at ?? 0);
check('nor the contribution banked by then', afterSix.contributionAt, afterFour.contributionAt ?? 0);
// The same said the other way: two more tickets change the period's totals
// completely, and the answer is identical.
check('totals moved underneath it', afterSix.contribution !== afterFour.contribution, true);

/* --- an uncosted ticket contributes nothing ------------------------------ */
// Ticket 2 has no frozen cost. Counting it at zero cost would give it Rs 500 of
// contribution — 300 / 800 / 1100 — and put the crossing at ticket 3, earlier
// than the truth and in the flattering direction (invariant 2). Skipping it
// gives 300 / — / 600 / 900 / 1200 and puts it at ticket 5, which is never
// earlier than the truth, so the screen can say "or earlier".
const withUncosted = [
  crossTicket(1),
  crossTicket(2, { items: [line('a', 'Burger', 5, 100)] }),
  crossTicket(3), crossTicket(4), crossTicket(5), crossTicket(6),
];
const uncostedRun = crossingOf(withUncosted, fixedOnly);
check('an uncosted ticket is skipped, not counted at zero', uncostedRun.order?.number, '05');
check('and the flattering answer is not given', uncostedRun.order?.number !== '03', true);
check('coverage says how much was left out', uncostedRun.coverage, 5 / 6);

/* --- the rates each move it, one at a time ------------------------------- */
// Rs 60 a ticket: contribution 240, so 240 / 480 / 720 / 960 / 1200 → ticket 5.
check('a per-ticket cost moves the crossing',
  crossingOf(crossOrders, costsOf({ 'per-session': 1000, 'per-order': 60 })).order?.number, '05');
// 20% of takings: 500 − 200 − 100 = 200 a ticket, so ticket 5 exactly covers it.
check('a share of takings moves it',
  crossingOf(crossOrders, costsOf({ 'per-session': 1000, 'per-revenue': 20 })).order?.number, '05');
// Rs 12 an item across five burgers is Rs 60 a ticket: the same as above.
check('an untargeted per-item cost moves it',
  crossingOf(crossOrders, costsOf({ 'per-session': 1000, 'per-unit': 12 })).order?.number, '05');

/* --- ADR-022 flows through: a targeted cost reaches only its items -------- */
const boxOnBurger = costSummary([
  cost({ id: 'x-fixed', amount: 1000, basis: 'per-session' }),
  cost({
    id: 'x-box', amount: 12, basis: 'per-unit',
    appliesTo: { kind: 'items', ids: ['a'] },
  }),
]);
const boxOnDrink = costSummary([
  cost({ id: 'x-fixed', amount: 1000, basis: 'per-session' }),
  cost({
    id: 'x-lid', amount: 12, basis: 'per-unit',
    appliesTo: { kind: 'items', ids: ['d'] },
  }),
]);
check('a cost targeted at what sold moves the crossing',
  crossingOf(crossOrders, boxOnBurger).order?.number, '05');
check('a cost targeted at what did not sell does not',
  crossingOf(crossOrders, boxOnDrink).order?.number, '04');

/* --- a deal charges its components ---------------------------------------- */
// itemPerformance credits a deal's components with the units they represent and
// salesMix is built from that, so the crossing has to charge them the same way
// or the two would disagree about the same deal.
const mealDeal: MenuItem = {
  id: 'meal', name: 'Meal deal', price: 220, showInOrderMode: true, category: 'Deals',
  dealItems: [{ menuItemId: 'a', name: 'Burger', quantity: 2 }],
};
const dealOrder = order({
  id: 'deal1',
  items: [{ ...line('meal', 'Meal deal', 3, 220, 90), dealItems: mealDeal.dealItems }],
});
check('a deal charges the items inside it',
  perUnitChargeOf(dealOrder, [burger, mealDeal], id => (id === 'a' ? 12 : 0)), 12 * 2 * 3);
check('and a plain line charges itself',
  perUnitChargeOf(crossTicket(1), [burger], id => (id === 'a' ? 12 : 0)), 60);
check('an item the cost does not name is charged nothing',
  perUnitChargeOf(crossTicket(1), [burger], () => 0), 0);

/* --- ADR-013: what the session owes, and what the event does -------------- */
// From a session scope the event's Rs 500 is held back, so only Rs 1,000 has to
// be covered and ticket 4 does it. From the event's own scope all Rs 1,500 is
// owed, and that takes until ticket 5.
const withEvent = costsOf({ 'per-session': 1000, 'per-event': 500 });
const crossInSession = crossingOf(crossOrders, withEvent, 'session');
check('a session crosses on its own costs', crossInSession.order?.number, '04');
check('and is told what the event is holding', crossInSession.heldEventCosts, 500);
check('which is not in what it had to cover', crossInSession.fixedCosts, 1000);
const crossAsEvent = crossingOf(crossOrders, withEvent, 'event');
check('the event owes all of it', crossAsEvent.fixedCosts, 1500);
check('so it crosses later', crossAsEvent.order?.number, '05');
check('and holds nothing back', crossAsEvent.heldEventCosts, 0);

/* --- a void moves it on --------------------------------------------------- */
// Voiding the ticket that caused the crossing must hand it to the next one
// (invariant 5), not leave it pointing at an order that no longer counts.
const voidedFour = crossOrders.map(o =>
  (o.id === 'x4' ? { ...o, voidedAt: T + 9 * 60_000, voidReason: 'walked off' } : o));
check('voiding the crossing ticket moves it on',
  crossingOf(voidedFour, fixedOnly).order?.number, '05');

/* --- every blocked reason is reachable ------------------------------------ */
check('no fixed costs, nothing to cross',
  crossingOf(crossOrders, costsOf({ 'per-unit': 10 })).blocked, BREAK_EVEN_BLOCKED.noFixedCosts);
check('no costed ticket in the period',
  crossingOf(
    [crossTicket(1, { items: [line('a', 'Burger', 5, 100)] })], fixedOnly,
  ).blocked, BREAK_EVEN_BLOCKED.noCostedSales);
const notThereYet = crossingOf(crossOrders, costsOf({ 'per-session': 100_000 }));
check('a day that has not got there yet', notThereYet.blocked, BREAK_EVEN_BLOCKED.notYet);
check('and says how far there is to go', notThereYet.remaining, 100_000 - 1800);
check('with no ticket named', notThereYet.order, null);
// Rs 200 an item over five items is Rs 1,000 a ticket against Rs 300 of margin:
// the running total falls, and no volume ever covers anything.
check('a menu that never will',
  crossingOf(crossOrders, costsOf({ 'per-session': 1000, 'per-unit': 200 })).blocked,
  BREAK_EVEN_BLOCKED.negativeContribution);

/* ---------------------------------------------------- the finance table */
// Two days of one market. Saturday takes three tickets and Sunday two, each
// ticket five burgers at Rs 100 with Rs 40 frozen on the line — so Rs 500 of
// revenue and Rs 300 of contribution per ticket, as above.
//
// Costs: Rs 400 logged against Saturday, Rs 200 against Sunday, and a Rs 900
// pitch fee against the market itself.
console.log('\nFinance rows');

const satSession: TradingSession = {
  id: 'sat', name: 'Saturday', status: 'ended', startedAt: T, endedAt: T + 5 * HOUR,
  ticketCounter: 3, pausedMs: 0, eventId: 'mkt',
};
const sunSession: TradingSession = {
  id: 'sun', name: 'Sunday', status: 'ended', startedAt: T + 24 * HOUR,
  endedAt: T + 29 * HOUR, ticketCounter: 2, pausedMs: 0, eventId: 'mkt',
};
const marketEvent = { id: 'mkt', name: 'Winter Market', sessions: [satSession, sunSession] };

const finOrders = [
  ...[1, 2, 3].map(n => crossTicket(n, { id: `sat${n}`, sessionId: 'sat' })),
  ...[4, 5].map(n => crossTicket(n, { id: `sun${n}`, sessionId: 'sun' })),
];
const finCosts = [
  cost({ id: 'f-sat', amount: 400, basis: 'per-session', sessionId: 'sat' }),
  cost({ id: 'f-sun', amount: 200, basis: 'per-session', sessionId: 'sun' }),
  cost({ id: 'f-pitch', amount: 900, basis: 'per-event', eventId: 'mkt' }),
];
const finRows = financeRows({
  sessions: [satSession, sunSession],
  event: marketEvent,
  orders: finOrders,
  costs: finCosts,
  menuItems: [burger, drink],
  mix: null,
});

check('a row per session, and one for the market', finRows.map(r => r.id), ['sat', 'sun', 'mkt']);
check('and each says what it is', finRows.map(r => r.kind), ['session', 'session', 'event']);

const sat = finRows[0];
const sun = finRows[1];
const market = finRows[2];

// Saturday: three tickets of Rs 500. Its own Rs 400 is what it has to cover;
// the pitch fee is the market's and is held (ADR-013).
check('Saturday takings', sat.totals.netRevenue, 1500);
check('Saturday covers its own costs only', sat.operatingCosts, 400);
check('and is told what the market holds', sat.heldEventCosts, 900);
check('Sunday covers its own', sun.operatingCosts, 200);
check('and is told the same', sun.heldEventCosts, 900);

// The market owes all three: 400 + 200 + 900.
check('the market takes both days', market.totals.netRevenue, 2500);
check('and owes every cost', market.operatingCosts, 1500);
check('holding nothing back', market.heldEventCosts, 0);

// The property that matters: the pitch fee is charged once. Summing the session
// rows and the event row would double it, which is why the sessions hold rather
// than share — and why heldEventCosts is a separate field and not an addend.
check('the pitch fee is in no session row',
  sat.operatingCosts + sun.operatingCosts, 600);
check('and the market row is not the sum of the sessions',
  market.operatingCosts - (sat.operatingCosts + sun.operatingCosts), 900);

// Net profit: Saturday 1500 − 600 ingredients − 400 = 500.
check('Saturday net profit', sat.netProfit, 500);
check('and its margin', sat.netMarginPct, (500 / 1500) * 100);
// The market: 2500 − 1000 − 1500 = 0.
check('the market barely covers itself', market.netProfit, 0);

// Each row crosses on its own costs. Saturday needs Rs 400 and banks Rs 300 a
// ticket, so ticket 2. The market needs Rs 1,500 and takes until ticket 5.
check('Saturday crosses at its second ticket', sat.crossing.order?.number, '02');
check('the market crosses at the fifth', market.crossing.order?.number, '05');
check('and the market crossing knows nothing is held', market.crossing.heldEventCosts, 0);

// Invariant 2 at the row level: a period whose ingredients are unknown has no
// profit, rather than a profit computed by subtracting a known cost from a
// revenue whose cost is not known.
const uncostedRows = financeRows({
  sessions: [satSession],
  orders: [crossTicket(1, { id: 'u1', sessionId: 'sat', items: [line('a', 'Burger', 5, 100)] })],
  costs: [cost({ id: 'f-sat', amount: 400, basis: 'per-session', sessionId: 'sat' })],
  menuItems: [burger],
  mix: null,
});
check('no costed sale, no profit figure', uncostedRows[0].netProfit, null);
check('and no margin either', uncostedRows[0].netMarginPct, null);
check('though the takings are still reported', uncostedRows[0].totals.netRevenue, 500);

// A date scope gives orders outside any session a row of their own, rather than
// guessing them into one by timestamp (invariant 4).
const looseRows = financeRows({
  sessions: [satSession],
  orders: [...finOrders.slice(0, 3), crossTicket(9, { id: 'loose', sessionId: undefined })],
  costs: finCosts,
  menuItems: [burger],
  mix: null,
  includeUnassigned: true,
});
check('orders in no session get their own row', looseRows.map(r => r.id), ['sat', 'unassigned']);
check('and are not swept into the session', looseRows[0].totals.orders, 3);
check('the loose row carries its own takings', looseRows[1].totals.netRevenue, 500);
// Without the flag they are simply absent — an event scope has no business
// showing orders that belong to no session in it.
check('and are absent when not asked for',
  financeRows({
    sessions: [satSession], orders: [...finOrders.slice(0, 3), crossTicket(9, { id: 'loose', sessionId: undefined })],
    costs: finCosts, menuItems: [burger], mix: null,
  }).length, 1);

/* ---------------------------------------- what a table shows, and hides */
// The two rules the three analytics tables rest on, checked as functions so
// that 1C-iv inherits them rather than reimplementing them per table.
console.log('\nTable columns');

interface FauxRow { name: string; sold: number; takings: number | null }
const fauxColumns: DataColumn<FauxRow>[] = [
  { id: 'sold', label: 'Sold', value: r => r.sold },
  { id: 'takings', label: 'Takings', value: r => r.takings, money: true },
  { id: 'name', label: 'Name', value: r => r.name, align: 'left' },
];

// ADR-019: money is hidden, quantities are not. A locked till still has to
// answer "how many" — that is the whole difference between hiding a column and
// hiding the screen.
check('every column shows when nothing is hidden', visibleColumns(fauxColumns, false).length, 3);
const locked = visibleColumns(fauxColumns, true);
check('a money column is dropped under the lock', locked.map(c => c.id), ['sold', 'name']);
check('and a quantity column is not', locked.some(c => c.id === 'sold'), true);

// Invariant 2, at the last layer it can be broken at. The engine keeps "no cost
// on file" and "cost of nothing" apart the whole way here; a table that renders
// null as 0 throws that away in the final inch, and reports the flattering
// number on exactly the rows nobody can check.
check('an unknown renders as a dash', renderCell(null), '—');
check('and is not confused with zero', renderCell(0, n => `Rs ${n}`), 'Rs 0');
check('a known value is formatted', renderCell(1200, n => `Rs ${n}`), 'Rs 1200');
check('an unformatted value still prints', renderCell('Saturday'), 'Saturday');
check('and an unknown ignores the formatter', renderCell(null, n => `Rs ${n}`), '—');

/* ------------------------------------------------------------ cost basis */
// Each basis totals on its own and touches no other. The amounts are chosen so
// that any leak between them shows up as a wrong figure rather than a right one
// reached by accident: 100, 200, 4, 12 and 18 share no sums.
console.log('\nCost basis');
const eachBasis = costSummary([
  cost({ id: 'c1', amount: 100, basis: 'per-session' }),
  cost({ id: 'c2', amount: 200, basis: 'per-event', eventId: 'e1' }),
  cost({ id: 'c3', amount: 4, basis: 'per-order' }),
  cost({ id: 'c4', amount: 12, basis: 'per-unit' }),
  cost({ id: 'c5', amount: 18, basis: 'per-revenue' }),
]);
check('per-session in isolation', eachBasis.byBasis['per-session'], 100);
check('per-event in isolation', eachBasis.byBasis['per-event'], 200);
check('per-order in isolation', eachBasis.byBasis['per-order'], 4);
check('per-unit in isolation', eachBasis.byBasis['per-unit'], 12);
check('per-revenue in isolation', eachBasis.byBasis['per-revenue'], 18);
// The rates are not money yet, so they are not in the money total: 100 + 200.
check('committed rupees exclude the rates', eachBasis.total, 300);
check('every entry counted', eachBasis.entries, 5);

// Two costs on the same basis do add — within a basis the unit is the same.
const sameBasis = costSummary([
  cost({ id: 'c1', amount: 4, basis: 'per-order' }),
  cost({ id: 'c2', amount: 2, basis: 'per-order' }),
]);
check('same basis adds', sameBasis.byBasis['per-order'], 6);
check('and still is not rupees committed', sameBasis.total, 0);

/* -------------------------------------------------- the fixed/variable migration */
// Everything written before Phase 1A becomes per-session, including the rows
// filed as `variable` — inferring a basis from a cost's name would invent
// information and change a figure the shop has already read. The `variable`
// ones are marked for re-filing instead.
console.log('\nCost migration');
const migratedRow = costEntryFromRow({
  id: 'c-old', session_id: 's1', event_id: null, amount: 200, note: 'boxes',
  kind: 'variable', basis: 'per-session', timestamp: T,
});
check('a variable row lands on per-session', migratedRow.basis, 'per-session');
check('and keeps what it used to say', migratedRow.kind, 'variable');
check('and is flagged for re-filing', needsRefiling(migratedRow), true);

const fixedRow = costEntryFromRow({
  id: 'c-old2', session_id: 's1', amount: 1000, note: 'pitch',
  kind: 'fixed', basis: 'per-session', timestamp: T,
});
check('a fixed row lands on per-session too', fixedRow.basis, 'per-session');
check('and is left alone', needsRefiling(fixedRow), false);

// Re-filed, it stops asking: the basis is no longer the one it was handed.
check('re-filing clears the flag', needsRefiling({ ...migratedRow, basis: 'per-order' }), false);
// A row written since the migration carries no kind at all.
check('a new row has no kind', costEntryFromRow({
  id: 'c-new', amount: 4, note: 'bags', kind: '', basis: 'per-order', timestamp: T,
}).kind, undefined);
check('and is never flagged', needsRefiling(costEntryFromRow({
  id: 'c-new', amount: 4, note: 'bags', kind: '', basis: 'per-order', timestamp: T,
})), false);

/* --------------------------------------------- costs through save and load */
// `CostEntry.eventId` had no column: it was written to state, never to SQLite,
// and every event-level cost came back after a restart as a cost belonging to
// nothing. This is the mapping both directions use, so a column that only one
// side knows about fails here.
console.log('\nCost round trip');
const eventCost = cost({
  id: 'c-evt', eventId: 'evt-1', amount: 3000, note: 'pitch for the market',
  basis: 'per-event',
});
const columns = [...COST_ENTRY_COLUMNS];
const written = costEntryToRow(eventCost);
const readBack = costEntryFromRow(
  Object.fromEntries(columns.map((name, i) => [name, written[i]])),
);
check('event id survives the round trip', readBack.eventId, 'evt-1');
check('basis survives it', readBack.basis, 'per-event');
check('amount survives it', readBack.amount, 3000);
check('note survives it', readBack.note, 'pitch for the market');
check('session id stays absent', readBack.sessionId, undefined);
// Field by field above, then the whole thing, so a column added to one side
// and not the other is caught even when nobody thought to check it by name.
// Keys are sorted because `check` compares JSON and the two are built in
// different orders, which is not a difference about the data.
const sortKeys = (o: object) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).sort(
    ([a], [b]) => a.localeCompare(b)));
check('the whole entry is unchanged', sortKeys(readBack), sortKeys(eventCost));
// And it is still findable as the event's, which is the point of storing it.
check('and it is found by its event', costsForEvent([readBack], 'evt-1', new Set()).length, 1);

// A per-event cost whose event went missing is demoted rather than thrown at —
// the app has to open. The write side refuses it instead.
const eventless = costEntryFromRow({
  id: 'c-orphan', event_id: null, amount: 3000, note: 'pitch',
  kind: '', basis: 'per-event', timestamp: T,
});
check('an eventless per-event row is demoted', eventless.basis, 'per-session');
check('per-event without an event is incoherent',
  costEntryIsCoherent({ ...eventCost, eventId: undefined }), false);
check('and with one it is fine', costEntryIsCoherent(eventCost), true);

/* ------------------------------------ a per-unit cost that names its items */
// ADR-022. Both shapes go through the same column, so both are checked whole
// as well as field by field — a column added to one side of the mapping and not
// the other is the exact failure `eventId` had for a whole phase.
console.log('\nCost target round trip');

const boxCost = cost({
  id: 'c-box', amount: 12, note: 'burger boxes', basis: 'per-unit',
  appliesTo: { kind: 'items', ids: ['burger', 'cheeseburger'] },
});
const boxBack = costEntryFromRow(
  Object.fromEntries(columns.map((name, i) => [name, costEntryToRow(boxCost)[i]])),
);
check('an items target survives the round trip', boxBack.appliesTo, { kind: 'items', ids: ['burger', 'cheeseburger'] });
check('with its basis', boxBack.basis, 'per-unit');
check('and the whole entry is unchanged', sortKeys(boxBack), sortKeys(boxCost));

const catCost = cost({
  id: 'c-cat', amount: 3, note: 'lids', basis: 'per-unit',
  appliesTo: { kind: 'category', id: 'cat-drinks' },
});
const catBack = costEntryFromRow(
  Object.fromEntries(columns.map((name, i) => [name, costEntryToRow(catCost)[i]])),
);
check('a category target survives the round trip', catBack.appliesTo, { kind: 'category', id: 'cat-drinks' });
check('and the whole entry is unchanged', sortKeys(catBack), sortKeys(catCost));

// Absent means every item and is the only reading that cannot silently shrink a
// figure. An empty id list is a different claim — these items, of which there
// are none — and is preserved rather than normalised into absence.
const untargeted = cost({ id: 'c-all', amount: 5, note: 'napkins', basis: 'per-unit' });
const untargetedBack = costEntryFromRow(
  Object.fromEntries(columns.map((name, i) => [name, costEntryToRow(untargeted)[i]])),
);
check('no target stays absent', untargetedBack.appliesTo, undefined);
const emptyIds = cost({
  id: 'c-none', amount: 5, note: 'nothing', basis: 'per-unit',
  appliesTo: { kind: 'items', ids: [] },
});
const emptyBack = costEntryFromRow(
  Object.fromEntries(columns.map((name, i) => [name, costEntryToRow(emptyIds)[i]])),
);
check('an empty id list is not absence', emptyBack.appliesTo, { kind: 'items', ids: [] });

// A target only means something on per-unit. The write side refuses it; the
// load path drops it, because a shop with one malformed row still has to open.
for (const basis of ['per-session', 'per-event', 'per-order', 'per-revenue'] as CostBasis[]) {
  check(`${basis} with a target is incoherent`, costEntryIsCoherent(cost({
    id: 'c-bad', basis, amount: 10,
    eventId: basis === 'per-event' ? 'evt-1' : undefined,
    appliesTo: { kind: 'items', ids: ['burger'] },
  })), false);
}
check('per-unit with a target is fine', costEntryIsCoherent(boxCost), true);
const demoted = costEntryFromRow({
  id: 'c-demote', session_id: null, event_id: null, amount: 10, note: 'bags',
  kind: '', basis: 'per-order', applies_to: '{"kind":"items","ids":["burger"]}', timestamp: T,
});
check('the load path drops it rather than throwing', demoted.appliesTo, undefined);
check('and keeps the basis it was filed under', demoted.basis, 'per-order');
// Rows an older build wrote, and rows a newer one did. Everything unreadable
// reads as absent, which means every item — never as a target of nothing.
check('unparseable JSON reads as absent', parseCostAppliesTo('{not json'), undefined);
check('an unknown kind reads as absent', parseCostAppliesTo('{"kind":"supplier","id":"x"}'), undefined);
check('a null column reads as absent', parseCostAppliesTo(null), undefined);

/* ------------------------------------------------------------- void rate */
// Three live orders worth 1000 and one voided worth 200.
console.log('\nVoid rate');
const voidOrders = [
  order({ id: '1', items: [line('a', 'Burger', 5, 100)], subtotal: 500 }),
  order({ id: '2', items: [line('a', 'Burger', 5, 100)], subtotal: 500 }),
  order({ id: '3', items: [line('a', 'Burger', 0, 100)], subtotal: 0 }),
  order({ id: '4', items: [line('a', 'Burger', 2, 100)], subtotal: 200, voidedAt: T + 1 }),
];
const v = voidStats(voidOrders);
check('voided count', v.voided, 1);
check('by count %', v.byCountPct, 25);
check('voided value', v.voidedValue, 200);
check('by value %', v.byValuePct, (200 / 1200) * 100);

/* -------------------------------------------------------- attachment rate */
// A appears in all four baskets, B in two of them, both together twice.
// Expected co-occurrence by chance = (4/4)(2/4)×4 = 2, and they occur together
// twice — so lift is exactly 1: B rides along with A, it is not drawn by it.
console.log('\nAttachment');
const basket = (id: string, ids: string[]) =>
  order({ id, items: ids.map(i => line(i, i.toUpperCase(), 1, 100)) });
const pairs = attachmentPairs(
  [basket('1', ['a', 'b']), basket('2', ['a', 'b']), basket('3', ['a', 'c']), basket('4', ['a'])],
  [{ id: 'a', name: 'A', price: 100, showInOrderMode: true, category: 'Food' },
   { id: 'b', name: 'B', price: 100, showInOrderMode: true, category: 'Food' },
   { id: 'c', name: 'C', price: 100, showInOrderMode: true, category: 'Food' }],
  ALL,
);
check('one pair clears the threshold', pairs.length, 1);
check('orders together', pairs[0].together, 2);
check('A → B attachment %', pairs[0].attachmentPct, 50);
check('B → A attachment %', pairs[0].reverseAttachmentPct, 100);
check('lift is coincidence', pairs[0].lift, 1);

/* --------------------------------------------------------------- food cost */
// Opening 5000 + purchases 2000 − closing 4000 = 3000 actually consumed,
// against 400 the recipes account for: 2600 unexplained.
console.log('\nFood cost');
const snapshots: InventorySnapshot[] = [
  { date: localDay(T - 48 * HOUR), stockItemId: 's1', quantity: 100, unitCost: 50, value: 5000 },
];
const movements: StockMovement[] = [
  { id: 'm1', stockItemId: 's1', delta: 40, resulting: 140, reason: 'added', totalCost: 2000, timestamp: T + HOUR },
];
const stock: StockItem[] = [
  { id: 's1', name: 'Mince', quantity: 80, unit: 'kg', lowStockThreshold: 10, costPerUnit: 50 },
];
// The window opens before the ledger's only line — a +40 that left 140 behind,
// so 100 was already on the shelf. Reconstructed rather than assumed empty.
const window = { start: T - 24 * HOUR, end: T + 100 * HOUR, label: 'window' };
const fc = foodCost(beTotals, movements, snapshots, stock, window, T + 50 * HOUR);
check('opening reconstructed from the ledger', fc.openingValue, 5000);
check('purchases', fc.purchases, 2000);
check('closing value (on the shelf)', fc.closingValue, 4000);
check('actual food cost', fc.actual, 3000);
check('theoretical food cost', fc.theoretical, 400);
check('variance', fc.variance, 2600);
check('estimated until stock is counted', fc.basis, 'ledger');

// All time reaches back past every record, and still answers: the same
// reconstruction applies, so the figure does not collapse to a nonsense
// negative just because the scope is wide.
const allTime = foodCost(beTotals, movements, snapshots, stock, ALL, T + 100 * HOUR);
check('all-time opening', allTime.openingValue, 5000);
check('all-time actual is available', allTime.actual, 5000 + 2000 - 4000);

// A ledger that starts from nothing reconstructs a genuinely empty shelf.
const fromScratch = foodCost(
  beTotals,
  [{ id: 'z', stockItemId: 's1', delta: 100, resulting: 100, reason: 'added', totalCost: 5000, timestamp: T }],
  [], stock, ALL, T + 100 * HOUR);
check('an empty shelf stays empty', fromScratch.openingValue, 0);

// Neither ledger nor snapshot reaches the window: no figure, and it says why.
const orphan = foodCost(
  beTotals, [], [], stock,
  { start: T + 2 * HOUR, end: T + 100 * HOUR, label: 'orphan' }, T + 50 * HOUR);
check('no anchor, no figure', orphan.actual, null);
check('and it says why', typeof orphan.blocked, 'string');

/* --------------------------------------------- one definition of a purchase */
// `stockPurchasesValue` counted `added` and `packet`; `foodCost` kept its own
// loop and counted `correction` as well. The same delivery was therefore two
// different numbers on the same screen, and nothing said which to believe.
//
// A purchase is a receipt (ADR-014). This ledger has both receipts and a
// correction, and the correction is the one that used to make them differ: it
// has no cost of its own, so it was valued at today's cost per unit — 5 × 50 =
// Rs 250 of outlay that never happened.
console.log('\nPurchases — a purchase is a receipt');
const withCorrection: StockMovement[] = [
  { id: 'p1', stockItemId: 's1', delta: 40, resulting: 140, reason: 'added', totalCost: 2000, timestamp: T + HOUR },
  { id: 'p2', stockItemId: 's1', delta: 20, resulting: 160, reason: 'packet', totalCost: 500, timestamp: T + 2 * HOUR },
  { id: 'p3', stockItemId: 's1', delta: 5, resulting: 165, reason: 'correction', timestamp: T + 3 * HOUR },
];
const purchaseWindow = { start: T, end: T + 10 * HOUR, label: 'purchases' };
const directly = stockPurchasesValue(withCorrection, stock, purchaseWindow.start, purchaseWindow.end);
const throughFoodCost = foodCost(
  beTotals, withCorrection, [], stock, purchaseWindow, T + 50 * HOUR).purchases;
check('receipts only', directly, 2500);
check('food cost agrees exactly', throughFoodCost, directly);
check('the correction is not an outlay', directly, 2500);

/* ------------------------------------------------- an undone delivery (1B) */
/*
 * The regression this phase exists for.
 *
 * Reversals used to be written two ways. `undoMovement` appended its
 * compensating line and marked both rows `reversed`; `reverseStockChanges`
 * posted a plain negative `correction` and marked nothing. Every purchase
 * figure skips `reversed` rows, so a delivery undone through the second path
 * left its original `added` still counted while the line cancelling it counted
 * as nothing — and after ADR-014 made a correction definitively not a purchase,
 * the compensating line *could* not cancel it. The shelf was right and the
 * books were wrong, in the direction that overstates outlay.
 *
 * Both paths now build the same line through `buildMovement` and post it
 * through `postMovements`, so what is checked below is the one thing they share
 * rather than two implementations that happen to agree.
 */
console.log('\nAn undone delivery — the regression');

const mince = stock[0];
const DELIVERY = 8000;
const stamp = (m: StockMovement, over: Partial<StockMovement>): StockMovement => ({ ...m, ...over });

// Rs 8,000 of mince arrives: 80 on the shelf becomes 180.
const delivery = stamp(buildMovement(mince, 100, 'added', 'Delivery'), {
  id: 'd1', totalCost: DELIVERY, timestamp: T + HOUR,
});
const received = postMovements([], [delivery]);

/** A reversal, as `reverseStockChanges` now builds one, whichever path called it. */
const reversalOf = (original: StockMovement, id: string, ts: number): StockMovement => stamp(
  buildMovement({ ...mince, quantity: original.resulting }, -original.delta, 'reversal', 'Undone'),
  { id, referenceType: 'movement', referenceId: original.id, timestamp: ts },
);

// Path one: the ledger's own undo, from stock history.
const undoneByLedger = postMovements(received, [reversalOf(delivery, 'r1', T + 2 * HOUR)]);
// Path two: the order/stock path, which used to post an unmarked correction.
const undoneByStock = postMovements(received, [reversalOf(delivery, 'r2', T + 2 * HOUR)]);

// Restoring it duplicates the original's meaning rather than reversing the
// reversal: same reason, same cost, a live line of its own. The undone pair
// stays netted out, so this is counted once and not twice.
const restored = postMovements(undoneByLedger, [stamp(
  buildMovement({ ...mince, quantity: 80 }, 100, delivery.reason, 'Restored'),
  {
    id: 'd2', referenceType: 'movement', referenceId: delivery.id,
    unitCost: delivery.unitCost, totalCost: delivery.totalCost, timestamp: T + 3 * HOUR,
  },
)]);

const led = { start: T, end: T + 10 * HOUR, label: 'ledger' };
const spent = (ms: StockMovement[]) => stockPurchasesValue(ms, stock, led.start, led.end);
const spentViaFoodCost = (ms: StockMovement[]) =>
  foodCost(beTotals, ms, [], stock, led, T + 50 * HOUR).purchases;

check('a reversal marks itself', buildMovement(mince, -100, 'reversal').reversed, true);
check('a correction does not', buildMovement(mince, 5, 'correction').reversed, undefined);
check('received: counted once', spent(received), DELIVERY);
check('received: food cost agrees', spentViaFoodCost(received), DELIVERY);
check('undone via the ledger: nothing', spent(undoneByLedger), 0);
check('undone via stock: nothing', spent(undoneByStock), 0);
check('both undo paths agree', spent(undoneByStock), spent(undoneByLedger));
check('undone: food cost agrees', spentViaFoodCost(undoneByLedger), 0);
check('the original is marked too', undoneByLedger.find(m => m.id === 'd1')?.reversed, true);
check('restored: counted once, not twice', spent(restored), DELIVERY);
check('restored: food cost agrees', spentViaFoodCost(restored), DELIVERY);

/* ----------------------------------------------------------- the orphan */
// The ledger caps at 20,000 lines (ADR-001), and a trim drops the oldest — so
// a reversal can outlive the row it reverses. This is why the filter reads a
// flag on both halves instead of matching a negative row against a prior
// positive one: with nothing left to match, an inferring rule sees a live line.
console.log('\nAn orphaned reversal');
const trimmed = [
  reversalOf(delivery, 'r3', T + 2 * HOUR),
  stamp(buildMovement(mince, 20, 'added', 'Later'), { id: 'd3', totalCost: 900, timestamp: T + 4 * HOUR }),
];
check('the orphan is still excluded', effectiveMovements(trimmed).length, 1);
check('and the live receipt survives', effectiveMovements(trimmed)[0].id, 'd3');
check('only the live receipt is spending', spent(trimmed), 900);

/* ------------------------------------------------- levels are unaffected */
// Convention 6 and ADR-017: effective for economics, every row for levels. A
// reversal genuinely moved the shelf, and `resulting` records where it left it.
console.log('\nLevels read every row');
const levelAt = (ms: StockMovement[], at: number) => ledgerLevelsAt(ms, at).get('s1') ?? null;
check('after the delivery', levelAt(received, T + 10 * HOUR), 180);
check('after the undo', levelAt(undoneByLedger, T + 10 * HOUR), 80);
check('after the restore', levelAt(restored, T + 10 * HOUR), 180);
check('a full cycle returns to where it was', levelAt(restored, T + 10 * HOUR), levelAt(received, T + 10 * HOUR));
// And the reason the filter must not be applied here: at 1.5h the shelf really
// held 180, and a filtered ledger would report the 80 it started from.
check('the shelf at 1.5h', levelAt(restored, T + 1.5 * HOUR), 180);
check('what the filter would have said', levelAt(effectiveMovements(restored), T + 1.5 * HOUR), 80);

/* --------------------------------------- a correction is still a correction */
// The two reasons exist to be told apart. A genuine count is not bookkeeping:
// it survives the filter and still reaches shrinkage, which is the finding.
console.log('\nA correction is still a correction');
const counting = [stamp(
  buildMovement({ ...mince, quantity: 80 }, -6, 'stocktake', 'Saturday count'),
  { id: 'sc1', timestamp: T + 4 * HOUR },
)];
check('the count is not marked', counting[0].reversed, undefined);
check('it survives the filter', effectiveMovements(counting).length, 1);
check('and reaches shrinkage', shrinkageValue(counting, stock, led).variance, 6 * 50);
// Undone, it is a finding thrown away, and stops being counted as one.
const countUndone = postMovements(counting, [reversalOf(counting[0], 'r4', T + 5 * HOUR)]);
check('an undone count is no longer a finding', shrinkageValue(countUndone, stock, led).variance, 0);
check('and the shelf still remembers it', levelAt(countUndone, T + 4.5 * HOUR), 74);

/* -------------------------------------------------------- an undone void */
// Voiding sets `voidedAt`; its undo restores the whole order list from before
// the void, so there is no separate flag to forget. Checked rather than assumed.
console.log('\nAn undone void');
const soldTicket = order({ id: 'v1', subtotal: 500, total: 500, items: [line('a', 'A', 1, 500)] });
const voidedTicket = order({ ...soldTicket, voidedAt: T + HOUR, voidReason: 'Wrong order' });
check('a void is counted', voidStats([voidedTicket]).voided, 1);
check('an undone void is not', voidStats([soldTicket]).voided, 0);
check('and the ticket is live again', voidStats([soldTicket]).live, 1);
check('leaving void stats where they started', voidStats([soldTicket]).byCountPct, 0);

/* -------------------------------------- food cost — the ledger beats a snapshot */
// Mince ran 100 → 60 before the window opened. The morning's snapshot still
// claims 100 on the shelf; the ledger knows better, and is used.
console.log('\nFood cost — ledger anchoring');
const shelf: StockMovement[] = [
  { id: 'a', stockItemId: 's1', delta: -40, resulting: 60, reason: 'sold', timestamp: T - 2 * HOUR },
  { id: 'b', stockItemId: 's1', delta: 40, resulting: 100, reason: 'added', totalCost: 2000, timestamp: T + HOUR },
  { id: 'c', stockItemId: 's1', delta: -20, resulting: 80, reason: 'sold', timestamp: T + 2 * HOUR },
];
const session = { start: T - HOUR, end: T + 3 * HOUR, label: 'session' };
const replayed = foodCost(beTotals, shelf, snapshots, stock, session, T + 50 * HOUR);
check('opening replayed from the ledger', replayed.openingValue, 60 * 50);
check('closing replayed from the ledger', replayed.closingValue, 80 * 50);
check('purchases inside the window', replayed.purchases, 2000);
check('actual', replayed.actual, 3000 + 2000 - 4000);
check('still an estimate', replayed.basis, 'ledger');

// An item whose ledger begins after the window opened started from the level
// its first movement stepped away from — not from nothing.
const early = foodCost(
  beTotals, shelf, [], stock,
  { start: T - 3 * HOUR, end: T + 3 * HOUR, label: 'early' }, T + 50 * HOUR);
check('level before the first movement', early.openingValue, (60 + 40) * 50);

// Counting stock changes nothing about the arithmetic and everything about the
// confidence: the count writes a correcting movement already inside the sum.
const counted = foodCost(
  beTotals,
  [...shelf, { id: 'd', stockItemId: 's1', delta: -2, resulting: 78, reason: 'stocktake', timestamp: T + 2.5 * HOUR }],
  snapshots, stock, session, T + 50 * HOUR,
);
check('basis upgrades to counted', counted.basis, 'counted');
check('and records when', counted.countedAt, T + 2.5 * HOUR);
check('the count lands in closing stock', counted.closingValue, 78 * 50);
check('and moves the variance', counted.variance, (3000 + 2000 - 3900) - 400);

/* --------------------------------------------------------------- turnover */
// COGS 400 over an average stock value of 2000 is a fifth of a turn.
console.log('\nInventory turnover');
const day = (offset: number) => localDay(T + offset * 24 * HOUR);
const turn = inventoryTurnover(
  beTotals,
  [
    { date: day(0), stockItemId: 's1', quantity: 20, unitCost: 50, value: 1000 },
    { date: day(1), stockItemId: 's1', quantity: 60, unitCost: 50, value: 3000 },
  ],
  stock,
  { start: T - HOUR, end: T + 72 * HOUR, label: 'window' },
);
check('average inventory', turn.averageInventory, 2000);
check('turns', turn.turns, 0.2);

/* -------------------------------------------------------------- stockouts */
// The ledger dips to zero twice. The run of zeroes in between is one stockout,
// not three — only the crossing counts.
console.log('\nStockouts');
const ledger: StockMovement[] = [
  { id: '1', stockItemId: 's1', delta: -5, resulting: 5, reason: 'sold', timestamp: T + 1 },
  { id: '2', stockItemId: 's1', delta: -5, resulting: 0, reason: 'sold', timestamp: T + 2 },
  { id: '3', stockItemId: 's1', delta: 0, resulting: 0, reason: 'sold', timestamp: T + 3 },
  { id: '4', stockItemId: 's1', delta: 10, resulting: 10, reason: 'added', timestamp: T + 4 },
  { id: '5', stockItemId: 's1', delta: -10, resulting: 0, reason: 'sold', timestamp: T + 5 },
  { id: '6', stockItemId: 's2', delta: -1, resulting: 9, reason: 'sold', timestamp: T + 6 },
];
const outs = stockoutStats(ledger, [
  ...stock,
  { id: 's2', name: 'Buns', quantity: 9, unit: 'pcs', lowStockThreshold: 2, costPerUnit: 10 },
], [{ id: 'e1', menuItemId: 'a', menuItemName: 'Burger', quantity: 3, timestamp: T + 2 }] as OversellEvent[], ALL);
check('items that ran out', outs.itemsOut, 1);
check('items that moved at all', outs.itemsTracked, 2);
check('stockout rate %', outs.ratePct, 50);
check('crossings, not zero rows', outs.occasions, 2);
check('units sold beyond stock', outs.oversoldUnits, 3);

/* ------------------------------------------------------------- dead stock */
console.log('\nDead stock');
const dead = deadStock(
  [...stock, { id: 's2', name: 'Buns', quantity: 9, unit: 'pcs', lowStockThreshold: 2, costPerUnit: 10 }],
  [
    { id: '1', stockItemId: 's1', delta: -1, resulting: 5, reason: 'sold', timestamp: T - 30 * 24 * HOUR },
    { id: '2', stockItemId: 's2', delta: -1, resulting: 9, reason: 'sold', timestamp: T - 2 * 24 * HOUR },
  ],
  T,
  2,
);
check('idle longest comes first', dead[0].stockItem.name, 'Mince');
check('idle days', Math.round(dead[0].idleDays ?? 0), 30);
check('value held', dead[0].value, 4000);

/* ------------------------------------------------------------ queue bands */
console.log('\nQueue time');
const timed = [
  order({ id: '1', timestamp: T, readyAt: T + 60_000 }),           // 1 min
  order({ id: '2', timestamp: T, readyAt: T + 4 * 60_000 }),       // 4 min
  order({ id: '3', timestamp: T, readyAt: T + 25 * 60_000 }),      // 25 min
  order({ id: '4', timestamp: T, readyAt: T + 25 * 60_000 }),      // 25 min
];
const bands = queueBands(timed, ALL);
check('under 2 minutes', bands[0].orders, 1);
check('2 to 5 minutes', bands[1].orders, 1);
check('20 and over', bands[4].orders, 2);
check('share of the slow band', bands[4].share, 0.5);

/* ---------------------------------------------------------- session clock */
// Four hours open, twelve hours paused overnight, four hours open again is an
// eight hour session — not twenty.
console.log('\nSession clock');
let s = startSession([], T, 'Market');
s = pauseSession(s, T + 4 * HOUR);
s = resumeSession(s, T + 16 * HOUR);
s = endSession(s, T + 20 * HOUR);
check('trading hours exclude the pause', sessionTradingHours(s, T + 20 * HOUR), 8);
check('paused time is banked', s.pausedMs / HOUR, 12);
check('ticket counter untouched by pausing', s.ticketCounter, 0);

/* ----------------------------------------------------- the clock is a value */
// A live session's trading hours are a function of the moment they are read
// at, and every call site now passes that moment in rather than reaching for
// Date.now() itself. Read the same session an hour later and the figure must
// have moved by an hour — that is precisely what was broken: the time was
// captured once when the screen opened, was in no dependency array, and so
// never advanced while a service ran.
console.log('\nLive session clock');
const running = startSession([], T, 'Live');
const twoHoursIn = sessionTradingHours(running, T + 2 * HOUR);
const threeHoursIn = sessionTradingHours(running, T + 3 * HOUR);
check('two hours in', twoHoursIn, 2);
check('an hour later', threeHoursIn, 3);
check('the figure moved', threeHoursIn - twoHoursIn, 1);

// A paused session's clock does not move, however far `now` advances. Pausing
// banks the moment, which is what keeps a night between two market days out of
// revenue per trading hour.
const held = pauseSession(running, T + 2 * HOUR);
check('paused at two hours', sessionTradingHours(held, T + 2 * HOUR), 2);
check('and still two an hour later', sessionTradingHours(held, T + 3 * HOUR), 2);

// The same holds one layer up. `resolveScope` used to default `now` to
// Date.now(), so a session scope's trading hours and its resolved window were
// both frozen at whatever time the screen was opened.
const scopeAt = (at: number) => resolveScope(
  { kind: 'session', id: running.id },
  { orders: [], costs: [], sessions: [running], events: [], now: at },
);
check('scope hours at T+2h', scopeAt(T + 2 * HOUR).tradingHours, 2);
check('scope hours at T+3h', scopeAt(T + 3 * HOUR).tradingHours, 3);
// A running session has no end but the moment it is being read at, so the
// window it resolves to grows with the clock.
check(
  'the window follows the clock',
  scopeAt(T + 3 * HOUR).range.end - scopeAt(T + 2 * HOUR).range.end,
  HOUR,
);

// And a date preset is a function of the clock too — "Today" is a different
// window tomorrow, which a frozen `now` could never notice.
check(
  'today moves on',
  resolveRange('today', undefined, T + 24 * HOUR).start
    > resolveRange('today', undefined, T).start,
  true,
);

/* ---------------------------------------------------------------- search */
console.log('\nSearch grammar');
check('comma means both', parseSearch('burgers, cash'), [['burgers', 'cash']]);
check('ampersand means both', parseSearch('burgers & cash'), [['burgers', 'cash']]);
check('a space means both', parseSearch('burgers cash'), [['burgers', 'cash']]);
check('slash means either', parseSearch('burgers/cash'), [['burgers'], ['cash']]);
check('the word or means either', parseSearch('burger or cash'), [['burger'], ['cash']]);
check('and binds tighter than or', parseSearch('burgers, cash / wraps'), [['burgers', 'cash'], ['wraps']]);
check('quotes keep a name whole', parseSearch('"chicken burger", cash'), [['chicken burger', 'cash']]);
check('an empty query matches everything', parseSearch('   '), []);

// A market's name should find that market's orders, the same way "cash" finds
// cash ones — without anyone learning which field it lives in.
const sessionNames = sessionIndex(
  [{ id: 'ses1', name: 'Saturday', status: 'ended', startedAt: T, ticketCounter: 3, pausedMs: 0, eventId: 'evt1' }],
  [{ id: 'evt1', name: 'Winter Market', createdAt: T }],
);
const inSession = order({
  id: 'x', sessionId: 'ses1', sessionTicket: 4, paid: 'cash',
  items: [line('a', 'Chicken Burger', 1, 100)],
});
const hay = searchHaystack(inSession, categoryIndex(
  [{ id: 'a', name: 'Chicken Burger', price: 100, showInOrderMode: true, category: 'Food' }]), sessionNames);
check('finds by event name', matchesSearch(hay, parseSearch('winter')), true);
check('finds by session name', matchesSearch(hay, parseSearch('saturday')), true);
check('event and payment together', matchesSearch(hay, parseSearch('winter, cash')), true);
check('event and the wrong payment', matchesSearch(hay, parseSearch('winter, transfer')), false);
check('either side of a slash', matchesSearch(hay, parseSearch('summer/winter')), true);
check('category still matches', matchesSearch(hay, parseSearch('food')), true);

/* ------------------------------------------------- per-event availability */
// ADR-018. `per-event` needs an event id to attach to. A lone session is shown
// as an event of one and has none, so offering the basis there produced an
// amount belonging to nothing — 1A-ii's bug 2. The fix is not to offer it, and
// the decision is made by the resolver so that the form and the figures cannot
// disagree about the same market.
console.log('\nPer-event availability');

const lone: TradingSession = {
  id: 'lone', name: 'Saturday', status: 'ended', startedAt: T, endedAt: T + 4 * HOUR,
  ticketCounter: 3, pausedMs: 0,
};
const dayOne: TradingSession = {
  id: 'day1', name: 'Friday', status: 'ended', startedAt: T, endedAt: T + 4 * HOUR,
  ticketCounter: 3, pausedMs: 0, eventId: 'winter',
};
const dayTwo: TradingSession = {
  id: 'day2', name: 'Saturday', status: 'ended', startedAt: T + 24 * HOUR,
  endedAt: T + 28 * HOUR, ticketCounter: 3, pausedMs: 0, eventId: 'winter',
};
const winter: TradingEvent = { id: 'winter', name: 'Winter Market', createdAt: T };

const scopeOf = (scope: Scope, sessions: TradingSession[], events: TradingEvent[]) =>
  resolveScope(scope, { orders: [], costs: [], sessions, events, now: T + 100 * HOUR });

// A session that belongs to no event. The group it resolves to is a stand-in,
// so there is no id and the basis is refused rather than offered and rejected.
const loneScope = scopeOf({ kind: 'session', id: 'lone' }, [lone], []);
check('a lone session offers no per-event', loneScope.perEvent.available, false);
check('and says why', typeof loneScope.perEvent.reason === 'string', true);
check('and resolves to no event id', loneScope.eventId, undefined);

// One day of a real market. The event exists, so the pitch fee has somewhere
// to go — and it is the same id `costsOf` was given.
const dayScope = scopeOf({ kind: 'session', id: 'day1' }, [dayOne, dayTwo], [winter]);
check('a grouped session offers per-event', dayScope.perEvent.available, true);
check('with no reason to give', dayScope.perEvent.reason, undefined);
check('and carries the event id', dayScope.eventId, 'winter');

// The whole market, which is the case the basis was invented for.
const eventScope = scopeOf({ kind: 'event', id: 'winter' }, [dayOne, dayTwo], [winter]);
check('an event scope offers per-event', eventScope.perEvent.available, true);
check('and carries its own id', eventScope.eventId, 'winter');

// A date window belongs to no event, but a cost logged from one is picked up
// by its timestamp — so what matters is whether a real event exists at all.
const datedWithout = scopeOf({ kind: 'range', preset: 'all' }, [lone], []);
check('dates with no events refuse it', datedWithout.perEvent.available, false);
const datedWith = scopeOf({ kind: 'range', preset: 'all' }, [dayOne, dayTwo], [winter]);
check('dates with an event allow it', datedWith.perEvent.available, true);

// A session id is not an event id, and must never stand in for one. If this
// ever passes, something has started inventing an event of one — which would
// make ADR-013's held-cost distinction meaningless, because the "event" and the
// session would then be the same period.
check('a session id never becomes an event id', loneScope.eventId === lone.id, false);

/* ------------------------------- what the form says it is about to file as */
// The copy is checked because it is the only place the money model is
// explained to the person typing the number, and copy that drifts from the
// code is exactly the debris ADR-012 left in HINT.costVariable.
console.log('\nThe form names its target');

check('per-session names the service',
  describeCostTarget({ basis: 'per-session', session: { name: 'Sat 14 Aug' } }),
  'Charged once for this service — Sat 14 Aug');
check('per-session with nothing running says so',
  describeCostTarget({ basis: 'per-session' }),
  'Charged once — no session running, so it is dated only');
check('per-event names the market and its span',
  describeCostTarget({
    basis: 'per-event',
    event: { name: 'Winter Market', sessionCount: 3, span: '14–16 Aug' },
  }),
  'Charged once for the whole event — Winter Market, 3 sessions, 14–16 Aug');
// The case ADR-021 exists for: the pitch fee is paid on Saturday morning, and
// the event it belongs to has not traded yet.
check('a planned event says it has not traded',
  describeCostTarget({ basis: 'per-event', event: { name: 'Winter Market', sessionCount: 0 } }),
  'Charged once for the whole event — Winter Market, no sessions yet');
check('an event of one is singular',
  describeCostTarget({
    basis: 'per-event', event: { name: 'Sunday Fair', sessionCount: 1, span: '14 Aug' },
  }),
  'Charged once for the whole event — Sunday Fair, 1 session, 14 Aug');
check('per-event with nothing picked asks',
  describeCostTarget({ basis: 'per-event' }),
  'Charged once for the whole event — pick which one');
check('per-order names the session',
  describeCostTarget({ basis: 'per-order', session: { name: 'Sat 14 Aug' } }),
  'Charged with every ticket in Sat 14 Aug');
check('per-unit is about the items',
  describeCostTarget({ basis: 'per-unit' }), 'Charged with every item sold');
check('per-revenue is a share',
  describeCostTarget({ basis: 'per-revenue' }), "Taken as a share of this period's sales");

// And what a per-unit cost rides on (ADR-022).
check('no target means everything',
  describeCostItems(undefined, { items: [] }), 'Charged with every item sold');
check('one item reads as one item',
  describeCostItems({ kind: 'items', ids: ['a'] }, { items: ['Burger'] }),
  'Charged with every Burger sold');
check('two are joined with and',
  describeCostItems({ kind: 'items', ids: ['a', 'd'] }, { items: ['Burger', 'Cola'] }),
  'Charged with every Burger and Cola sold');
check('a long list is cut short honestly',
  describeCostItems({ kind: 'items', ids: ['1', '2', '3', '4', '5'] },
    { items: ['Burger', 'Cola', 'Fries', 'Wrap', 'Shake'] }),
  'Charged with every Burger, Cola and Fries sold, and 2 more');
check('a category names the category',
  describeCostItems({ kind: 'category', id: 'cat-drinks' }, { items: [], category: 'Drinks' }),
  'Charged with every item in Drinks');
// A category that has been deleted resolves to nothing, and the form says so
// rather than reading as "everything" — which is what the absent case means.
check('a deleted category is not read as everything',
  describeCostItems({ kind: 'category', id: 'gone' }, { items: [] }),
  'Charged with every item in a category that no longer exists');
check('an empty item list is not read as everything',
  describeCostItems({ kind: 'items', ids: [] }, { items: [] }),
  'Charged with nothing — no items picked');

/* --------------------------------- the target that survives a basis change */
// This rule lived as one statement inside an onClick, on a .map over the five
// bases, checked by nothing — added in 1A-ii (4fd29c2) and re-reported four
// phases later as though it were still broken, because nothing said otherwise.
// 1C-ii-b rewrote that whole control. Extracted first, then checked, so that a
// later rewrite that drops it fails here rather than shipping.
console.log('\nThe target that survives a basis change');

// The case that was actually broken: a session picked under another basis is
// not one of per-event's options, so leaving it selected shows a control whose
// value is not in its own list — and produces an entry the form then refuses.
check('per-event drops a session target', targetAfterBasisChange('per-event', 'session:s1'), '');
check('per-event keeps an event target', targetAfterBasisChange('per-event', 'event:e1'), 'event:e1');
check('per-event leaves empty empty', targetAfterBasisChange('per-event', ''), '');

// Every other basis keeps whatever was chosen. An event target is legitimate
// under all five — a cost logged against an event is still that event's,
// whatever it is charged per — so nothing is cleared on the way back out.
for (const basis of ['per-session', 'per-order', 'per-unit', 'per-revenue'] as CostBasis[]) {
  check(`${basis} keeps a session target`, targetAfterBasisChange(basis, 'session:s1'), 'session:s1');
  check(`${basis} keeps an event target`, targetAfterBasisChange(basis, 'event:e1'), 'event:e1');
}

// Switching away from per-event and back must not resurrect what was dropped.
check(
  'per-event → per-session → per-event stays empty',
  targetAfterBasisChange('per-event', targetAfterBasisChange('per-session', targetAfterBasisChange('per-event', 'session:s1'))),
  '');

/* --------------------------------------------- events, and what they are for */
// Phase 1C-ii-a. `per-event` existed for one cost — the pitch fee for a
// three-day market, paid once — and that cost could not be logged, because an
// event could only be made by grouping two sessions that had already traded.
// The fee is paid on Saturday morning. These are the properties that make it
// loggable then, and the ones every existing consumer already depends on.
console.log('\nEvents');

const aSession = (over: Partial<TradingSession> & { id: string }): TradingSession => ({
  name: over.id, status: 'ended', startedAt: T, endedAt: T + 4 * HOUR,
  ticketCounter: 0, pausedMs: 0, ...over,
});

// --- eventStatus, across all three states -----------------------------------
// Derived from the sessions and never stored, so that resuming one cannot leave
// a column saying something the rows disagree with.
const plan: TradingEvent = {
  id: 'plan', name: 'Winter Market', createdAt: T,
  plannedStart: T + 48 * HOUR, plannedEnd: T + 96 * HOUR, venue: 'The square',
};
check('no sessions is planned', eventStatus(plan, []), 'planned');

const dayA = aSession({ id: 'a', eventId: 'plan', status: 'ended' });
const dayB = aSession({ id: 'b', eventId: 'plan', status: 'ended', startedAt: T + 24 * HOUR });
check('all ended is ended', eventStatus(plan, [dayA, dayB]), 'ended');
check('one active is active',
  eventStatus(plan, [dayA, { ...dayB, status: 'active', endedAt: undefined }]), 'active');
// Paused is mid-market, not finished. A market that stops at dusk and picks up
// in the morning is still running, and calling it ended overnight is the
// calendar-day mistake invariant 4 exists against.
check('one paused is active',
  eventStatus(plan, [dayA, { ...dayB, status: 'paused', endedAt: undefined }]), 'active');
// The transition that a stored status would get wrong. An event whose only
// session has ended reads `ended`; resume that session and it reads `active`
// again, with nothing to migrate and nothing to disagree with.
const only = aSession({ id: 'only', eventId: 'plan', status: 'ended' });
check('an event of one, ended', eventStatus(plan, [only]), 'ended');
const revived = resumeSession(pauseSession(
  { ...only, status: 'active', endedAt: undefined }, T + 4 * HOUR), T + 8 * HOUR);
check('and active again once resumed', eventStatus(plan, [revived]), 'active');
// Sessions belonging to some other event are not this one's business.
check('another event\'s sessions do not count',
  eventStatus(plan, [aSession({ id: 'x', eventId: 'other', status: 'active', endedAt: undefined })]),
  'planned');

// --- an event of one is not a lone session ----------------------------------
// ADR-020 makes an event of one legitimate, and the consequence is that a real
// one and an ungrouped session are drawn alike. `grouped` is what tells them
// apart, and `ResolvedScope.eventId` is what the cost form reads.
const declared: TradingEvent = { id: 'declared', name: 'Saturday Market', createdAt: T };
const inside = aSession({ id: 'inside', eventId: 'declared' });
const alone = aSession({ id: 'alone', startedAt: T + 48 * HOUR, endedAt: T + 52 * HOUR });
const mixed = eventGroups([declared], [inside, alone]);
const declaredGroup = mixed.find(g => g.sessions.some(s => s.id === 'inside'));
const aloneGroup = mixed.find(g => g.sessions.some(s => s.id === 'alone'));
check('an event of one is grouped', declaredGroup?.grouped, true);
check('and carries the event id', declaredGroup?.id, 'declared');
check('a lone session is not grouped', aloneGroup?.grouped, false);
check('and carries only its own id', aloneGroup?.id, 'alone');
// Both hold exactly one session, which is the whole reason they look alike.
check('both are one session', [declaredGroup?.sessions.length, aloneGroup?.sessions.length], [1, 1]);
// The manager's two lists. An event of one is an event; a lone session is not.
check('allEvents holds only the event', allEvents([declared], [inside, alone]).length, 1);
check('and ungroupedSessions holds only the session',
  ungroupedSessions([declared], [inside, alone]).map(s => s.id), ['alone']);
// A session pointing at an event that is not there is ungrouped, in both lists
// and in eventGroups. A dangling id is a broken link, not a hidden session.
check('a dangling event id reads as ungrouped',
  ungroupedSessions([], [inside]).map(s => s.id), ['inside']);

// --- eventGroups excludes session-less events; allEvents includes them -------
// This is the property every existing consumer depends on, asserted out loud.
// `eventGroups` was excluding them only because auto-delete meant they could
// not occur; ADR-021 makes them occur, so the exclusion is now explicit.
// Several consumers index `group.sessions[0]` and `spanOf(group.sessions)`,
// which are wrong on an empty group rather than merely empty.
const empty: TradingEvent = { id: 'empty', name: 'Next month', createdAt: T, plannedStart: T + 300 * HOUR };
check('eventGroups omits a session-less event',
  eventGroups([declared, empty], [inside]).map(g => g.id), ['declared']);
check('no group is ever empty',
  eventGroups([declared, empty], [inside, alone]).every(g => g.sessions.length > 0), true);
check('allEvents keeps it', allEvents([declared, empty], [inside]).map(l => l.event.id).sort(),
  ['declared', 'empty']);
const emptyListing = allEvents([empty], [])[0];
check('with status planned', emptyListing.status, 'planned');
// Its span is null rather than the plan. A plan in the column a measurement
// belongs in is how a plan becomes a record.
check('and no span, because nothing traded', emptyListing.span, null);
check('the plan is still readable', emptyListing.event.plannedStart, T + 300 * HOUR);

// --- no auto-delete ---------------------------------------------------------
// Detaching the last session used to delete the event. It does not now: a
// planned event with no sessions is exactly what "created Thursday for
// Saturday" produces, and it is also what correcting a mis-grouping produces
// one keystroke before the session goes back (ADR-021).
const detached = { ...inside, eventId: undefined };
check('the event survives its last session leaving',
  allEvents([declared], [detached]).map(l => l.event.id), ['declared']);
check('with no sessions', allEvents([declared], [detached])[0].sessions.length, 0);
check('and status planned again', eventStatus(declared, [detached]), 'planned');
check('while dropping out of eventGroups', eventGroups([declared], [detached]).length, 1);
check('as a lone session, not as the event',
  eventGroups([declared], [detached])[0].grouped, false);
// And deleting one that a cost is charged to is refused rather than orphaning
// the cost. A per-event entry carries the event id and nothing else, so the
// amount would point at a row that is gone: invisible to costsForEvent, to
// every event figure, and correct-looking wherever it was typed.
const pitchFee = cost({ id: 'c-pitch', eventId: 'declared', amount: 3000, basis: 'per-event' });
check('a cost filed against the event blocks deleting it',
  costsFiledAgainstEvent([pitchFee], 'declared').length, 1);
check('a session cost does not', costsFiledAgainstEvent([cost({ sessionId: 'inside' })], 'declared').length, 0);

// --- the four new columns, through persistence -------------------------------
// The pattern 1A-i used for `cost_entries`, and for the same reason: `eventId`
// was on the type, had no column, was never written, and every event-level cost
// was lost on reload while the type went on claiming it was there. Field by
// field, then whole, so a column added on one side and not the other fails here
// even when nobody thought to check it by name.
console.log('\nEvent round trip');
const planned: TradingEvent = {
  id: 'evt-plan',
  name: 'Winter Market',
  plannedStart: T + 48 * HOUR,
  plannedEnd: T + 96 * HOUR,
  venue: 'Market Square',
  notes: 'Pitch 14, back row',
  createdAt: T,
};
const eventColumns = [...TRADING_EVENT_COLUMNS];
const eventWritten = tradingEventToRow(planned);
const eventRead = tradingEventFromRow(
  Object.fromEntries(eventColumns.map((name, i) => [name, eventWritten[i]])),
);
check('planned start survives the round trip', eventRead.plannedStart, T + 48 * HOUR);
check('planned end survives it', eventRead.plannedEnd, T + 96 * HOUR);
check('venue survives it', eventRead.venue, 'Market Square');
check('notes survive it', eventRead.notes, 'Pitch 14, back row');
check('name survives it', eventRead.name, 'Winter Market');
check('createdAt survives it', eventRead.createdAt, T);
check('the whole event is unchanged', sortKeys(eventRead), sortKeys(planned));

// An event made by grouping after the fact has no plan, and must come back with
// none rather than with zeros. A missing plan is not a plan of the epoch, and a
// blank venue is not a venue — the same distinction as invariant 2, applied to
// dates and text.
const unplanned: TradingEvent = { id: 'evt-bare', name: 'Autumn Fair', createdAt: T };
const bareRead = tradingEventFromRow(Object.fromEntries(
  eventColumns.map((name, i) => [name, tradingEventToRow(unplanned)[i]]),
));
check('an unplanned event round-trips as unplanned', sortKeys(bareRead), sortKeys(unplanned));
check('no planned start invented', bareRead.plannedStart, undefined);
check('no venue invented', bareRead.venue, undefined);
// A row written by an older build has none of the three columns at all. It has
// to load, and it has to load as an event with no plan.
const legacyRead = tradingEventFromRow({ id: 'evt-old', name: 'Old', notes: null, created_at: T });
check('a pre-migration row still loads', legacyRead.name, 'Old');
// Asserted as a boolean rather than as an array of undefineds: `check` compares
// through JSON, where undefined and null both serialise to null, so the array
// form would pass on a row that came back holding literal nulls.
check('and carries no plan',
  [legacyRead.plannedStart, legacyRead.plannedEnd, legacyRead.venue]
    .every(v => v === undefined),
  true);
// Zero is what a column filled by a default would hold, and it is not a plan.
check('a stored zero is not a date',
  tradingEventFromRow({ id: 'z', name: 'Z', planned_start: 0, created_at: T }).plannedStart,
  undefined);
// There is no status column, and there must not be one: it would be a second
// source of truth about a fact the sessions already hold, and the two would
// disagree the first time somebody resumed a session inside an ended event.
check('status is not stored', eventColumns.includes('status' as never), false);

// --- starting a session into an event ---------------------------------------
// Optional, and undefined by default. Most days are just days.
console.log('\nStarting into an event');
check('no event by default', startSession([], T, 'Tuesday').eventId, undefined);
check('and the field is absent, not null',
  Object.prototype.hasOwnProperty.call(startSession([], T, 'Tuesday'), 'eventId'), false);
const started = startSession([], T, 'Day one', 'declared');
check('an event when one is named', started.eventId, 'declared');
// Which means it is in the event from its first order, rather than after the
// market is over and somebody remembers to group it.
check('and it is the event\'s from the start',
  eventStatus(declared, [started]), 'active');
check('reported as the event, not as itself',
  eventGroups([declared], [started])[0].id, 'declared');

/* ----------------------------------------------------------- the tab set */
// ADR-019 and the 1C-i tab migration. Both are pure so that they can be held to
// their word here — the rest of the tab bar is React and invisible to this file.
console.log('\nTabs, and what the lock hides');

check('an old Overview lands on Finance', migrateTabId('overview'), 'finance');
check('an old Sales lands on Business', migrateTabId('sales'), 'business');
check('an old Orders lands on History', migrateTabId('orders'), 'history');
// Costs is not a tab any more at all — logging a cost is an action on Finance.
check('an old Costs lands on Finance', migrateTabId('costs'), 'finance');
check('a current id is left alone', migrateTabId('inventory'), 'inventory');
check('nonsense falls back to the default', migrateTabId('nope'), DEFAULT_TAB);
// Every tab that exists survives a round trip, so renaming one without updating
// the migration fails here rather than silently resetting somebody's screen.
check('every tab id survives itself', TABS.every(t => migrateTabId(t.id) === t.id), true);

// The table from the phase brief, stated as checks. The partial case is the
// point: quantities without the PIN, money with it.
const hides = (tab: Parameters<typeof lockFor>[0], source?: HistorySource) =>
  resolveLock(lockFor(tab, source), true);
check('Finance is hidden entirely', hides('finance').hidden, true);
check('Business is hidden entirely', hides('business').hidden, true);
check('Inventory is not hidden', hides('inventory').hidden, false);
check('Inventory hides its money', hides('inventory').moneyHidden, true);
check('History · Orders stays open', hides('history', 'orders').hidden, false);
check('History · Stock stays open', hides('history', 'stock').hidden, false);
check('History · Money is hidden', hides('history', 'money').hidden, true);
// Nothing is withheld from anyone without a PIN set. The capability is about
// what the lock covers, not about hiding things in general.
check(
  'unlocked hides nothing anywhere',
  TABS.every(t => {
    const state = resolveLock(lockFor(t.id), false);
    return !state.hidden && !state.moneyHidden;
  }),
  true,
);
// A tab is either replaced or redacted, never both — the two flags are
// alternatives, and code downstream reads them as such.
check(
  'hidden and money-hidden are exclusive',
  (['all', 'money-columns', 'none'] as const)
    .every(l => !(resolveLock(l, true).hidden && resolveLock(l, true).moneyHidden)),
  true,
);

/* ------------------------------------------------- a cost entry, as money */
// `CostEntry.amount` is rupees on two bases and a rate on three. The whole of
// this section exists because putting `amount` in a money column produces
// "Rs 18" for a commission that cost Rs 640 — a plausible number that is not
// money, and convention 4's exact failure.
console.log('\nA cost entry, as money');

const ledMix = salesMix(
  itemPerformance(beOrders, [burger, drink], ALL),
  [burger, drink], [foodCategory, drinkCategory]);
// Two orders, ten burgers, Rs 1,000 of net revenue. Every figure below is that
// period's own volumes and nothing else.
const charged = (over: Partial<CostEntry>, mix: SalesMixEntry[] | null = ledMix) =>
  resolveEntryAmount(cost(over), beTotals, mix);

check('a per-session fee is the amount typed',
  charged({ amount: 1200, basis: 'per-session' }).amount, 1200);
check('and has nothing to derive',
  charged({ amount: 1200, basis: 'per-session' }).charge, null);
check('a per-event fee is the amount typed',
  charged({ amount: 900, basis: 'per-event' }).amount, 900);

// Rs 4 a ticket over two tickets.
check('a per-ticket rate is charged per ticket',
  charged({ amount: 4, basis: 'per-order' }).amount, 8);
check('and says what it was charged against',
  charged({ amount: 4, basis: 'per-order' }).charge?.base, 2);

// THE check. 18 percentage points over Rs 1,000 is Rs 180. If this ever reads
// 18, somebody has put `entry.amount` in a rupee column.
check('a percentage is never shown as rupees',
  charged({ amount: 18, basis: 'per-revenue' }).amount, 180);
check('and the rate is kept beside it, not instead of it',
  charged({ amount: 18, basis: 'per-revenue' }).charge?.rate, 18);
check('with the revenue it was taken from',
  charged({ amount: 18, basis: 'per-revenue' }).charge?.base, 1000);

// Rs 12 an item over ten items.
check('a per-item rate is charged per item',
  charged({ amount: 12, basis: 'per-unit' }).amount, 120);
// ADR-022: a cost that names items reaches only those items' units.
check('targeted at what sold, it is charged in full',
  charged({ amount: 12, basis: 'per-unit', appliesTo: { kind: 'items', ids: ['a'] } }).amount, 120);
check('targeted at what did not sell, it is charged nothing',
  charged({ amount: 12, basis: 'per-unit', appliesTo: { kind: 'items', ids: ['d'] } }).amount, 0);
check('and the row can say how far it reached',
  charged({ amount: 12, basis: 'per-unit', appliesTo: { kind: 'items', ids: ['d'] } }).charge?.covered, 0);
// With no mix the target is charged against everything, matching resolveCosts:
// the pessimistic reading, because the flattering one would be the default on
// data nobody looked at (invariant 2, one layer up).
check('with no mix a targeted cost is charged in full',
  charged({ amount: 12, basis: 'per-unit', appliesTo: { kind: 'items', ids: ['d'] } }, null).amount, 120);

/* --- the reconciliation: one entry at a time must total to the headline --- */
// Two functions answering one question is how `foodCost` and
// `stockPurchasesValue` came to disagree about a single delivery (ADR-014).
// `resolveCosts` spreads a rate across a period; `resolveEntryAmount` charges
// one entry over the same period. Summing the second must give the first, or
// the ledger and the Finance tab are quietly reporting different money.
const reconEntries = [
  cost({ id: 'r1', amount: 1200, basis: 'per-session' }),
  cost({ id: 'r2', amount: 900, basis: 'per-event', eventId: 'mkt' }),
  cost({ id: 'r3', amount: 4, basis: 'per-order' }),
  cost({ id: 'r4', amount: 18, basis: 'per-revenue' }),
  cost({ id: 'r5', amount: 5, basis: 'per-unit' }),
  cost({ id: 'r6', amount: 12, basis: 'per-unit', appliesTo: { kind: 'items', ids: ['a'] } }),
  cost({ id: 'r7', amount: 7, basis: 'per-unit', appliesTo: { kind: 'items', ids: ['d'] } }),
];
const reconcile = (mix: SalesMixEntry[] | null) => {
  const r = resolveCosts(costSummary(reconEntries), beTotals, 'range', mix);
  const units = mix === null ? beTotals.units : mix.reduce((s, e) => s + e.units, 0);
  const per = (basis: CostBasis) => reconEntries
    .filter(e => e.basis === basis)
    .reduce((s, e) => s + resolveEntryAmount(e, beTotals, mix).amount, 0);
  return {
    fixed: [per('per-session') + per('per-event'), r.fixed],
    order: [per('per-order'), r.perOrderCost * beTotals.orders],
    unit: [per('per-unit'), r.perUnitCost * units],
    revenue: [per('per-revenue'), r.revenueRate * beTotals.netRevenue],
  };
};
const agreed = reconcile(ledMix);
check('entry by entry, the fixed costs agree', agreed.fixed[0], agreed.fixed[1]);
check('and the per-ticket costs agree', agreed.order[0], agreed.order[1]);
check('and the per-item costs agree', agreed.unit[0], agreed.unit[1]);
check('and the share of takings agrees', agreed.revenue[0], agreed.revenue[1]);
// 5 x 10 untargeted, 12 x 10 on what sold, 7 x 0 on what did not.
check('and the per-item total is the hand figure', agreed.unit[0], 170);
// The same identity where the caller knows nothing about the mix, which is the
// branch where the two functions are most likely to drift apart.
const agreedBlind = reconcile(null);
check('they agree with no mix either', agreedBlind.unit[0], agreedBlind.unit[1]);
check('at the pessimistic figure', agreedBlind.unit[0], 240);

/* ------------------------------------------------------- the money ledger */
console.log('\nThe money ledger');

const ledMince: StockItem = {
  id: 'ledMince', name: 'Beef mince', quantity: 0, unit: 'kg',
  lowStockThreshold: 0, costPerUnit: 0,
};
const mv = (over: Partial<StockMovement>): StockMovement => ({
  id: 'm', stockItemId: 'ledMince', delta: 0, resulting: 0, reason: 'added',
  timestamp: T, ...over,
});
const ledSession: TradingSession = {
  id: 'sat', name: 'Saturday', status: 'ended', startedAt: T,
  endedAt: T + 5 * HOUR, ticketCounter: 2, pausedMs: 0, eventId: 'mkt',
};
const ledOrders = [
  order({ id: 'l1', sessionId: 'sat', timestamp: T + HOUR, paid: 'cash',
    items: [line('a', 'Burger', 5, 100, 40)], subtotal: 500, total: 500 }),
  order({ id: 'l2', sessionId: 'sat', timestamp: T + 2 * HOUR, paid: 'transfer',
    items: [line('a', 'Burger', 5, 100, 40)], subtotal: 500, total: 500 }),
];
const ledMovements = [
  mv({ id: 'm1', delta: 5, totalCost: 4250, timestamp: T - HOUR }),
  // A correction is somebody reconciling the shelf with the book. No money
  // moved, so no row — ADR-014, and the same predicate stockPurchasesValue uses.
  mv({ id: 'm2', delta: 3, reason: 'correction', totalCost: 99, timestamp: T }),
  // An undone delivery is not an outlay (ADR-017). Both halves carry `reversed`.
  mv({ id: 'm3', delta: 2, totalCost: 500, reversed: true, timestamp: T }),
  // Entered with no price at all, and the item has no cost on file either.
  mv({ id: 'm4', delta: 1, timestamp: T + 3 * HOUR }),
];
const ledCosts = [
  cost({ id: 'k1', amount: 1200, basis: 'per-session', sessionId: 'sat',
    note: 'Stall pitch fee', timestamp: T + 30 * 60_000 }),
  cost({ id: 'k2', amount: 900, basis: 'per-event', eventId: 'mkt',
    note: 'Market pitch', timestamp: T + 40 * 60_000 }),
  cost({ id: 'k3', amount: 18, basis: 'per-revenue',
    note: 'Delivery commission', timestamp: T + 50 * 60_000 }),
];
const ledRange = { start: T - 2 * HOUR, end: T + 100 * HOUR };
const moneyRows = moneyLedger({
  orders: ledOrders, costs: ledCosts, movements: ledMovements,
  stockItems: [ledMince], sessions: [ledSession],
  mix: salesMix(itemPerformance(ledOrders, [burger, drink], ALL),
    [burger, drink], [foodCategory, drinkCategory]),
  range: ledRange,
});

check('the ledger runs oldest first',
  moneyRows.rows.map(r => r.id),
  ['mov:m1', 'cost:k1', 'cost:k2', 'cost:k3', 'mov:m4', 'ses:sat']);
check('a correction is not a purchase',
  moneyRows.rows.some(r => r.id === 'mov:m2'), false);
check('an undone delivery leaves no row',
  moneyRows.rows.some(r => r.id === 'mov:m3'), false);

// The delivery, as typed in.
check('a delivery costs what it was entered at', moneyRows.rows[0].moneyOut, 4250);
// The pitch fee, as typed in. A flat fee derives nothing.
check('a flat fee is the amount typed', moneyRows.rows[1].moneyOut, 1200);
check('and shows no derivation', moneyRows.rows[1].charge, null);
// 18% of Rs 1,000. The ledger's half of the check above.
check('a rate reaches the column as money', moneyRows.rows[3].moneyOut, 180);
check('and never as the rate itself', moneyRows.rows[3].moneyOut !== 18, true);

// Invariant 2 at the last row it can be broken at.
check('an unpriced delivery has no amount', moneyRows.rows[4].moneyOut, null);
check('and is counted, not guessed at', moneyRows.unpriced, 1);
check('so the running total does not move over it',
  moneyRows.rows[4].running, moneyRows.rows[3].running);

// One row for the session, not two for the tickets.
check('sales roll up per session', moneyRows.rows[5].kind, 'sales');
check('and say how many tickets they are', moneyRows.rows[5].label, 'Saturday — 2 orders');
check('valued at what came in', moneyRows.rows[5].moneyIn, 1000);

// 4250 + 1200 + 900 + 180 out, 1000 in.
check('money out totals the outgoing rows', moneyRows.moneyOut, 6530);
check('money in totals the incoming ones', moneyRows.moneyIn, 1000);
check('and the last running figure is the difference',
  moneyRows.rows[moneyRows.rows.length - 1].running, -5530);
check('the running column accumulates down the page',
  moneyRows.rows.map(r => r.running), [-4250, -5450, -6350, -6530, -6530, -5530]);
check('the till splits by how it was taken', [moneyRows.cash, moneyRows.transfer], [500, 500]);

/* --- ADR-025: a cash ledger shows what left the till, Finance does not ---- */
// The same pitch fee, in the same session scope, read two ways. The ledger
// shows it because the money left the till that day; the Finance row holds it
// back because charging one afternoon for a whole market's pitch is a claim
// about that afternoon's economics (ADR-013). Both are right, and asserting
// them together is what stops one being "fixed" to match the other.
const ledEventRow = moneyRows.rows.find(r => r.id === 'cost:k2');
check('the ledger shows a whole-market cost where it was paid',
  ledEventRow?.moneyOut, 900);
check('and marks it as the market’s, not the day’s',
  ledEventRow?.wholeEvent, true);
const ledFinance = financeRows({
  sessions: [ledSession], event: { id: 'mkt', name: 'Winter Market', sessions: [ledSession] },
  orders: ledOrders, costs: ledCosts, menuItems: [burger, drink], mix: null,
});
check('while Finance holds it out of the day’s costs',
  ledFinance[0].operatingCosts, 1200);
check('and reports it as held instead', ledFinance[0].heldEventCosts, 900);

/* --- no clock: a live session is placed by its last order ---------------- */
// `moneyLedger` takes no `now`, so nothing here rebuilds every five seconds
// (ADR-009). A live session has no `endedAt` and sits at the last money that
// actually came in, which is a fact rather than a reading of the clock.
const liveSession: TradingSession = {
  id: 'live', name: 'Tonight', status: 'active', startedAt: T,
  ticketCounter: 1, pausedMs: 0,
};
const liveLedger = moneyLedger({
  orders: [order({ id: 'v1', sessionId: 'live', timestamp: T + 4 * HOUR,
    items: [line('a', 'Burger', 1, 100, 40)], subtotal: 100, total: 100 })],
  costs: [], movements: [], stockItems: [], sessions: [liveSession],
  mix: null, range: ledRange,
});
check('a live session sits at its last order', liveLedger.rows[0].at, T + 4 * HOUR);
// Nothing has come in, so there is nothing to report. A row of zero would say
// the session took nothing, which is a different claim from not having traded.
const untradedLedger = moneyLedger({
  orders: [], costs: [], movements: [], stockItems: [], sessions: [liveSession],
  mix: null, range: ledRange,
});
check('a session that has not traded has no sales row', untradedLedger.rows.length, 0);

/* --- orders outside a session roll up per day, never into one ------------ */
// Invariant 4: membership is stored, not derived. These orders fall inside
// `ledSession`'s span and must not be swept into it.
const looseLedger = moneyLedger({
  orders: [
    order({ id: 'w1', timestamp: T + HOUR, items: [line('a', 'B', 1, 100, 40)], subtotal: 100, total: 100 }),
    order({ id: 'w2', timestamp: T + 2 * HOUR, items: [line('a', 'B', 1, 100, 40)], subtotal: 100, total: 100 }),
    order({ id: 'w3', timestamp: T + 26 * HOUR, items: [line('a', 'B', 1, 100, 40)], subtotal: 100, total: 100 }),
  ],
  costs: [], movements: [], stockItems: [], sessions: [ledSession],
  mix: null, range: ledRange,
});
check('session-less orders group by day, not by ticket', looseLedger.rows.length, 2);
check('with the day’s takings on one row',
  looseLedger.rows.map(r => r.moneyIn), [200, 100]);
check('and none of them invented into the session',
  looseLedger.rows.some(r => r.sessionId !== undefined), false);

/* --- the range bounds the movements, which carry no session -------------- */
const narrow = moneyLedger({
  orders: [], costs: [], movements: ledMovements, stockItems: [ledMince],
  sessions: [], mix: null, range: { start: T, end: T + 100 * HOUR },
});
check('a delivery before the window is not in it',
  narrow.rows.some(r => r.id === 'mov:m1'), false);

/* --- one definition of a receipt ----------------------------------------- */
check('a hand-typed delivery is a receipt', isReceipt(mv({ delta: 5 })), true);
check('so is a packet', isReceipt(mv({ delta: 5, reason: 'packet' })), true);
check('a correction is not', isReceipt(mv({ delta: 5, reason: 'correction' })), false);
check('nor is anything going out', isReceipt(mv({ delta: -5 })), false);
// The three places a price can come from, in order of how directly it was said.
check('a typed delivery cost wins',
  receiptValue(mv({ delta: 5, totalCost: 4250, unitCost: 1 }), [ledMince]), 4250);
check('then the unit cost at the time',
  receiptValue(mv({ delta: 5, unitCost: 800 }), [ledMince]), 4000);
check('then what the item costs now',
  receiptValue(mv({ delta: 5 }), [{ ...ledMince, costPerUnit: 900 }]), 4500);
check('and otherwise it is not known',
  receiptValue(mv({ delta: 5 }), [ledMince]), null);

/* --------------------------------------------------------- the filter tree */
// `filters.ts` had no checks at all before 1C-iii-b — 300 lines of query
// language, driving the one screen a shop uses to answer "what happened", with
// nothing to fail if an operator was edited. That was found while generalising
// it over the row type, which is a change that needs a regression to be safe
// and did not have one. These are that regression, written against the orders
// path so the generalisation is provably behaviour-preserving.
console.log('\nThe filter tree');

const filterOrders = [
  order({ id: 'q1', orderNumber: '01', paid: 'cash', timestamp: T,
    items: [line('a', 'Burger', 2, 100, 40)], subtotal: 200, total: 200 }),
  order({ id: 'q2', orderNumber: '02', paid: 'transfer', timestamp: T + 2 * HOUR,
    items: [line('d', 'Cola', 3, 50)], subtotal: 150, total: 150 }),
  order({ id: 'q3', orderNumber: '03', paid: 'cash', timestamp: T + 4 * HOUR,
    items: [line('a', 'Burger', 1, 100, 40), line('d', 'Cola', 1, 50)],
    subtotal: 150, total: 150, notes: 'no onions' }),
];
const orderFields = fieldsFor([burger, drink], [], []);
const where = (...children: Condition[]): Group =>
  ({ id: 'g', combinator: 'and', children });
const cond = (field: string, operator: Operator, value?: string | number, value2?: string | number):
  Condition => ({ id: `c-${field}-${operator}`, field, operator, value, value2 });
const matched = (group: Group) =>
  applyFilter(filterOrders, group, orderFields).map(o => o.orderNumber);

// An empty tree is not a filter. It has to match everything, or opening the
// builder and adding nothing would empty the screen.
check('an empty tree matches everything', matched(where()), ['01', '02', '03']);

check('a money comparison', matched(where(cond('total', 'gt', 150))), ['01']);
check('at least, inclusive', matched(where(cond('total', 'gte', 150))), ['01', '02', '03']);
check('between, either way round',
  matched(where(cond('total', 'between', 200, 100))), ['01', '02', '03']);
check('an enum is', matched(where(cond('payment', 'eq', 'cash'))), ['01', '03']);
check('an enum is not', matched(where(cond('payment', 'neq', 'cash'))), ['02']);
check('one of a list', matched(where(cond('payment', 'in', 'transfer'))), ['02']);
check('text contains', matched(where(cond('notes', 'contains', 'onion'))), ['03']);
check('a field that is set', matched(where(cond('notes', 'exists'))), ['03']);
check('and one that is not', matched(where(cond('notes', 'notExists'))), ['01', '02']);
check('a date window',
  matched(where(cond('date', 'between', T + HOUR, T + 5 * HOUR))), ['02', '03']);

// Array-valued fields: an order's items. "Contains" holds if any line matches;
// "does not contain" has to hold for every line, which is the asymmetry a
// hand-rolled matcher gets wrong.
check('contains an item', matched(where(cond('item', 'eq', 'Burger'))), ['01', '03']);
check('does not contain an item', matched(where(cond('item', 'neq', 'Burger'))), ['02']);

// ALL of, then ANY of.
check('two conditions, both required',
  matched(where(cond('payment', 'eq', 'cash'), cond('total', 'gt', 150))), ['01']);
check('the same two, either accepted',
  applyFilter(filterOrders,
    { id: 'g', combinator: 'or', children: [cond('payment', 'eq', 'transfer'), cond('total', 'gt', 150)] },
    orderFields).map(o => o.orderNumber),
  ['01', '02']);
// A nested group is the whole point of a tree rather than a list.
check('a nested group binds its own way',
  applyFilter(filterOrders, {
    id: 'g', combinator: 'and', children: [
      cond('payment', 'eq', 'cash'),
      { id: 'g2', combinator: 'or', children: [cond('total', 'gt', 199), cond('notes', 'exists')] },
    ],
  }, orderFields).map(o => o.orderNumber),
  ['01', '03']);

// A saved search written against a field that has since been renamed returns
// too much and is obvious, rather than returning nothing and looking like a
// quiet day.
check('an unknown field matches rather than excludes',
  matched(where(cond('nosuchfield', 'eq', 'x'))), ['01', '02', '03']);

// The sentence is what a saved search is stored under, so it has to say what
// the tree actually does.
check('the tree reads as a sentence',
  describeGroup(where(cond('payment', 'eq', 'cash'), cond('total', 'gt', 150)), orderFields),
  '(Payment method is cash and Total paid is more than 150)');
check('and an empty one says so', describeGroup(where(), orderFields), 'Everything');

/* --- the same language over money rows ----------------------------------- */
const mktEvent: TradingEvent = { id: 'mkt', name: 'Winter Market', createdAt: T };
const moneyFieldList = moneyFields([ledSession], [mktEvent], [ledMince]);
const moneyMatched = (group: Group) =>
  applyFilter(moneyRows.rows, group, moneyFieldList).map(r => r.id);

check('rows by kind',
  moneyMatched(where(cond('kind', 'eq', 'purchase'))), ['mov:m1', 'mov:m4']);
// The basis is matched on its label, so a saved query reads as a sentence.
check('costs by what they are charged per',
  moneyMatched(where(cond('basis', 'eq', 'Share of sales'))), ['cost:k3']);
check('what has no amount on file',
  moneyMatched(where(cond('priced', 'eq', 'no'))), ['mov:m4']);
check('what a stock item cost',
  moneyMatched(where(cond('item', 'eq', 'Beef mince'))), ['mov:m1', 'mov:m4']);
// A sales row and a session's own cost inherit the event from the session;
// only the pitch fee names it directly. All three have to match.
check('everything belonging to the market',
  moneyMatched(where(cond('event', 'eq', 'Winter Market'))), ['cost:k1', 'cost:k2', 'ses:sat']);
check('spending over a threshold',
  moneyMatched(where(cond('out', 'gt', 1000))), ['mov:m1', 'cost:k1']);

/* --- the running balance is over what is shown --------------------------- */
// Filtering to the costs and keeping the whole ledger's balance would give a
// Running column the reader cannot check against the rows in front of them.
const costsOnly = accumulate(
  applyFilter(moneyRows.rows, where(cond('kind', 'eq', 'cost')), moneyFieldList));
check('a filtered ledger runs its own balance',
  costsOnly.rows.map(r => r.running), [-1200, -2100, -2280]);
check('and totals only what it shows', costsOnly.moneyOut, 2280);
check('leaving the full ledger untouched', moneyRows.moneyOut, 6530);
// Sorting is stable and does not depend on the order the sources were read in.
check('accumulate orders by time',
  accumulate([...moneyRows.rows].reverse()).rows.map(r => r.id),
  moneyRows.rows.map(r => r.id));

/* --- what the row says it is --------------------------------------------- */
// Four bases behave completely differently over a period and the reader has no
// other way to tell which they are looking at.
check('a cost names what it is charged per',
  kindLabel(moneyRows.rows[3]), 'Cost · Share of sales');
check('a delivery just says what it is',
  kindLabel(moneyRows.rows[0]), 'Stock bought');
check('a session says sales', kindLabel(moneyRows.rows[5]), 'Sales');
// 18% of Rs 1,000 — the sentence a reader cannot reconstruct from Rs 180 alone.
check('a rate says what it was taken from',
  chargeDetail(moneyRows.rows[3]), '18% of Rs 1,000 taken');
check('a flat fee explains nothing', chargeDetail(moneyRows.rows[1]), null);

/* ===================================================== Phase 1C-iv · things */

/* --------------------------------------------------- the inventory table */
// One patty line worked through by hand. Levels in brackets are `resulting`.
//
//   T+1h      added   +50  [50]   a real delivery
//   T+2h      added   +30  [80]   undone — reversed
//   T+2h+1m   reversal −30 [50]   reversed, points at the delivery
//   T+3h      sold     −5  [45]
//   T+4h      sold     −5  [40]
//   T+5h      sold    −10  [30]
//   T+5h+10m  returned +2  [32]   a void put two back
//   T+6h      waste    −3  [29]
//   T+7h      stocktake −4 [25]   counted 25 against 29
//   T+8h      stocktake +1 [26]   undone — reversed
//   T+8h+1m   reversal −1  [25]   reversed
//
// used   = 5 + 5 + 10 − 2 = 18    (the returned two were never eaten)
// bought = 50                     (not 80: the undone delivery was never bought)
// waste  = 3
// count variance = −4             (not −3: the undone count found nothing)
// on hand at T+50h = 25, value 25 × 100 = 2,500
//
// consumptionRate reads sold and waste only: 5 + 5 + 10 + 3 = 23 units over
// the distinct hours {3, 4, 5, 6} = 4, so 5.75 an hour, from 4 samples —
// reliable (≥ 3 hours, ≥ 2 samples). Hours left = 25 ÷ 5.75 = 4.3478.
const sl = (
  id: string, at: number, reason: StockMovement['reason'], delta: number, resulting: number,
  over: Partial<StockMovement> = {},
): StockMovement => ({ id, stockItemId: 'pat', delta, resulting, reason, timestamp: at, ...over });
const invLedger: StockMovement[] = [
  sl('i1', T + HOUR, 'added', 50, 50),
  sl('i2', T + 2 * HOUR, 'added', 30, 80, { reversed: true }),
  sl('i3', T + 2 * HOUR + 60_000, 'reversal', -30, 50, { reversed: true, referenceType: 'movement', referenceId: 'i2' }),
  sl('i4', T + 3 * HOUR, 'sold', -5, 45),
  sl('i5', T + 4 * HOUR, 'sold', -5, 40),
  sl('i6', T + 5 * HOUR, 'sold', -10, 30),
  sl('i7', T + 5 * HOUR + 600_000, 'returned', 2, 32),
  sl('i8', T + 6 * HOUR, 'waste', -3, 29),
  sl('i9', T + 7 * HOUR, 'stocktake', -4, 25),
  sl('i10', T + 8 * HOUR, 'stocktake', 1, 26, { reversed: true }),
  sl('i11', T + 8 * HOUR + 60_000, 'reversal', -1, 25, { reversed: true, referenceType: 'movement', referenceId: 'i10' }),
  // Cheese: ten in, ten sold in a single hour. Out, and one sample is no rate.
  sl('c1', T + HOUR, 'added', 10, 10, { stockItemId: 'chz' }),
  sl('c2', T + 3 * HOUR, 'sold', -10, 0, { stockItemId: 'chz' }),
];
const invShelf: StockItem[] = [
  // `quantity` deliberately disagrees with the ledger: the level is read at
  // `asOf`, not off the item.
  { id: 'pat', name: 'Patty', quantity: 99, unit: 'pcs', lowStockThreshold: 10, costPerUnit: 100 },
  { id: 'chz', name: 'Cheese', quantity: 0, unit: 'pcs', lowStockThreshold: 5, costPerUnit: 20 },
  // No ledger and no cost: on hand is the item's own quantity, value unknown.
  { id: 'nap', name: 'Napkins', quantity: 40, unit: 'pcs', lowStockThreshold: 0, costPerUnit: 0 },
];
const served = (id: string, hours: number, endAt: number): TradingSession => ({
  id, name: id, status: 'ended', startedAt: endAt - hours * HOUR, endedAt: endAt,
  ticketCounter: 0, pausedMs: 0,
});
const invRange = { start: T, end: T + 100 * HOUR, label: 'r' };
const invAsOf = T + 50 * HOUR;
const twoPast = [served('a', 2, T + 10 * HOUR), served('b', 4, T + 20 * HOUR)];
// A third session that ends *after* asOf is not a past session yet.
const later = served('late', 5, T + 60 * HOUR);
const threePast = [...twoPast, served('c', 5, T + 30 * HOUR)];
const invRowsAt = (sessions: TradingSession[], asOf = invAsOf, shelf = invShelf) =>
  inventoryRows({ stockItems: shelf, movements: invLedger, sessions, range: invRange, asOf });
const inv2 = invRowsAt([...twoPast, later]);
const patty2 = inv2.find(r => r.item.id === 'pat')!;
check('inventory: used is net of what came back', patty2.used, 18);
check('inventory: an undone delivery was not bought', patty2.bought, 50);
check('  the wrong answer would be 80', patty2.bought === 80, false);
check('inventory: waste', patty2.waste, 3);
check('inventory: an undone count is not variance', patty2.countVariance, -4);
check('  the wrong answer would be −3', patty2.countVariance === -3, false);
check('inventory: on hand is the level at asOf', patty2.onHand, 25);
check('inventory: value at cost', patty2.value, 2500);
// Two past sessions (the late one has not ended by asOf): no usual service yet.
check('inventory: 2 past sessions give hours', patty2.cover?.kind, 'hours');
check('  25 ÷ 5.75 trading hours', patty2.cover?.value ?? null, 4.3478);
// Three past: 2h, 4h, 5h, median 4. 4.3478 ÷ 4 = 1.0870 services.
const patty3 = invRowsAt(threePast).find(r => r.item.id === 'pat')!;
check('inventory: 3 past sessions give services', patty3.cover?.kind, 'services');
check('  4.3478 hours ÷ a median service of 4', patty3.cover?.value ?? null, 1.087);
// The wrong answer is days: 4.3478 ÷ 24 = 0.18. No branch returns a calendar.
check('inventory: cover is never in days',
  [...inv2, ...invRowsAt(threePast)].every(r => r.cover === null
    || ((r.cover.kind === 'hours' || r.cover.kind === 'services')
      && !near(r.cover.value, 4.3478 / 24, 0.001))),
  true);
const cheese2 = inv2.find(r => r.item.id === 'chz')!;
check('inventory: one sale is not a rate', cheese2.cover, null);
check('inventory: nothing left is out', cheese2.status, 'out');
check('inventory: nothing counted is unknown, not 0', cheese2.countVariance, null);
const napkins2 = inv2.find(r => r.item.id === 'nap')!;
check('inventory: an uncosted item has no value', napkins2.value, null);
check('  never Rs 0', napkins2.value === 0, false);
check('inventory: no ledger reads the shelf', napkins2.onHand, 40);
check('inventory: above its threshold is ok', patty2.status, 'ok');
// Threshold 30 against 25 on hand.
check('inventory: at or under the threshold is low',
  invRowsAt(twoPast, invAsOf, [{ ...invShelf[0], lowStockThreshold: 30 }])[0].status, 'low');
// Half past five, after the return and before the waste: [32], not today's 25.
check('inventory: an earlier asOf reads an earlier level',
  invRowsAt(twoPast, T + 5 * HOUR + 30 * 60_000)[0].onHand, 32);

/* ---------------------------------------------------- the business table */
// Three items, one of them uncosted.
//   A  Food    10 sold  Rs 1,000 revenue, Rs 400 cost  → profit 600
//   B  Food     5 sold  Rs   500 revenue, Rs 100 cost  → profit 400
//   C  Drinks   3 sold  Rs   300 revenue, no cost on file
// Costed profit is 600 + 400 = 1,000, so A's share is 0.6 and B's 0.4. C's is
// unknown and stays out of the denominator.
const perf = (
  id: string, category: string, units: number, netRevenue: number, cogs: number,
  costed: boolean, oversold = 0,
): ItemPerformance => ({
  menuItemId: id, name: id.toUpperCase(), category, units, netRevenue, cogs,
  grossProfit: costed ? netRevenue - cogs : 0, marginPct: null, orders: units, costed, oversold,
});
const todaySide = (price: number, unitCost: number) => ({
  price, unitCost, grossPerUnit: price - unitCost,
  marginPct: ((price - unitCost) / price) * 100, contributionPerUnit: price - unitCost,
});
const bizItems = [
  perf('a', 'Food', 10, 1000, 400, true),
  perf('b', 'Food', 5, 500, 100, true, 2),
  perf('c', 'Drinks', 3, 300, 0, false),
];
const bizMargins = [
  { menuItemId: 'a', name: 'A', today: todaySide(100, 30), missing: [], realised: todaySide(100, 40), sold: 10, divergencePct: null, diverged: false },
  { menuItemId: 'b', name: 'B', today: todaySide(100, 20), missing: [], realised: todaySide(100, 20), sold: 5, divergencePct: null, diverged: false },
  { menuItemId: 'c', name: 'C', today: null, missing: ['Ice'], realised: null, sold: 3, divergencePct: null, diverged: false },
] as ItemMargin[];
const bizTrend = [{
  menuItemId: 'a', name: 'A', latestUnits: 5, previousUnits: 4, changePct: 25, rankDelta: 0,
  points: [{ bucketId: '1', label: '1', units: 4, rank: 1 }, { bucketId: '2', label: '2', units: 5, rank: 1 }],
}] as PopularityTrend[];
// C ran out once, long before this period. A never has.
const bizOversells = [{ id: 'ov', menuItemId: 'c', menuItemName: 'C', quantity: 1, timestamp: T - 100 * HOUR }];
const biz = businessRows({ items: bizItems, margins: bizMargins, trend: bizTrend, oversells: bizOversells });
const bizRow = (id: string) => biz.items.find(r => r.id === id)!;
check('business: share of profit, costed', bizRow('a').shareOfProfit, 0.6);
check('business: the other costed share', bizRow('b').shareOfProfit, 0.4);
check('business: an uncosted item has no share', bizRow('c').shareOfProfit, null);
// The wrong answer: C's cost read as 0 makes its Rs 300 all profit, the whole
// becomes 1,300 and A drops to 600 ÷ 1,300 = 0.4615.
check('  not dragged down by the uncosted one', near(bizRow('a').shareOfProfit, 600 / 1300), false);
check('business: uncosted cost is unknown', bizRow('c').cost, null);
check('business: margin today from the recipe', bizRow('a').marginToday, 70);
check('business: realised from what sold', bizRow('a').realisedMargin, 60);
check('business: trend is the change in units', bizRow('a').trend, 25);
check('business: no trend without two sessions', bizRow('b').trend, null);
check('business: never ran out is unknown', bizRow('a').ranOut, null);
check('business: ran out in the period', bizRow('b').ranOut, 2);
check('business: ran out before, not now', bizRow('c').ranOut, 0);
const food = biz.categories.find(r => r.name === 'Food')!;
const drinks = biz.categories.find(r => r.name === 'Drinks')!;
check('business: a category sums its items', [food.sold, food.revenue, food.cost], [15, 1500, 500]);
// Profit 600 + 400 = 1,000 over revenue 1,500 = 66.67%.
check('  realised margin over the category', food.realisedMargin, 66.67);
// Today, weighted by what sold: (70 × 10 + 80 × 5) ÷ (100 × 10 + 100 × 5) = 73.33%.
check('  margin today, weighted by units', food.marginToday, 73.33);
check('  its share is the sum of its items', food.shareOfProfit, 1);
check('business: a partly uncosted category is unknown',
  [drinks.cost, drinks.shareOfProfit, drinks.realisedMargin], [null, null, null]);

/* --------------------------------------------------------- history · stock */
// The same thirteen lines as the inventory table above. Four carry `reversed`:
// the undone delivery i2 and its reversal i3, the undone count i10 and i11.
const stockList = stockFields(invShelf);
check('stock history: undone lines hidden by default',
  visibleStockRows(invLedger, false).map(r => r.id),
  ['i1', 'i4', 'i5', 'i6', 'i7', 'i8', 'i9', 'c1', 'c2']);
check('  and every line with Show undone', visibleStockRows(invLedger, true).length, 13);
// Adjacency on the id: the reversal points back, the original is pointed at.
check('stock history: a reversal shows what it undid',
  undoPartner(invLedger[2], invLedger)?.id, 'i2');
check('  and the original shows what undid it', undoPartner(invLedger[1], invLedger)?.id, 'i3');
check('  an ordinary line is half of nothing', undoPartner(invLedger[3], invLedger), null);
// Tapping Patty's Used opens sold + returned: i4, i5, i6 and the return i7.
// 5 + 5 + 10 − 2 = 18, the same figure the table showed.
const usedOpens = applyFilter(
  visibleStockRows(invLedger, false),
  presetGroup({ stockItemId: 'pat', reasons: ['sold', 'returned'] }, invShelf),
  stockList);
check('stock history: Used opens the lines behind it', usedOpens.map(r => r.id), ['i4', 'i5', 'i6', 'i7']);
check('  and they add up to the cell', -usedOpens.reduce((s, r) => s + r.delta, 0), 18);
// Only a receipt has a cost; a sale is null, never 0. i1 is 50 at Rs 100.
const costField = stockList.find(f => f.id === 'cost')!;
check('stock history: a delivery is costed', costField.value(invLedger[0]), 5000);
check('  a sale has no cost, not Rs 0', costField.value(invLedger[3]), null);
check('History · Stock hides its money', hides('history', 'stock').moneyHidden, true);

// The demo shelf: its one undone delivery is out of sight until asked for.
const demoForStock = buildDemoSnapshot({ now: new Date(2026, 11, 9, 15).getTime() });
const demoReversed = demoForStock.stockMovements.filter(m => m.reversed).length;
check('demo: the reversed pair exists', demoReversed, 2);
check('  and is hidden from History · Stock by default',
  visibleStockRows(demoForStock.stockMovements, false).some(m => m.reversed), false);

/* ------------------------------------------------- finance, after 1C-iv */
// D8: the market crosses at ticket 5, which was rung up on Sunday. Every
// session's tickets start at 1, so "#…" alone names a ticket on each day; the
// event row has to say which day. The session row is its own day already.
const startOfFin = (id: string) => [satSession, sunSession].find(s => s.id === id)?.startedAt;
check('the market crossing names its session',
  crossingLabel(market, startOfFin).startsWith(`${sessionDay(sunSession.startedAt)} · #`), true);
check('  the wrong answer starts at the ticket', crossingLabel(market, startOfFin).startsWith('#'), false);
check('a session row needs no day', crossingLabel(sat, startOfFin).startsWith('#'), true);
check('the crossing carries its session', market.crossing.order?.sessionId, 'sun');

// D7: `financeRows` no longer takes `now`. The demo dataset's rows were
// fingerprinted before the parameter was removed — every grouped event, then a
// date scope with the unassigned row — and must come out identical: 20 rows,
// 22,379 characters of JSON, djb2 2462378797. The demo is anchored to local
// midnight, so this fingerprint is only stable in the zone it was taken in
// (UTC+5); elsewhere it reports the mismatch and the row count still holds.
{
  const NOW = new Date(2026, 11, 9, 15, 0, 0).getTime();
  const built = buildDemoSnapshot({ now: NOW });
  // Phase 1F added add-on lines to eight demo tickets, two add-on items and
  // `patties` to the menu. They are taken back out here, with the add-ons'
  // value off their tickets, so this still compares the dataset the fingerprint
  // was taken from rather than retaking it.
  const d = {
    ...built,
    orders: built.orders.map(o => {
      const extra = o.items.filter(i => i.addOnTo).reduce((s, i) => s + i.price * i.quantity, 0);
      return extra === 0 ? o : {
        ...o, items: o.items.filter(i => !i.addOnTo),
        subtotal: o.subtotal - extra, total: o.total - extra,
      };
    }),
    menuItems: built.menuItems.filter(m => !m.addOn).map(({ patties, ...rest }) => rest),
  };
  const all = { start: 0, end: Number.MAX_SAFE_INTEGER, label: 'All' };
  const demoMix = salesMix(itemPerformance(d.orders, d.menuItems, all), d.menuItems, d.categories);
  const grouped = eventGroups(d.tradingEvents, d.tradingSessions).filter(g => g.grouped);
  const rows = grouped
    .flatMap(g => financeRows({
      sessions: g.sessions, event: { id: g.id, name: g.name, sessions: g.sessions },
      orders: d.orders, costs: d.costEntries, menuItems: d.menuItems, mix: demoMix,
    }))
    .concat(financeRows({
      sessions: d.tradingSessions, orders: d.orders, costs: d.costEntries,
      menuItems: d.menuItems, mix: demoMix, includeUnassigned: true,
    }))
    // The crossing gained `sessionId` in the same phase (D8). It is new
    // information, not a changed figure, so it is taken out before comparing.
    .map(r => (r.crossing.order
      ? { ...r, crossing: { ...r.crossing, order: (({ sessionId, ...rest }) => rest)(r.crossing.order) } }
      : r));
  const json = JSON.stringify(rows);
  let hash = 5381;
  for (let i = 0; i < json.length; i += 1) hash = ((hash * 33) ^ json.charCodeAt(i)) >>> 0;
  check('demo finance rows: count unchanged by D7', rows.length, 20);
  check('  identical to before D7', [json.length, hash], [22379, 2462378797]);
}

/* ======================================== Phase 1F · the board and the counter */

/* --------------------------------------------------- a void takes its edit */
// Three live orders, #01 #02 #03. #02 is open for editing in parked session
// "edit-o2"; parked session "A" is somebody else's cart.
const vOrders = [1, 2, 3].map(n => order({
  id: `o${n}`, seq: n, orderNumber: `0${n}`, timestamp: T + n * 60_000,
  items: [line('a', 'Burger', 1, 100)], subtotal: 100, total: 100,
}));
const vParked = [
  { id: 'edit-o2', label: '02', cart: [], notes: '', lastModified: T, editingOrderId: 'o2' },
  { id: 'A', label: 'A', cart: [line('a', 'Burger', 2, 100)], notes: '', lastModified: T },
];
const voided = voidInLists(vOrders, vParked, 'o2', T + HOUR);
check('void: the edit open on the order goes with it', voided.parked.map(s => s.id), ['A']);
check('  another customer\u2019s cart is untouched', voided.parked[0] === vParked[1], true);
check('void: the order keeps its row, voided', voided.orders.find(o => o.id === 'o2')?.voidedAt, T + HOUR);
// #03 closes up to #02; the voided one keeps the number it had.
check('void: the live orders renumber around it', voided.orders.map(o => o.orderNumber), ['01', '02', '02']);
// Undo restores the list from before; voidStats then counts nothing, and redo
// puts back exactly one — never two.
check('void → undo → redo counts it once',
  [voidStats(voided.orders).voided, voidStats(vOrders).voided, voidStats(voided.orders).voided], [1, 0, 1]);
check('void: no edit open leaves the parked list as it was',
  voidInLists(vOrders, [vParked[1]], 'o1', T).parked, [vParked[1]]);

/* --------------------------------------------------- the Void target */
// A 225 × 180 ticket at (300, 200), no shift, a 1440 × 900 screen. The disc is
// 52 across, 20 clear on both axes: left = 300 − 20 − 52 = 228, top = 200 +
// 180 + 20 = 400.
const ticketRect = { left: 300, top: 200, width: 225, height: 180 };
const voidRect = voidTargetRect(ticketRect, { x: 0, y: 0 }, { width: 1440, height: 900 });
check('void target sits on the bottom-left diagonal', [voidRect.left, voidRect.top], [228, 400]);
check('  releasing on it is over it', isOver({ x: 254, y: 426 }, voidRect), true);
check('  releasing on the ticket is not', isOver({ x: 400, y: 300 }, voidRect), false);
// A ticket at the bottom-left corner: the disc is kept 10 inside the screen.
const cornered = voidTargetRect({ left: 5, top: 700, width: 225, height: 180 }, { x: 0, y: 0 }, { width: 1440, height: 900 });
check('  and is kept on screen', [cornered.left, cornered.top], [10, 900 - 10 - 52]);

/* ------------------------------------------------------------ add-ons */
// The demo menu: Extra cheese is offered on everything (`addOn: {}`); Extra
// patty only on the Classic and the Deluxe.
const demoMenu = demoForStock.menuItems;
const dm = (id: string) => demoMenu.find(m => m.id === id)!;
const dealTest = (m: MenuItem) => isDealItem(m, demoForStock.categories);
const offered = (id: string) => addOnsFor(dm(id), demoMenu, dealTest).map(m => m.name);
check('add-ons: a Classic takes both', offered('m-classic'), ['Extra cheese', 'Extra patty']);
check('add-ons: a Chicken takes cheese only', offered('m-chicken'), ['Extra cheese']);
check('add-ons: none on a deal', offered('m-meal'), []);
check('add-ons: none on an add-on', offered('m-xcheese'), []);

const cartLine = (menuItemId: string, addOnTo?: string): CartItem => ({
  menuItemId, name: menuItemId, price: 0, quantity: 1, ...(addOnTo ? { addOnTo } : {}),
});
// Classic, Coke, cheese→Classic, patty→Classic, cheese→Deluxe (no Deluxe).
const grouped = groupLines([
  cartLine('m-classic'), cartLine('m-coke'), cartLine('m-xcheese', 'm-classic'),
  cartLine('m-xpatty', 'm-classic'), cartLine('m-xcheese', 'm-deluxe'),
]);
check('groupLines: each parent with its add-ons, orphans last',
  grouped.map(g => [g.line.menuItemId, g.line.addOnTo ?? '', g.addOns.map(a => a.menuItemId)]),
  [['m-classic', '', ['m-xcheese', 'm-xpatty']], ['m-coke', '', []], ['m-xcheese', 'm-deluxe', []]]);
// The old key was the menu item alone, which would merge these two lines.
check('lineKey: cheese on a Classic is not cheese on a Deluxe',
  lineKey(cartLine('m-xcheese', 'm-classic')) === lineKey(cartLine('m-xcheese', 'm-deluxe')), false);
check('  and a plain line keys as before plus a bar', lineKey(cartLine('m-coke')), 'm-coke|');

// Revenue does not move except by the add-ons themselves. Before Task 2 the
// demo's all-time net was Rs 400,809. The demo adds three extra patties at
// Rs 250 and five extra cheeses at Rs 80, all on undiscounted, unvoided
// tickets: 750 + 400 = 1,150, so Rs 401,959.
const demoTotals = totalsFor(demoForStock.orders);
const addOnValue = demoForStock.orders
  .filter(o => !o.voidedAt)
  .reduce((sum, o) => sum + o.items.filter(i => i.addOnTo).reduce((s, i) => s + i.price * i.quantity, 0), 0);
check('demo: the add-on lines are worth Rs 1,150', addOnValue, 1150);
check('demo: takings rose by exactly that', demoTotals.netRevenue, 400809 + 1150);
check('demo: an extra patty on a Classic exists',
  demoForStock.orders.some(o => o.items.some(i => i.menuItemId === 'm-xpatty' && i.addOnTo === 'm-classic')), true);

/* ------------------------------------------------------ add-ons in the cart */
// 2 Classic, a cheese and a patty on the Classic, a Coke.
const cartWith = [
  { ...cartLine('m-classic'), quantity: 2 }, cartLine('m-xcheese', 'm-classic'),
  cartLine('m-xpatty', 'm-classic'), cartLine('m-coke'),
];
const keysOf = (c: CartItem[]) => c.map(l => `${lineKey(l)}×${l.quantity}`);
check('cart: 2 → 1 Classic leaves its add-ons alone',
  keysOf(withLineRemoved(cartWith, 'm-classic|')),
  ['m-classic|×1', 'm-xcheese|m-classic×1', 'm-xpatty|m-classic×1', 'm-coke|×1']);
check('cart: the last Classic takes its add-ons with it',
  keysOf(withLineRemoved(withLineRemoved(cartWith, 'm-classic|'), 'm-classic|')), ['m-coke|×1']);
check('cart: removing an add-on leaves its burger',
  keysOf(withLineRemoved(cartWith, 'm-xcheese|m-classic')),
  ['m-classic|×2', 'm-xpatty|m-classic×1', 'm-coke|×1']);
// The same add-on on two burgers is two lines; the old menuItemId match would
// have put the Deluxe's cheese on the Classic's line as ×2.
const twoCheeses = withLineAdded(withLineAdded(cartWith, dm('m-deluxe')), dm('m-xcheese'), 'm-deluxe');
check('cart: cheese on a Deluxe is its own line',
  keysOf(twoCheeses).filter(k => k.startsWith('m-xcheese')), ['m-xcheese|m-classic×1', 'm-xcheese|m-deluxe×1']);
check('cart: another cheese on the Classic adds to its line',
  keysOf(withLineAdded(cartWith, dm('m-xcheese'), 'm-classic')).find(k => k.startsWith('m-xcheese')),
  'm-xcheese|m-classic×2');
// An add-on line is a line: its stock is its own recipe. One Classic with one
// extra cheese takes two cheese slices — the Classic's and the add-on's.
check('cart: a cheesy Classic uses two slices',
  stockUsageForCart([cartLine('m-classic'), cartLine('m-xcheese', 'm-classic')],
    demoMenu, demoForStock.stockAssignments).get('s-cheese'), 2);

/* --------------------------------------------- an add-on, on the printout */
// Rung up as Classic, Coke, then cheese on the Classic. The printed ticket puts
// the cheese under the Classic; at the bottom under the Coke is the wrong answer.
const printed = formatTicket(order({
  items: [
    { ...line('m-classic', 'Classic Burger', 1, 500) },
    { ...line('m-coke', 'Coke', 1, 120) },
    { ...line('m-xcheese', 'Extra cheese', 1, 80), addOnTo: 'm-classic' },
  ],
  subtotal: 700, total: 700,
})).split('\n');
const at = (needle: string) => printed.findIndex(l => l.includes(needle));
check('print: the cheese is under its burger', at('Extra cheese'), at('Classic Burger') + 1);
check('  and not at the bottom under the Coke', at('Extra cheese') > at('Coke'), false);

/* ------------------------------------------------------------ the tally */
// Against the demo menu: Classic and Chicken are singles, the Deluxe a double,
// the Meal Deal is 2 Deluxe + 2 Coke, Extra patty adds one patty.
const tl = (menuItemId: string, quantity = 1, addOnTo?: string): CartItem => {
  const m = dm(menuItemId);
  return {
    menuItemId, name: m.name, price: m.price, quantity,
    ...(m.dealItems ? { dealItems: m.dealItems } : {}), ...(addOnTo ? { addOnTo } : {}),
  };
};
// Meal Deal 4 items (2 Deluxe + 2 Coke) + Classic 1 + Fries 2 = 7 items.
// Burgers: 2 Deluxe doubles + 1 Classic single = 3, {1: 1, 2: 2}.
const meal = ticketTally([tl('m-meal'), tl('m-classic'), tl('m-fries', 2)], demoMenu);
check('tally: a deal is what is in it', [meal.items, meal.burgers, meal.bySize], [7, 3, { 1: 1, 2: 2 }]);
check('  described', describeTally(meal), '7 items · 3 burgers — 1 single, 2 double');
check('  the wrong answer counts lines', meal.items === 4, false);
// 2 Classic + 1 extra patty + 1 extra cheese: items 2 (add-ons are not items),
// burgers 2, the patty on one of them — one single, one double.
const twoClassic = ticketTally(
  [tl('m-classic', 2), tl('m-xpatty', 1, 'm-classic'), tl('m-xcheese', 1, 'm-classic')], demoMenu);
check('tally: add-ons are not items', [twoClassic.items, twoClassic.burgers], [2, 2]);
check('  the patty lands on one burger', twoClassic.bySize, { 1: 1, 2: 1 });
check('  not 4 items, not two singles',
  twoClassic.items !== 4 && JSON.stringify(twoClassic.bySize) !== JSON.stringify({ 1: 2 }), true);
// 1 Classic + 2 extra patties: both on the one burger, a triple.
check('tally: two extra patties on one Classic make a triple',
  ticketTally([tl('m-classic'), tl('m-xpatty', 2, 'm-classic')], demoMenu).bySize, { 3: 1 });
// Hand check 4: a Classic with an extra patty is one burger, all double.
check('tally: Classic + extra patty reads as a double',
  describeTally(ticketTally([tl('m-classic'), tl('m-xpatty', 1, 'm-classic')], demoMenu)),
  '1 burger — all double');
check('tally: Meal Deal alone', describeTally(ticketTally([tl('m-meal')], demoMenu)),
  '4 items · 2 burgers — 2 double');
check('tally: an extra patty for an absent Deluxe adds nothing',
  ticketTally([tl('m-classic'), tl('m-xpatty', 1, 'm-deluxe')], demoMenu).bySize, { 1: 1 });
const gone = ticketTally([{ menuItemId: 'm-gone', name: 'Old item', price: 1, quantity: 2 }], demoMenu);
check('tally: an unknown item is 2 items, 2 unresolved, no burgers',
  [gone.items, gone.unresolved, gone.burgers], [2, 2, 0]);
check('tally: a component found by name still resolves',
  ticketTally([{ menuItemId: 'm-oldmeal', name: 'Old meal', price: 1, quantity: 1,
    dealItems: [{ name: 'Beef Deluxe', quantity: 1 }] }], demoMenu).bySize, { 2: 1 });
check('tally: no burgers reads as items', describeTally(ticketTally([tl('m-fries', 3)], demoMenu)), '3 items');
check('tally: three singles', describeTally(ticketTally([tl('m-classic', 2), tl('m-chicken')], demoMenu)),
  '3 burgers — all single');
check('sumTallies adds field by field',
  sumTallies([meal, ticketTally([tl('m-classic'), tl('m-xpatty', 2, 'm-classic')], demoMenu)]),
  { items: 8, burgers: 4, bySize: { 1: 1, 2: 2, 3: 1 }, unresolved: 0 });

/* ===================================================== Phase 1G · the stockroom */

/* ----------------------------------------------------- the ingredient picker */
// The demo shelf: Beef patty, Chicken fillet, Burger bun, Cheese slice,
// Potatoes, Coke can, Sprite can, Napkins — and, from Phase 2, Beef mince.
// It comes first alphabetically ("Beef m" < "Beef p"), so the untaken three
// are Beef mince, Beef patty, Chicken fillet. "bu" is in Burger bun and nothing
// else — not in "Beef patty", whose letters are b…u but not together.
const demoShelf = demoForStock.stockItems;
check('picker: "bu" finds Burger bun only',
  pickerOrder(demoShelf, new Set(), 'bu').map(i => i.name), ['Burger bun']);
check('picker: case does not matter', pickerOrder(demoShelf, new Set(), 'BU').map(i => i.name), ['Burger bun']);
// Taken items sort after every untaken one, whatever their names.
const pickTaken = pickerOrder(demoShelf, new Set(['s-bun', 's-cheese']), '').map(i => i.name);
check('picker: taken items go last', pickTaken.slice(-2), ['Burger bun', 'Cheese slice']);
check('  the rest alphabetical', pickTaken.slice(0, 3), ['Beef mince', 'Beef patty', 'Chicken fillet']);
check('picker: an empty query is the whole shelf', pickerOrder(demoShelf, new Set(), '  ').length, demoShelf.length);

/* ---------------------------------------------------------- the Recipes grid */
// The demo menu: Water has no recipe (on purpose, for `dataQuality`), so it
// comes first; the Meal Deal is a deal and is not on the grid at all.
const recipes = recipeOrder(demoMenu, demoForStock.stockAssignments).map(m => m.name);
check('recipes: Water (no recipe) before Chicken Burger',
  recipes.indexOf('Water') < recipes.indexOf('Chicken Burger'), true);
check('  no-recipe items first', recipes[0], 'Water');
check('  a deal is not on the grid', recipes.includes('Meal Deal'), false);
check('  the rest alphabetical', recipes.slice(1, 4), ['Beef Deluxe', 'Chicken Burger', 'Classic Burger']);

/* --- no stock figure moves (1G's regression, for Tasks 4–6 when they land) */
// 1G rearranges stock screens and must not move a number. Recorded on the demo
// at the 1G cut line, before the item sheet and the Shelf: waste Rs 1,564.22,
// count variance Rs 215.93, stock bought Rs 205,257, shelf value Rs 33,890.07
// with one uncosted item. The demo is anchored to local midnight (UTC+5 here).
//
// Phase 2 added one item to the demo, Beef mince, bought once — 4,200 g for
// Rs 6,720 — and in no recipe. So the 1G figures stand plus exactly that and
// nothing else: bought 205,257 + 6,720 = 211,977; on the shelf 4,200 g at
// Rs 1.60 = 6,720, so 33,890.07 + 6,720 = 40,610.07. Waste and variance do
// not move. Any other difference is a stock figure that moved.
const MINCE = 6720;
{
  const all = { start: 0, end: Number.MAX_SAFE_INTEGER, label: 'All' };
  const shrink = shrinkageValue(demoForStock.stockMovements, demoForStock.stockItems, all);
  const held = inventoryValue(demoForStock.stockItems);
  check('1G: waste and variance unchanged',
    [Math.round(shrink.waste * 100) / 100, Math.round(shrink.variance * 100) / 100], [1564.22, 215.93]);
  check('  stock bought unchanged',
    stockPurchasesValue(demoForStock.stockMovements, demoForStock.stockItems, 0, Number.MAX_SAFE_INTEGER), 205257 + MINCE);
  check('  shelf value unchanged', [Math.round(held.total * 100) / 100, held.uncosted], [33890.07 + MINCE, 1]);
  const mince = demoForStock.stockItems.find(s => s.id === 's-mince');
  check('2: demo mince reads 4.2 kg, about 32 patties',
    mince && [formatQuantityLabel(mince.quantity, mince.unit), formatWithPortion(mince.quantity, mince.unit, mince.portion)],
    ['4.2 kg', 'about 32 patties']);
  check('  and is in no recipe', demoForStock.stockAssignments.some(a => a.stockItemId === 's-mince'), false);
}

/* ------------------------------------------------------ quantile (1E, Task 1) */
// R-7: rank = (n − 1) × p over [1,2,3,4,5].
//   p50: rank 2   → sorted[2] = 3
//   p80: rank 3.2 → 4 + 0.2 × (5 − 4) = 4.2
//   p0:  rank 0   → 1;  p100: rank 4 → 5
check('quantile: [1..5] p50 = 3', quantile([1, 2, 3, 4, 5], 0.5), 3);
check('quantile: [1..5] p80 = 4.2', quantile([1, 2, 3, 4, 5], 0.8), 4.2);
check('quantile: [1..5] p0 = 1', quantile([1, 2, 3, 4, 5], 0), 1);
check('quantile: [1..5] p100 = 5', quantile([1, 2, 3, 4, 5], 1), 5);
// Unsorted input sorts first: [5,1,4,2,3] is the same sample.
check('quantile: order of input does not matter', quantile([5, 1, 4, 2, 3], 0.8), 4.2);
// Nearest-rank would give 4 at p80 — the staircase the doc comment rules out.
check('  wrong answer (nearest rank 4) is not returned', quantile([1, 2, 3, 4, 5], 0.8) === 4, false);
check('quantile: empty is null, not 0', quantile([], 0.5), null);

/* --------------------------------------------------- pace (1E, Task 2) */
// One shape, used five times a week apart (so every one shares a weekday):
// two hours of trading, no pause, Rs 100 at 0:30, Rs 100 at 1:00, Rs 200 at
// 1:30 — Rs 400 in all. Cumulative share at each quarter hour, marks 0..8:
//   0:00 0 · 0:15 0 · 0:30 100/400 = .25 · 0:45 .25 · 1:00 200/400 = .5
//   1:15 .5 · 1:30 400/400 = 1 · 1:45 1 · 2:00 1
console.log('\nPace');
{
  const MINUTE_ = 60_000;
  const WEEK = 7 * 24 * HOUR;
  const paceSession = (id: string, startedAt: number, over: Partial<TradingSession> = {}): TradingSession => ({
    id, name: id, status: 'ended', startedAt, endedAt: startedAt + 2 * HOUR,
    ticketCounter: 0, pausedMs: 0, ...over,
  });
  const sale = (sid: string, n: number, at: number, rupees: number) => order({
    id: `${sid}-${n}`, sessionId: sid, timestamp: at,
    items: [line('a', 'Burger', rupees / 100, 100)], subtotal: rupees, total: rupees,
  });
  const shapeOrders = (sid: string, start: number) => [
    sale(sid, 1, start + 30 * MINUTE_, 100),
    sale(sid, 2, start + 60 * MINUTE_, 100),
    sale(sid, 3, start + 90 * MINUTE_, 200),
  ];
  const past = [0, 1, 2, 3, 4].map(k => paceSession(`p${k}`, T + k * WEEK));
  const pastOrders = past.flatMap(s => shapeOrders(s.id, s.startedAt));

  check('pace: curve at each quarter hour', paceCurve(past[0], pastOrders)!.shares,
    [0, 0, 0.25, 0.25, 0.5, 0.5, 1, 1, 1]);
  check('pace: a live session has no curve', paceCurve({ ...past[0], status: 'active', endedAt: undefined }, pastOrders), null);
  // A void is not takings: voiding the Rs 200 leaves 200, so 0:30 is 100/200.
  const voided = pastOrders.map(o => (o.id === 'p0-3' ? { ...o, voidedAt: T } : o));
  check('pace: a void is not in the curve', paceCurve(past[0], voided)!.shares[2], 0.5);
  // 0:52:30 is halfway from 0:45 (.25) to 1:00 (.5): .375. A step would say .25.
  check('pace: between marks is a straight line', shareAt([0, 0, 0.25, 0.25, 0.5], 52.5 * MINUTE_), 0.375);
  check('  past the last mark it had finished', shareAt([0, 0.5, 1], 5 * HOUR), 1);

  // Today: a week after the last, Rs 300 taken by 0:10, read at 1:00 of
  // trading. Every curve is at .5 there, so each projects 300 ÷ .5 = 600 —
  // twice the takings — and the band collapses to one figure.
  const curves = paceCurves(past, pastOrders);
  const liveStart = T + 5 * WEEK;
  const today: TradingSession = {
    id: 'live', name: 'Tonight', status: 'active', startedAt: liveStart, ticketCounter: 1, pausedMs: 0,
  };
  const todayOrders = [...pastOrders, sale('live', 1, liveStart + 10 * MINUTE_, 300)];
  const at = (over: Partial<TradingSession>, now: number, list = [...past, today]) => projectSession({
    live: { ...today, ...over }, orders: todayOrders, sessions: list, curves, now,
  });
  const p = at({}, liveStart + 60 * MINUTE_);
  check('pace: 50% through a 50% curve projects 2×',
    p.kind === 'projected' ? [p.p25, p.p50, p.p75] : p, [600, 600, 600]);
  check('  "similar sessions were 50% done"', p.kind === 'projected' ? p.shareSoFar : p, 0.5);
  check('  five on the same weekday', p.kind === 'projected' ? [p.basis.kind, p.comparables] : p, ['weekday', 5]);

  // Four is not five: no projection, and it says how many it has.
  check('pace: four comparables → none, with the count',
    at({}, liveStart + 60 * MINUTE_, [...past.slice(0, 4), today]), { kind: 'tooFew', have: 4 });

  // Paused for half an hour and resumed: at 1:30 on the wall clock it has
  // traded 1:00, so it reads the curves at .5 and still projects 600. Reading
  // them at 1:30 (wall clock) would find 1 and project 300 — the wrong answer.
  const paused = at({ pausedMs: 30 * MINUTE_ }, liveStart + 90 * MINUTE_);
  check('pace: a pause does not advance the mark',
    paused.kind === 'projected' ? [paused.elapsedMs, paused.p50] : paused, [HOUR, 600]);
  check('  wrong answer (wall clock, 300) is not it', paused.kind === 'projected' && paused.p50 === 300, false);
  // Paused right now, since 1:00: the clock keeps running but trading does not.
  const pausing = at({ status: 'paused', pausedAt: liveStart + 60 * MINUTE_ }, liveStart + 3 * HOUR);
  check('  a pause in progress does not either', pausing.kind === 'projected' ? pausing.elapsedMs : pausing, HOUR);

  // At 0:15 every curve is still at 0 — dividing by it is the error.
  check('pace: too early to divide by a share', at({}, liveStart + 15 * MINUTE_).kind, 'tooEarly');
  check('pace: nothing sold yet', projectSession({
    live: today, orders: pastOrders, sessions: [...past, today], curves, now: liveStart + 60 * MINUTE_,
  }).kind, 'noSales');

  // A past session that paused overnight. Rs 100 at 0:30, a 10-hour pause
  // from 1:00, Rs 300 at 11:30 on the wall clock, ended at 12:00. Gaps:
  // 0:30, 11:00, 0:30 — the 10 hours fold into the 11-hour gap, so the second
  // sale is at 11:30 − 10:00 = 1:30 of trading, and the curve is 2:00 long
  // (9 marks). Counting the night would make it 12:00 long (49 marks).
  const night = paceSession('night', T, { endedAt: T + 12 * HOUR, pausedMs: 10 * HOUR });
  const nightOrders = [sale('night', 1, T + 30 * MINUTE_, 100), sale('night', 2, T + 11.5 * HOUR, 300)];
  check('pace: the pause folds into the longest gap',
    tradingOffsets(night, nightOrders.map(o => o.timestamp)), [30 * MINUTE_, 90 * MINUTE_]);
  const nightCurve = paceCurve(night, nightOrders)!;
  check('  so the curve is two hours, not twelve', nightCurve.shares.length, 9);
  check('  and is .25 until 1:30, then done', [nightCurve.shares[5], nightCurve.shares[6]], [0.25, 1]);

  // Tiers: three earlier days of this event are not enough, so the weekday
  // tier (five) is used; with five event days, the event wins.
  const eventDays = [5, 6, 7].map(k => paceSession(`e${k}`, T + k * WEEK + 24 * HOUR, { eventId: 'mkt' }));
  check('comparables: 3 event days → weekday',
    comparableSessions([...past, ...eventDays], { eventId: 'mkt', startedAt: liveStart }).basis.kind, 'weekday');
  const moreDays = [8, 9].map(k => paceSession(`e${k}`, T + k * WEEK + 24 * HOUR, { eventId: 'mkt' }));
  check('comparables: 5 event days → event',
    comparableSessions([...past, ...eventDays, ...moreDays], { eventId: 'mkt', startedAt: liveStart }).basis.kind, 'event');
  // Ten sessions, most recent eight, newest first.
  const ten = [...past, ...eventDays, ...moreDays];
  check('comparables: the newest eight', sessionsLike(ten, { kind: 'all' }).map(s => s.id),
    ['e9', 'e8', 'e7', 'e6', 'e5', 'p4', 'p3', 'p2']);

  // Break-even off the p50 curve, scaled through Rs 300 at 1:00 (share .5).
  // Rs 450 needs share .5 × 450/300 = .75. The curve is .5 at 1:15 and 1 at
  // 1:30, so .75 is halfway: 1:22:30 = 82.5 minutes of trading.
  if (p.kind === 'projected') {
    check('break-even: read off the p50 curve', breakEvenEta(p, 450), { kind: 'at', tradingMs: 82.5 * MINUTE_ });
    check('  already covered', breakEvenEta(p, 250), { kind: 'passed' });
    // Rs 700 needs share 1.17 — more than a whole day.
    check('  more than the curve ever reaches', breakEvenEta(p, 700), { kind: 'unlikely' });
  }
}

/* -------------------------------------------- the pace panel (1E, Task 3) */
// The prompt's own example, as a projection: Rs 14,200 at 2h 40m (160 min),
// the p50 curve 61% done, p25 Rs 20,000, p75 Rs 26,500, break-even Rs 18,400
// crossing at a wall-clock instant the stub prints as "4:40 pm".
console.log('\nPace panel');
{
  const projected: Projection = {
    kind: 'projected', basis: { kind: 'weekday', day: 6 }, comparables: 8,
    revenueSoFar: 14200, elapsedMs: 160 * 60_000, shareSoFar: 0.61,
    p25: 20000, p50: 23000, p75: 26500, medianShares: [],
  };
  const clock = () => '4:40 pm';
  const at = { kind: 'at' as const, tradingMs: 200 * 60_000 };
  check('pace panel: the prompt\'s sentence', describePace(
    { projection: projected, breakEven: { revenue: 18400, eta: at }, crossingAt: T }, clock),
  ['Rs 14,200 so far, 2h 40m in.', 'Similar sessions were 61% done at this point.',
    'Projected Rs 20,000 – 26,500.', 'Break-even Rs 18,400 — likely passed around 4:40 pm.']);
  // A range, never a point: the p50 (Rs 23,000) is not what it says.
  check('  wrong answer (a point) is not it', describePace(
    { projection: projected, breakEven: null, crossingAt: null }, clock).some(l => l.includes('23,000')), false);
  // Break-even blocked: the sentence is left out, not filled with a dash.
  check('pace panel: blocked break-even is omitted', describePace(
    { projection: projected, breakEven: null, crossingAt: null }, clock).length, 3);
  // Paused: 200 − 160 = 40 minutes of trading still to go, no clock time.
  check('pace panel: paused says trading time', describePace(
    { projection: projected, breakEven: { revenue: 18400, eta: at }, crossingAt: null }, clock)[3],
  'Break-even Rs 18,400 — likely passed after about 40m more trading.');
  check('pace panel: fewer than five', describePace(
    { projection: { kind: 'tooFew', have: 1 }, breakEven: null, crossingAt: null }, clock),
  ['Need 5 similar sessions to project — have 1.']);
  check('pace panel: basis in words', [
    describeBasis({ kind: 'weekday', day: 6 }, 8), describeBasis({ kind: 'event', eventId: 'x' }, 5),
    describeBasis({ kind: 'all' }, 8)],
  ['8 recent Saturdays', '5 earlier days of this event', '8 recent sessions']);
}

/* ---------------------------------------------------- prep list (1E, Task 4) */
// Five ended sessions. Burger sold 10 every time and ran out every time —
// 3 of those 10 rung up past the shelf — so demand is 10 + 3 = 13 each time.
// Fries sold 2, 4, 6, 8, 10. One Meal Deal (two burgers) each time.
//   Burger: [13 ×5] → p50 13, p80 13.           Mean sales would say 10.
//   Fries:  p50 rank 2 → 6; p80 rank 3.2 → 8 + .2 × 2 = 8.4 → 9;
//           p95 rank 3.8 → 8 + .8 × 2 = 9.6 → 10.
//   Deal:   1 each → 1.
// Ingredients at p80: patty 13 + 2 × 1 = 15, have 6 → short 9;
// bun 15, have 20 → short 0; potato 9 × 150 g = 1,350 g, have 1,000 → 350.
console.log('\nPrep list');
{
  const prepMenu: MenuItem[] = [
    { id: 'pb', name: 'Burger', price: 300, showInOrderMode: true, category: 'Burgers' },
    { id: 'pf', name: 'Fries', price: 150, showInOrderMode: true, category: 'Sides' },
    { id: 'pd', name: 'Meal Deal', price: 700, showInOrderMode: true, category: 'Deals',
      dealItems: [{ menuItemId: 'pb', name: 'Burger', quantity: 2 }] },
    { id: 'pw', name: 'Water', price: 50, showInOrderMode: true, category: 'Drinks' },
  ];
  const prepRecipes: MenuItemStockAssignment[] = [
    { menuItemId: 'pb', stockItemId: 'pat', quantityPerItem: 1 },
    { menuItemId: 'pb', stockItemId: 'bun', quantityPerItem: 1 },
    { menuItemId: 'pf', stockItemId: 'pot', quantityPerItem: 150 },
  ];
  const prepShelf: StockItem[] = [
    { id: 'pat', name: 'Patty', quantity: 6, unit: 'pcs', lowStockThreshold: 0, costPerUnit: 50 },
    { id: 'bun', name: 'Bun', quantity: 20, unit: 'pcs', lowStockThreshold: 0, costPerUnit: 10 },
    { id: 'pot', name: 'Potato', quantity: 1000, unit: 'g', lowStockThreshold: 0, costPerUnit: 0.1 },
  ];
  const DAYS = 24 * HOUR;
  const prepSessions: TradingSession[] = [0, 1, 2, 3, 4].map(k => ({
    id: `ps${k}`, name: `S${k}`, status: 'ended', startedAt: T + k * DAYS, endedAt: T + k * DAYS + 4 * HOUR,
    ticketCounter: 3, pausedMs: 0,
  }));
  const prepOrders: Order[] = prepSessions.flatMap((s, k) => [
    order({ id: `${s.id}-a`, sessionId: s.id, timestamp: s.startedAt + HOUR,
      items: [{ ...line('pb', 'Burger', 10, 300), oversoldQuantity: 3 }] }),
    order({ id: `${s.id}-b`, sessionId: s.id, timestamp: s.startedAt + HOUR,
      items: [line('pf', 'Fries', 2 * (k + 1), 150), line('pd', 'Meal Deal', 1, 700)] }),
    // A void is not demand: 50 burgers that never happened.
    order({ id: `${s.id}-v`, sessionId: s.id, timestamp: s.startedAt + HOUR, voidedAt: T,
      items: [line('pb', 'Burger', 50, 300)] }),
  ]);
  const prep = (p: number, basis: ComparableBasis = { kind: 'all' }) => prepList({
    menuItems: prepMenu, assignments: prepRecipes, stockItems: prepShelf, orders: prepOrders,
    sessions: prepSessions, basis, p,
  });
  const p80 = prep(0.8);
  const rows = p80.kind === 'list' ? p80.items.map(r => [r.menuItem.name, r.typical, r.suggested]) : p80;
  check('prep: items at p80', rows, [['Burger', 13, 13], ['Fries', 6, 9], ['Meal Deal', 1, 1]]);
  // The item that sold out every time is prepped for more than it sold.
  check('  sold out every time → more than it sold', p80.kind === 'list' && p80.items[0].suggested > 10, true);
  check('  wrong answer (mean sales, 10) is not it', p80.kind === 'list' && p80.items[0].suggested === 10, false);
  check('  water, never sold, is not on the list', p80.kind === 'list' && p80.items.some(r => r.menuItem.id === 'pw'), false);
  check('prep: ingredients, short ones first',
    p80.kind === 'list' ? p80.ingredients.map(r => [r.stockItem.name, r.needed, r.have, r.short]) : p80,
    [['Patty', 15, 6, 9], ['Potato', 1350, 1000, 350], ['Bun', 15, 20, 0]]);
  const fries = (p: number) => { const l = prep(p); return l.kind === 'list' ? l.items.find(r => r.menuItem.id === 'pf')!.suggested : null; };
  check('prep: p50 / p80 / p95 for fries', [fries(0.5), fries(0.8), fries(0.95)], [6, 9, 10]);
  check('  p95 suggests more than p50', (fries(0.95) ?? 0) > (fries(0.5) ?? 0), true);
  // Five consecutive days cover five weekdays; the sixth day's is not one of them.
  const unseen = new Date(T + 5 * DAYS).getDay();
  check('prep: a weekday with no sessions → too few',
    prep(0.8, { kind: 'weekday', day: unseen }), { kind: 'tooFew', basis: { kind: 'weekday', day: unseen }, have: 0 });
  check('prep: demand counts the oversold once more', sessionDemand(prepOrders, 'ps0').get('pb'), 13);
}

/* ---------------------------------------------------- prep sheet (1E, Task 5) */
console.log('\nPrep sheet');
{
  check('prep sheet: basis keys round-trip', [
    basisFromKey(basisKey({ kind: 'all' })), basisFromKey(basisKey({ kind: 'weekday', day: 6 })),
    basisFromKey(basisKey({ kind: 'event', eventId: 'evt:x' }))],
  [{ kind: 'all' }, { kind: 'weekday', day: 6 }, { kind: 'event', eventId: 'evt:x' }]);
  // What is printed, for a list of one item and two ingredients: the
  // suggested figure, and a dash rather than "0 pcs" where nothing is short.
  const printed = prepPrintLines({
    kind: 'list', basis: { kind: 'all' }, sessions: 8,
    items: [{ menuItem: { id: 'b', name: 'Burger', price: 1, showInOrderMode: true, category: 'x' }, typical: 11, suggested: 13 }],
    ingredients: [
      { stockItem: { id: 'p', name: 'Patty', quantity: 6, unit: 'pcs', lowStockThreshold: 0, costPerUnit: 1 }, needed: 13, have: 6, short: 7 },
      { stockItem: { id: 'n', name: 'Bun', quantity: 20, unit: 'pcs', lowStockThreshold: 0, costPerUnit: 1 }, needed: 13, have: 20, short: 0 },
    ],
  }, 0.8, 'Recent sessions');
  check('prep sheet: printed lines', printed, [
    'For one service, like Recent sessions', 'p80 of 8 sessions', '', 'Burger: 13', '',
    'INGREDIENTS (need / have / short)',
    'Patty: 13 pcs / 6 pcs / 7 pcs',
    'Bun: 13 pcs / 20 pcs / -']);
  check('prep sheet: too few prints nothing', prepPrintLines({ kind: 'tooFew', basis: { kind: 'all' }, have: 2 }, 0.8, 'x'), []);
  // On the demo: twelve ended sessions, so "Recent sessions" has its eight,
  // and p95 asks for at least as much of everything as p50 — and more in all.
  const demoPrep = (p: number) => {
    const l = prepList({
      menuItems: demoForStock.menuItems, assignments: demoForStock.stockAssignments,
      stockItems: demoForStock.stockItems, orders: demoForStock.orders,
      sessions: demoForStock.tradingSessions, basis: { kind: 'all' }, p,
    });
    return l.kind === 'list' ? l.items.reduce((n, r) => n + r.suggested, 0) : null;
  };
  check('prep: demo p95 total above p50 total', (demoPrep(0.95) ?? 0) > (demoPrep(0.5) ?? Infinity), true);
}

/* ------------------------------------------- the idle cutoff (sessionForStats) */
// A session not ended after its last order is read as ended 30 minutes after it.
console.log('\nIdle cutoff');
{
  const M = 60_000;
  const ses = (over: Partial<TradingSession>): TradingSession => ({
    id: 'i', name: 'i', status: 'ended', startedAt: T, ticketCounter: 0, pausedMs: 0, ...over,
  });
  const hours = (s: TradingSession, times: number[], now: number) =>
    sessionTradingHours(sessionForStats(s, times, now), now);

  // Forgotten overnight: orders at 1:00 and 2:00, ended at 20:00. Last order
  // 2:00 + 0:30 = 2:30 of trading. Wrong: 20 hours.
  const forgot = ses({ endedAt: T + 20 * HOUR });
  check('idle: forgotten session ends 30 min after last order',
    hours(forgot, [T + HOUR, T + 2 * HOUR], T + 30 * HOUR), 2.5);
  check('  wrong answer (20 h) is not it', hours(forgot, [T + HOUR, T + 2 * HOUR], T + 30 * HOUR) === 20, false);
  check('  the stored session is untouched', forgot.endedAt, T + 20 * HOUR);
  // Last order 3:50, ended 4:00 — inside the buffer, the same object back.
  const closed = ses({ endedAt: T + 4 * HOUR });
  check('idle: ended inside the buffer is unchanged',
    sessionForStats(closed, [T + 230 * M], T + 30 * HOUR) === closed, true);
  // A pause in the forgotten tail: order at 1:00, ended at 20:00, 5 h paused.
  // Gaps 1:00, 0:30 (to the cut), 18:30 — the 5 h fold into the 18:30, so
  // nothing is paused before the cut: 1.5 h. Subtracting 5 h from 1.5 h
  // would give 0, the wrong answer.
  check('idle: a pause in the tail is dropped, not subtracted',
    hours(ses({ endedAt: T + 20 * HOUR, pausedMs: 5 * HOUR }), [T + HOUR], T + 30 * HOUR), 1.5);
  // An overnight market pause between orders, ended 20 min after the last:
  // unchanged. Order 1:00, 10 h pause, order 12:00, ended 12:20.
  const market = ses({ endedAt: T + 12 * HOUR + 20 * M, pausedMs: 10 * HOUR });
  check('idle: a pause between orders is kept',
    sessionForStats(market, [T + HOUR, T + 12 * HOUR], T + 30 * HOUR) === market, true);
  // Still open, last order at 1:00, read the next day at 30:00: 1.5 h, and
  // the status is still active — it is the till's open session.
  const open = ses({ status: 'active' });
  const openStats = sessionForStats(open, [T + HOUR], T + 30 * HOUR);
  check('idle: an open session left running', [sessionTradingHours(openStats, T + 30 * HOUR), openStats.status],
    [1.5, 'active']);
  check('  inside the buffer it is live as usual', sessionForStats(open, [T + HOUR], T + 80 * M) === open, true);
  // No orders at all, ended at 5:00: half an hour.
  check('idle: no orders → 30 min from the start', hours(ses({ endedAt: T + 5 * HOUR }), [], T + 30 * HOUR), 0.5);
  // Paused at 1:10 after an order at 1:00, read at 10:00: the pause in
  // progress is not idle trading. Trading stopped at 1:10 — unchanged.
  const pausing = ses({ status: 'paused', pausedAt: T + 70 * M });
  check('idle: a pause in progress is not idle', sessionForStats(pausing, [T + HOUR], T + 10 * HOUR) === pausing, true);
  // sessionsForStats groups by session id, voids included.
  const many = sessionsForStats([forgot, { ...closed, id: 'j' }], [
    order({ id: 'v', sessionId: 'i', timestamp: T + 2 * HOUR, voidedAt: T + 2 * HOUR }),
    order({ id: 'w', sessionId: 'j', timestamp: T + 230 * M }),
  ], T + 30 * HOUR);
  check('idle: by session, a void counts as activity', many.map(s => s.endedAt), [T + 150 * M, T + 4 * HOUR]);
}

/* ------------------------------------------------- Phase 2: units, portions */
{
  console.log('\nPhase 2 — parseQuantity, one field for every unit');
  // 1.5 × 1000 = 1500 g.
  check('qty: "1.5kg" on a g item → 1500', parseQuantity('1.5kg', 'g'), { base: 1500, unit: 'kg' });
  check('qty: "1.5 KG" — any case, any spacing', parseQuantity('1.5 KG', 'g'), { base: 1500, unit: 'kg' });
  check('qty: "500" on a g item is grams', parseQuantity('500', 'g'), { base: 500, unit: 'g' });
  // 2 × 1000 = 2000 ml.
  check('qty: "2 L" on an ml item → 2000', parseQuantity('2 L', 'ml'), { base: 2000, unit: 'L' });
  check('qty: "250 ml" stays 250', parseQuantity('250 ml', 'ml'), { base: 250, unit: 'ml' });
  check('qty: "12" on a pcs item is pieces', parseQuantity('12', 'pcs'), { base: 12, unit: 'pcs' });
  const mismatch = parseQuantity('2 kg', 'pcs');
  check('qty: "2 kg" on a pcs item is an error', 'error' in mismatch, true);
  check('  and the error names the mismatch', 'error' in mismatch && /pcs/.test(mismatch.error) && /kg/.test(mismatch.error), true);
  // The wrong answer: 2 × 1000 read as pieces.
  check('  wrong answer (2000 pcs) is not it', 'base' in mismatch && mismatch.base === 2000, false);
  check('qty: "abc" is an error', 'error' in parseQuantity('abc', 'g'), true);
  check('qty: "0" is zero, not an error', parseQuantity('0', 'g'), { base: 0, unit: 'g' });
  check('qty: "-5" is an error', 'error' in parseQuantity('-5', 'g'), true);
  check('qty: "" is an error (nothing typed)', 'error' in parseQuantity('', 'g'), true);
  check('qty: "3 furlongs" is an error', 'error' in parseQuantity('3 furlongs', 'g'), true);
  check('qty: "1,500 g" reads the separator', parseQuantity('1,500 g', 'g'), { base: 1500, unit: 'g' });
  // A 130 g patty: 2 × 130 = 260 g; the label in either number.
  const patty = { label: 'patty', size: 130 };
  check('qty: "2 patties" with a 130 g portion → 260', parseQuantity('2 patties', 'g', patty), { base: 260, unit: 'patty' });
  check('qty: "1 Patty" → 130', parseQuantity('1 Patty', 'g', patty), { base: 130, unit: 'patty' });
  check('qty: "2 patties" with no portion is an error', 'error' in parseQuantity('2 patties', 'g'), true);
  check('formatBase: 1500 g reads "1,500 g"', formatBase(1500, 'g'), '1,500 g');
  check('formatBase: kg is shown as its base', formatBase(2000, 'kg'), '2,000 g');

  console.log('\nPhase 2 — formatWithPortion, a lens on the shelf');
  // 4200 / 130 = 32.31 → floor 32. Rounding would also give 32; 4250 / 130
  // = 32.69 separates them: floor 32, round 33.
  check('portion: 4200 g of 130 g patties', formatWithPortion(4200, 'g', patty), 'about 32 patties');
  check('portion: 4250 g floors to 32 (round says 33)', formatWithPortion(4250, 'g', patty), 'about 32 patties');
  // 130 / 130 = 1 exactly — singular.
  check('portion: exactly one is singular', formatWithPortion(130, 'g', patty), 'about 1 patty');
  check('portion: none set → null', formatWithPortion(4200, 'g'), null);
  check('portion: a pcs item never shows one', formatWithPortion(12, 'pcs', { label: 'bun', size: 1 }), null);
  check('plural: slice, patty, box',
    [pluralLabel('slice'), pluralLabel('patty'), pluralLabel('box')], ['slices', 'patties', 'boxes']);
}

/* ------------------------------------------- Phase 2: the portion column */
{
  console.log('\nPhase 2 — stock_items.portion, read back');
  check('portion: JSON reads back whole', parsePortion('{"label":"patty","size":130}'), { label: 'patty', size: 130 });
  check('portion: NULL is no portion', parsePortion(null), undefined);
  // A zero size would divide the shelf by zero on every tile: no portion.
  check('portion: size 0 is no portion', parsePortion('{"label":"patty","size":0}'), undefined);
  check('portion: no label is no portion', parsePortion('{"label":"  ","size":130}'), undefined);
  check('portion: garbage is no portion', parsePortion('{not json'), undefined);
  // A recipe row typed as 1 patty is stored as 130 g. The patty later becomes
  // 145 g: the stored row is still 130 — it was resolved when it was saved,
  // and nothing re-reads the text. Re-parsing "1 patty" would say 145, the
  // wrong answer for a recipe written last week.
  const stored = parseQuantity('1 patty', 'g', { label: 'patty', size: 130 });
  check('portion: "1 patty" is stored as 130 g', 'base' in stored ? stored.base : null, 130);
  check('  a later 145 g patty is a different number', 'base' in stored && stored.base === 145, false);
}

/* --------------------------------------------- Phase 2: the no-recipe badge */
{
  console.log('\nPhase 2 — one list of items with no recipe');
  // The demo: Water has no recipe on purpose; the Meal Deal has none of its
  // own but is a deal, so its components stand for it; Extra cheese and Extra
  // patty have theirs (1F). Napkins and Beef mince are stock, not menu items.
  const none = itemsWithoutRecipe(demoMenu, demoForStock.stockAssignments).map(m => m.name);
  check('no recipe: the demo menu → Water only', none, ['Water']);
  check('  a deal is never on it', none.includes('Meal Deal'), false);
  // The wrong answer: counting the deal, which has no rows of its own, gives 2.
  check('  wrong answer (2, counting the deal) is not it', none.length === 2, false);
  // An add-on with no recipe is on it: it sells without touching the shelf.
  const sauce: MenuItem = { id: 'm-sauce', name: 'Extra sauce', price: 30, showInOrderMode: true, category: 'Burgers', addOn: {} };
  check('  an add-on with no recipe is on it',
    itemsWithoutRecipe([...demoMenu, sauce], demoForStock.stockAssignments).map(m => m.name), ['Water', 'Extra sauce']);
  check('  and the Recipes grid agrees: Water first', recipeOrder(demoMenu, demoForStock.stockAssignments)[0].name, 'Water');

  console.log('\nPhase 2 — the Inventory home tile');
  check('home: both', inventoryCaption(2, 3), '2 running low · 3 menu items have no recipe');
  check('home: one item, singular', inventoryCaption(0, 1), '1 menu item has no recipe');
  check('home: low only', inventoryCaption(4, 0), '4 running low');
  check('home: neither', inventoryCaption(0, 0), 'Stock and recipes');
}

/* ------------------------------------- Phase 2: Use up stops at the shelf */
{
  console.log('\nPhase 2 — Use up cannot go below zero');
  check('use up: 3 of 10 is fine', takeOffRefusal(3, 10, 'pcs'), null);
  check('use up: all 10 of 10 is fine', takeOffRefusal(10, 10, 'pcs'), null);
  // 12 of 10 would leave −2: refused, pointing at Count.
  check('use up: 12 of 10 is refused', takeOffRefusal(12, 10, 'pcs'), 'Only 10 pcs on the shelf. If there are really more, Count it first.');
  check('use up: in kg as the shelf reads', takeOffRefusal(5000, 4200, 'g'), 'Only 4.2 kg on the shelf. If there are really more, Count it first.');
  check('use up: nothing left', takeOffRefusal(1, 0, 'pcs'), 'The app thinks there are none left. If there are, Count them first.');
}

/* --------------------------------------------- Phase 3: the grill, in patties */
{
  console.log('\nPhase 3 — grillLoad and fitOnGrill');
  // Meal Deal = 2 Beef Deluxe (2 patties each) + 2 Coke: 2 × 2 = 4.
  check('grill: Meal Deal loads 4', grillLoad({ items: [tl('m-meal')] }, demoMenu), 4);
  // Classic (1) + Extra patty on it (+1): one double, 2.
  check('grill: Classic + Extra patty loads 2', grillLoad({ items: [tl('m-classic'), tl('m-xpatty', 1, 'm-classic')] }, demoMenu), 2);
  check('grill: Loaded Fries loads 0', grillLoad({ items: [tl('m-fries')] }, demoMenu), 0);
  // 2 Classic (1 each) + 1 Deluxe (2) = 4; the extra cheese adds nothing.
  check('grill: 2 Classic + Deluxe + cheese loads 4',
    grillLoad({ items: [tl('m-classic', 2), tl('m-deluxe'), tl('m-xcheese', 1, 'm-classic')] }, demoMenu), 4);
  // A 3-patty ticket, 6 of 8 on: room 8 − 6 = 2, needs 3, so 2.
  check('fit: 3-patty ticket, 6 of 8 used → 2', fitOnGrill({ load: 3, loaded: 0, used: 6, capacity: 8 }), 2);
  check('fit: 0 room → 0', fitOnGrill({ load: 3, loaded: 0, used: 8, capacity: 8 }), 0);
  // Part-loaded 2 of 3, grill now 7 of 8 (its 2 included): 1 left, 1 room → 1.
  check('fit: part-loaded 2 of 3, 7 of 8 → 1', fitOnGrill({ load: 3, loaded: 2, used: 7, capacity: 8 }), 1);
  check('fit: capacity lowered under a full grill → 0, not negative',
    fitOnGrill({ load: 2, loaded: 0, used: 10, capacity: 8 }), 0);
  // Two 4-patty tickets on an 8-patty grill: used 8. Counting tickets says 2
  // of 8, room 6, and a 3-patty ticket "fits" — the wrong answer.
  const onGrill = [{ items: [tl('m-meal')] }, { items: [tl('m-deluxe', 2)] }];
  const used = onGrill.reduce((n, o) => n + grillLoad(o, demoMenu), 0);
  check('fit: two 4-patty tickets fill 8', used, 8);
  check('  a 3-patty ticket gets 0', fitOnGrill({ load: 3, loaded: 0, used, capacity: 8 }), 0);
  check('  wrong answer (counting tickets: 3) is not it',
    fitOnGrill({ load: 3, loaded: 0, used: onGrill.length, capacity: 8 }) === fitOnGrill({ load: 3, loaded: 0, used, capacity: 8 }), false);

  console.log('\nPhase 3 — what the Grill target offers');
  check('offer: 3 with room 2 → put 2 of 3', grillOffer({ load: 3, loaded: 0, used: 6, capacity: 8 }), { kind: 'part', put: 2, of: 3 });
  check('  says "2 of 3 fit — put 2 on"',
    describeGrillOffer(grillOffer({ load: 3, loaded: 0, used: 6, capacity: 8 })), '2 of 3 fit — put 2 on');
  check('offer: no room → full', grillOffer({ load: 3, loaded: 0, used: 8, capacity: 8 }), { kind: 'full', of: 3 });
  check('  says "Grill full"', describeGrillOffer({ kind: 'full', of: 3 }), 'Grill full');
  check('offer: fits → all, no caption', describeGrillOffer(grillOffer({ load: 2, loaded: 0, used: 0, capacity: 8 })), null);
  // Fries load 0: fits even when the grill is full.
  check('offer: Fries on a full grill → all', grillOffer({ load: 0, loaded: 0, used: 8, capacity: 8 }).kind, 'all');
}

/* ------------------------------------------- Phase 3: patties on the grill */
{
  console.log('\nPhase 3 — grillUsed');
  // On the grill: a Meal Deal (4) and a Classic (1) → 5. A Deluxe still
  // preparing (2) and a voided Deluxe on the grill (2) are not on it.
  const board = [
    { items: [tl('m-meal')], status: 'grill' as const },
    { items: [tl('m-classic')], status: 'grill' as const },
    { items: [tl('m-deluxe')], status: 'preparing' as const },
    { items: [tl('m-deluxe')], status: 'grill' as const, voidedAt: 1 },
  ];
  check('grill used: 4 + 1 = 5', grillUsed(board, demoMenu), 5);
  // Counting tickets would say 3 (or 2 without the void) — not patties.
  check('  wrong answer (tickets on the grill, 3) is not it', grillUsed(board, demoMenu) === 3, false);
}

/* --------------------------------------------- Phase 3: partial loading */
{
  console.log('\nPhase 3 — partial loading');
  const meal = { items: [tl('m-meal')], status: 'grill' as const };            // 4, all on
  const classic = { items: [tl('m-classic')], status: 'grill' as const };      // 1, all on
  const twoDeluxe = { items: [tl('m-deluxe', 2)], status: 'preparing' as const }; // 4
  check('loaded: off the grill is 0', loadedOnGrill(twoDeluxe, demoMenu), 0);
  // Absent on a grill ticket is all of it: the Meal Deal is 4 on, not 0.
  check('loaded: absent means all (4)', loadedOnGrill(meal, demoMenu), 4);
  check('  wrong answer (absent read as 0) is not it', loadedOnGrill(meal, demoMenu) === 0, false);
  // An edit took the ticket down to one Deluxe (2) while 3 were on: capped at 2.
  check('loaded: capped at the load after an edit',
    loadedOnGrill({ items: [tl('m-deluxe')], status: 'grill', grillLoaded: 3 }, demoMenu), 2);
  // Grill: 4 + 1 = 5 of 8. Two Deluxe need 4, room 3: put 3, part-loaded at 3.
  const board1 = [meal, classic, twoDeluxe];
  check('put: 2 Deluxe onto 5 of 8 → 3 on', grillPut(twoDeluxe, board1, demoMenu, 8), { grillLoaded: 3, put: 3 });
  // Now it is on at 3; the Classic leaves. Used 4 + 3 = 7, room 1, needs 1
  // more: put 1, and 3 + 1 = 4 is all of it → absent again.
  const partial = { ...twoDeluxe, status: 'grill' as const, grillLoaded: 3 };
  check('grill used with a part-load: 4 + 1 + 3 = 8', grillUsed([meal, classic, partial], demoMenu), 8);
  check('put more: room 1 finishes it → absent', grillPut(partial, [meal, partial], demoMenu, 8), { grillLoaded: undefined, put: 1 });
  check('put more: no room → nothing', grillPut(partial, [meal, classic, partial], demoMenu, 8), null);
  // Fries need nothing: they go on a full grill.
  const fries = { items: [tl('m-fries')], status: 'preparing' as const };
  check('put: Fries onto a full grill', grillPut(fries, [meal, classic, partial], demoMenu, 8), { grillLoaded: undefined, put: 0 });
  // Everything fits → absent, never the full count written down.
  check('put: fits whole → absent, not 4', grillPut(twoDeluxe, [classic], demoMenu, 8), { grillLoaded: undefined, put: 4 });
}

/* ------------------------------------------ Phase 4: sold separately (4.3) */
{
  console.log('\nPhase 4 — soldSeparately, shown, never written');
  const deal = demoMenu.find(m => m.id === 'm-meal')!;
  // Meal Deal = 2 Beef Deluxe at Rs 750 + 2 Coke at Rs 120 = 1,500 + 240 = 1,740.
  check('sold separately: Meal Deal → 1,740', soldSeparately(deal, demoMenu), 1740);
  // The wrong answer is the old button's: the deal's price becoming 1,740.
  check('  the deal is still Rs 1,200', deal.price, 1200);
  check('sold separately: not a deal → null', soldSeparately(demoMenu.find(m => m.id === 'm-classic')!, demoMenu), null);
  // A component that no longer resolves makes the figure unknown, not low:
  // skipping it would say 1,500 for a deal whose Coke was deleted.
  const broken = { ...deal, dealItems: [deal.dealItems![0], { name: 'Old Coke', quantity: 2 }] };
  check('sold separately: an unresolved component → null', soldSeparately(broken, demoMenu), null);
  check('  wrong answer (1,500, skipping it) is not it', soldSeparately(broken, demoMenu) === 1500, false);
}

/* ------------------------------------------- Phase 4: reorder (4.7) */
{
  console.log('\nPhase 4 — reorder, a draft for the category drag');
  const ids = ['food', 'drinks', 'deals', 'sides'];
  // Move 'food' (0) to 2: take it out → drinks, deals, sides; insert at 2.
  check('reorder: 0 → 2', reorder(ids, 0, 2), ['drinks', 'deals', 'food', 'sides']);
  // Move 'sides' (3) to 0.
  check('reorder: 3 → 0', reorder(ids, 3, 0), ['sides', 'food', 'drinks', 'deals']);
  check('reorder: same place → unchanged', reorder(ids, 1, 1), ids);
  check('reorder: out of range → unchanged', reorder(ids, 5, 0), ids);
  check('  the input is not mutated', ids, ['food', 'drinks', 'deals', 'sides']);
  // The wrong answer is a swap: 0 → 2 swapping would give deals, drinks, food.
  check('  wrong answer (a swap) is not it', JSON.stringify(reorder(ids, 0, 2)) === JSON.stringify(['deals', 'drinks', 'food', 'sides']), false);
}

/* ------------------------------------------- Phase 5: the Orders tile */
{
  console.log('\nPhase 5 — the Orders home tile carries the board');
  // Two things on one line: the session, if trading, and the board's count —
  // which the All Orders tile carried before the two screens became one.
  check('orders tile: trading, 4 on the board',
    ordersCaption('Riverside Market', 4), 'Riverside Market · trading · 4 on the board');
  check('orders tile: no session, 2 on the board', ordersCaption(null, 2), 'Take an order · 2 on the board');
  check('orders tile: no session, empty board', ordersCaption(null, 0), 'Take an order');
  // The wrong answer is a line about nothing: '… · 0 on the board'.
  check('  wrong answer (0 on the board) is not it', ordersCaption(null, 0).includes('0 on the board'), false);
}

/* --------------------------- Phase 6: the workbook's break-even (D5) */
{
  console.log('\nPhase 6 — the summary workbook breaks even where the screen does');
  // One order: 2 Burger at Rs 500 (cost 200) and 2 Coke at Rs 100 (cost 40).
  //   net revenue 1,000 + 200 = 1,200; COGS 400 + 80 = 480; 4 units.
  // Costs: a Rs 600 pitch (per-session) and a Rs 50 box on burgers only
  // (per-unit, targeted at the Burger).
  //   average price 1,200 / 4 = 300; ingredients 300 × 480/1,200 = 120 a unit.
  //   With the mix the box reaches 2 of 4 units: 50 × 2/4 = 25 a unit.
  //     contribution 300 − 120 − 25 = 155; break-even 600 × 300/155 = 1,161.29.
  //   Without it (the old workbook) the box rides every unit: 50.
  //     contribution 300 − 120 − 50 = 130; break-even 600 × 300/130 = 1,384.62.
  const wbMenu: MenuItem[] = [
    { id: 'wb-burger', name: 'Burger', price: 500, showInOrderMode: true, category: 'Food' },
    { id: 'wb-coke', name: 'Coke', price: 100, showInOrderMode: true, category: 'Drinks' },
  ];
  const wbCategories: Category[] = [
    { id: 'cat-food', name: 'Food', order: 0 },
    { id: 'cat-drinks', name: 'Drinks', order: 1 },
  ];
  const wbOrders = [order({
    id: 'wb1',
    items: [line('wb-burger', 'Burger', 2, 500, 200), line('wb-coke', 'Coke', 2, 100, 40)],
    subtotal: 1200, total: 1200,
  })];
  const wbCosts = [
    cost({ id: 'wb-pitch', amount: 600, basis: 'per-session' }),
    cost({ id: 'wb-box', amount: 50, basis: 'per-unit', appliesTo: { kind: 'items', ids: ['wb-burger'] } }),
  ];
  const wbRange = resolveRange('all', undefined, T + HOUR);
  const bytes = buildSummaryWorkbook({
    range: wbRange, orders: wbOrders, menuItems: wbMenu, menuCategories: wbCategories,
    stockItems: [], assignments: [], movements: [], snapshots: [], oversells: [],
    sessions: [], events: [], costs: wbCosts, taxEnabled: false, generatedAt: T + HOUR,
  });
  const kpis = XLSX.utils.sheet_to_json<{ Metric: string; Value: unknown }>(
    XLSX.read(bytes, { type: 'array' }).Sheets.KPIs);
  const beCell = kpis.find(r => r.Metric === 'Break-even revenue')?.Value;
  check('workbook break-even: by hand, 1,161.29', beCell, 1161.29);
  const onScreen = breakEven(totalsFor(wbOrders), costSummary(wbCosts), 'range',
    salesMix(itemPerformance(wbOrders, wbMenu, wbRange), wbMenu, wbCategories));
  check("  equals the screen's breakEven with the mix", beCell, Math.round(onScreen.revenue! * 100) / 100);
  // The regression: the workbook as it was, with no mix, said 1,384.62.
  check('  wrong answer (1,384.62, the box on every unit) is not it', beCell === 1384.62, false);
  check('  and that wrong answer is what no mix gives',
    Math.round(breakEven(totalsFor(wbOrders), costSummary(wbCosts)).revenue! * 100) / 100, 1384.62);
}

/* -------------------------------------- Phase 6: the Sales report (D1, D2, D6) */
{
  console.log('\nPhase 6 — the Sales report: sheets by period, totals as formulas');
  // Local dates, so the sheet names hold in any zone.
  const at = (m: number, d: number, h: number, min = 0) => new Date(2026, m - 1, d, h, min).getTime();
  const burger = (qty: number) => line('wb-burger', 'Burger', qty, 500, 200);
  const coke = (qty: number) => line('wb-coke', 'Coke', qty, 100);
  const srMenu: MenuItem[] = [
    { id: 'wb-burger', name: 'Burger', price: 500, showInOrderMode: true, category: 'Food' },
    { id: 'wb-coke', name: 'Coke', price: 100, showInOrderMode: true, category: 'Drinks' },
  ];
  // a1  3 Aug 12:00  2 Burger, costed 200 each  → net 1,000, cost 400, profit 600
  // a2  3 Aug 13:30  1 Coke, no cost on file    → net 100, cost and profit blank
  // a3 17 Aug 18:00  1 Burger, Rs 50 off        → net 450, cost 200, profit 250
  // v1 17 Aug 19:00  voided                     → in no sheet
  // s1  2 Sep 12:00  2 Coke, no cost            → net 200, cost blank
  const srOrders = [
    order({ id: 'a1', orderNumber: '01', items: [burger(2)], subtotal: 1000, total: 1000, timestamp: at(8, 3, 12), paid: 'cash' }),
    order({ id: 'a2', orderNumber: '02', items: [coke(1)], subtotal: 100, total: 100, timestamp: at(8, 3, 13, 30), paid: 'transfer' }),
    order({ id: 'a3', orderNumber: '03', items: [burger(1)], subtotal: 500, discountAmount: 50, total: 450, timestamp: at(8, 17, 18), paid: 'cash' }),
    order({ id: 'v1', orderNumber: '04', items: [burger(1)], subtotal: 500, total: 500, timestamp: at(8, 17, 19), voidedAt: at(8, 17, 19, 5) }),
    order({ id: 's1', orderNumber: '05', items: [coke(2)], subtotal: 200, total: 200, timestamp: at(9, 2, 12), paid: 'cash' }),
  ];
  const srInput = (kind: SalesReportInput['scope']['kind']): SalesReportInput => ({
    scope: {
      kind, label: 'Test', range: { start: at(8, 1, 0), end: at(10, 1, 0), label: 'Test' },
      orders: srOrders,
      // Rs 4 a ticket over the 4 live tickets: 4 × 4 = 16.
      costs: [cost({ id: 'sr-bags', amount: 4, basis: 'per-order', note: 'Bags', timestamp: at(8, 3, 9) })],
    },
    menuItems: srMenu, menuCategories: [], stockItems: [], movements: [], sessions: [], events: [],
    generatedAt: at(10, 1, 9),
  });
  const sheets = salesReportSheets(srInput('range'));
  const sheet = (name: string) => sheets.find(s => s.name === name)!.rows;
  check('sales report: a date scope → a sheet per month',
    sheets.map(s => s.name), ['Summary', '2026-08', '2026-09', 'By item', 'Stock', 'Costs']);
  const aug = sheet('2026-08');
  // header, a1, a2, 3 Aug total, a3, 17 Aug total, month total = 7 rows.
  check('  August: 7 rows — 3 orders, 2 day totals, a month total, a header', aug.length, 7);
  check('  the voided order is in no row', aug.some(r => r[2] === '04'), false);
  // Column I is net revenue. 3 Aug: 1,000 + 100 = 1,100, over rows 2–3.
  check('  3 Aug total: SUM(I2:I3) = 1,100', aug[3][8], { t: 'n', v: 1100, f: 'SUM(I2:I3)' });
  // The month total adds the two day totals, rows 4 and 6: 1,100 + 450 = 1,550.
  check('  month total: SUM(I4,I6) = 1,550', aug[6][8], { t: 'n', v: 1550, f: 'SUM(I4,I6)' });
  // The regression: a baked number in the total cell, which would not move
  // when a row is deleted.
  check('  wrong answer (a baked number) is not it', typeof aug[6][8] === 'number', false);
  // And the other wrong total: SUM over the whole column counts each order
  // twice — once itself, once in its day — 1,550 × 2 = 3,100.
  check('  wrong answer (3,100, the column summed whole) is not it', (aug[6][8] as { v: number }).v === 3100, false);
  // Column L is cost. 3 Aug: 400 + blank = 400 — the blank is not a zero.
  check('  3 Aug cost: the costed order only, 400', aug[3][11], { t: 'n', v: 400, f: 'SUM(L2:L3)' });
  const sep = sheet('2026-09');
  // 2 Sep's only order has no cost: its total is blank (D6), not a formula
  // that comes to 0.
  check('  2 Sep cost total: blank, not 0', sep[2][11], null);
  check('  and the September month total for cost: blank', sep[3][11], null);
  // Summary: net revenue across both months, 1,550 + 200 = 1,750.
  const net = sheet('Summary').find(r => r[0] === 'Net revenue')![1];
  check("  summary net revenue: SUM('2026-08'!I7,'2026-09'!I4) = 1,750", net,
    { t: 'n', v: 1750, f: "SUM('2026-08'!I7,'2026-09'!I4)" });
  // Cost only where a month holds one: September's is blank, so it is left out.
  const srCost = sheet('Summary').find(r => r[0] === 'Cost (costed lines only)')![1];
  check("  summary cost: August's alone, 600", srCost, { t: 'n', v: 600, f: "SUM('2026-08'!L7)" });
  // By item, August: Burger 2 + 1 = 3 units (the void is out); Coke is uncosted.
  const augItems = sheet('By item').filter(r => r[0] === '2026-08');
  check('  by item: Burger, 3 units in August', augItems.find(r => r[1] === 'Burger')![3], 3);
  check('  by item: Coke has no cost on file → blank', augItems.find(r => r[1] === 'Coke')![5], null);
  // Costs: Rs 4 × 4 live tickets = 16.
  check('  costs: the bags, Rs 4 × 4 tickets = 16', sheet('Costs')[1][5], 16);
  check('  costs: the basis total is a formula', sheet('Costs')[2][5], { t: 'n', v: 16, f: 'SUM(F2:F2)' });
  // A session or an event: a sheet per day.
  check('sales report: a session → a sheet per day',
    salesReportSheets(srInput('session')).map(s => s.name),
    ['Summary', '2026-08-03', '2026-08-17', '2026-09-02', 'By item', 'Stock', 'Costs']);
  // Written and read back: the total cell carries its formula into the file.
  const book = XLSX.read(buildSalesReportWorkbook(srInput('range')), { type: 'array' });
  check('  written: August I7 carries SUM(I4,I6)', book.Sheets['2026-08'].I7?.f, 'SUM(I4,I6)');
  check('  written: September L3 is absent, not 0', book.Sheets['2026-09'].L3, undefined);

  // Formatting (D3): what 0.18.5 can write — the rupee format and filters.
  // Read back with cellNF, which keeps each cell's number format as `z`.
  const fmt = XLSX.read(buildSalesReportWorkbook(srInput('range')), { type: 'array', cellNF: true });
  const augWs = fmt.Sheets['2026-08'];
  check('formatting: the rupee format is Rs and thousands, no paise', RUPEE_FORMAT, '"Rs "#,##0');
  check('  an order\'s net revenue (I2) is rupees', augWs.I2?.z, RUPEE_FORMAT);
  check('  the month total (I7) is rupees, and still a formula', [augWs.I7?.z, augWs.I7?.f], [RUPEE_FORMAT, 'SUM(I4,I6)']);
  // Column F is units. The wrong answer is 2 burgers shown as "Rs 2".
  check('  units (F2) are not rupees', augWs.F2?.z === RUPEE_FORMAT, false);
  // The header is text, and stays text (cellNF reads an unformatted cell as
  // "General").
  check('  the header (I1) is not formatted', augWs.I1?.z, 'General');
  // Displayed, 1,550 reads as Rs 1,550.
  check('  and it reads Rs 1,550', augWs.I7?.w, 'Rs 1,550');
  // Header plus 6 rows, columns A–M: A1:M7.
  check('  August has filter buttons over A1:M7', augWs['!autofilter'], { ref: 'A1:M7' });
  const sumWs = fmt.Sheets['Summary'];
  // Summary rows 1-based: 7 Orders, 8 Items, 11 Net revenue. Orders and Items
  // are counts; the wrong answer is "Rs 4" orders.
  check('  summary: Orders and Items are counts, not rupees',
    [sumWs.B7?.z === RUPEE_FORMAT, sumWs.B8?.z === RUPEE_FORMAT], [false, false]);
  check('  summary: Net revenue is rupees', sumWs.B11?.z, RUPEE_FORMAT);
  check('  summary has no filter buttons', sumWs['!autofilter'], undefined);
  check('  costs: the amount column is rupees', fmt.Sheets['Costs'].F2?.z, RUPEE_FORMAT);
}

/* ------------------------------------------- Phase 6: the export and the lock (D4) */
{
  console.log('\nPhase 6 — Export is behind the revenue lock');
  // Every workbook has takings in it, so locked hides the whole menu.
  check('export: locked → the menu is hidden', resolveLock(EXPORT_LOCK, true).hidden, true);
  check('  unlocked → it opens', resolveLock(EXPORT_LOCK, false).hidden, false);
  // The render right after the tap: pad not up yet, still locked. That is
  // not a cancel — the pad has not been seen.
  check('  just tapped, pad not up yet → wait', afterExportPin(false, false, true), 'wait');
  check('  pad up → wait', afterExportPin(true, true, true), 'wait');
  check('  PIN given (unlocked, pad gone) → open the menu', afterExportPin(true, false, false), 'open');
  // The regression: a closed pad read as permission — a workbook with
  // revenue in it and no PIN.
  check('  pad closed, still locked → cancel, nothing exported', afterExportPin(true, false, true), 'cancel');
}

/* ----------------------------------------------- Phase 7: contrast (D2) */
{
  console.log('\nPhase 7 — body text clears 7:1 in both looks');
  // The values the browser uses, read from the stylesheet itself, so a palette
  // edit that drops below 7:1 fails here rather than at the stall.
  const css = readFileSync('src/styles/index.css', 'utf8');
  // Every block with this selector, merged in order — the stylesheet has more
  // than one `:root`, and all of them apply.
  const block = (selector: string): Record<string, string> => {
    const vars: Record<string, string> = {};
    let at = css.indexOf(`${selector} {`);
    if (at < 0) throw new Error(`no ${selector} block in index.css`);
    while (at >= 0) {
      const body = css.slice(at, css.indexOf('}', at));
      for (const m of body.matchAll(/(--[\w-]+):\s*(#[0-9a-fA-F]{6})/g)) vars[m[1]] = m[2].toLowerCase();
      at = css.indexOf(`${selector} {`, at + 1);
    }
    return vars;
  };
  const current = block(':root');
  // Darker overrides surfaces only; text comes from :root. Read through
  // LOOK_CLASS, so the class the app toggles and the stylesheet's selector
  // cannot drift apart without this throwing.
  const darker = { ...current, ...block(`html.${LOOK_CLASS}:not(.light)`) };
  const r2c = (n: number) => Math.round(n * 100) / 100;

  // Luminance by hand (WCAG: c/255, then c/12.92 at or below 0.03928, else
  // ((c + 0.055) / 1.055)^2.4; L = 0.2126 R + 0.7152 G + 0.0722 B):
  //   #fafafa  250/255 = 0.98039 → 0.95597 each channel        → L 0.95597
  //   #09090b  9/255 = 0.03529 → 0.00273; 11/255 = 0.04314 → 0.00335
  //            0.00273 × 0.9278 + 0.00335 × 0.0722             → L 0.00278
  //   #08080a  8/255 → 0.00243; 10/255 = 0.03922 → 0.00304     → L 0.00247
  //   #27272a  39/255 → 0.02029; 42/255 → 0.02315              → L 0.02050
  //   #131316  19/255 → 0.00651; 22/255 → 0.00802              → L 0.00662
  check('contrast: black on white is 21', contrastRatio('#000000', '#ffffff'), 21);
  check('  a colour on itself is 1', contrastRatio('#27272a', '#27272a'), 1);
  check('  either order', r2c(contrastRatio('#09090b', '#fafafa')), r2c(contrastRatio('#fafafa', '#09090b')));
  // readableOn now shares the luminance; its answers must not move.
  check('  readableOn unchanged: dark text on amber', readableOn('#FE9A00'), '#0B0B0F');
  check('  … and white on purple', readableOn('#8B5CD6'), '#FFFFFF');

  check('the stylesheet: Current is the palette as it was',
    [current['--app-bg'], current['--app-surface'], current['--app-text']], ['#09090b', '#27272a', '#fafafa']);
  check("  Darker is D1's",
    [darker['--app-bg'], darker['--app-surface'], darker['--app-bg-darker']], ['#08080a', '#131316', '#050506']);
  // An input well sits below the page in Darker (#050506 under #08080a); in
  // Current it sits above it (#18181b over #09090b), which is what D1 fixes.
  check("  Darker's well is darker than its page",
    contrastRatio(darker['--app-bg-darker'], '#000000') < contrastRatio(darker['--app-bg'], '#000000'), true);

  // (0.95597 + 0.05) / (0.00278 + 0.05) = 1.00597 / 0.05278 = 19.06
  check('  Current: text on page 19.06', r2c(contrastRatio(current['--app-text'], current['--app-bg'])), 19.06);
  // 1.00597 / (0.02050 + 0.05) = 1.00597 / 0.07050 = 14.27
  check('  Current: text on panel 14.27', r2c(contrastRatio(current['--app-text'], current['--app-surface'])), 14.27);
  // 1.00597 / (0.00247 + 0.05) = 1.00597 / 0.05247 = 19.17
  check('  Darker: text on page 19.17', r2c(contrastRatio(darker['--app-text'], darker['--app-bg'])), 19.17);
  // 1.00597 / (0.00662 + 0.05) = 1.00597 / 0.05662 = 17.77
  check('  Darker: text on panel 17.77', r2c(contrastRatio(darker['--app-text'], darker['--app-surface'])), 17.77);
  const pairs: [string, Record<string, string>, string][] = [
    ['Current page', current, '--app-bg'], ['Current panel', current, '--app-surface'],
    ['Darker page', darker, '--app-bg'], ['Darker panel', darker, '--app-surface'],
  ];
  check('  every body-text pair clears 7:1',
    pairs.filter(([, look, bg]) => contrastRatio(look['--app-text'], look[bg]) < 7).map(([name]) => name), []);
  // The wrong answer, so the rule is seen to bite: muted text, #71717b
  // (L 0.16751), on the page is 0.21751 / 0.05278 = 4.12 — it would fail.
  // Muted is captions, not body text (see OPEN.md).
  check('  muted text on the page is 4.12, which would fail 7:1',
    r2c(contrastRatio(current['--app-text-muted'], current['--app-bg'])), 4.12);

  // The switch (D1): Current until the owner commits.
  check('look: the default is Current', DEFAULT_LOOK, 'current');
  check('  a stored darker → Darker', parseLook('darker'), 'darker');
  check('  a stored current → Current', parseLook('current'), 'current');
  check('  no row → leave the default', parseLook(null), null);
  // The wrong answer: an unrecognised row switching the shop's look.
  check('  an unknown row ("Darker", "blue") → leave the default',
    [parseLook('Darker'), parseLook('blue')], [null, null]);

  // Lift (D4): rest 0, hover −2 px, press +1 px.
  check('lift: hover rises 2 px', LIFT.hover.y, -2);
  // The wrong answer is a press that only rises (y ≤ 0): it never feels pressed.
  check('  press sinks 1 px below rest, not above it', [LIFT.press.y, LIFT.press.y > 0], [1, true]);
  // Spring in, fast out: in is a spring, out a 0.09 s tween.
  check('  in is a spring, out is quick', [LIFT.hover.transition.type, LIFT.out.duration], ['spring', 0.09]);
  // Bloom (D3–D5), as the stylesheet has it.
  const bloomAt = css.indexOf('.bloom::before {');
  const bloomRule = css.slice(bloomAt, css.indexOf('}', bloomAt));
  check('bloom: mixed in oklch, not sRGB', bloomRule.includes('color-mix(in oklch'), true);
  check('  hidden at rest', /opacity:\s*0;/.test(bloomRule), true);
  // Reduced motion: the glow's opacity still transitions; its transform is gone.
  const reducedAt = css.indexOf('@media (prefers-reduced-motion: reduce)', bloomAt);
  const reducedRule = css.slice(reducedAt, css.indexOf('}', css.indexOf('{', reducedAt) + 1) + 1);
  check('  reduced motion: transform none, opacity still fades',
    [reducedRule.includes('transform: none'), reducedRule.includes('transition: opacity')], [true, true]);
  // D5: behaviour, not palette — the rule is not inside the Darker block.
  check('  in both looks: not scoped to the Darker class', bloomRule.includes(LOOK_CLASS), false);
}

/* --------------------------------------------- Phase 8A: the standby phone */
{
  const T = 1_000_000_000_000;
  // Freshness, worked by hand: 30 s is still fresh, 30.001 s is not; 2 min is
  // stale, a moment past is old. Never confirmed is old.
  check('standby: confirmed now is fresh', freshness(T, T), 'fresh');
  check('  at exactly 30 s, fresh', freshness(T - FRESH_FOR_MS, T), 'fresh');
  check('  one ms past 30 s, stale (amber)', freshness(T - FRESH_FOR_MS - 1, T), 'stale');
  check('  at exactly 2 min, stale', freshness(T - STALE_FOR_MS, T), 'stale');
  check('  past 2 min, old (red)', freshness(T - STALE_FOR_MS - 1, T), 'old');
  // The wrong answer: a copy never confirmed reading as fresh.
  check('  never confirmed is old, not fresh', [freshness(null, T), freshness(undefined, T)], ['old', 'old']);
  check('  a clock that moved forward is not staleness', freshness(T + 5_000, T), 'fresh');

  // The light. Not connected is red whatever was confirmed a moment ago — the
  // honest signal that the phone is getting nothing new.
  check('light: connected and confirmed 2 s ago, green',
    standbyLight({ connected: true, behind: false, lastAckAt: T - 2_000 }, T), 'green');
  check('  connected but behind, amber',
    standbyLight({ connected: true, behind: true, lastAckAt: T - 2_000 }, T), 'amber');
  check('  connected, silent 45 s, amber', standbyLight({ connected: true, behind: false, lastAckAt: T - 45_000 }, T), 'amber');
  check('  connected, silent 3 min, red', standbyLight({ connected: true, behind: false, lastAckAt: T - 180_000 }, T), 'red');
  // The wrong answer: a disconnected phone showing green because its last ack is recent.
  check('  disconnected with a fresh ack is red, not green',
    standbyLight({ connected: false, behind: false, lastAckAt: T - 1_000 }, T), 'red');

  check('updated: seconds, minutes, never',
    [updatedAgo(T - 4_000, T), updatedAgo(T - 125_000, T), updatedAgo(null, T)],
    ['updated 4 s ago', 'updated 2 min ago', 'never updated']);

  // Battery: on battery at exactly 20 warns, at exactly 10 is urgent.
  check('battery: on battery at 21, no banner', batteryBanner({ onBattery: true, percent: 21 }, 20, 10), 'none');
  check('  on battery at exactly 20, warn', batteryBanner({ onBattery: true, percent: 20 }, 20, 10), 'warn');
  check('  on battery at 11, warn', batteryBanner({ onBattery: true, percent: 11 }, 20, 10), 'warn');
  check('  on battery at exactly 10, urgent', batteryBanner({ onBattery: true, percent: 10 }, 20, 10), 'urgent');
  // The wrong answer: a laptop on the charger at 5% being told it is dying.
  check('  charging at 5, no banner', batteryBanner({ onBattery: false, percent: 5 }, 20, 10), 'none');
  check('  a missing reading is no banner, never a crash',
    [batteryBanner(null, 20, 10), batteryBanner(undefined, 20, 10), batteryBanner({ onBattery: true, percent: NaN }, 20, 10)],
    ['none', 'none', 'none']);
  check('  thresholds the wrong way round still read sensibly',
    [batteryBanner({ onBattery: true, percent: 15 }, 10, 20), batteryBanner({ onBattery: true, percent: 8 }, 10, 20)],
    ['warn', 'urgent']);

  // The self-test's advice.
  const quiet = { peerSeenAt: null, connected: false, behind: false, lastAckAt: null };
  check('self-test: nothing heard yet, no advice before 10 s', selfTest(quiet, T, T + 4_000).advice, null);
  check('  never seen after 10 s blames the network, not the firewall',
    selfTest(quiet, T, T + SELF_TEST_WAIT_MS).advice?.startsWith('This network may block'), true);
  check('  seen but not connected blames the firewall',
    selfTest({ ...quiet, peerSeenAt: T + 9_000 }, T, T + 10_000).advice?.includes('Windows firewall'), true);
  const good = selfTest({ peerSeenAt: T, connected: true, behind: false, lastAckAt: T }, T - 20_000, T);
  check('  all three ticks and no advice when it works',
    [good.seen, good.connected, good.upToDate, good.advice], [true, true, true, null]);
}

console.log(`\n${failures === 0 ? 'All checks passed.' : `${failures} check(s) FAILED.`}`);
process.exit(failures === 0 ? 0 : 1);
