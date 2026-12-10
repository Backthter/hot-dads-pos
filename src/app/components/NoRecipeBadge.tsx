import type { MouseEvent } from 'react';
import { AlertTriangle } from 'lucide-react';
import { HINT, Tooltip, WARNING, alpha } from '../ui';

/** Dark ink on the solid amber of the corner tab — 7.8:1 against it. */
const ON_WARNING = '#2B1400';

/**
 * The warning on a menu item with no recipe (Phase 2, D5), in Settings and on
 * the Take order tile. Tapping it opens Recipes on that item, through the same
 * `assignTarget` path as the cost read-out in Settings.
 *
 * Before this, an item with nothing assigned sold without taking anything off
 * the shelf and without a cost, and the only sign was cost coverage under
 * 100% somewhere in Analytics — which said that *something* was uncosted and
 * not what. The Recipes grid already badged it; a badge only on the screen you
 * have to think of visiting does not catch anything.
 *
 * Its own button, never nested in the tile's: a tap on it must open Recipes
 * and must not also ring the item up.
 *
 * Two shapes, both saying *No recipe* in words rather than a bare `!`:
 *  - `inline` — a chip in Settings' item row, in the app's chip style.
 *  - `corner` — a tab that *is* the tile's top-right corner: flush with its
 *    edges, the tile's own radius on the outside, solid amber so it reads on
 *    the white tile and the dark one alike. It replaced a 24 px circle parked
 *    over the corner, which read as something dropped on the tile rather than
 *    part of it — and, once tiles lifted on hover (Phase 7), visibly came
 *    apart from the tile it belonged to. `MenuTile` now moves the two as one.
 */
export function NoRecipeBadge({
  itemId, itemName, onOpen, variant = 'inline', className = '',
}: {
  itemId: string;
  itemName: string;
  onOpen: (menuItemId: string) => void;
  variant?: 'inline' | 'corner';
  className?: string;
}) {
  const open = (e: MouseEvent) => { e.stopPropagation(); onOpen(itemId); };
  const label = `${itemName} has no recipe — set what it uses`;

  if (variant === 'corner') {
    return (
      <Tooltip label={HINT.noRecipe}>
        <button
          type="button"
          onClick={open}
          aria-label={label}
          data-no-recipe-badge={itemId}
          // The button is a 36 px target; the tab drawn in its top-right
          // corner is smaller, so the hit area is generous without the mark
          // being large.
          className={`flex items-start justify-end h-[36px] pl-[10px] ${className}`}
        >
          <span
            className="flex items-center gap-[4px] h-[22px] pl-[7px] pr-[8px] text-[10px] font-bold uppercase tracking-[0.4px] leading-none whitespace-nowrap"
            style={{
              background: WARNING,
              color: ON_WARNING,
              // The tile's own corner on the outside (12 px), a softer one
              // where the tab meets the tile's face.
              borderRadius: '0 12px 0 9px',
            }}
          >
            <AlertTriangle size={11} strokeWidth={2.6} aria-hidden />
            No recipe
          </span>
        </button>
      </Tooltip>
    );
  }

  return (
    <Tooltip label={HINT.noRecipe}>
      <button
        type="button"
        onClick={open}
        aria-label={label}
        data-no-recipe-badge={itemId}
        className={`flex items-center gap-[6px] h-[36px] px-[11px] rounded-[9px] shrink-0 text-[12px] font-bold whitespace-nowrap ${className}`}
        style={{
          color: WARNING,
          background: alpha(WARNING, 0.12),
          border: `1px solid ${alpha(WARNING, 0.45)}`,
        }}
      >
        <AlertTriangle size={14} strokeWidth={2.4} aria-hidden />
        No recipe
      </button>
    </Tooltip>
  );
}
