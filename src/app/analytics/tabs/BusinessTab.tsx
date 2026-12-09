import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { DANGER, GOOD, Panel, Screen, money } from '../AnalyticsUI';
import { DataTable, type DataColumn } from '../DataTable';
import { IconButton, useReducedMotion, useSection } from '../../ui';
import { BREAK_EVEN_BLOCKED } from '../metrics';
import type {
  BreakEven, BusinessRow, FoodCost, ItemBreakEven, ItemPair, Totals, TradingHour, VoidStats,
} from '../metrics';

/**
 * Business — what's working?
 *
 * Two tables, items then categories, and the figures that belong on neither
 * underneath as plain panels (ADR-029). It used to be a KPI grid over a
 * revenue chart over four ranked lists, which is a dashboard: good for a
 * glance, bad for the question a shop actually asks of it — *which of these
 * earns, and which is falling off*. A sortable table with the right default
 * answers that; `PHASE-1.md` C5 asked for exactly this, no sparklines, no
 * donuts, no KPI grid.
 *
 * What moved where, so nothing went silently:
 *
 * - Net revenue, gross profit, gross and break-even revenue are columns on
 *   Finance's table already, per session and per event.
 * - Items by revenue, items by units, categories and the popularity trend are
 *   the two tables.
 * - The revenue chart's by-session and by-event cuts are Finance's rows; its
 *   by-hour cut is the *When you trade* panel, as a list.
 * - Collected, discount rate, gross margin, payment mix, voids, food cost,
 *   revenue per trading hour, break-even by item and bought-together stay, as
 *   panels below the tables.
 *
 * Everything arrives as a prop, resolved once in `AnalyticsView` outside the
 * tick (ADR-009).
 */
export interface BusinessTabProps {
  current: Totals;
  /** From `businessRows`. */
  itemRows: BusinessRow[];
  categoryRows: BusinessRow[];
  revenuePerHour: number | null;
  tradingHours: number;
  sessionScoped: boolean;
  food: FoodCost;
  be: BreakEven;
  beByItem: ItemBreakEven[];
  voids: VoidStats;
  hours: TradingHour[];
  busiestHour: TradingHour | undefined;
  pairs: ItemPair[];
  /** The event a session scope belongs to, when it belongs to a real one. */
  eventName: string | null;
  /** Sessions in the containing event, for the event-of-one wording (ADR-023). */
  eventSessionCount: number;
  onOpenEvent?: () => void;
  /** Costs are logged from Finance now, so break-even points there. */
  onOpenCosts: () => void;
}

const pct = (n: number) => `${n.toFixed(1)}%`;
const units = (n: number) => String(Math.round(n));

/** `+25%`, `new`, or `—`. Labelled *Trend* on screen, and never a prediction. */
export function trendLabel(trend: BusinessRow['trend']): string {
  if (trend === null) return '—';
  if (trend === 'new') return 'new';
  return `${trend > 0 ? '+' : ''}${trend.toFixed(0)}%`;
}

function businessColumns(): DataColumn<BusinessRow>[] {
  return [
    { id: 'sold', label: 'Sold', value: r => r.sold, format: v => units(Number(v)) },
    { id: 'revenue', label: 'Revenue', value: r => r.revenue, format: v => money(Number(v)), money: true },
    { id: 'cost', label: 'Cost', value: r => r.cost, format: v => money(Number(v)), money: true },
    { id: 'marginToday', label: 'Margin today', value: r => r.marginToday, format: v => pct(Number(v)), money: true },
    {
      id: 'realisedMargin',
      label: 'Realised margin',
      value: r => r.realisedMargin,
      format: v => pct(Number(v)),
      money: true,
      // The two margins parting company is the finding: a price or a supplier
      // cost has moved, and neither number shows it alone.
      tone: r => (r.marginToday !== null && r.realisedMargin !== null
        && Math.abs(r.marginToday - r.realisedMargin) > 10 ? DANGER : undefined),
    },
    {
      id: 'share',
      label: 'Share of profit',
      value: r => (r.shareOfProfit === null ? null : r.shareOfProfit * 100),
      format: v => `${Number(v).toFixed(0)}%`,
      money: true,
    },
    {
      id: 'trend',
      label: 'Trend',
      // Sorts as the change; `new` sorts as a large rise, which is what it is.
      value: r => (r.trend === null ? null : r.trend === 'new' ? 1_000_000 : r.trend),
      display: r => trendLabel(r.trend),
      tone: r => (typeof r.trend === 'number' ? (r.trend > 0 ? GOOD : r.trend < 0 ? DANGER : undefined) : undefined),
    },
    {
      id: 'ranOut',
      label: 'Ran out',
      value: r => r.ranOut,
      format: v => units(Number(v)),
      tone: r => (r.ranOut !== null && r.ranOut > 0 ? DANGER : undefined),
    },
  ];
}

export function BusinessTab({
  current, itemRows, categoryRows, revenuePerHour, tradingHours, sessionScoped,
  food, be, beByItem, voids, hours, busiestHour, pairs,
  eventName, eventSessionCount, onOpenEvent, onOpenCosts,
}: BusinessTabProps) {
  const columns = useMemo(businessColumns, []);
  const uncosted = itemRows.filter(r => r.shareOfProfit === null && r.revenue > 0).length;
  const shareNote = uncosted > 0 ? (
    <p className="text-[var(--app-text-muted)] text-[11.5px] leading-[17px] mt-[8px]" data-share-footnote>
      Share of profit is out of the items whose cost is on file. {uncosted}{' '}
      {uncosted === 1 ? 'item has' : 'items have'} no cost, so {uncosted === 1 ? 'its' : 'their'} profit
      is unknown — shown as —, and left out of the whole rather than counted as free.
    </p>
  ) : null;

  return (
    <Screen>
      <Panel title="Items" subtitle="What sold, what it earned, and which way it is going">
        <DataTable
          rows={itemRows}
          columns={columns}
          keyOf={r => r.id}
          headerLabel="Item"
          header={r => r.name}
          defaultSort="revenue"
          emptyLabel="Nothing sold in this period."
        />
        {shareNote}
        <p className="text-[var(--app-text-muted)] text-[11.5px] leading-[17px] mt-[6px]">
          A deal carries its whole price; the things inside it carry the units. Trend is the change
          in units between your last two sessions — what happened, not a forecast.
        </p>
      </Panel>

      <Panel title="Categories" subtitle="The same, a category at a time">
        <DataTable
          rows={categoryRows}
          columns={columns}
          keyOf={r => r.id}
          headerLabel="Category"
          header={r => r.name}
          defaultSort="revenue"
          emptyLabel="Nothing sold in this period."
        />
      </Panel>

      <BreakEvenByItem
        rows={beByItem}
        blocked={be.blocked}
        fixedCosts={be.fixedCosts}
        heldEventCosts={be.heldEventCosts}
        eventName={eventName}
        eventSessionCount={eventSessionCount}
        onOpenEvent={onOpenEvent}
        onOpenCosts={onOpenCosts}
      />

      <div className="grid gap-[16px]" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
        <Facts
          title="Takings"
          facts={[
            { label: 'Collected', value: money(current.collected), note: 'What customers handed over, tax included — what should be in the till and the bank.' },
            { label: 'Cash', value: money(current.cash) },
            { label: 'Transfer', value: money(current.transfer) },
            { label: 'Discount rate', value: pct(current.discountRatePct), note: `${money(current.discount)} came off full price.`, tone: current.discountRatePct > 0 ? DANGER : undefined },
            { label: 'Gross margin', value: current.grossMarginPct === null ? '—' : pct(current.grossMarginPct), note: `Over the ${Math.round(current.costCoverage * 100)}% of sales that carry a cost.` },
          ]}
        />
        <Facts
          title="Voids"
          facts={[
            { label: 'Voided', value: `${voids.voided} of ${voids.voided + voids.live}`, tone: voids.voided > 0 ? DANGER : undefined },
            { label: 'By count', value: pct(voids.byCountPct) },
            { label: 'By value', value: `${money(voids.voidedValue)} · ${pct(voids.byValuePct)}`, note: 'Rung up and then cancelled, whether or not money had changed hands.' },
          ]}
        />
        <Facts
          title="Food cost"
          facts={[
            { label: 'By the recipes', value: food.theoreticalPct === null ? '—' : pct(food.theoreticalPct), note: `${money(food.theoretical)} of ingredients, by what the recipes say these sales used.` },
            { label: food.basis === 'counted' ? 'Actual' : 'Actual (est.)', value: food.actualPct === null ? '—' : pct(food.actualPct), note: food.actual === null ? food.blocked ?? undefined : food.countedAt !== null ? 'Closing stock was counted, so this is measured.' : 'Closing stock is worked out, not counted — a stock take turns this into a measurement.' },
            { label: 'Variance', value: food.variance === null ? '—' : money(food.variance), tone: food.variance !== null && food.variance > 0 ? DANGER : undefined, note: 'More used than the recipes account for: waste, heavy portions, a dearer delivery.' },
          ]}
        />
        <Facts
          title="When you trade"
          facts={[
            { label: 'Revenue per trading hour', value: revenuePerHour === null ? '—' : money(revenuePerHour), note: sessionScoped ? `Over the ${tradingHours.toFixed(1)} hours the session was open, pauses taken off.` : `Over the ${tradingHours} hours in which anything sold. Pick a session for the hours you were open.` },
            ...(busiestHour && busiestHour.orders > 0
              ? [{ label: 'Busiest hour', value: `${String(busiestHour.hour).padStart(2, '0')}:00 · ${busiestHour.orders} orders` }]
              : []),
            ...hours
              .filter(h => h.netRevenue > 0)
              .sort((a, b) => b.netRevenue - a.netRevenue)
              .slice(0, 5)
              .map(h => ({ label: `${String(h.hour).padStart(2, '0')}:00`, value: `${money(h.netRevenue)} · ${h.orders} orders` })),
          ]}
        />
        <Panel title="Bought together" subtitle="Pairs that sell together more often than chance would explain">
          {pairs.length === 0 ? (
            <p className="text-[var(--app-text-muted)] text-[12px] py-[12px]">
              No pair has appeared in two orders yet.
            </p>
          ) : (
            <div className="flex flex-col gap-[2px]" data-attachment-pairs>
              {pairs.map(pair => (
                <div
                  key={`${pair.aId}|${pair.bId}`}
                  className="flex items-baseline gap-[8px] py-[6px] border-b border-[var(--app-border)] last:border-0"
                >
                  <span className="text-[var(--app-text)] text-[13px] truncate">
                    {pair.aName} <span className="text-[var(--app-text-muted)]">+</span> {pair.bName}
                  </span>
                  <span className="flex-1" />
                  <span className="text-[var(--app-text-secondary)] text-[12px] tabular-nums whitespace-nowrap">
                    {pair.together}×
                  </span>
                  <span
                    className="text-[12px] tabular-nums font-semibold w-[54px] text-right"
                    style={{ color: pair.lift >= 1.2 ? GOOD : 'var(--app-text-muted)' }}
                  >
                    {pair.lift.toFixed(2)}×
                  </span>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </Screen>
  );
}

/** A plain panel of labelled figures. Not a KPI grid: one column, read down. */
function Facts({
  title, facts,
}: {
  title: string;
  facts: { label: string; value: string; note?: string; tone?: string }[];
}) {
  return (
    <Panel title={title}>
      <div className="flex flex-col" data-facts={title}>
        {facts.map(fact => (
          <div key={fact.label} className="py-[6px] border-b border-[var(--app-border)] last:border-0">
            <span className="flex items-baseline gap-[8px]">
              <span className="text-[var(--app-text-secondary)] text-[13px]">{fact.label}</span>
              <span className="flex-1" />
              <span className="text-[13px] tabular-nums font-semibold" style={{ color: fact.tone ?? 'var(--app-text)' }}>
                {fact.value}
              </span>
            </span>
            {fact.note && (
              <span className="block text-[var(--app-text-muted)] text-[11px] leading-[15px] mt-[2px]">
                {fact.note}
              </span>
            )}
          </div>
        ))}
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------- break-even by item */

/**
 * Break-even, said in things rather than in units.
 *
 * "You need to sell 61 units" was not an actionable sentence: units of what, at
 * an average price that nothing is actually sold at? Every item has its own
 * answer — the expensive one covers the day in half the sales of the cheap one
 * — so this steps through them one at a time rather than averaging the
 * difference away. One item on screen at once, because the number is only
 * useful if you can hold it in your head on the way back to the grill.
 */
function BreakEvenByItem({
  rows, blocked, fixedCosts, heldEventCosts, eventName, eventSessionCount,
  onOpenEvent, onOpenCosts,
}: {
  rows: ItemBreakEven[];
  blocked?: string;
  fixedCosts: number;
  /** Per-event rupees this figure deliberately leaves to the event (ADR-013). */
  heldEventCosts: number;
  eventName: string | null;
  /** How many sessions the containing event has. One is the case ADR-023 is about. */
  eventSessionCount: number;
  onOpenEvent?: () => void;
  onOpenCosts: () => void;
}) {
  const theme = useSection();
  const reduced = useReducedMotion();
  const [index, setIndex] = useState(0);

  /**
   * What the event is carrying that this session is not.
   *
   * Said outright rather than folded in. A three-day market's pitch fee is paid
   * once for the market; charging each day a share of it would make Saturday's
   * break-even change after Sunday traded, which is the moving target ADR-012
   * removed and ADR-013 keeps removed.
   */
  /*
   * An event of one is the case where holding the cost back reads as though the
   * figure were hiding money from itself: both scopes cover the same trading,
   * so the session appears to break even while its pitch fee sits outside the
   * number (ADR-023).
   *
   * The arithmetic is right and is deliberately not special-cased. Allocating
   * when `sessions.length === 1` sounds like a narrow exception and is not: add
   * a second session to the market later and this session's break-even would
   * move retroactively, which is precisely what ADR-013 forbids. So the fix is
   * in what this says, not in what it computes.
   */
  const onlySession = eventSessionCount === 1;
  const eventNote = heldEventCosts > 0 ? (
    <p className="text-[var(--app-text-muted)] text-[12px] leading-[17px] pt-[10px]">
      {onlySession ? (
        <>
          <span className="font-semibold" style={{ color: 'var(--app-text-secondary)' }}>
            {eventName ?? 'The event'} · {money(heldEventCosts)} held
          </span>
          {' — '}this is the event&rsquo;s only session, so the whole of it applies to this
          trading. It is held back rather than folded in so the figure cannot move if another
          day joins the market later.
        </>
      ) : (
        <>
          {eventName ?? 'The event'} carries {money(heldEventCosts)} of its own on top of this,
          paid once for the whole event rather than by this session.
        </>
      )}
      {onOpenEvent && (
        <button
          type="button"
          onClick={onOpenEvent}
          className="ml-[6px] underline underline-offset-2 font-semibold"
          style={{ color: theme.color }}
          data-open-event-scope
          data-event-of-one={onlySession ? '' : undefined}
        >
          {onlySession ? 'See the event' : 'See the whole event'}
        </button>
      )}
    </p>
  ) : null;

  if (rows.length === 0) {
    return (
      <Panel title="Break-even" subtitle="How much you have to sell before the day pays for itself">
        <p className="text-[var(--app-text-muted)] text-[13px] leading-[18px] py-[8px]">
          {blocked === BREAK_EVEN_BLOCKED.noFixedCosts
            ? (
              <>
                Log what the day costs you — the pitch fee, staff, fuel — from{' '}
                <button
                  type="button"
                  onClick={onOpenCosts}
                  className="underline underline-offset-2 font-semibold"
                  style={{ color: theme.color }}
                  data-open-costs-from-break-even
                >
                  Finance
                </button>
                , and this will say how many of each thing you need to sell to cover it.
              </>
            )
            : blocked === BREAK_EVEN_BLOCKED.noBasket
              ? 'You have costs charged per ticket, but no tickets in this period to spread them over. The figure comes back as soon as something sells.'
              : blocked ?? 'Needs costed items. Give your menu items a recipe under Inventory → Recipes so the app knows what each one costs to make.'}
        </p>
        {eventNote}
      </Panel>
    );
  }

  const safe = Math.min(index, rows.length - 1);
  const row = rows[safe];
  const needed = Math.ceil(row.units);
  const progress = needed > 0 ? Math.min(1, row.sold / needed) : 0;
  const step = (delta: number) => setIndex((safe + delta + rows.length) % rows.length);

  return (
    <Panel
      title="Break-even"
      subtitle={`${money(fixedCosts)} to cover — here is what that is in each thing you sell`}
      actions={
        <span className="flex items-center gap-[4px]">
          <IconButton
            variant="quiet" size="sm" aria-label="Previous item"
            onClick={() => step(-1)} icon={<ChevronLeft size={17} />}
          />
          <span className="text-[var(--app-text-muted)] text-[11px] tabular-nums w-[42px] text-center">
            {safe + 1}/{rows.length}
          </span>
          <IconButton
            variant="quiet" size="sm" aria-label="Next item"
            onClick={() => step(1)} icon={<ChevronRight size={17} />}
          />
        </span>
      }
    >
      <div className="flex items-center gap-[20px] flex-wrap" data-break-even-item={row.name}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={row.menuItemId}
            initial={reduced ? false : { opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, x: -12 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="flex items-baseline gap-[12px] min-w-[260px]"
          >
            <span className="text-[38px] font-bold leading-none tabular-nums" style={{ color: theme.color }}>
              {needed}
            </span>
            <span className="flex flex-col">
              <span className="text-[var(--app-text)] text-[17px] font-bold leading-[21px]">{row.name}</span>
              <span className="text-[var(--app-text-muted)] text-[12px]">
                {money(row.contributionPerUnit)} left over on each, at today&rsquo;s price
              </span>
              {/*
                The two margins side by side, and only when they have parted
                company. This is the figure the old blended average could never
                show: a price that has moved, or a supplier cost that has, is
                invisible from either number on its own.
              */}
              {row.margin.diverged && row.margin.realised && row.margin.today && (
                <span className="text-[11.5px] leading-[16px] mt-[3px]" style={{ color: DANGER }}>
                  {row.margin.today.marginPct.toFixed(0)}% today against{' '}
                  {row.margin.realised.marginPct.toFixed(0)}% on what actually sold
                </span>
              )}
            </span>
          </motion.div>
        </AnimatePresence>

        <div className="flex-1 min-w-[220px]">
          <div className="flex items-baseline justify-between mb-[5px]">
            <span className="text-[var(--app-text-muted)] text-[11px] uppercase tracking-[0.6px] font-bold">
              Sold so far
            </span>
            <span className="text-[var(--app-text-secondary)] text-[12px] tabular-nums">
              {Math.round(row.sold)} of {needed}
            </span>
          </div>
          <span className="block h-[9px] rounded-full bg-[var(--app-surface)] overflow-hidden">
            <motion.span
              className="block h-full rounded-full"
              initial={reduced ? false : { width: 0 }}
              animate={{ width: `${progress * 100}%` }}
              transition={{ type: 'spring', stiffness: 240, damping: 30 }}
              style={{ background: progress >= 1 ? GOOD : theme.color }}
            />
          </span>
          <span className="block text-[var(--app-text-muted)] text-[11.5px] mt-[6px] leading-[16px]">
            {progress >= 1
              ? `Covered — everything past ${needed} is profit.`
              : `On ${row.name} alone. Selling anything else counts towards the same total.`}
          </span>
        </div>
      </div>
      {eventNote}
    </Panel>
  );
}
