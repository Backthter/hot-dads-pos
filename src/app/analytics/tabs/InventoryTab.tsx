import { useMemo } from 'react';
import { Boxes, EyeOff } from 'lucide-react';
import { DANGER, Panel, Screen, money } from '../AnalyticsUI';
import { DataTable, type DataColumn } from '../DataTable';
import { Button, WARNING } from '../../ui';
import { formatQuantityLabel } from '../../lib/inventory';
import type { InventoryRow } from '../metrics';
import type { StockMovementReason } from '../../types';

/**
 * Inventory — what do I have, and what is it doing?
 *
 * One table, one row per stock item. Every figure arrives as a prop:
 * `inventoryRows` ran in `AnalyticsView`'s memo wall against an `asOf` fixed
 * once per scope, because a tab that resolved its own scope would rebuild the
 * table on every clock tick (ADR-009).
 *
 * The lock here is `money-columns` (ADR-019). A cashier checking whether the
 * mince is running low should not need the revenue PIN to read a quantity, so
 * the table draws either way and `DataTable` withholds the one column marked as
 * money. Nothing in this file decides that for itself.
 */

/**
 * What a clickable number opens: the ledger lines that make it up.
 *
 * Declared here rather than in History · Stock because the mapping is a fact
 * about *these* columns — *Used* is sales net of what voids put back, so it has
 * to open both reasons or the rows will not add up to the cell.
 */
export const COLUMN_REASONS: Record<string, StockMovementReason[]> = {
  used: ['sold', 'returned'],
  bought: ['added', 'packet'],
  waste: ['waste', 'drained'],
  countVariance: ['stocktake'],
};

/** What History · Stock opens on when a cell is tapped. */
export interface StockHistoryPreset {
  stockItemId: string;
  reasons: StockMovementReason[];
}

const STATUS_LABEL: Record<InventoryRow['status'], string> = {
  out: 'Out',
  low: 'Low',
  ok: 'OK',
};

/** `1.4 services` or `5.2 h` — the unit is the point, so it is never dropped. */
export function coverLabel(cover: InventoryRow['cover']): string {
  if (cover === null) return '—';
  const n = cover.value >= 10 ? cover.value.toFixed(0) : cover.value.toFixed(1);
  return cover.kind === 'services' ? `${n} service${n === '1.0' ? '' : 's'}` : `${n} h`;
}

const signed = (n: number, unit: string) =>
  `${n > 0 ? '+' : n < 0 ? '−' : ''}${formatQuantityLabel(Math.abs(n), unit)}`;

export function InventoryTab({
  rows, moneyHidden, onOpenInventory, onOpenHistory,
}: {
  rows: InventoryRow[];
  /** True when the revenue PIN is set. Quantities stay; money does not. */
  moneyHidden: boolean;
  onOpenInventory: () => void;
  /** Opens History · Stock on the movements behind one cell. */
  onOpenHistory: (preset: StockHistoryPreset) => void;
}) {
  const coverKind = rows.find(r => r.cover !== null)?.cover?.kind ?? null;

  const columns = useMemo((): DataColumn<InventoryRow>[] => [
    {
      id: 'onHand',
      label: 'On hand',
      value: r => r.onHand,
      display: r => formatQuantityLabel(r.onHand, r.item.unit),
    },
    {
      id: 'value',
      label: 'Value',
      // Null for an item with no cost on file: `—`, never Rs 0 (invariant 2).
      value: r => r.value,
      format: v => money(Number(v)),
      money: true,
    },
    { id: 'used', label: 'Used', value: r => r.used, display: r => formatQuantityLabel(r.used, r.item.unit) },
    { id: 'bought', label: 'Bought', value: r => r.bought, display: r => formatQuantityLabel(r.bought, r.item.unit) },
    { id: 'waste', label: 'Waste', value: r => r.waste, display: r => formatQuantityLabel(r.waste, r.item.unit) },
    {
      id: 'countVariance',
      label: 'Count variance',
      value: r => r.countVariance,
      display: r => signed(r.countVariance ?? 0, r.item.unit),
      tone: r => (r.countVariance !== null && r.countVariance < 0 ? DANGER : undefined),
    },
    {
      id: 'cover',
      label: 'Cover',
      // Services and hours never share a table — `inventoryRows` picks one kind
      // for every row from the same past sessions — so the raw value sorts.
      value: r => r.cover?.value ?? null,
      display: r => coverLabel(r.cover),
      tone: r => (r.cover !== null && r.cover.kind === 'services' && r.cover.value < 1 ? DANGER : undefined),
    },
    {
      id: 'reorderAt',
      label: 'Reorder at',
      // A threshold of 0 is "never warn", not "reorder at nothing".
      value: r => (r.reorderAt > 0 ? r.reorderAt : null),
      display: r => formatQuantityLabel(r.reorderAt, r.item.unit),
    },
    {
      id: 'status',
      label: 'Status',
      value: r => STATUS_LABEL[r.status],
      align: 'left',
      tone: r => (r.status === 'out' ? DANGER : r.status === 'low' ? WARNING : undefined),
    },
  ], []);

  return (
    <Screen>
      <Panel
        title="What you are holding"
        subtitle="One row per stock item, over the period you have selected"
        actions={
          <Button
            variant="section"
            icon={<Boxes size={16} />}
            onClick={onOpenInventory}
            data-open-inventory
          >
            Open the shelf
          </Button>
        }
      >
        <div className="flex flex-col gap-[10px]" data-inventory-table>
          {moneyHidden && (
            <div
              className="flex items-start gap-[9px] rounded-[11px] border border-[var(--app-border)] bg-[var(--app-bg-darker)] px-[13px] py-[11px] max-w-[620px]"
              data-money-columns-hidden
            >
              <EyeOff size={15} className="shrink-0 mt-[2px] text-[var(--app-text-muted)]" />
              <span className="text-[var(--app-text-muted)] text-[12.5px] leading-[18px]">
                Revenue is locked, so what stock is worth stays hidden here. Quantities and
                cover do not — this tab shows what is on the shelf without the PIN.
              </span>
            </div>
          )}

          <DataTable
            rows={rows}
            columns={columns}
            keyOf={r => r.item.id}
            headerLabel="Item"
            header={r => r.item.name}
            // The thing about to run out first. `—` sorts last either way.
            defaultSort="cover"
            defaultDescending={false}
            moneyHidden={moneyHidden}
            onPickCell={(row, columnId) => {
              const reasons = COLUMN_REASONS[columnId];
              if (reasons) onOpenHistory({ stockItemId: row.item.id, reasons });
            }}
            pickableColumns={Object.keys(COLUMN_REASONS)}
            emptyLabel="Nothing on the shelf yet."
          />

          <p className="text-[var(--app-text-muted)] text-[11.5px] leading-[17px] max-w-[720px]">
            <strong>Cover is a projection</strong>, not a target: what is on hand at the rate it
            has been used per hour of trading,{' '}
            {coverKind === 'hours'
              ? 'in trading hours — fewer than three sessions have finished, so there is no usual service length to count in yet.'
              : 'counted in services of your usual length (the middle of your past sessions), because a stall that trades on event days is not using stock on the days between.'}
            {' '}— means too little selling to say. Tap a used, bought, waste or count figure to see
            the movements behind it.
          </p>
        </div>
      </Panel>
    </Screen>
  );
}
