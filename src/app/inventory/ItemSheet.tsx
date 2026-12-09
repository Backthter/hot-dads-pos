import { useEffect, useMemo, useState } from 'react';
import { Droplet, Trash2 } from 'lucide-react';
import { Dialog, viewport } from '../ui';
import { useBackHandler } from '../lib/navigation';
import { formatQuantityLabel, formatWithPortion, isLowStock } from '../lib/inventory';
import type { StockItem, StockMovement, StockMovementReason } from '../types';
import type { StockTakeLine } from './StockTakeScreen';
import { StockIcon } from './icons';
import { ACCENT, DANGER, GOOD, GhostButton, ON_ACCENT, PrimaryButton, QuantityDisplay } from './InventoryUI';
import { QuickAddBody } from './QuickAddPanel';
import { StockEditor } from './StockEditor';
import { MovementRow } from './MovementRow';
import { QuantityField, quantityFrom } from './QuantityField';

/**
 * One item, one place (1G, D2).
 *
 * Before this, writing off waste was *Add Stock → Manage → the item → editor →
 * subtract*, a packet size lived on its own screen, counting one item meant
 * counting the whole shelf, and the same item was edited in three places. Now
 * tapping a tile opens this, and everything you can do to that item is a
 * segment of it.
 *
 * It moves actions, it does not make new ones: every segment calls a handler
 * that already existed (`adjustStock`, `stockTake`, `saveStockItem`,
 * `drainStock`, `deleteStockItem`) with the undo entry and confirm it already
 * had (invariant 6). The sheet stays open after an action, and reads the live
 * item, so the number in the header moves as you work.
 */

type Segment = 'add' | 'useUp' | 'count' | 'edit';

const SEGMENTS: { id: Segment; label: string }[] = [
  { id: 'add', label: 'Add' },
  { id: 'useUp', label: 'Use up' },
  { id: 'count', label: 'Count' },
  { id: 'edit', label: 'Edit' },
];

export interface ItemSheetProps {
  /** The live item, or null when the sheet is closed (or the item was just deleted). */
  item: StockItem | null;
  movements: StockMovement[];
  onAdjustStock: (itemId: string, delta: number, reason: StockMovementReason, note?: string, totalCost?: number) => void;
  onStockTake: (lines: StockTakeLine[], note: string) => void;
  onSaveStockItem: (item: StockItem) => void;
  onDrainStock: (itemIds: string[], note?: string) => void;
  onDeleteStockItem: (id: string) => void;
  onUndoMovement: (movementId: string) => void;
  /** Leave for the History tab, filtered to this item. */
  onAllHistory: (itemId: string) => void;
  onClose: () => void;
}

export function ItemSheet(props: ItemSheetProps) {
  const { item, onClose } = props;
  useBackHandler(Boolean(item), 'this stock item', onClose);
  const width = Math.min(780, Math.round(viewport().width * 0.9));
  // The last item shown, so the dialog has something to render while it
  // animates out after a delete has already taken the item away.
  const [shown, setShown] = useState<StockItem | null>(item);
  useEffect(() => { if (item) setShown(item); }, [item]);
  const current = item ?? shown;

  return (
    <Dialog
      open={Boolean(item)}
      onClose={onClose}
      width={width}
      title={current?.name ?? ''}
      icon={current ? <StockIcon id={current.iconId} size={26} color={isLowStock(current) ? DANGER : ACCENT} /> : undefined}
      tone={current && isLowStock(current) ? DANGER : ACCENT}
      description={current && (
        <span className="inline-flex items-baseline gap-[10px]">
          <QuantityDisplay quantity={current.quantity} unit={current.unit} size={30} />
          {current.portion && (
            <span className="text-[var(--app-text-secondary)] text-[15px]" data-sheet-portion>
              — {formatWithPortion(current.quantity, current.unit, current.portion)}
            </span>
          )}
          {isLowStock(current) && (
            <span className="text-[12px] font-semibold uppercase tracking-[0.5px]" style={{ color: DANGER }}>
              Low
            </span>
          )}
        </span>
      )}
    >
      {current && <SheetBody key={current.id} {...props} item={current} />}
    </Dialog>
  );
}

function SheetBody({
  item, movements, onAdjustStock, onStockTake, onSaveStockItem, onDrainStock, onDeleteStockItem,
  onUndoMovement, onAllHistory, onClose,
}: ItemSheetProps & { item: StockItem }) {
  const [segment, setSegment] = useState<Segment>('add');

  /**
   * The item's last five standing movements, newest first. A reversed pair is
   * left out, as the old quick-add panel did by default: a delivery received
   * and undone is not two more things that happened. The History tab still
   * has every row.
   */
  const recent = useMemo(
    () => movements
      .filter(m => m.stockItemId === item.id && !m.reversed)
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, 5),
    [movements, item.id],
  );

  return (
    <div className="flex flex-col gap-[14px]" data-item-sheet={item.id}>
      <div className="flex gap-[6px] p-[4px] rounded-[12px] bg-[var(--app-surface)] self-center" role="tablist">
        {SEGMENTS.map(s => (
          <button
            key={s.id}
            role="tab"
            aria-selected={segment === s.id}
            onClick={() => setSegment(s.id)}
            data-sheet-segment={s.id}
            className="px-[18px] min-h-[44px] rounded-[9px] text-[14px] font-semibold"
            style={{
              background: segment === s.id ? ACCENT : 'transparent',
              color: segment === s.id ? ON_ACCENT : 'var(--app-text-secondary)',
            }}
          >
            {s.label}
          </button>
        ))}
      </div>

      {/*
        One scrolling region for the segment, so a long Edit form cannot push
        the sheet off the screen. Segments are mounted on demand, not hidden:
        Edit's fields are read from the item when it opens, so it always starts
        from what a delivery a moment ago left behind.
      */}
      <div className="overflow-y-auto pr-[2px]" style={{ maxHeight: '52vh', overscrollBehavior: 'contain' }}>
        {segment === 'add' && (
          <QuickAddBody
            item={item}
            onAdd={(delta, reason, note, totalCost) => onAdjustStock(item.id, delta, reason, note, totalCost)}
          />
        )}
        {segment === 'useUp' && (
          <UseUpPanel item={item} onTakeOff={(amount, reason) => onAdjustStock(item.id, -amount, reason)} />
        )}
        {segment === 'count' && (
          <CountPanel
            item={item}
            onSave={counted => onStockTake(
              [{ stockItemId: item.id, counted, variance: counted - item.quantity }],
              'Counted on its own',
            )}
          />
        )}
        {segment === 'edit' && (
          <div className="flex flex-col gap-[16px]">
            <StockEditor item={item} embedded onSave={onSaveStockItem} />
            <DangerArea
              item={item}
              onEmpty={() => onDrainStock([item.id], `Emptied ${item.name}`)}
              onDelete={() => { onDeleteStockItem(item.id); onClose(); }}
            />
          </div>
        )}
      </div>

      <div className="flex flex-col gap-[4px] pt-[12px] border-t border-[var(--app-border)]">
        <div className="flex items-center mb-[4px]">
          <span className="text-[var(--app-text-muted)] text-[11px] uppercase tracking-[0.6px] font-semibold">
            Recent
          </span>
          <button
            onClick={() => onAllHistory(item.id)}
            className="ml-auto text-[12px] font-semibold"
            style={{ color: ACCENT }}
            data-sheet-all-history
          >
            All history
          </button>
        </div>
        {recent.length === 0 ? (
          <p className="text-[var(--app-text-muted)] text-[12px]">Nothing recorded yet.</p>
        ) : recent.map(m => (
          <MovementRow key={m.id} movement={m} item={item} onUndo={onUndoMovement} />
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ use up */

/**
 * Taking stock away, moved out of the stock editor (1G Task 4).
 *
 * Two kinds only (D4). **Waste** is thrown away and is valued as a loss;
 * **Fix the number** is a correction for a miscount or a typo. The editor's
 * third option, *Stock take*, is gone from here: a count is the Count segment,
 * which writes a real `stocktake` row and so reaches shrinkage as a count
 * should. A subtracted "stock take" was a count that never said what was
 * counted.
 */
export function UseUpPanel({
  item, onTakeOff,
}: {
  item: StockItem;
  /** `amount` is positive, in the item's base unit. */
  onTakeOff: (amount: number, reason: 'waste' | 'correction') => void;
}) {
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState<'waste' | 'correction'>('waste');
  const value = quantityFrom(amount, item.unit, item.portion) ?? 0;
  const after = item.quantity - value;
  const refusal = takeOffRefusal(value, item.quantity, item.unit);

  const commit = () => {
    if (value <= 0 || refusal) return;
    onTakeOff(value, reason);
    setAmount('');
  };

  return (
    <div className="rounded-[16px] border border-[var(--app-border)] bg-[var(--app-bg-darker)] p-[18px] flex flex-col gap-[14px]" data-use-up>
      <QuantityField
        autoFocus
        value={amount}
        onChange={setAmount}
        unit={item.unit}
        portion={item.portion}
        onEnter={commit}
        dataAttrs={{ 'data-use-up-input': true }}
      />

      <ChipRow
        options={[
          { id: 'waste', label: 'Waste', hint: 'Thrown away. Counted as a loss.' },
          { id: 'correction', label: 'Fix the number', hint: 'The app had it wrong — a miscount or a typo.' },
        ]}
        value={reason}
        onChange={v => setReason(v as 'waste' | 'correction')}
        tone={DANGER}
      />
      <p className="text-[var(--app-text-muted)] text-[12px] -mt-[6px]">
        {reason === 'waste' ? 'Thrown away. Counted as a loss.' : 'The app had it wrong — a miscount or a typo.'}
      </p>
      {refusal && (
        <p className="text-[13px] font-semibold -mt-[6px]" style={{ color: DANGER }} data-use-up-refusal>
          {refusal}
        </p>
      )}

      <div className="flex items-center gap-[10px] pt-[14px] border-t border-[var(--app-border)]">
        <span className="text-[var(--app-text-muted)] text-[12px]">{formatQuantityLabel(item.quantity, item.unit)}</span>
        <span className="text-[var(--app-text-muted)]">→</span>
        <span className="text-[13px] font-semibold" style={{ color: value > 0 ? DANGER : 'var(--app-text-muted)' }}>
          {formatQuantityLabel(after, item.unit)}
        </span>
        <PrimaryButton onClick={commit} disabled={value <= 0 || Boolean(refusal)} tone={DANGER} className="ml-auto !px-[28px]">
          Take off
        </PrimaryButton>
      </div>
    </div>
  );
}

/**
 * Why Use up will not take this much, or null when it will.
 *
 * More than the app thinks is on the shelf cannot be thrown away: writing off
 * 12 buns when it thinks there are 10 left the shelf at −2, which reads later
 * as a miscount rather than as the typo it was. If there really are 12, the
 * app's number is wrong, and that is a count — so the refusal says so.
 * (`OPEN.md`, *Use up … can take an item below zero*, closed in Phase 2.)
 */
export function takeOffRefusal(amount: number, onHand: number, unit: string): string | null {
  if (amount <= onHand + 1e-9) return null;
  return onHand <= 0
    ? 'The app thinks there are none left. If there are, Count them first.'
    : `Only ${formatQuantityLabel(onHand, unit)} on the shelf. If there are really more, Count it first.`;
}

/* ------------------------------------------------------------------- count */

/**
 * Counting one item without counting the shelf.
 *
 * It writes a one-line `stockTake`, not an `adjustStock`: a count is a
 * measurement, and its difference from what the app expected is where waste
 * and over-portioning show up (count variance, shrinkage). Written as a
 * correction it would vanish from both.
 */
function CountPanel({ item, onSave }: { item: StockItem; onSave: (counted: number) => void }) {
  // Null until typed: the field shows the live quantity, so a delivery added a
  // moment ago in the Add segment is what the count starts from.
  const [typed, setTyped] = useState<string | null>(null);
  const text = typed ?? String(item.quantity);
  // "4.2kg" counts as 4,200 g: whatever the shelf is weighed in, typed as read.
  const parsedCount = quantityFrom(text, item.unit, item.portion);
  const valid = parsedCount !== null;
  const counted = parsedCount ?? 0;
  const variance = valid ? counted - item.quantity : 0;
  const material = Math.abs(variance) > 0.0001;

  const save = () => {
    if (!valid || !material) return;
    onSave(counted);
    setTyped(null);
  };

  return (
    <div className="rounded-[16px] border border-[var(--app-border)] bg-[var(--app-bg-darker)] p-[18px] flex flex-col gap-[14px]" data-count>
      <span className="text-[var(--app-text-secondary)] text-[14px]">How many are actually there?</span>
      <QuantityField
        autoFocus
        value={text}
        onFocus={e => e.target.select()}
        onChange={setTyped}
        unit={item.unit}
        portion={item.portion}
        onEnter={save}
        dataAttrs={{ 'data-count-input': true }}
      />
      <p
        className="text-[13px] font-semibold"
        style={{ color: !material ? 'var(--app-text-muted)' : variance < 0 ? DANGER : GOOD }}
        data-count-variance
      >
        {!valid
          ? 'Type the number you counted.'
          : !material
            ? 'That matches what the app thought.'
            : `That's ${formatQuantityLabel(Math.abs(variance), item.unit)} ${variance < 0 ? 'fewer' : 'more'} than the app thought.`}
      </p>
      <PrimaryButton onClick={save} disabled={!valid || !material} className="self-end !px-[28px]">
        Save count
      </PrimaryButton>
    </div>
  );
}

/* ------------------------------------------------------------------ danger */

/**
 * Empty is not delete (D5).
 *
 * *Empty to zero* keeps the item and writes what was on the shelf off as a
 * loss (`drainStock`); *Delete item* removes the item and its recipe links.
 * They used to be *Drain* and *Delete*, which read as the same word to anyone
 * in a hurry. Separated from the form, each with its own sentence.
 */
function DangerArea({
  item, onEmpty, onDelete,
}: { item: StockItem; onEmpty: () => void; onDelete: () => void }) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  return (
    <div
      className="rounded-[14px] border p-[14px] flex flex-col gap-[12px]"
      style={{ borderColor: `${DANGER}55`, background: `${DANGER}0d` }}
      data-danger-area
    >
      <div className="flex items-center gap-[12px]">
        <p className="flex-1 text-[var(--app-text-secondary)] text-[13px] leading-[18px]">
          <strong className="text-[var(--app-text)]">Empty to zero.</strong> Takes everything off the
          shelf and records it as a loss. The item stays, at 0.
        </p>
        <GhostButton onClick={onEmpty} tone={DANGER} disabled={item.quantity <= 0} data-empty-item>
          <Droplet size={15} /> Empty to zero
        </GhostButton>
      </div>
      <div className="flex items-center gap-[12px]">
        <p className="flex-1 text-[var(--app-text-secondary)] text-[13px] leading-[18px]">
          <strong className="text-[var(--app-text)]">Delete item.</strong> Removes it from the shelf and
          from every recipe that uses it. Its history stays.
        </p>
        <GhostButton
          onClick={() => (confirmDelete ? onDelete() : setConfirmDelete(true))}
          tone={DANGER}
          active={confirmDelete}
          data-delete-item
        >
          <Trash2 size={15} /> {confirmDelete ? 'Tap again to delete' : 'Delete item'}
        </GhostButton>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------- chips */

function ChipRow({
  options, value, onChange, tone = ACCENT,
}: {
  options: { id: string; label: string; hint?: string }[];
  value: string;
  onChange: (id: string) => void;
  tone?: string;
}) {
  return (
    <div className="flex gap-[6px] flex-wrap">
      {options.map(o => (
        <button
          key={o.id}
          onClick={() => onChange(o.id)}
          title={o.hint}
          className="px-[15px] min-h-[44px] rounded-[11px] text-[14px] font-semibold border transition-colors duration-150"
          style={{
            background: value === o.id ? tone : 'transparent',
            borderColor: value === o.id ? tone : 'var(--app-border)',
            color: value === o.id ? (tone === ACCENT ? ON_ACCENT : '#fff') : 'var(--app-text-secondary)',
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
