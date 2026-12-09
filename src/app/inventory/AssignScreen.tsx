import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronRight, Minus, Plus, Search, Settings2, X } from 'lucide-react';
import { StockIcon } from './icons';
import { ACCENT, DANGER, GhostButton, PrimaryButton, ScreenHeader } from './InventoryUI';
import { StockPicker } from './StockPicker';
import { WARNING, alpha, useSection } from '../ui';
import {
  baseUnitFor, estimateProduct, familyOf, formatQuantityLabel, itemsWithoutRecipe, pluralLabel,
} from '../lib/inventory';
import { QuantityField, quantityFrom } from './QuantityField';
import type { MenuItem, MenuItemStockAssignment, StockItem } from '../types';

/**
 * The Recipes grid's order: items with no recipe first, then alphabetical.
 *
 * An item with no recipe is never blocked by stock and costs nothing it can
 * name, so it is the one that needs attention — at the top, with a badge, not
 * somewhere in the middle of an alphabet (D7). Deals are absent: their
 * requirements come from what they contain. Pure, so the order can be checked.
 */
export function recipeOrder(
  menuItems: MenuItem[],
  assignments: MenuItemStockAssignment[],
): MenuItem[] {
  // The same list the `!` badges and the home tile count (Phase 2, D5).
  const none = new Set(itemsWithoutRecipe(menuItems, assignments).map(m => m.id));
  return menuItems
    .filter(mi => !(mi.dealItems && mi.dealItems.length > 0))
    .sort((a, b) => {
      const ra = none.has(a.id) ? 0 : 1;
      const rb = none.has(b.id) ? 0 : 1;
      return ra - rb || a.name.localeCompare(b.name);
    });
}

/** Grids longer than this get a search field. */
const SEARCH_AFTER = 12;

interface AssignScreenProps {
  menuItems: MenuItem[];
  stockItems: StockItem[];
  assignments: MenuItemStockAssignment[];
  onSave: (menuItemId: string, rows: { stockItemId: string; quantityPerItem: number }[]) => void;
  /** Told to the section so the shelf sidebar can stand down while editing. */
  onDetailChange?: (open: boolean) => void;
  /**
   * A menu item to open the editor on straight away, for arrivals from another
   * screen — the cost read-out on the Settings menu row is the one caller.
   */
  openOn?: string | null;
  /** Called once `openOn` has been acted on, so it is not acted on twice. */
  onOpened?: () => void;
}

/**
 * Deals are deliberately absent: their requirements come from the items they
 * contain, so assigning stock to them directly would double-count.
 */
export function AssignScreen({
  menuItems, stockItems, assignments, onSave, onDetailChange, openOn, onOpened,
}: AssignScreenProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const theme = useSection();

  const assignable = useMemo(
    () => recipeOrder(menuItems, assignments),
    [menuItems, assignments],
  );
  const shown = query.trim() === ''
    ? assignable
    : assignable.filter(mi => mi.name.toLowerCase().includes(query.trim().toLowerCase()));

  const item = assignable.find(mi => mi.id === selected) ?? null;

  /**
   * Opening straight onto one item, because somebody arrived here asking about
   * that item and not about the grid.
   *
   * A deal is deliberately not assignable — its requirements come from what it
   * contains — so a request for one is dropped rather than opening an editor
   * that would double-count. The request is cleared either way: it has been
   * dealt with, and leaving it set would re-open the editor on the next render.
   */
  useEffect(() => {
    if (!openOn) return;
    if (assignable.some(mi => mi.id === openOn)) setSelected(openOn);
    onOpened?.();
  }, [openOn, assignable, onOpened]);

  useEffect(() => { onDetailChange?.(Boolean(item)); }, [item, onDetailChange]);
  useEffect(() => () => onDetailChange?.(false), [onDetailChange]);

  if (item) {
    return (
      <AssignDetail
        key={item.id}
        menuItem={item}
        menuItems={menuItems}
        stockItems={stockItems}
        assignments={assignments}
        onBack={() => setSelected(null)}
        onSave={rows => { onSave(item.id, rows); setSelected(null); }}
      />
    );
  }

  return (
    <div className="flex flex-col h-full">
      <ScreenHeader
        title="Recipes"
        subtitle="What one of each menu item uses from the shelf."
        icon={<Settings2 size={22} />}
      />
      {assignable.length > SEARCH_AFTER && (
        <div className="relative mb-[12px] max-w-[420px]">
          <Search size={16} className="absolute left-[12px] top-1/2 -translate-y-1/2 text-[var(--app-text-muted)]" />
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Find a menu item"
            className="w-full h-[42px] pl-[36px] pr-[12px] rounded-[11px] bg-[var(--app-surface)] border border-[var(--app-border)] text-[var(--app-text)] text-[15px] focus:outline-none"
          />
        </div>
      )}
      {/*
        Same column width, same tile height and the same hover as the shelf
        grid one tab across. These were narrower and shorter and lit amber on
        hover — a hard-coded colour that belonged to no section — so the two
        grids read as two different screens built by two different people.
      */}
      <div
        className="grid gap-[10px] overflow-auto flex-1 content-start"
        style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(196px, 1fr))' }}
      >
        {shown.map(mi => {
          const rows = assignments.filter(a => a.menuItemId === mi.id);
          const est = estimateProduct(mi, menuItems, assignments, stockItems);
          return (
            <AssignTile
              key={mi.id}
              name={mi.name}
              rowCount={rows.length}
              makes={est.count}
              accent={theme.color}
              onPress={() => setSelected(mi.id)}
              id={mi.id}
            />
          );
        })}
        {assignable.length === 0 && (
          <p className="text-[var(--app-text-muted)] text-[13px] col-span-full">
            Nothing on the menu needs a recipe yet.
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * One menu item on the assign grid.
 *
 * Lit rather than lifted, for the same reason the stock tiles are: the grid
 * scrolls inside a clipped box, and anything that rises leaves part of itself
 * on the other side of the edge.
 */
function AssignTile({
  name, rowCount, makes, accent, onPress, id,
}: {
  name: string;
  rowCount: number;
  makes: number;
  accent: string;
  onPress: () => void;
  id: string;
}) {
  const [hover, setHover] = useState(false);
  return (
    <motion.button
      layout
      whileTap={{ scale: 0.97 }}
      onHoverStart={() => setHover(true)}
      onHoverEnd={() => setHover(false)}
      onClick={onPress}
      data-assign-tile={id}
      className="rounded-[16px] border p-[16px] text-left flex flex-col gap-[7px] overflow-hidden"
      style={{
        minHeight: 146,
        background: hover
          ? `linear-gradient(135deg, ${alpha(accent, 0.14)} 0%, ${alpha(accent, 0.03)} 100%), var(--app-bg-darker)`
          : 'var(--app-bg-darker)',
        borderColor: hover ? accent : 'var(--app-border)',
        boxShadow: hover ? `inset 0 0 0 1px ${alpha(accent, 0.45)}` : 'none',
        transitionProperty: 'background-image, border-color, box-shadow',
        transitionDuration: '150ms',
      }}
    >
      <span className="text-[var(--app-text)] text-[17px] font-semibold truncate w-full">{name}</span>
      {rowCount === 0 ? (
        <span
          className="self-start px-[8px] py-[2px] rounded-full text-[12px] font-bold"
          style={{ color: WARNING, background: alpha(WARNING, 0.14), border: `1px solid ${alpha(WARNING, 0.5)}` }}
          data-no-recipe={id}
        >
          No recipe
        </span>
      ) : (
        <>
          <span className="text-[var(--app-text-secondary)] text-[14px]">
            {rowCount} ingredient{rowCount === 1 ? '' : 's'}
          </span>
          <span className="text-[15px] font-semibold mt-auto" style={{ color: accent }}>
            makes {makes}
          </span>
        </>
      )}
    </motion.button>
  );
}

/**
 * One ingredient being edited. `quantity` is the text in its field — `130`,
 * `0.13kg` — read against the stock item's unit when it is saved; a recipe
 * row is always stored in base units (Phase 2, D1).
 */
interface Row { stockItemId: string; quantity: string }

function AssignDetail({
  menuItem, menuItems, stockItems, assignments, onBack, onSave,
}: {
  menuItem: MenuItem;
  menuItems: MenuItem[];
  stockItems: StockItem[];
  assignments: MenuItemStockAssignment[];
  onBack: () => void;
  onSave: (rows: { stockItemId: string; quantityPerItem: number }[]) => void;
}) {
  const [rows, setRows] = useState<Row[]>(() =>
    assignments
      .filter(a => a.menuItemId === menuItem.id)
      .map(a => {
        return { stockItemId: a.stockItemId, quantity: String(a.quantityPerItem) };
      }),
  );

  const unitOf = (stockItemId: string) => stockItems.find(s => s.id === stockItemId)?.unit ?? 'pcs';
  const portionOf = (stockItemId: string) => stockItems.find(s => s.id === stockItemId)?.portion;
  /**
   * Each row in base units, as it is stored. A row typed as "1 patty" is saved
   * as 130 g, not as one patty (Phase 2, D4): change the patty to 145 g later
   * and this recipe still uses 130 g, which is what was decided when it was
   * written. The portion is how it was typed, not what it is.
   */
  const resolved = rows
    .map(r => ({
      stockItemId: r.stockItemId,
      quantityPerItem: quantityFrom(r.quantity, unitOf(r.stockItemId), portionOf(r.stockItemId)) ?? 0,
    }))
    .filter(r => r.stockItemId && r.quantityPerItem > 0);

  // Live estimate from the rows being edited, not from what is saved.
  const previewAssignments = [
    ...assignments.filter(a => a.menuItemId !== menuItem.id),
    ...resolved.map(r => ({ menuItemId: menuItem.id, ...r })),
  ];
  const estimate = estimateProduct(menuItem, menuItems, previewAssignments, stockItems);

  const [saved, setSaved] = useState(false);
  useEffect(() => { setSaved(false); }, [rows]);

  /**
   * The picker, open for a new row (`index: null`) or to swap one.
   *
   * A row is only ever made by choosing its ingredient. The old *Assign new
   * stock item* pre-picked the first unused item, so a row could appear holding
   * something nobody chose — and saved with a quantity, it went into the recipe.
   */
  const [picking, setPicking] = useState<{ index: number | null } | null>(null);
  const taken = useMemo(() => new Set(rows.map(r => r.stockItemId)), [rows]);
  const focusRow = useRef<number | null>(null);

  const pick = (stockItemId: string) => {
    const unit = unitOf(stockItemId);
    if (picking?.index !== null && picking?.index !== undefined) {
      const at = picking.index;
      setRows(rs => rs.map((r, i) => (i === at ? { ...r, stockItemId } : r)));
      return;
    }
    // A count starts at one; a weight has no sensible default, so it starts
    // empty with the field focused.
    const counted = familyOf(unit) === 'count';
    focusRow.current = counted ? null : rows.length;
    setRows(rs => [...rs, { stockItemId, quantity: counted ? '1' : '' }]);
  };

  /**
   * − and + move by one piece, or by 10 g / 10 ml. They step the amount the
   * field means, not its text, so `0.13kg` steps to 140 and is written back in
   * grams: one field, one scale.
   */
  const step = (index: number, direction: 1 | -1) => setRows(rs => rs.map((r, i) => {
    if (i !== index) return r;
    const unit = unitOf(r.stockItemId);
    const by = familyOf(unit) === 'count' ? 1 : 10;
    const next = Math.max(0, (quantityFrom(r.quantity, unit, portionOf(r.stockItemId)) ?? 0) + direction * by);
    return { ...r, quantity: String(Math.round(next * 1000) / 1000) };
  }));

  return (
    <div className="flex flex-col h-full">
      <ScreenHeader
        title={menuItem.name}
        subtitle="What one of these uses up"
        icon={<Settings2 size={22} />}
        onBack={onBack}
      />

      <div className="flex gap-[16px] flex-1 min-h-0">
        {/*
          The rows are capped, not the column. With the shelf sidebar out of
          the way a row had the whole window to spread across and the delete
          button ended up a hand's width from the field it deletes — but
          narrowing the column would have pulled the consequence panel in off
          the right edge, where every other screen in the section keeps it.
        */}
        <div className="flex-1 min-w-0 flex flex-col gap-[8px] overflow-auto">
          <AnimatePresence initial={false}>
            {rows.map((row, index) => {
              const stock = stockItems.find(s => s.id === row.stockItemId);
              return (
                <motion.div
                  key={`${row.stockItemId}-${index}`}
                  layout
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, height: 0 }}
                  className="flex items-center gap-[12px] rounded-[14px] border border-[var(--app-border)] bg-[var(--app-bg-darker)] px-[15px] py-[11px] w-full max-w-[680px]"
                  data-assign-row={index}
                >
                  {/* The ingredient is a button: tapping it opens the shelf grid
                      to swap it. A dropdown here closed when its list scrolled,
                      and could not show the shelf the way the shelf looks. */}
                  <button
                    type="button"
                    onClick={() => setPicking({ index })}
                    className="flex items-center gap-[9px] min-w-[196px] min-h-[44px] rounded-[10px] px-[8px] text-left hover:bg-[var(--app-surface)]"
                    data-assign-ingredient={row.stockItemId}
                  >
                    {stock && <StockIcon id={stock.iconId} size={23} color={ACCENT} />}
                    <span className="text-[var(--app-text)] text-[16px] font-semibold truncate">
                      {stock?.name ?? 'Removed item'}
                    </span>
                    <ChevronRight size={16} className="text-[var(--app-text-muted)] shrink-0 ml-auto" />
                  </button>

                  <span className="text-[var(--app-text-muted)] text-[14px]">per item</span>

                  <span className="flex items-center gap-[6px]">
                    <StepperButton label="Less" onPress={() => step(index, -1)} icon={<Minus size={17} />} />
                    <QuantityField
                      size="compact"
                      value={row.quantity}
                      autoFocus={focusRow.current === index}
                      onChange={text => setRows(rs => rs.map((r, i) =>
                        i === index ? { ...r, quantity: text } : r))}
                      unit={stock?.unit ?? 'pcs'}
                      portion={stock?.portion}
                      className="w-[120px] pt-[16px]"
                      ariaLabel={`How much ${stock?.name ?? 'of this'} one uses`}
                    />
                    <StepperButton label="More" onPress={() => step(index, 1)} icon={<Plus size={17} />} />
                  </span>

                  {/* The unit is the item's own; kg or L is a way of typing
                      it ("0.13kg"), not a separate choice (Phase 2, D2). */}
                  <span className="w-[72px] text-[var(--app-text-secondary)] text-[15px] font-semibold leading-[17px]">
                    {baseUnitFor(stock?.unit ?? 'pcs')}
                    {stock?.portion && (
                      <span className="block text-[11px] font-normal text-[var(--app-text-muted)]" data-assign-portion>
                        or {pluralLabel(stock.portion.label)}
                      </span>
                    )}
                  </span>

                  <motion.button
                    whileTap={{ scale: 0.9 }}
                    onClick={() => setRows(rs => rs.filter((_, i) => i !== index))}
                    title="Remove"
                    className="flex items-center justify-center rounded-[8px] shrink-0"
                    style={{ width: 40, height: 40, background: `${DANGER}1a`, color: DANGER }}
                  >
                    <X size={19} />
                  </motion.button>
                </motion.div>
              );
            })}
          </AnimatePresence>

          <div className="flex items-center gap-[12px] pt-[4px] w-full max-w-[680px]">
            <GhostButton onClick={() => setPicking({ index: null })}>
              <Plus size={19} /> Add ingredient
            </GhostButton>

            {/* Save sits with the rows it saves. In the header's far-right
                corner it read as part of the title bar — a different section
                the eye had already skipped past. */}
            <PrimaryButton onClick={() => { onSave(resolved); setSaved(true); }} className="ml-auto">
              <AnimatePresence mode="wait" initial={false}>
                {saved ? (
                  <motion.span key="ok" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                    exit={{ opacity: 0 }} className="flex items-center gap-[9px]">
                    <Check size={19} /> Saved
                  </motion.span>
                ) : (
                  <motion.span key="idle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                    className="flex items-center gap-[9px]">
                    <Check size={19} /> Save recipe
                  </motion.span>
                )}
              </AnimatePresence>
            </PrimaryButton>
          </div>
        </div>

        <StockPicker
          open={picking !== null}
          stockItems={stockItems}
          taken={taken}
          current={picking?.index !== null && picking?.index !== undefined
            ? rows[picking.index]?.stockItemId
            : undefined}
          onPick={pick}
          onClose={() => setPicking(null)}
        />

        {/* Consequence of what is being edited, right beside it */}
        <div className="w-[300px] shrink-0 flex flex-col gap-[11px]">
          <span className="text-[var(--app-text-muted)] text-[12px] uppercase tracking-[0.6px] font-semibold">
            With current stock
          </span>
          <div className="rounded-[14px] border border-[var(--app-border)] bg-[var(--app-bg-darker)] p-[16px] text-center">
            <motion.p
              key={estimate.count}
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 480, damping: 26 }}
              className="text-[var(--app-text)] text-[42px] font-bold leading-[46px] tabular-nums"
            >
              {estimate.count}
            </motion.p>
            <p className="text-[var(--app-text-muted)] text-[14px]">
              {menuItem.name}{estimate.count === 1 ? '' : 's'} can be made
            </p>
          </div>

          {estimate.bottleneck && (
            <div className="rounded-[12px] border p-[12px]" style={{ borderColor: `${DANGER}44`, background: `${DANGER}0d` }}>
              <p className="text-[11px] uppercase tracking-[0.5px] font-semibold mb-[3px]" style={{ color: DANGER }}>
                Limited by
              </p>
              <p className="text-[var(--app-text)] text-[15px] font-semibold">
                {estimate.bottleneck.stockItem.name}
              </p>
              <p className="text-[var(--app-text-muted)] text-[13px]">
                {formatQuantityLabel(estimate.bottleneck.available, estimate.bottleneck.stockItem.unit)} left
              </p>
            </div>
          )}

          {resolved.length === 0 && (
            <p className="text-[var(--app-text-muted)] text-[13px] leading-[17px]">
              With nothing assigned, this item is never blocked by stock and does not appear in the
              product estimate.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/** A − or + beside a quantity. 44 px: the stockroom is worked by finger too. */
function StepperButton({ label, icon, onPress }: { label: string; icon: React.ReactNode; onPress: () => void }) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.9 }}
      aria-label={label}
      onClick={onPress}
      className="flex items-center justify-center rounded-[10px] border border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-text-secondary)] shrink-0"
      style={{ width: 44, height: 44 }}
    >
      {icon}
    </motion.button>
  );
}
