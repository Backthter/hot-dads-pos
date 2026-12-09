import { useEffect, useMemo } from 'react';
import { motion } from 'motion/react';
import { Printer, X } from 'lucide-react';
import { ACCENT, DANGER, PrimaryButton } from './InventoryUI';
import { Select } from '../ui';
import { formatQuantityLabel } from '../lib/inventory';
import { useStickyState } from '../lib/screenState';
import { MIN_COMPARABLE, prepList, type ComparableBasis, type PrepList } from '../analytics/forecast';
import type {
  MenuItem, MenuItemStockAssignment, Order, StockItem, TradingEvent, TradingSession,
} from '../types';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/**
 * The basis as the sticky store holds it: `all`, `day:6`, `event:<id>`. A
 * string, so it survives the store and the `Select` without a codec of its own.
 */
export function basisKey(basis: ComparableBasis): string {
  return basis.kind === 'all' ? 'all' : basis.kind === 'weekday' ? `day:${basis.day}` : `event:${basis.eventId}`;
}

export function basisFromKey(key: string): ComparableBasis {
  if (key.startsWith('day:')) return { kind: 'weekday', day: Number(key.slice(4)) };
  if (key.startsWith('event:')) return { kind: 'event', eventId: key.slice(6) };
  return { kind: 'all' };
}

/**
 * The prep list as printed lines, for the receipt printer the reorder list
 * already uses. Pure, so what is printed is checked rather than hoped for.
 */
export function prepPrintLines(list: PrepList, p: number, like: string): string[] {
  if (list.kind === 'tooFew') return [];
  const lines = [`For one service, like ${like}`, `p${Math.round(p * 100)} of ${list.sessions} sessions`, ''];
  for (const row of list.items) lines.push(`${row.menuItem.name}: ${row.suggested}`);
  lines.push('', 'INGREDIENTS (need / have / short)');
  for (const row of list.ingredients) {
    const unit = row.stockItem.unit;
    lines.push(`${row.stockItem.name}: ${formatQuantityLabel(row.needed, unit)} / ${
      formatQuantityLabel(row.have, unit)} / ${row.short > 0 ? formatQuantityLabel(row.short, unit) : '-'}`);
  }
  return lines;
}

/**
 * How much to bring to the next service (1E, Task 5).
 *
 * A table, not a chart (D7), because it is the thing taken shopping. The
 * slider sets the quantile — p50 runs lean, p95 rarely runs out — and the
 * choice of sessions says which days the next one is like. Both are sticky.
 */
export function PrepSheet({
  menuItems, assignments, stockItems, orders, sessions, events, onClose, onPrint,
}: {
  menuItems: MenuItem[];
  assignments: MenuItemStockAssignment[];
  stockItems: StockItem[];
  orders: Order[];
  sessions: TradingSession[];
  events: TradingEvent[];
  onClose: () => void;
  onPrint?: (lines: string[], title: string) => void;
}) {
  const [quantilePct, setQuantilePct] = useStickyState<number>('inventory.prepQuantile', 80);
  const [key, setKey] = useStickyState<string>('inventory.prepBasis', 'all');
  const p = quantilePct / 100;
  const basis = basisFromKey(key);

  /**
   * Only bases that have something behind them: a weekday or an event with at
   * least one ended session. The count is shown so "Saturday (2)" warns before
   * the list says it needs five.
   */
  const options = useMemo(() => {
    const ended = sessions.filter(s => s.status === 'ended');
    const days = new Map<number, number>();
    for (const s of ended) {
      const d = new Date(s.startedAt).getDay();
      days.set(d, (days.get(d) ?? 0) + 1);
    }
    return [
      { value: 'all', label: 'Recent sessions', detail: `${ended.length} ended` },
      ...[...days.keys()].sort().map(d => ({
        value: `day:${d}`, label: `${WEEKDAYS[d]}s`, detail: `${days.get(d)} ended`,
      })),
      ...events
        .map(e => ({ e, n: ended.filter(s => s.eventId === e.id).length }))
        .filter(({ n }) => n > 0)
        .map(({ e, n }) => ({ value: `event:${e.id}`, label: e.name, detail: `${n} ended` })),
    ];
  }, [sessions, events]);
  const like = options.find(o => o.value === key)?.label ?? 'Recent sessions';

  const list = useMemo(
    () => prepList({ menuItems, assignments, stockItems, orders, sessions, basis, p }),
    // `basis` is rebuilt from `key` on every render; the key is what changes.
    [menuItems, assignments, stockItems, orders, sessions, key, p],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const head = 'text-[var(--app-text-muted)] text-[11px] uppercase tracking-[0.5px] font-semibold';
  const cell = 'text-[13px] tabular-nums text-right';

  return (
    <motion.div
      data-prep-sheet
      className="fixed inset-0 z-[95] flex items-center justify-center p-[24px]"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      transition={{ duration: 0.12 }}
      style={{ background: 'rgba(6,6,8,0.6)', backdropFilter: 'blur(4px)' }}
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.94, y: 12 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.96, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 480, damping: 34 }}
        onClick={e => e.stopPropagation()}
        className="bg-[var(--app-bg-darker)] border border-[var(--app-border)] rounded-[16px] p-[20px] w-full max-w-[680px] sheet-max-h flex flex-col"
      >
        <div className="flex items-center mb-[6px]">
          <h3 className="text-[var(--app-text)] text-[17px] font-bold">Prep list</h3>
          <button onClick={onClose} aria-label="Close" className="ml-auto text-[var(--app-text-muted)] hover:text-[var(--app-text)]">
            <X size={18} />
          </button>
        </div>
        <p className="text-[var(--app-text-muted)] text-[12px] mb-[14px]">
          What to bring for one service, from what sessions like it were asked for —
          including sales rung up after the shelf said it was out.
        </p>

        <div className="flex items-end gap-[16px] mb-[14px]">
          <div className="w-[240px]">
            <Select label="Like" value={key} onChange={setKey} options={options} />
          </div>
          <label className="flex-1 flex flex-col gap-[6px]">
            <span className="flex items-baseline text-[var(--app-text-secondary)] text-[12px] font-semibold uppercase tracking-[0.5px]">
              Cover
              <span className="ml-auto normal-case tracking-normal text-[var(--app-text)] text-[13px] tabular-nums" data-prep-quantile>
                p{quantilePct} · {quantilePct <= 60 ? 'run lean' : quantilePct >= 90 ? 'rarely run out' : 'most days'}
              </span>
            </span>
            <input
              type="range"
              min={50}
              max={95}
              step={5}
              value={quantilePct}
              onChange={e => setQuantilePct(Number(e.target.value))}
              aria-label="How many days this should cover"
              style={{ accentColor: ACCENT }}
              data-prep-slider
            />
          </label>
        </div>

        <div className="flex-1 overflow-auto flex flex-col gap-[16px]">
          {list.kind === 'tooFew' ? (
            <p className="text-[var(--app-text-secondary)] text-[13px]" data-prep-too-few>
              Need {MIN_COMPARABLE} similar sessions to suggest prep — have {list.have}.
            </p>
          ) : list.items.length === 0 ? (
            <p className="text-[var(--app-text-secondary)] text-[13px]">Nothing was sold in those sessions.</p>
          ) : (
            <>
              <table className="w-full" data-prep-items>
                <thead>
                  <tr>
                    <th className={`${head} text-left pb-[6px]`}>Item</th>
                    <th className={`${head} text-right pb-[6px]`}>Typical demand</th>
                    <th className={`${head} text-right pb-[6px]`}>Suggested prep (p{quantilePct})</th>
                  </tr>
                </thead>
                <tbody>
                  {list.items.map(row => (
                    <tr key={row.menuItem.id} className="border-t border-[var(--app-border)]">
                      <td className="text-[var(--app-text)] text-[13px] font-semibold py-[7px]">{row.menuItem.name}</td>
                      <td className={`${cell} text-[var(--app-text-secondary)]`}>{Math.round(row.typical * 10) / 10}</td>
                      <td className={`${cell} font-bold`} style={{ color: ACCENT }}>{row.suggested}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <table className="w-full" data-prep-ingredients>
                <thead>
                  <tr>
                    <th className={`${head} text-left pb-[6px]`}>Ingredient</th>
                    <th className={`${head} text-right pb-[6px]`}>Needed</th>
                    <th className={`${head} text-right pb-[6px]`}>Have</th>
                    <th className={`${head} text-right pb-[6px]`}>Short by</th>
                  </tr>
                </thead>
                <tbody>
                  {list.ingredients.map(row => (
                    <tr key={row.stockItem.id} className="border-t border-[var(--app-border)]">
                      <td className="text-[var(--app-text)] text-[13px] font-semibold py-[7px]">{row.stockItem.name}</td>
                      <td className={`${cell} text-[var(--app-text-secondary)]`}>{formatQuantityLabel(row.needed, row.stockItem.unit)}</td>
                      <td className={`${cell} text-[var(--app-text-secondary)]`}>{formatQuantityLabel(row.have, row.stockItem.unit)}</td>
                      <td className={`${cell} font-bold`} style={{ color: row.short > 0 ? DANGER : 'var(--app-text-muted)' }}>
                        {row.short > 0 ? formatQuantityLabel(row.short, row.stockItem.unit) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-[var(--app-text-muted)] text-[11px]">
                From the newest {list.sessions} sessions like this. Deals count their burgers in the ingredients,
                and add-ons are their own lines.
              </p>
            </>
          )}
        </div>

        {list.kind === 'list' && list.items.length > 0 && onPrint && (
          <PrimaryButton onClick={() => onPrint(prepPrintLines(list, p, like), 'PREP LIST')} className="mt-[14px] self-end">
            <Printer size={16} /> Print list
          </PrimaryButton>
        )}
      </motion.div>
    </motion.div>
  );
}
