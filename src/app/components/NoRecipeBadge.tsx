import { HINT, Tooltip, WARNING, alpha } from '../ui';

/**
 * The `!` on a menu item with no recipe (Phase 2, D5), in Settings and on the
 * Order Mode tile. Tapping it opens Recipes on that item, through the same
 * `assignTarget` path as the cost read-out in Settings.
 *
 * Before this, an item with nothing assigned sold without taking anything off
 * the shelf and without a cost, and the only sign was cost coverage under
 * 100% somewhere in Analytics — which said that *something* was uncosted and
 * not what. The Recipes grid already badged it; a badge only on the screen you
 * have to think of visiting does not catch anything.
 *
 * Its own button, never nested in the tile's: a tap on the `!` must open
 * Recipes and must not also ring the item up.
 */
export function NoRecipeBadge({
  itemId, itemName, onOpen, className = '',
}: {
  itemId: string;
  itemName: string;
  onOpen: (menuItemId: string) => void;
  className?: string;
}) {
  return (
    <Tooltip label={HINT.noRecipe}>
      <button
        type="button"
        onClick={e => { e.stopPropagation(); onOpen(itemId); }}
        aria-label={`${itemName} has no recipe — set what it uses`}
        data-no-recipe-badge={itemId}
        className={`flex items-center justify-center shrink-0 ${className}`}
        // A 36 px target around a 24 px mark: small enough to sit in a tile's
        // corner, large enough to hit with a thumb.
        style={{ width: 36, height: 36 }}
      >
        <span
          className="flex items-center justify-center rounded-full text-[14px] font-black leading-none"
          style={{
            width: 24, height: 24,
            color: WARNING, background: alpha(WARNING, 0.16), border: `1.5px solid ${WARNING}`,
          }}
        >
          !
        </span>
      </button>
    </Tooltip>
  );
}
