import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { ACCENT, DANGER, GOOD, Panel, money } from './AnalyticsUI';
import { DataTable, type DataColumn } from './DataTable';
import { FilterBuilder, useFilterTree } from './FilterBuilder';
import { applyFilter, describeGroup, newId, stockFields, type Group } from './filters';
import { describeSearch, matchesSearch, parseSearch } from './search';
import { isReceipt, receiptValue } from './metrics';
import { MOVEMENT_LABELS, formatQuantityLabel } from '../lib/inventory';
import { Toggle } from '../ui';
import type { StockHistoryPreset } from './tabs/InventoryTab';
import type { StockItem, StockMovement } from '../types';

/**
 * History · Stock — *what happened on the shelf?*
 *
 * Every ledger line in the period: deliveries, what sales took, waste, counts,
 * corrections, and the lines that undid them. The filter language and its
 * builder are the ones Orders and Money use, given `stockFields` — there is no
 * third tree (1C-iii-b's handoff).
 *
 * **Undone lines are hidden by default** (1B's rule). Both halves of a reversal
 * carry `reversed`, so hiding them needs no pairing and survives a ledger trim
 * — and a delivery entered, undone and entered again reads as one delivery
 * rather than as add, remove, add. *Show undone* puts them back, and a line
 * that is half of a pair offers its partner.
 *
 * The rows arrive as a prop, already bounded by the period in `AnalyticsView`.
 */

const when = (ms: number) => new Date(ms).toLocaleString(undefined, {
  day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
});

/**
 * The other half of an undo pair, if this line is one.
 *
 * A reversal points at what it undid through `referenceId`; the original is
 * found by looking for the line that points at it. Adjacency on the id, never on
 * time or quantity, which two unrelated lines can share.
 */
export function undoPartner(row: StockMovement, rows: StockMovement[]): StockMovement | null {
  if (row.referenceType === 'movement' && row.referenceId) {
    return rows.find(r => r.id === row.referenceId) ?? null;
  }
  return rows.find(r => r.referenceType === 'movement' && r.referenceId === row.id) ?? null;
}

/** The lines on screen before any filter: undone ones only on request. */
export function visibleStockRows(rows: StockMovement[], showUndone: boolean): StockMovement[] {
  return showUndone ? rows : rows.filter(r => !r.reversed);
}

/**
 * The filter a tapped Inventory figure opens on: that item, those reasons.
 *
 * Built from the same `stockFields` the builder shows, so it appears in the
 * builder as two ordinary conditions the user can edit or remove.
 */
export function presetGroup(preset: StockHistoryPreset, stockItems: StockItem[]): Group {
  const name = stockItems.find(i => i.id === preset.stockItemId)?.name ?? '';
  return {
    id: newId('g'),
    combinator: 'and',
    children: [
      { id: newId('c'), field: 'item', operator: 'eq', value: name },
      {
        id: newId('c'),
        field: 'reason',
        operator: 'in',
        value: preset.reasons.map(r => MOVEMENT_LABELS[r]).join(', '),
      },
    ],
  };
}

export function StockHistory({
  rows, stockItems, moneyHidden, preset, onPresetUsed,
}: {
  /** Ledger lines in the period, newest first. */
  rows: StockMovement[];
  stockItems: StockItem[];
  /** Hides the Cost column under the revenue PIN (ADR-019). */
  moneyHidden: boolean;
  /** Set when an Inventory figure opened this screen. Applied once. */
  preset: StockHistoryPreset | null;
  onPresetUsed: () => void;
}) {
  const [text, setText] = useState('');
  const [showBuilder, setShowBuilder] = useState(false);
  const [showUndone, setShowUndone] = useState(false);
  /** An undo pair being looked at on its own, by the two ids. */
  const [pair, setPair] = useState<[string, string] | null>(null);
  const { group, setGroup, actions } = useFilterTree(
    () => ({ field: 'reason', operator: 'eq', value: MOVEMENT_LABELS.waste }));

  // A tapped Inventory figure becomes the starting filter, once. Consuming it
  // means leaving and returning to History does not keep re-applying it over
  // whatever the user changed it to.
  useEffect(() => {
    if (!preset) return;
    setGroup(presetGroup(preset, stockItems));
    setPair(null);
    onPresetUsed();
  }, [preset, stockItems, setGroup, onPresetUsed]);

  const fields = useMemo(() => stockFields(stockItems), [stockItems]);
  const query = useMemo(() => parseSearch(text), [text]);
  const nameOf = useMemo(() => new Map(stockItems.map(i => [i.id, i.name])), [stockItems]);
  const unitOf = useMemo(() => new Map(stockItems.map(i => [i.id, i.unit])), [stockItems]);

  const shown = useMemo(() => {
    // A pair being inspected shows both halves whatever the toggle says —
    // that is the question being asked.
    if (pair) return rows.filter(r => r.id === pair[0] || r.id === pair[1]);
    const base = visibleStockRows(rows, showUndone);
    const searched = query.length === 0
      ? base
      : base.filter(r => matchesSearch(
        `${nameOf.get(r.stockItemId) ?? ''}   ${MOVEMENT_LABELS[r.reason]}   ${r.note ?? ''}`.toLowerCase(),
        query));
    return applyFilter(searched, group, fields);
  }, [rows, pair, showUndone, query, group, fields, nameOf]);

  const unitFor = (r: StockMovement) => unitOf.get(r.stockItemId) ?? 'pcs';

  const columns = useMemo((): DataColumn<StockMovement>[] => [
    { id: 'when', label: 'When', value: r => when(r.timestamp), align: 'left', sortable: false },
    { id: 'what', label: 'What happened', value: r => MOVEMENT_LABELS[r.reason], align: 'left' },
    {
      id: 'change',
      label: 'Change',
      value: r => r.delta,
      display: r => `${r.delta > 0 ? '+' : r.delta < 0 ? '−' : ''}${formatQuantityLabel(Math.abs(r.delta), unitFor(r))}`,
      tone: r => (r.delta > 0 ? GOOD : r.delta < 0 ? DANGER : undefined),
    },
    {
      id: 'level',
      label: 'Level after',
      value: r => r.resulting,
      display: r => formatQuantityLabel(r.resulting, unitFor(r)),
    },
    { id: 'note', label: 'Note', value: r => r.note || null, align: 'left', sortable: false },
    {
      id: 'cost',
      label: 'Cost',
      // Receipts only. An unpriced delivery is `—`, never Rs 0 (invariant 2).
      value: r => (isReceipt(r) ? receiptValue(r, stockItems) : null),
      format: v => money(Number(v)),
      money: true,
    },
  ], [stockItems, unitOf]);

  const described = [
    describeSearch(query),
    group.children.length > 0 ? describeGroup(group, fields) : '',
  ].filter(Boolean).join(' · ');
  const hiddenUndone = rows.filter(r => r.reversed).length;

  return (
    <div className="flex flex-col h-full min-h-0 gap-[12px]">
      <div className="flex items-center gap-[9px]">
        <div className="relative flex-1">
          <Search
            size={14}
            className="absolute left-[10px] top-1/2 -translate-y-1/2 text-[var(--app-text-muted)]"
          />
          <input
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder="patty, waste, end of month…"
            data-stock-search
            className="w-full h-[34px] pl-[30px] pr-[10px] rounded-[9px] bg-[var(--app-surface)] border border-[var(--app-border)] text-[var(--app-text)] text-[13px] focus:outline-none"
          />
        </div>
        <button
          onClick={() => setShowBuilder(v => !v)}
          data-stock-builder-toggle
          className="flex items-center gap-[6px] px-[11px] h-[34px] rounded-[9px] border text-[12px] font-semibold"
          style={{
            borderColor: showBuilder ? ACCENT : 'var(--app-border)',
            color: showBuilder ? ACCENT : 'var(--app-text-secondary)',
            background: showBuilder ? `${ACCENT}12` : 'transparent',
          }}
        >
          <SlidersHorizontal size={13} /> Filter
          {group.children.length > 0 && (
            <span className="text-[11px] tabular-nums">{group.children.length}</span>
          )}
        </button>
      </div>

      <AnimatePresence initial={false}>
        {(showBuilder || group.children.length > 0) && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ type: 'spring', stiffness: 460, damping: 38 }}
            className="overflow-hidden"
          >
            <FilterBuilder group={group} fields={fields} actions={actions} />
          </motion.div>
        )}
      </AnimatePresence>

      <Panel
        title="Stock history"
        subtitle="Every delivery, sale, waste line and count in the period you have selected"
        className="flex-1 min-h-0 overflow-auto"
        actions={
          <span className="flex items-center gap-[8px]">
            <span className="text-[11px] text-[var(--app-text-muted)]">
              Show undone{hiddenUndone > 0 && !showUndone ? ` (${hiddenUndone})` : ''}
            </span>
            <Toggle checked={showUndone} onChange={setShowUndone} label="Show undone lines" />
          </span>
        }
      >
        <div className="flex flex-col gap-[10px]" data-stock-history>
          {pair && (
            <p className="text-[12px] text-[var(--app-text-secondary)] flex items-center gap-[8px]">
              Showing one undo on its own.
              <button
                type="button"
                onClick={() => setPair(null)}
                className="inline-flex items-center gap-[4px] underline underline-offset-2 font-semibold"
                style={{ color: ACCENT }}
                data-stock-pair-clear
              >
                <X size={12} /> Show everything again
              </button>
            </p>
          )}
          {described && !pair && (
            <p className="text-[var(--app-text-muted)] text-[11.5px]">
              {shown.length} of {visibleStockRows(rows, showUndone).length} lines · {described}
            </p>
          )}

          <DataTable
            rows={shown}
            columns={columns}
            keyOf={r => r.id}
            headerLabel="Item"
            header={r => {
              const partner = r.reversed ? undoPartner(r, rows) : null;
              const undid = r.referenceType === 'movement' && r.referenceId;
              return (
                <span className="flex flex-col">
                  <span>{nameOf.get(r.stockItemId) ?? 'Removed item'}</span>
                  {partner && !pair && (
                    <button
                      type="button"
                      onClick={event => {
                        event.stopPropagation();
                        setPair([r.id, partner.id]);
                      }}
                      className="text-left text-[10.5px] font-normal underline underline-offset-2"
                      style={{ color: ACCENT }}
                      data-stock-show-pair
                    >
                      {undid ? 'Show what this undid' : 'Show what undid this'}
                    </button>
                  )}
                </span>
              );
            }}
            moneyHidden={moneyHidden}
            emptyLabel="Nothing moved on the shelf in this period."
          />
        </div>
      </Panel>
    </div>
  );
}
