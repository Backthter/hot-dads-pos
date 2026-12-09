import { TrendingUp } from 'lucide-react';
import { Panel, money } from '../AnalyticsUI';
import { MIN_COMPARABLE, type BreakEvenEta, type ComparableBasis, type Projection } from '../forecast';

/**
 * Everything the pace panel says, resolved by `AnalyticsView` against `now`.
 * The panel itself computes nothing (ADR-009).
 */
export interface PaceView {
  projection: Projection;
  /** `null` when break-even is blocked — the sentence is then left out (Task 3). */
  breakEven: { revenue: number; eta: BreakEvenEta } | null;
  /**
   * Wall-clock time the crossing is expected, when the session is trading.
   * `null` while it is paused: how long the pause lasts is not known, so only
   * the trading time still needed can be said.
   */
  crossingAt: number | null;
}

const WEEKDAYS = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];

export function duration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 60_000));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

/** Where the comparison came from, in words: "8 recent Saturdays". */
export function describeBasis(basis: ComparableBasis, count: number): string {
  if (basis.kind === 'event') return `${count} earlier day${count === 1 ? '' : 's'} of this event`;
  if (basis.kind === 'weekday') return `${count} recent ${WEEKDAYS[basis.day]}`;
  return `${count} recent session${count === 1 ? '' : 's'}`;
}

/**
 * The panel's sentences, pure so they can be checked. `clock` formats a
 * wall-clock instant ("4:40 pm"); it is passed in because the locale is the
 * screen's business, not this function's.
 *
 * The projection is always a range. A single figure would read as a target,
 * and convention 5 keeps projections and targets apart.
 */
export function describePace(view: PaceView, clock: (at: number) => string): string[] {
  const p = view.projection;
  switch (p.kind) {
    case 'tooFew':
      return [`Need ${MIN_COMPARABLE} similar sessions to project — have ${p.have}.`];
    case 'noSales':
      return [`Nothing sold yet, ${duration(p.elapsedMs)} in. The projection starts with the first sale.`];
    case 'tooEarly':
      return [`Too early to project, ${duration(p.elapsedMs)} in — similar sessions had hardly sold anything by this point.`];
    case 'projected': {
      const out = [
        `${money(p.revenueSoFar)} so far, ${duration(p.elapsedMs)} in.`,
        `Similar sessions were ${Math.round(p.shareSoFar * 100)}% done at this point.`,
        `Projected ${money(p.p25)} – ${Math.round(p.p75).toLocaleString()}.`,
      ];
      const be = view.breakEven;
      if (be) {
        const target = `Break-even ${money(be.revenue)}`;
        if (be.eta.kind === 'passed') out.push(`${target} — already passed.`);
        else if (be.eta.kind === 'unlikely') out.push(`${target} — similar sessions finished short of it.`);
        else if (view.crossingAt !== null) out.push(`${target} — likely passed around ${clock(view.crossingAt)}.`);
        else out.push(`${target} — likely passed after about ${duration(be.eta.tradingMs - p.elapsedMs)} more trading.`);
      }
      return out;
    }
  }
}

/**
 * How today is going — on Finance, only for a session still running.
 *
 * Written as a sentence rather than a chart because it is read standing at the
 * till, and because the only honest output is a range: a line drawn to the end
 * of the day looks like a promise.
 */
export function PacePanel({ view }: { view: PaceView }) {
  const p = view.projection;
  const subtitle = p.kind === 'projected'
    ? `A projection, from ${describeBasis(p.basis, p.comparables)}`
    : 'A projection';
  const lines = describePace(view, at =>
    new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
  return (
    <Panel title="How today is going" subtitle={subtitle}>
      <div className="flex items-start gap-[12px]" data-pace-panel={p.kind}>
        <TrendingUp size={20} className="shrink-0 mt-[2px] text-[var(--app-text-muted)]" />
        <p className="text-[var(--app-text-secondary)] text-[15px] leading-[22px]">
          {lines.map((line, i) => (
            <span
              key={i}
              className={line.startsWith('Projected') ? 'text-[var(--app-text)] font-bold' : undefined}
            >
              {i > 0 ? ' ' : ''}{line}
            </span>
          ))}
        </p>
      </div>
    </Panel>
  );
}
