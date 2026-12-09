import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Minus, Plus } from 'lucide-react';
import { ACCENT, GOOD, ON_ACCENT, PrimaryButton } from './InventoryUI';
import {
  UNIT_CHOICES, familyOf, formatQuantityLabel, toBase,
} from '../lib/inventory';
import type { StockItem } from '../types';

type Mode = 'amount' | 'packet';

/**
 * The Add segment's body: amount or packets, what the lot cost, before → after,
 * and one Add button. The wireframe had a separate add for units and for
 * packets, which left it ambiguous which one a press would act on.
 *
 * Split out of the old full-screen `QuickAddPanel` (1G Task 4) so the item
 * sheet's Add segment is this, not a copy of it: the cost field is where
 * margins get kept honest, and two versions of it would drift. The panel's
 * header and recent activity are the sheet's now, and its *Switch to* row went
 * with it — the sheet is one item's, and the shelf is right behind it.
 */
export function QuickAddBody({
  item, onAdd,
}: {
  item: StockItem;
  onAdd: (delta: number, reason: 'added' | 'packet', note?: string, totalCost?: number) => void;
}) {
  const hasPacket = Boolean(item.packetSize && item.packetSize > 0);
  const [mode, setMode] = useState<Mode>(hasPacket ? 'packet' : 'amount');
  const [amount, setAmount] = useState('');
  const [unit, setUnit] = useState(item.unit);
  const [packets, setPackets] = useState(1);
  const [cost, setCost] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setMode(hasPacket ? 'packet' : 'amount');
    setAmount('');
    setPackets(1);
    setCost('');
    setUnit(item.unit);
  }, [item.id, hasPacket, item.unit]);

  useEffect(() => {
    if (mode === 'amount') inputRef.current?.focus();
  }, [mode]);

  const unitOptions = useMemo(
    () => UNIT_CHOICES.filter(u => familyOf(u) === familyOf(item.unit)),
    [item.unit],
  );

  const delta = mode === 'packet'
    ? packets * (item.packetSize ?? 0)
    : toBase(parseFloat(amount) || 0, unit);

  const canAdd = delta > 0;
  const after = item.quantity + delta;

  /**
   * Receiving packets already implies what the lot cost, so the field is filled
   * in for you. Typing over it wins — a delivery that came at a different price
   * is exactly the case the manual field exists for.
   */
  const impliedFromPackets = mode === 'packet' && item.packetCost
    ? packets * item.packetCost
    : 0;
  const typed = parseFloat(cost) || 0;
  const totalCost = typed > 0 ? typed : impliedFromPackets;
  /** What this delivery implies per base unit — the figure that gets averaged in. */
  const impliedUnitCost = totalCost > 0 && delta > 0 ? totalCost / delta : 0;
  const usingPacketPrice = typed <= 0 && impliedFromPackets > 0;

  const commit = () => {
    if (!canAdd) return;
    onAdd(
      delta,
      mode === 'packet' ? 'packet' : 'added',
      mode === 'packet' ? `${packets} × ${item.packetLabel || 'packet'}` : undefined,
      totalCost > 0 ? totalCost : undefined,
    );
    setAmount('');
    setPackets(1);
    setCost('');
  };


  return (
    <div className="flex flex-col gap-[14px]" data-quick-add={item.id}>
      {/* Mode switch — only offered when the item actually has a packet */}
      {hasPacket && (
        <div className="flex gap-[6px] p-[4px] rounded-[12px] bg-[var(--app-bg-darker)] w-fit relative">
          {(['packet', 'amount'] as Mode[]).map(m => (
            <button
              key={m}
              onClick={() => setMode(m)}
              data-mode={m}
              className="relative px-[16px] h-[34px] rounded-[9px] text-[13px] font-semibold z-10"
              style={{ color: mode === m ? ON_ACCENT : 'var(--app-text-secondary)' }}
            >
              {mode === m && (
                <motion.span
                  layoutId="quick-add-mode"
                  className="absolute inset-0 rounded-[9px] -z-10"
                  style={{ background: ACCENT }}
                  transition={{ type: 'spring', stiffness: 520, damping: 34 }}
                />
              )}
              {m === 'packet' ? `${item.packetLabel || 'Packets'}` : 'Amount'}
            </button>
          ))}
        </div>
      )}

      {/* The input itself */}
      <div className="rounded-[16px] border border-[var(--app-border)] bg-[var(--app-bg-darker)] p-[18px]">
        <AnimatePresence mode="wait" initial={false}>
          {mode === 'packet' ? (
            <motion.div
              key="packet"
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 12 }}
              transition={{ duration: 0.14 }}
              className="flex items-center gap-[16px]"
            >
              <StepperButton onClick={() => setPackets(p => Math.max(1, p - 1))} label="One fewer packet">
                <Minus size={20} />
              </StepperButton>
              <div className="flex flex-col items-center min-w-[120px]">
                <motion.span
                  key={packets}
                  initial={{ scale: 0.7, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 600, damping: 26 }}
                  className="text-[var(--app-text)] text-[46px] font-bold leading-[48px] tabular-nums"
                >
                  {packets}
                </motion.span>
                <span className="text-[var(--app-text-muted)] text-[12px]">
                  {item.packetLabel || 'packet'}{packets === 1 ? '' : 's'} · {formatQuantityLabel(item.packetSize ?? 0, item.unit)} each
                </span>
              </div>
              <StepperButton onClick={() => setPackets(p => Math.min(999, p + 1))} label="One more packet">
                <Plus size={20} />
              </StepperButton>
            </motion.div>
          ) : (
            <motion.div
              key="amount"
              initial={{ opacity: 0, x: 12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -12 }}
              transition={{ duration: 0.14 }}
              className="flex items-center gap-[10px]"
            >
              <input
                ref={inputRef}
                type="text"
                inputMode="decimal"
                value={amount}
                onChange={e => setAmount(e.target.value.replace(/[^\d.]/g, ''))}
                onKeyDown={e => { if (e.key === 'Enter') commit(); }}
                placeholder="0"
                className="flex-1 min-w-0 bg-transparent text-[var(--app-text)] text-[46px] font-bold tabular-nums focus:outline-none placeholder:text-[var(--app-text-muted)]"
              />
              <div className="flex gap-[5px]">
                {unitOptions.map(u => (
                  <button
                    key={u}
                    onClick={() => setUnit(u)}
                    className="px-[15px] h-[46px] rounded-[11px] text-[15px] font-semibold border transition-colors duration-150"
                    style={{
                      background: unit === u ? ACCENT : 'transparent',
                      borderColor: unit === u ? ACCENT : 'var(--app-border)',
                      color: unit === u ? ON_ACCENT : 'var(--app-text-secondary)',
                    }}
                  >
                    {u}
                  </button>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* What the delivery cost. Typed once here, it keeps every margin in the
            app honest — the alternative is a cost-per-unit nobody remembers to
            update, which quietly turns into fiction. */}
        <div className="flex items-center gap-[10px] mt-[14px] pt-[14px] border-t border-[var(--app-border)]">
          <span className="text-[var(--app-text-muted)] text-[14px] shrink-0">Cost of this lot</span>
          <div
            className="flex items-center gap-[6px] rounded-[11px] border px-[13px] h-[46px]"
            style={{ borderColor: totalCost > 0 ? ACCENT : 'var(--app-border)', background: 'var(--app-surface)' }}
          >
            <span className="text-[var(--app-text-muted)] text-[15px]">Rs</span>
            <input
              type="text"
              inputMode="decimal"
              value={cost}
              onChange={e => setCost(e.target.value.replace(/[^\d.]/g, ''))}
              onKeyDown={e => { if (e.key === 'Enter') commit(); }}
              placeholder={usingPacketPrice ? String(Math.round(impliedFromPackets)) : '—'}
              data-cost-input
              className="w-[86px] bg-transparent text-[var(--app-text)] text-[18px] font-semibold tabular-nums text-right focus:outline-none placeholder:text-[var(--app-text-muted)]"
            />
          </div>
          <AnimatePresence>
            {impliedUnitCost > 0 && (
              <motion.span
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0 }}
                className="text-[12px] truncate"
                style={{ color: 'var(--app-text-secondary)' }}
                data-implied-cost
              >
                Rs {impliedUnitCost < 1 ? impliedUnitCost.toFixed(2) : impliedUnitCost.toFixed(1)} per {item.unit}
              </motion.span>
            )}
          </AnimatePresence>
          <span className="text-[var(--app-text-muted)] text-[13px] ml-auto shrink-0 text-right">
            {usingPacketPrice
              ? `From the packet price — type over it to override`
              : `Optional — leave blank to keep Rs ${item.costPerUnit.toFixed(2)}/${item.unit}`}
          </span>
        </div>

        {/* Before → after, so the consequence is visible before committing */}
        <div className="flex items-center gap-[10px] mt-[14px] pt-[14px] border-t border-[var(--app-border)]">
          <span className="text-[var(--app-text-muted)] text-[12px]">
            {formatQuantityLabel(item.quantity, item.unit)}
          </span>
          <motion.span
            animate={{ x: canAdd ? [0, 4, 0] : 0, opacity: canAdd ? 1 : 0.35 }}
            transition={{ duration: 0.9, repeat: canAdd ? Infinity : 0, ease: 'easeInOut' }}
            style={{ color: 'var(--app-text-muted)' }}
          >
            →
          </motion.span>
          <span className="text-[13px] font-semibold" style={{ color: canAdd ? GOOD : 'var(--app-text-muted)' }}>
            {formatQuantityLabel(after, item.unit)}
          </span>
          <PrimaryButton onClick={commit} disabled={!canAdd} className="ml-auto !px-[28px]">
            <Plus size={16} /> Add
          </PrimaryButton>
        </div>
      </div>
    </div>
  );
}

function StepperButton({
  children, onClick, label,
}: { children: React.ReactNode; onClick: () => void; label: string }) {
  return (
    <motion.button
      type="button"
      title={label}
      onClick={onClick}
      whileTap={{ scale: 0.88 }}
      transition={{ type: 'spring', stiffness: 700, damping: 26 }}
      className="flex items-center justify-center rounded-full border border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-text)] shrink-0"
      style={{ width: 48, height: 48 }}
    >
      {children}
    </motion.button>
  );
}
