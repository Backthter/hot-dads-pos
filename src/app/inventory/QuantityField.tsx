import { forwardRef } from 'react';
import { baseUnitFor, formatBase, parseQuantity, type Portion } from '../lib/inventory';
import { DANGER } from './InventoryUI';
import { HINT } from '../ui';

/**
 * The one quantity field (Phase 2, D1).
 *
 * Before this, every stock screen had a number box and a row of unit chips
 * beside it — `pcs / g / kg / ml / L`, five things that read as five unrelated
 * units rather than two scales with a shorthand — and each screen laid them out
 * slightly differently. Now the unit is typed: `1.5kg`, `250 ml`, `2 L`, or a
 * bare number in the item's own unit. A line under the field says what will be
 * stored (*= 1,500 g*), so a kilo typed as a gram is caught before it is
 * saved, not on the next stock take.
 *
 * It holds text, not a number, and the caller reads it with `quantityFrom`:
 * the text is what the person typed, and turning it into a number on every
 * keystroke would eat the `k` of `1.5kg` before the `g` arrived.
 */
export interface QuantityFieldProps {
  value: string;
  onChange: (text: string) => void;
  /** The stock item's unit; its base unit is what a bare number means. */
  unit: string;
  /** With a portion, its label is a unit too (`2 patties`). */
  portion?: Portion;
  onEnter?: () => void;
  autoFocus?: boolean;
  placeholder?: string;
  /**
   * `large` for the item sheet's one big number; `compact` for rows;
   * `inline` for a field inside a labelled form box (the stock editor).
   */
  size?: 'large' | 'compact' | 'inline';
  /** Hide the *= 1,500 g* line when the caller shows the consequence itself. */
  hideConfirm?: boolean;
  className?: string;
  /** Extra attributes for tests and the smoke check, e.g. `{ 'data-count-input': true }`. */
  dataAttrs?: Record<string, string | boolean>;
  onFocus?: React.FocusEventHandler<HTMLInputElement>;
  ariaLabel?: string;
}

/** The base amount a field's text means, or null while it means nothing. */
export function quantityFrom(text: string, unit: string, portion?: Portion): number | null {
  const parsed = parseQuantity(text, unit, portion);
  return 'base' in parsed ? parsed.base : null;
}

export const QuantityField = forwardRef<HTMLInputElement, QuantityFieldProps>(function QuantityField({
  value, onChange, unit, portion, onEnter, autoFocus, placeholder = '0', size = 'large',
  hideConfirm = false, className = '', dataAttrs, onFocus, ariaLabel,
}, ref) {
  const parsed = value.trim() === '' ? null : parseQuantity(value, unit, portion);
  const error = parsed && 'error' in parsed ? parsed.error : null;
  // Only worth saying when the typed text is not already the stored amount:
  // "500" on a gram item needs no "= 500 g" under it.
  const typedUnit = parsed && 'base' in parsed ? parsed.unit : null;
  const confirm = parsed && 'base' in parsed && !hideConfirm
    && (typedUnit !== baseUnitFor(unit) || /,/.test(value))
    ? `= ${formatBase(parsed.base, unit)}`
    : null;

  const large = size === 'large';
  return (
    <div className={`flex flex-col min-w-0 ${large ? 'flex-1' : ''} ${className}`}>
      <div className="flex items-baseline gap-[8px] min-w-0">
        <input
          ref={ref}
          autoFocus={autoFocus}
          type="text"
          inputMode="decimal"
          value={value}
          aria-label={ariaLabel}
          title={HINT.quantityField}
          aria-invalid={Boolean(error)}
          onFocus={onFocus}
          // Digits, a point, a comma, spaces and letters: enough for "1.5 kg"
          // and "2 patties", and nothing a quantity could not contain.
          onChange={e => onChange(e.target.value.replace(/[^\d.,a-zA-Z\s]/g, ''))}
          onKeyDown={e => { if (e.key === 'Enter') onEnter?.(); }}
          placeholder={placeholder}
          {...dataAttrs}
          className={large
            ? 'flex-1 min-w-0 bg-transparent text-[var(--app-text)] text-[40px] font-bold tabular-nums focus:outline-none placeholder:text-[var(--app-text-muted)]'
            : size === 'inline'
            ? 'w-full min-w-0 bg-transparent text-[var(--app-text)] text-[17px] font-semibold tabular-nums focus:outline-none placeholder:text-[var(--app-text-muted)]'
            : 'w-full min-w-0 bg-[var(--app-surface)] border border-[var(--app-border)] rounded-[10px] px-[12px] h-[42px] text-[var(--app-text)] text-[16px] font-semibold tabular-nums text-right focus:outline-none focus:border-[var(--app-text-muted)]'}
          style={error ? { borderColor: DANGER } : undefined}
        />
        {size !== 'compact' && (
          <span className={`text-[var(--app-text-muted)] ${large ? 'text-[18px]' : 'text-[15px]'} shrink-0`}>
            {baseUnitFor(unit)}
          </span>
        )}
      </div>
      <span
        className={`${large ? 'text-[13px]' : size === 'inline' ? 'text-[11px]' : 'text-[11px] text-right'} min-h-[16px] truncate`}
        style={{ color: error ? DANGER : 'var(--app-text-secondary)' }}
        data-quantity-confirm
      >
        {error ?? confirm ?? ''}
      </span>
    </div>
  );
});
