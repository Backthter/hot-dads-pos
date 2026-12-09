import type { Category, MenuItem } from '../types';
import { resolveDealComponent } from './inventory';

/**
 * The menu's structural rules, in one place.
 *
 * Deals used to be identified by a category *called* "Deals". That made a
 * feature of the program depend on a piece of text anybody could edit: rename
 * the category and the deal editor vanished, delete it and there was no way
 * back to deals at all, because the only thing that offered the editor was a
 * category with that name and creating one was not an obvious thing to try.
 */

export const DEALS_CATEGORY_ID = 'cat-deals';

/**
 * Guarantees exactly one deals category exists, without disturbing anything
 * the user has set up.
 *
 * Run on load. It adopts an existing category rather than adding a second one
 * where possible — first whichever is already flagged, then whichever holds
 * items that are actually deals, then one named after them. Only when none of
 * those exist does it create one, so an established menu is never given a
 * duplicate.
 */
export function ensureSystemCategories(
  categories: Category[],
  menuItems: MenuItem[],
): Category[] {
  if (categories.some(c => c.system === 'deals')) return categories;

  const dealItemCategories = new Set(
    menuItems.filter(m => m.dealItems && m.dealItems.length > 0).map(m => m.category),
  );

  const adopt =
    categories.find(c => dealItemCategories.has(c.name))
    ?? categories.find(c => c.name.trim().toLowerCase().startsWith('deal'));

  if (adopt) {
    return categories.map(c => (c.id === adopt.id ? { ...c, system: 'deals' as const } : c));
  }

  return [
    ...categories,
    {
      id: DEALS_CATEGORY_ID,
      name: 'Deals',
      order: categories.length,
      system: 'deals' as const,
    },
  ];
}

/** The category deals live in. Present after `ensureSystemCategories`. */
export function dealsCategory(categories: Category[]): Category | undefined {
  return categories.find(c => c.system === 'deals');
}

/**
 * Whether this item should be edited as a deal.
 *
 * Being in the deals category is the usual reason, but an item that already has
 * contents counts wherever it sits — otherwise moving a deal to another
 * category would quietly make its contents uneditable while still charging for
 * them.
 */
export function isDealItem(item: MenuItem, categories: Category[]): boolean {
  if (item.dealItems && item.dealItems.length > 0) return true;
  const deals = dealsCategory(categories);
  return Boolean(deals && item.category === deals.name);
}

/** A category the program depends on, which may be renamed but not removed. */
export function isSystemCategory(category: Category): boolean {
  return category.system !== undefined;
}

/**
 * What a deal's contents cost bought one by one, at their own menu prices —
 * *Sold separately: Rs 1,740* beside a Rs 1,200 deal (Phase 4, 4.3).
 *
 * A comparison, shown as text, and never written anywhere. It replaced a
 * *Components total — use it* button that wrote this figure into the deal's
 * price: the sum of the parts is the one number a deal is, by definition, not
 * sold at.
 *
 * Null when the deal has no contents, or when any component no longer
 * resolves to a menu item: a total that silently skipped one would read as the
 * real comparison and be low (invariant 2's rule, for prices).
 */
export function soldSeparately(deal: MenuItem, menuItems: MenuItem[]): number | null {
  if (!deal.dealItems?.length) return null;
  let total = 0;
  for (const line of deal.dealItems) {
    const match = resolveDealComponent(line, menuItems);
    if (!match) return null;
    total += match.price * line.quantity;
  }
  return total;
}

/**
 * A list with the item at `from` moved to `to`, everything else in its order.
 *
 * The category drag (Phase 4, 4.7) reorders a local draft with this on every
 * pointer move and commits the result once, on Done, as one undo step. Before,
 * each pointer move wrote the real order — the till's category tabs shuffled
 * live under a drag, and one drag was a dozen undo steps. Out-of-range indices
 * return the list unchanged rather than inventing a position.
 */
export function reorder<T>(items: readonly T[], from: number, to: number): T[] {
  const out = [...items];
  if (from < 0 || from >= out.length || to < 0 || to >= out.length || from === to) return out;
  const [moved] = out.splice(from, 1);
  out.splice(to, 0, moved);
  return out;
}
