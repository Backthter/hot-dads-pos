import { useMemo } from 'react';
import { DANGER, GOOD, Panel, money } from '../AnalyticsUI';
import { DataTable, type DataColumn } from '../DataTable';
import { formatTicket } from '../../lib/sessions';
import type { FinanceRow } from '../metrics';
import type { TradingSession } from '../../types';

/**
 * Finance, as a table — *did this pay, and when?*
 *
 * The KPI cards above it answer "how is the period doing" for one period. This
 * answers "which of these paid", which is a different question and the one a
 * shop asks after a market: Saturday against Sunday, this market against the
 * last, with the pitch fee sitting where it belongs rather than smeared across
 * both days.
 *
 * Every figure arrives as a prop. `financeRows` did the arithmetic upstairs in
 * `AnalyticsView`'s memo wall, because a tab that resolves its own scope
 * recomputes on every clock tick and undoes ADR-009 — which 1C-i calls the
 * single most important line in its handoff.
 */

const clock = (ms: number) =>
  new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const day = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

/** `Sat 14` — the day a session traded, short enough to sit before a ticket. */
export function sessionDay(ms: number): string {
  const d = new Date(ms);
  return `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${d.getDate()}`;
}

/**
 * What the crossing column says.
 *
 * Four different sentences, because "—" for all four would collapse *has not
 * happened yet*, *cannot happen*, *nothing to happen* and *no data to tell*
 * into one shrug — and the shop needs to act differently on each.
 */
export function crossingLabel(
  row: FinanceRow,
  /** When a session started, by id — given, an event row names the day. */
  sessionStart?: (sessionId: string) => number | undefined,
): string {
  const { crossing } = row;
  if (crossing.order) {
    const ticket = crossing.order.sessionTicket !== undefined
      ? formatTicket(crossing.order.sessionTicket)
      : crossing.order.number;
    // An event's crossing is a ticket in one of several sessions, and every
    // session's tickets start again at 1 — so `#27` alone names a ticket on
    // each day of the market. A session row needs no prefix: it is its day.
    const started = row.kind === 'event' && crossing.order.sessionId && sessionStart
      ? sessionStart(crossing.order.sessionId)
      : undefined;
    const prefix = started !== undefined ? `${sessionDay(started)} · ` : '';
    return `${prefix}#${ticket} · ${clock(crossing.order.at)}`;
  }
  if (crossing.blocked === undefined) return '—';
  // `notYet` is the live case and is the one worth a number: how much more has
  // to be taken is actionable, and an em dash is not.
  return crossing.remaining > 0 && crossing.contribution > 0
    ? `${money(crossing.remaining)} to go`
    : crossing.blocked;
}

/**
 * The caveat under the crossing, when there is one.
 *
 * A crossing computed over a partly costed period is never *earlier* than the
 * truth — an uncosted ticket contributes nothing rather than contributing its
 * whole revenue — so the honest thing to say is that it may have happened
 * sooner. Saying nothing would present a floor as an exact answer.
 */
export function crossingCaveat(row: FinanceRow): string | null {
  if (!row.crossing.order || row.crossing.coverage >= 1) return null;
  const missing = Math.round((1 - row.crossing.coverage) * 100);
  return `or earlier · ${missing}% uncosted`;
}

export function FinanceTable({
  rows, hours, sessions, moneyHidden, onPickRow,
}: {
  rows: FinanceRow[];
  /** Trading hours per row id. Absent for a row with no session clock. */
  hours: Map<string, number>;
  sessions: TradingSession[];
  moneyHidden: boolean;
  onPickRow?: (row: FinanceRow) => void;
}) {
  const startOf = useMemo(() => {
    const byId = new Map(sessions.map(s => [s.id, s.startedAt]));
    return (id: string) => byId.get(id);
  }, [sessions]);

  const columns = useMemo((): DataColumn<FinanceRow>[] => [
    { id: 'sales', label: 'Sales', value: r => r.totals.gross, format: v => money(Number(v)), money: true },
    {
      id: 'discounts',
      label: 'Discounts',
      value: r => r.totals.discount,
      format: v => money(Number(v)),
      money: true,
    },
    { id: 'net', label: 'Net', value: r => r.totals.netRevenue, format: v => money(Number(v)), money: true },
    {
      id: 'cogs',
      label: 'COGS',
      // Null rather than zero when nothing in the row carries a cost: an
      // ingredient bill of zero and an unknown one are opposite claims, and the
      // table is the last place that distinction can be lost (invariant 2).
      value: r => (r.totals.costedRevenue > 0 || r.totals.cogs > 0 ? r.totals.cogs : null),
      format: v => money(Number(v)),
      money: true,
    },
    {
      id: 'gross',
      label: 'Gross profit',
      value: r => (r.totals.grossMarginPct === null ? null : r.totals.grossProfit),
      format: v => money(Number(v)),
      money: true,
    },
    {
      id: 'opcosts',
      label: 'Op. costs',
      value: r => r.operatingCosts,
      format: v => money(Number(v)),
      money: true,
      // The held figure belongs to the event, and saying so here is what stops
      // the session row reading as though the market were free (ADR-013).
      detail: r => (r.heldEventCosts > 0 ? `+ ${money(r.heldEventCosts)} held by the event` : null),
    },
    {
      id: 'netprofit',
      label: 'Net profit',
      value: r => r.netProfit,
      format: v => money(Number(v)),
      money: true,
      tone: r => (r.netProfit !== null && r.netProfit < 0 ? DANGER : undefined),
    },
    {
      id: 'margin',
      label: 'Margin',
      value: r => r.netMarginPct,
      format: v => `${Number(v).toFixed(1)}%`,
      money: true,
      tone: r => (r.netMarginPct !== null && r.netMarginPct < 0 ? DANGER : undefined),
    },
    {
      id: 'perhour',
      label: 'Revenue / hour',
      // From the session clock, pauses taken off: a quiet hour at a market is
      // still an hour of paying for the pitch. Null for the unassigned row,
      // whose orders had no session and so no clock.
      value: r => {
        const h = hours.get(r.id);
        return h !== undefined && h > 0 ? r.totals.netRevenue / h : null;
      },
      format: v => money(Number(v)),
      money: true,
      detail: r => {
        const h = hours.get(r.id);
        return h !== undefined && h > 0 ? `over ${h.toFixed(1)} h` : null;
      },
    },
    {
      id: 'breakeven',
      label: 'Break-even',
      value: r => r.breakEven.revenue,
      format: v => money(Number(v)),
      money: true,
      detail: r => r.breakEven.blocked ?? null,
    },
    {
      id: 'crossing',
      label: 'Passed B/E at',
      // A ticket number and a clock time do not sort as a quantity, and sorting
      // by the moment a day paid for itself across unrelated days means nothing.
      value: r => crossingLabel(r, startOf),
      align: 'left',
      sortable: false,
      money: true,
      detail: crossingCaveat,
      tone: r => (r.crossing.order ? GOOD : undefined),
    },
  ], [hours, startOf]);

  /*
   * No `defaultSort`. The rows arrive newest first, which is the order a market
   * ran in and the order this is read in — a shop asks "how did Sunday go"
   * before it asks "which paid best". Every column is still sortable; this is
   * only where it starts.
   */
  return (
    <Panel
      title="Did this pay?"
      subtitle="One row per session, and the market they belong to"
    >
      <DataTable
        rows={rows}
        columns={columns}
        keyOf={r => r.id}
        headerLabel="Period"
        header={r => (
          <span className="flex flex-col">
            <span>{r.name}</span>
            {r.startedAt !== null && (
              <span className="text-[10.5px] font-normal text-[var(--app-text-muted)]">
                {r.kind === 'event' ? 'Whole event' : day(r.startedAt)}
              </span>
            )}
          </span>
        )}
        moneyHidden={moneyHidden}
        onPickRow={onPickRow}
        isSummary={r => r.kind === 'event'}
        emptyLabel="Nothing traded in this period."
      />
    </Panel>
  );
}
