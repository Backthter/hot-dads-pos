import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Search, Trash2 } from 'lucide-react';
import { StockIcon, searchIcons, suggestIconId } from './icons';
import { ACCENT, DANGER, ON_ACCENT, GhostButton, PrimaryButton, ScreenHeader } from './InventoryUI';
import { BASE_UNIT, baseUnitFor, familyOf, formatQuantityLabel, type UnitFamily } from '../lib/inventory';
import { QuantityField, quantityFrom } from './QuantityField';
import type { StockItem } from '../types';
import { capitalizeFirst } from '../ui';

interface StockEditorProps {
  /** Undefined when adding a new item. */
  item?: StockItem;
  onSave: (item: StockItem) => void;
  onDelete?: (id: string) => void;
  onBack?: () => void;
  /**
   * Inside the item sheet's Edit segment rather than a screen of its own.
   *
   * No header, no preview column, and **no amount field**: the sheet has Add,
   * Use up and Count for that, each of which writes the movement it means. An
   * amount typed here would be a fourth way to change the number, recorded as
   * a bare `edit`, and the sheet stays open across a delivery — so a stale
   * amount saved after one would quietly take the delivery back off. Embedded,
   * the quantity is always the item's live one.
   */
  embedded?: boolean;
}

/**
 * A stock item's fields. Its subtract section moved out to the item sheet's
 * Use up segment (`UseUpPanel`, 1G Task 4): taking stock away no longer lives
 * three screens deep inside the editor.
 */
export function StockEditor({ item, onSave, onDelete, onBack, embedded = false }: StockEditorProps) {
  const isNew = !item;
  const [name, setName] = useState(item?.name ?? '');
  const [amount, setAmount] = useState(item ? String(item.quantity) : '');
  /**
   * Always a base unit — pcs, g or ml. The family is the only choice, and only
   * for a new item (Phase 2, D2); after that kg is a way of typing grams.
   */
  const [unit, setUnit] = useState(baseUnitFor(item?.unit ?? 'pcs'));
  /**
   * Blank, not "0".
   *
   * A zero sitting in the field is a value the app has asserted on your behalf,
   * and it has to be selected and deleted before a real number can be typed —
   * on a touchscreen, every single time. Empty means empty; it is read as zero
   * where a number is needed, which is the same result without the deleting.
   */
  const [threshold, setThreshold] = useState(item?.lowStockThreshold ? String(item.lowStockThreshold) : '');
  const [cost, setCost] = useState(item?.costPerUnit ? String(item.costPerUnit) : '');
  /**
   * What the whole lot cost.
   *
   * This is the figure that exists on the receipt — nobody is handed a price
   * per gram. Cost per unit is derived from it and stays editable, because the
   * two are the same fact stated two ways and either one can be the one you
   * happen to know.
   */
  const [lotCost, setLotCost] = useState('');
  const [lastCostEdit, setLastCostEdit] = useState<'lot' | 'unit'>('lot');
  const [packetSize, setPacketSize] = useState(item?.packetSize ? String(item.packetSize) : '');
  const [packetLabel, setPacketLabel] = useState(item?.packetLabel || 'Packet');
  const [packetCost, setPacketCost] = useState(item?.packetCost ? String(item.packetCost) : '');
  const [portionLabel, setPortionLabel] = useState(item?.portion?.label ?? '');
  const [portionSize, setPortionSize] = useState(item?.portion ? String(item.portion.size) : '');
  const [iconId, setIconId] = useState(item?.iconId ?? 'other');
  const [iconTouched, setIconTouched] = useState(Boolean(item?.iconId));
  const [iconQuery, setIconQuery] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const icons = useMemo(() => searchIcons(iconQuery), [iconQuery]);

  // Until the icon is chosen by hand, it follows the name.
  const effectiveIcon = iconTouched ? iconId : suggestIconId(name);

  const baseQuantity = quantityFrom(amount, unit) ?? 0;
  const thresholdBase = quantityFrom(threshold, unit) ?? 0;
  const packetBase = quantityFrom(packetSize, unit) ?? 0;
  const portionBase = quantityFrom(portionSize, unit) ?? 0;
  const valid = name.trim().length > 0;

  /**
   * Keeps the lot cost and the cost per unit agreeing with each other.
   *
   * Whichever was typed most recently is the one held fixed; the other follows,
   * and follows again if the amount changes. Without the memory of which came
   * last, changing the amount would have to guess which figure the person meant
   * to keep, and would get it wrong half the time.
   */
  const setLot = (raw: string) => {
    setLotCost(raw);
    setLastCostEdit('lot');
    const total = parseFloat(raw);
    if (Number.isFinite(total) && baseQuantity > 0) {
      setCost(trimCost(total / baseQuantity));
    } else if (raw === '') {
      setCost('');
    }
  };

  const setUnitCost = (raw: string) => {
    setCost(raw);
    setLastCostEdit('unit');
    const per = parseFloat(raw);
    if (Number.isFinite(per) && baseQuantity > 0) {
      setLotCost(trimCost(per * baseQuantity));
    } else if (raw === '') {
      setLotCost('');
    }
  };

  const setAmountSynced = (raw: string) => {
    setAmount(raw);
    const nextBase = quantityFrom(raw, unit) ?? 0;
    if (nextBase <= 0) return;
    if (lastCostEdit === 'lot') {
      const total = parseFloat(lotCost);
      if (Number.isFinite(total)) setCost(trimCost(total / nextBase));
    } else {
      const per = parseFloat(cost);
      if (Number.isFinite(per)) setLotCost(trimCost(per * nextBase));
    }
  };


  const preview: StockItem = {
    // Spread first so a field this form does not edit survives a save rather
    // than being dropped by a literal that never heard of it.
    ...(item ?? {}),
    id: item?.id ?? 'preview',
    name: name.trim() || 'New item',
    quantity: embedded && item ? item.quantity : baseQuantity,
    unit,
    lowStockThreshold: thresholdBase,
    costPerUnit: parseFloat(cost) || 0,
    packetSize: packetBase > 0 ? packetBase : undefined,
    packetLabel: packetBase > 0 ? (packetLabel.trim() || 'Packet') : undefined,
    packetCost: packetBase > 0 && parseFloat(packetCost) > 0 ? parseFloat(packetCost) : undefined,
    costUpdatedAt: item?.costUpdatedAt,
    // A portion only for something weighed or poured; a piece is its own
    // portion. Both halves or neither — a label with no size divides by zero.
    portion: familyOf(unit) !== 'count' && portionLabel.trim() && portionBase > 0
      ? { label: portionLabel.trim().toLowerCase(), size: portionBase }
      : undefined,
    iconId: effectiveIcon,
  };

  const save = () => {
    if (!valid) return;
    onSave({ ...preview, id: item?.id ?? `st-${Date.now().toString(36)}` });
  };

  return (
    <div className={embedded ? 'flex flex-col' : 'flex flex-col h-full overflow-hidden'}>
      {!embedded && <ScreenHeader
        title={isNew ? 'New stock item' : item!.name}
        subtitle={isNew ? 'Give it a name, a unit and a starting amount' : 'Edit this item'}
        onBack={onBack}
        actions={
          !isNew && onDelete ? (
            <GhostButton
              onClick={() => (confirmDelete ? onDelete(item!.id) : setConfirmDelete(true))}
              tone={DANGER}
              active={confirmDelete}
            >
              <Trash2 size={14} /> {confirmDelete ? 'Confirm?' : 'Delete'}
            </GhostButton>
          ) : undefined
        }
      />}

      <div className="flex gap-[16px] flex-1 min-h-0">
        {/* Form */}
        <div className={`flex-1 min-w-0 flex flex-col gap-[12px] ${embedded ? '' : 'overflow-auto pr-[4px]'}`}>
          <Field label="Name">
            <input
              autoFocus={isNew}
              value={name}
              onChange={e => setName(capitalizeFirst(e.target.value))}
              placeholder="Buns"
              className="w-full bg-transparent text-[var(--app-text)] text-[17px] font-semibold focus:outline-none placeholder:text-[var(--app-text-muted)]"
            />
          </Field>

          <div className="flex gap-[12px]">
            {!embedded && <Field label={isNew ? 'Starting amount' : 'Amount'} className="flex-1">
              <QuantityField size="inline" value={amount} onChange={setAmountSynced} unit={unit} />
            </Field>}
            {/* Weight, volume or count — chosen once, when the item is made
                (Phase 2, D2). The five chips this replaced (pcs / g / kg / ml
                / L) read as five units; there are three scales, and kg is a
                way of typing grams. An existing item's family is fixed:
                switching pieces to grams would relabel its whole ledger
                without converting a single movement. */}
            <Field label={isNew ? 'Measured by' : 'Measured in'} className={embedded ? 'flex-1' : 'w-[260px]'}>
              {isNew ? (
                <div className="flex gap-[5px] flex-wrap" data-unit-family>
                  {FAMILIES.map(f => {
                    const active = familyOf(unit) === f.family;
                    return (
                      <button
                        key={f.family}
                        type="button"
                        onClick={() => setUnit(BASE_UNIT[f.family])}
                        data-family={f.family}
                        className="px-[12px] h-[34px] rounded-[7px] text-[14px] font-semibold border transition-colors"
                        style={{
                          background: active ? ACCENT : 'transparent',
                          borderColor: active ? ACCENT : 'var(--app-border)',
                          color: active ? ON_ACCENT : 'var(--app-text-secondary)',
                        }}
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <span className="text-[var(--app-text)] text-[16px] font-semibold">
                  {FAMILIES.find(f => f.family === familyOf(unit))?.label} · {unit}
                </span>
              )}
            </Field>
          </div>

          <div className="flex gap-[12px]">
            <Field
              label="Low stock threshold"
              className="flex-1"
              hint={`Warns at ${formatQuantityLabel(thresholdBase, unit)}`}
            >
              <QuantityField
                size="inline"
                value={threshold}
                onChange={setThreshold}
                unit={unit}
                hideConfirm
                dataAttrs={{ 'data-threshold-input': 'true' }}
              />
            </Field>
            {!embedded && <Field
              label="Cost of the lot"
              className="flex-1"
              hint={baseQuantity > 0
                ? `What you paid for all ${formatQuantityLabel(baseQuantity, preview.unit)}`
                : 'What you paid for this whole amount'}
            >
              <div className="flex items-baseline gap-[6px]">
                <span className="text-[var(--app-text-muted)] text-[15px]">Rs</span>
                <input
                  value={lotCost}
                  onChange={e => setLot(e.target.value.replace(/[^\d.]/g, ''))}
                  placeholder=""
                  data-lot-cost
                  className="w-full bg-transparent text-[var(--app-text)] text-[18px] font-semibold tabular-nums focus:outline-none"
                />
              </div>
            </Field>}
          </div>

          <Field
            label="Cost per unit"
            hint={lastCostEdit === 'lot' && lotCost
              ? `Worked out from the lot. Type over it if the receipt says otherwise.`
              : `Rs per ${preview.unit}. This is what every margin in the app is built on.`}
          >
            <div className="flex items-baseline gap-[6px]">
              <span className="text-[var(--app-text-muted)] text-[15px]">Rs</span>
              <input
                value={cost}
                onChange={e => setUnitCost(e.target.value.replace(/[^\d.]/g, ''))}
                placeholder=""
                data-cost-per-unit
                className="w-full bg-transparent text-[var(--app-text)] text-[18px] font-semibold tabular-nums focus:outline-none"
              />
              <span className="text-[var(--app-text-muted)] text-[14px] shrink-0">per {preview.unit}</span>
            </div>
          </Field>

          {/*
            The packet is defined here, with its price, at the moment it is
            created. It used to be set up in one place and priced in another,
            which meant a packet existed for a while carrying no cost — and a
            packet with no cost silently teaches the app that deliveries are
            free.
          */}
          <Field
            label="Packet"
            hint={packetBase > 0 && parseFloat(packetCost) > 0
              ? `Rs ${(parseFloat(packetCost) / packetBase).toFixed(2)} per ${preview.unit} — deliveries can be added by the packet`
              : 'Optional. How much arrives in one box, crate or tray, and what one costs.'}
          >
            <div className="flex items-center gap-[8px] flex-wrap">
              <span className="text-[var(--app-text-muted)] text-[14px]">1</span>
              <input
                value={packetLabel}
                onChange={e => setPacketLabel(capitalizeFirst(e.target.value))}
                className="bg-[var(--app-surface)] rounded-[8px] px-[9px] h-[38px] w-[104px] text-[var(--app-text)] text-[14px] focus:outline-none"
                aria-label="What a packet is called"
              />
              <span className="text-[var(--app-text-muted)] text-[14px]">=</span>
              <QuantityField
                size="compact"
                value={packetSize}
                onChange={setPacketSize}
                unit={unit}
                className="w-[110px] pt-[16px]"
                ariaLabel="How much is in one packet"
                dataAttrs={{ 'data-packet-size': true }}
              />
              <span className="text-[var(--app-text-muted)] text-[14px]">{unit}</span>
              <span className="text-[var(--app-text-muted)] text-[14px] ml-[6px]">costing Rs</span>
              <input
                value={packetCost}
                onChange={e => setPacketCost(e.target.value.replace(/[^\d.]/g, ''))}
                placeholder="—"
                data-packet-cost-new
                className="bg-[var(--app-surface)] rounded-[8px] px-[9px] h-[38px] w-[92px] text-[var(--app-text)] text-[16px] font-semibold tabular-nums text-right focus:outline-none"
              />
            </div>
          </Field>

          {/*
            A portion is a lens, not a unit (ADR-038): the item is still held
            and costed in grams. It lets a recipe say *1 patty* and the shelf
            say *about 32 patties*. A recipe row is stored in grams, so a new
            size here changes no recipe — the hint says so, because the
            opposite is what anyone would guess.
          */}
          {familyOf(unit) !== 'count' && (
            <Field
              label="Portion"
              hint={portionBase > 0 && portionLabel.trim()
                ? `Recipes can be typed as "1 ${portionLabel.trim().toLowerCase()}". Recipes keep their ${unit}: changing the size here does not change them.`
                : 'Optional. A named amount you count in the kitchen — a 130 g patty, a 30 ml shot.'}
            >
              <div className="flex items-center gap-[8px] flex-wrap" data-portion-fields>
                <span className="text-[var(--app-text-muted)] text-[14px]">1</span>
                <input
                  value={portionLabel}
                  onChange={e => setPortionLabel(e.target.value.replace(/[^a-zA-Z ]/g, ''))}
                  placeholder="patty"
                  className="bg-[var(--app-surface)] rounded-[8px] px-[9px] h-[38px] w-[104px] text-[var(--app-text)] text-[14px] focus:outline-none"
                  aria-label="What a portion is called"
                  data-portion-label
                />
                <span className="text-[var(--app-text-muted)] text-[14px]">=</span>
                <QuantityField
                  size="compact"
                  value={portionSize}
                  onChange={setPortionSize}
                  unit={unit}
                  className="w-[110px] pt-[16px]"
                  ariaLabel="How much one portion is"
                  dataAttrs={{ 'data-portion-size': true }}
                />
                <span className="text-[var(--app-text-muted)] text-[14px]">{unit}</span>
              </div>
            </Field>
          )}

          {/* Icon picker */}
          <div className="rounded-[12px] border border-[var(--app-border)] bg-[var(--app-bg-darker)] p-[12px]">
            <div className="flex items-center gap-[8px] mb-[10px]">
              <span className="text-[var(--app-text-muted)] text-[13px] uppercase tracking-[0.6px] font-semibold">
                Icon
              </span>
              <div className="ml-auto flex items-center gap-[6px] bg-[var(--app-surface)] rounded-[8px] px-[8px] h-[30px]">
                <Search size={13} className="text-[var(--app-text-muted)]" />
                <input
                  value={iconQuery}
                  onChange={e => setIconQuery(e.target.value)}
                  placeholder="Search icons"
                  className="bg-transparent text-[var(--app-text)] text-[14px] w-[130px] focus:outline-none"
                />
              </div>
            </div>
            <div className="grid gap-[6px] max-h-[168px] overflow-auto"
              style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(52px, 1fr))' }}>
              {icons.map(icon => {
                const active = effectiveIcon === icon.id;
                return (
                  <motion.button
                    key={icon.id}
                    whileTap={{ scale: 0.9 }}
                    onClick={() => { setIconId(icon.id); setIconTouched(true); }}
                    title={icon.label}
                    className="flex items-center justify-center rounded-[9px] border"
                    style={{
                      height: 46,
                      background: active ? `${ACCENT}22` : 'var(--app-surface)',
                      borderColor: active ? ACCENT : 'transparent',
                    }}
                  >
                    <StockIcon id={icon.id} size={20} color={active ? ACCENT : 'var(--app-text-secondary)'} />
                  </motion.button>
                );
              })}
            </div>
          </div>

          {embedded && (
            <PrimaryButton onClick={save} disabled={!valid} className="self-end">
              <Check size={16} /> Save changes
            </PrimaryButton>
          )}
        </div>

        {/* Live preview */}
        {!embedded && <div className="w-[236px] shrink-0 flex flex-col gap-[12px]">
          <span className="text-[var(--app-text-muted)] text-[13px] uppercase tracking-[0.6px] font-semibold">
            Preview
          </span>
          <motion.div
            layout
            className="rounded-[14px] border p-[14px] flex flex-col gap-[6px]"
            style={{ background: 'var(--app-bg-darker)', borderColor: 'var(--app-border)' }}
          >
            <span className="flex items-center justify-center rounded-[10px]"
              style={{ width: 34, height: 34, background: 'var(--app-surface)' }}>
              <StockIcon id={effectiveIcon} size={19} color={ACCENT} />
            </span>
            <span className="text-[var(--app-text)] text-[14px] font-semibold truncate">{preview.name}</span>
            <span className="text-[var(--app-text)] text-[19px] font-bold">
              {formatQuantityLabel(preview.quantity, preview.unit)}
            </span>
            {preview.packetSize ? (
              <span className="text-[var(--app-text-muted)] text-[13px]">
                1 {preview.packetLabel || 'packet'} = {formatQuantityLabel(preview.packetSize, preview.unit)}
              </span>
            ) : null}
          </motion.div>

          <p className="text-[var(--app-text-muted)] text-[13px] leading-[15px]">
            Amounts are stored in {preview.unit}. Type kg or L after a number and it converts.
          </p>

          <PrimaryButton onClick={save} disabled={!valid} className="mt-auto">
            <Check size={16} /> {isNew ? 'Create item' : 'Save changes'}
          </PrimaryButton>
        </div>}
      </div>
    </div>
  );
}

const FAMILIES: { family: UnitFamily; label: string }[] = [
  { family: 'mass', label: 'Weight' },
  { family: 'volume', label: 'Volume' },
  { family: 'count', label: 'Count' },
];

/** Two decimals at most, and no trailing noise. */
function trimCost(value: number): string {
  if (!Number.isFinite(value)) return '';
  return String(Math.round(value * 100) / 100);
}

function Field({
  label, hint, children, className = '',
}: { label: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block rounded-[12px] border border-[var(--app-border)] bg-[var(--app-bg-darker)] px-[14px] py-[10px] ${className}`}>
      <span className="block text-[var(--app-text-muted)] text-[10px] uppercase tracking-[0.6px] font-semibold mb-[5px]">
        {label}
      </span>
      {children}
      {hint && <span className="block text-[var(--app-text-muted)] text-[10px] mt-[4px]">{hint}</span>}
    </label>
  );
}
