import { motion } from 'motion/react';
import { StockIcon } from './icons';
import { ACCENT, DANGER, GOOD } from './InventoryUI';
import { MOVEMENT_LABELS, formatQuantityLabel } from '../lib/inventory';
import type { StockItem, StockMovement } from '../types';

/**
 * One line of stock history: item, change, what happened, when, and an undo
 * where a manual receipt can still be taken back.
 *
 * Extracted from the History tab (1G Task 4) so the item sheet's footer shows
 * the same line rather than a second format of it — two renderings of one
 * ledger row is how the old quick-add panel came to read a reversed delivery
 * differently from History.
 */
export function MovementRow({
  movement: m, item, onUndo,
}: {
  movement: StockMovement;
  /** Undefined when the item has since been deleted. */
  item?: StockItem;
  onUndo?: (movementId: string) => void;
}) {
  // Not on a row already undone: `undoMovement` ignores a reversed row, so the
  // button would promise something and do nothing. The History tab offered
  // exactly that before this row was extracted.
  const undoable = Boolean(onUndo) && !m.reversed && (m.reason === 'added' || m.reason === 'packet');
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex items-center gap-[10px] rounded-[10px] border border-[var(--app-border)] bg-[var(--app-bg-darker)] px-[12px] h-[46px]"
      data-movement-row={m.id}
    >
      <StockIcon id={item?.iconId} size={16} color="var(--app-text-muted)" />
      <span className="text-[var(--app-text)] text-[13px] font-medium w-[140px] truncate">
        {item?.name ?? 'Removed item'}
      </span>
      <span
        className="text-[13px] font-bold tabular-nums w-[92px]"
        style={{ color: m.delta >= 0 ? GOOD : DANGER }}
      >
        {m.delta >= 0 ? '+' : '−'}{formatQuantityLabel(Math.abs(m.delta), item?.unit ?? 'pcs')}
      </span>
      <span className="text-[var(--app-text-secondary)] text-[12px] truncate">
        {MOVEMENT_LABELS[m.reason]}{m.note ? ` · ${m.note}` : ''}
      </span>
      <span className="ml-auto text-[var(--app-text-muted)] text-[11px] shrink-0">
        {new Date(m.timestamp).toLocaleString([], {
          month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
        })}
      </span>
      {undoable && (
        <button
          onClick={() => onUndo!(m.id)}
          className="text-[11px] font-semibold shrink-0"
          style={{ color: ACCENT }}
        >
          Undo
        </button>
      )}
    </motion.div>
  );
}
