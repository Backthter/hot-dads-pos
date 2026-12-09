import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { Dialog, viewport } from '../ui';
import { useBackHandler } from '../lib/navigation';
import { formatQuantityLabel, isLowStock } from '../lib/inventory';
import { StockIcon } from './icons';
import { DANGER } from './InventoryUI';
import type { StockItem } from '../types';

/**
 * Choosing an ingredient, as a pop-up grid of the shelf.
 *
 * It was the shared `Select`, a dropdown — which closed itself whenever its
 * list scrolled (fixed in the primitive, 1G Task 1), and which even working is
 * the wrong shape for this: a recipe is built by looking at the shelf, and a
 * dropdown of names hides the one thing that helps, which is seeing it. A
 * `Dialog`, not a `Popover`, so no close-on-scroll rule applies at all (D6).
 *
 * It only chooses. With no match it says so and points at the Shelf rather
 * than offering to create the item — one screen doing two jobs is how the old
 * inventory ended up with an item edited in three places.
 */

/**
 * The shelf as the picker shows it: filtered by name, alphabetical, and what
 * is already in the recipe last. Pure, so the order can be checked.
 */
export function pickerOrder(items: StockItem[], taken: Set<string>, query: string): StockItem[] {
  const q = query.trim().toLowerCase();
  return items
    .filter(item => q === '' || item.name.toLowerCase().includes(q))
    .sort((a, b) => {
      const ta = taken.has(a.id) ? 1 : 0;
      const tb = taken.has(b.id) ? 1 : 0;
      return ta - tb || a.name.localeCompare(b.name);
    });
}

export function StockPicker({
  open, stockItems, taken, current, onPick, onClose,
}: {
  open: boolean;
  stockItems: StockItem[];
  /** Already in this recipe: shown, ticked, not pickable. */
  taken: Set<string>;
  /** For a swap, the item being replaced, which is pickable and shown as current. */
  current?: string;
  onPick: (stockItemId: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  useBackHandler(open, 'Close the ingredient picker', onClose);

  // The current item is in the recipe, but it is the one being swapped — so it
  // has to stay pickable, or picking it back would be impossible.
  const blocked = useMemo(() => {
    const set = new Set(taken);
    if (current) set.delete(current);
    return set;
  }, [taken, current]);
  const shown = useMemo(() => pickerOrder(stockItems, blocked, query), [stockItems, blocked, query]);

  const close = () => { setQuery(''); onClose(); };
  const width = Math.round(viewport().width * 0.8);

  return (
    <Dialog open={open} onClose={close} title="Choose an ingredient" width={width}>
      <div className="flex flex-col gap-[12px]" data-stock-picker>
        <div className="relative">
          <Search
            size={16}
            className="absolute left-[12px] top-1/2 -translate-y-1/2 text-[var(--app-text-muted)]"
          />
          <input
            autoFocus
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search the shelf"
            className="w-full h-[44px] pl-[36px] pr-[12px] rounded-[11px] bg-[var(--app-surface)] border border-[var(--app-border)] text-[var(--app-text)] text-[15px] focus:outline-none"
          />
        </div>

        {shown.length === 0 ? (
          <p className="text-[var(--app-text-secondary)] text-[14px] py-[18px] text-center">
            Nothing called &ldquo;{query.trim()}&rdquo; on the shelf. Add it on the Shelf tab first.
          </p>
        ) : (
          <div
            className="grid gap-[10px] overflow-y-auto pr-[2px]"
            style={{
              gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
              maxHeight: '58vh',
              overscrollBehavior: 'contain',
            }}
          >
            {shown.map(item => {
              const inRecipe = blocked.has(item.id);
              const isCurrent = item.id === current;
              const low = isLowStock(item);
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={inRecipe}
                  onClick={() => { onPick(item.id); close(); }}
                  data-picker-tile={item.id}
                  className="flex items-center gap-[10px] rounded-[12px] border px-[12px] py-[10px] text-left min-h-[56px]"
                  style={{
                    background: 'var(--app-surface)',
                    borderColor: isCurrent ? 'var(--sec)' : low ? DANGER : 'var(--app-border)',
                    opacity: inRecipe ? 0.45 : 1,
                    cursor: inRecipe ? 'default' : 'pointer',
                  }}
                >
                  <span className="shrink-0 text-[var(--app-text-secondary)]">
                    <StockIcon id={item.iconId} size={22} />
                  </span>
                  <span className="flex flex-col min-w-0">
                    <span className="text-[var(--app-text)] text-[14px] font-semibold truncate">{item.name}</span>
                    <span className="text-[12px]" style={{ color: low ? DANGER : 'var(--app-text-muted)' }}>
                      {inRecipe ? 'In recipe' : isCurrent ? 'Current' : formatQuantityLabel(item.quantity, item.unit)}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </Dialog>
  );
}
