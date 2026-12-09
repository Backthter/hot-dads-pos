import React, { useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { BellRing, CheckCircle2, Flame, Inbox } from 'lucide-react';
import { Ticket } from './Ticket';
import { type TicketAction } from './TicketActionMenu';
import { DANGER, HINT, Tooltip, alpha } from '../ui';
import {
  cachedTicketTally, describeGrillOffer, describeTally, grillLoad, grillOffer, loadedOnGrill, sumTallies,
} from '../lib/orders';
import type { MenuItem, Order, OrderStatus } from '../types';

/**
 * One band of the kitchen board: a heading, a count, and the tickets in it.
 *
 * The grill band can be pinned and collapsed while the board is scrolled, which
 * is why it alone takes `sticky`, `minimized` and a ref — the collapse is driven
 * from the scroll handler that owns the scrolling element.
 */
const SECTION_CONFIG: Record<string, {
  bg: string;
  border: string;
  accent: string;
  icon: React.ReactNode;
  empty: string;
}> = {
  preparing: {
    bg: 'var(--dropzone-preparing-bg)',
    border: 'var(--dropzone-preparing-border)',
    accent: 'var(--dropzone-preparing-icon)',
    icon: <Inbox size={22} style={{ color: 'var(--dropzone-preparing-icon)' }} />,
    empty: 'No tickets preparing',
  },
  grill: {
    bg: 'var(--dropzone-grill-bg)',
    border: 'var(--dropzone-grill-border)',
    accent: 'var(--dropzone-grill-icon)',
    icon: <Flame size={22} style={{ color: 'var(--dropzone-grill-icon)' }} />,
    empty: 'Nothing on the grill',
  },
  ready: {
    bg: 'var(--dropzone-ready-bg)',
    border: 'var(--dropzone-ready-border)',
    accent: 'var(--dropzone-ready-icon)',
    icon: <BellRing size={22} style={{ color: 'var(--dropzone-ready-icon)' }} />,
    empty: 'Nothing ready yet',
  },
  completed: {
    bg: 'var(--dropzone-completed-bg)',
    border: 'var(--dropzone-completed-border)',
    accent: 'var(--dropzone-completed-icon)',
    icon: <CheckCircle2 size={22} style={{ color: 'var(--dropzone-completed-icon)' }} />,
    empty: 'No completed orders',
  },
};

export function Section({
  title, status, orders, editingOrderIds, grillRoom, onLoadMore, onEditOrder,
  showDelete = true, pendingDeleteId, onDelete, showTimestamp = false,
  sticky = false, minimized = false, onExpand, sectionRef, note, menuItems,
}: {
  /**
   * The current menu, for the burger tally under each ticket and in the
   * header (ADR-032). Absent, no tally is drawn.
   */
  menuItems?: MenuItem[];
  title: string;
  /** A short aside beside the count — what is being filtered, for instance. */
  note?: string;
  status: OrderStatus;
  orders: Order[];
  editingOrderIds?: Set<string>;
  /**
   * Patties on the grill and patties that fit (Phase 3). Every section takes
   * it, because every ticket's menu has a Grill target that has to say whether
   * the ticket fits; the grill section also shows it in its header.
   */
  grillRoom?: { used: number; capacity: number };
  /** Puts more of a part-loaded grill ticket on — its *2/3 on* badge (D5). */
  onLoadMore?: (orderId: string) => void;
  onEditOrder?: (orderId: string) => void;
  showDelete?: boolean;
  pendingDeleteId?: string | null;
  onDelete?: (id: string) => void;
  showTimestamp?: boolean;
  /** Pins the section to the top of the board while it is scrolled. */
  sticky?: boolean;
  /** Collapses to a single strip of order numbers. */
  minimized?: boolean;
  onExpand?: () => void;
  sectionRef?: React.MutableRefObject<HTMLDivElement | null>;
}) {
  const cfg = SECTION_CONFIG[status] ?? SECTION_CONFIG.preparing;
  const collapsed = sticky && minimized;
  const isGrill = status === 'grill';
  const atCapacity = isGrill && grillRoom !== undefined && grillRoom.used >= grillRoom.capacity;

  /**
   * What each ticket's Grill target can do, in patties (Phase 3, D4). The
   * grill section's own tickets have no Grill target — that slot offers
   * Preparing — so they are skipped. Without a menu there is no load to
   * measure, and nothing is blocked: a ticket of unknowns is not refused.
   */
  const grillOffers = useMemo(() => {
    const out = new Map<string, { disabled?: TicketAction[]; labels?: Partial<Record<TicketAction, string>> }>();
    if (isGrill || !grillRoom || !menuItems) return out;
    for (const order of orders) {
      const offer = grillOffer({ load: grillLoad(order, menuItems), loaded: 0, ...grillRoom });
      const caption = describeGrillOffer(offer);
      // Part-fits are offered — releasing puts on what fits (D4); only a grill
      // with no room disables the target, and then it says so rather than
      // just greying out.
      out.set(order.id, {
        disabled: offer.kind === 'full' ? ['grill'] : undefined,
        labels: caption ? { grill: caption } : undefined,
      });
    }
    return out;
  }, [orders, menuItems, grillRoom, isGrill]);

  // Per ticket through the cache, so the clock tick that re-renders the board
  // does not re-walk every recipe; the header is the sum of those.
  const sectionTally = useMemo(() => {
    if (!menuItems) return null;
    const total = sumTallies(orders.map(o => cachedTicketTally(o.items, menuItems)));
    // Only burgers in the header — "11 burgers — 7 single, 4 double". Items
    // are what the tickets say; the header is the grill's running order.
    return total.burgers > 0 ? describeTally({ ...total, items: total.burgers }) : null;
  }, [orders, menuItems]);

  return (
    <div
      ref={sectionRef}
      className="flex flex-col gap-[5px]"
      data-section={status}
      data-collapsed={collapsed ? 'true' : 'false'}
      style={sticky ? {
        position: 'sticky',
        top: 0,
        zIndex: 20,
        background: 'var(--app-bg)',
        paddingTop: collapsed ? 8 : 0,
        paddingBottom: collapsed ? 8 : 0,
        marginTop: collapsed ? -8 : 0,
        boxShadow: collapsed ? '0 8px 16px -8px rgba(0,0,0,0.7)' : 'none',
      } : undefined}>
      <div className="flex items-center gap-[7px] font-['Segoe_UI',sans-serif] text-[var(--app-text-muted)] text-[14px] leading-[20px] not-italic">
        <span style={{ color: cfg.accent, display: 'flex' }}>
          {React.isValidElement(cfg.icon)
            ? React.cloneElement(cfg.icon as React.ReactElement<{ size?: number }>, { size: 14 })
            : cfg.icon}
        </span>
        <span className="font-bold tracking-[0.6px]">
          {title} {String(orders.length).padStart(2, '0')}
          {atCapacity && (
            <span className="ml-[8px] text-[12px] font-bold uppercase" style={{ color: cfg.accent }}>
              Full
            </span>
          )}
        </span>
        {/* "6 / 8 patties" and a fill bar, in place of a ticket count against
            a ticket capacity: a one-burger ticket and a six-burger ticket do
            not take the same room (Phase 3, D6). */}
        {isGrill && grillRoom && (
          <span className="flex items-center gap-[7px] normal-case" data-grill-patties>
            <span className="text-[12px] font-bold tabular-nums" style={{ color: atCapacity ? cfg.accent : undefined }}>
              {grillRoom.used} / {grillRoom.capacity} patties
            </span>
            <span
              aria-hidden
              className="relative h-[6px] w-[64px] rounded-full overflow-hidden"
              style={{ background: cfg.bg, border: `1px solid ${cfg.border}` }}
            >
              <span
                className="absolute inset-y-0 left-0 rounded-full"
                style={{
                  width: `${Math.min(100, (grillRoom.used / grillRoom.capacity) * 100)}%`,
                  background: cfg.accent,
                  transition: 'width 220ms ease-out',
                }}
              />
            </span>
          </span>
        )}
        {note && (
          <span className="text-[12px] font-medium opacity-80 normal-case">· {note}</span>
        )}
        {sectionTally && !collapsed && (
          <span className="text-[12px] font-semibold normal-case" data-section-tally={status}>
            · {sectionTally}
          </span>
        )}
        <span
          aria-hidden
          className="flex-1 h-px ml-[4px]"
          style={{ background: `linear-gradient(90deg, ${cfg.border} 0%, rgba(0,0,0,0) 100%)` }}
        />
      </div>
      {collapsed ? (
        <button
          onClick={onExpand}
          title={HINT.collapsedGrill}
          className="flex items-center gap-[8px] w-full overflow-x-auto py-[4px] text-left"
        >
          {orders.length === 0 ? (
            <span className="text-[var(--app-text-muted)] text-[12px]">{cfg.empty}</span>
          ) : (
            orders.map(order => (
              <motion.span
                key={order.id}
                layout
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                className="shrink-0 flex items-center gap-[9px] rounded-[9px] px-[11px] py-[7px] font-['Segoe_UI',sans-serif]"
                style={{ background: cfg.bg, border: `1px solid ${cfg.border}`, minWidth: 132 }}
              >
                <span className="text-[19px] font-bold leading-none" style={{ color: cfg.accent }}>
                  {order.orderNumber}
                </span>
                <span className="flex flex-col leading-[13px] min-w-0">
                  <span className="text-[12px] font-semibold text-[var(--app-text)] truncate max-w-[132px]">
                    ×{order.items[0]?.quantity ?? 0} {order.items[0]?.name ?? '—'}
                  </span>
                  {order.items.length > 1 && (
                    <span className="text-[10px] text-[var(--app-text-muted)]">
                      +{order.items.length - 1} more
                    </span>
                  )}
                </span>
              </motion.span>
            ))
          )}
        </button>
      ) : (
      <div className="relative w-full">
        {orders.length === 0 ? (
          <div
            className="flex flex-col items-center justify-center py-[26px] rounded-[12px] w-full border border-dashed transition-colors"
            style={{ backgroundColor: cfg.bg, borderColor: cfg.border }}
          >
            {cfg.icon}
            <p className="text-[var(--app-text-secondary)] text-[13px] mt-[8px] font-semibold">{cfg.empty}</p>
          </div>
        ) : (
          <div className="flex flex-wrap gap-[14px] py-[14px] content-start w-full">
            <AnimatePresence mode="popLayout">
              {orders.map(order => (
                <motion.div
                  key={order.id}
                  layout
                  className="relative group"
                  initial={{ opacity: 0, scale: 0.85, y: 8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.8, y: -6 }}
                  transition={{ type: 'spring', stiffness: 380, damping: 28 }}
                >
                  <Ticket
                    orderId={order.id}
                    orderNumber={order.orderNumber}
                    items={order.items}
                    notes={order.notes}
                    status={order.status}
                    total={order.total}
                    timestamp={order.timestamp}
                    showTimestamp={showTimestamp}
                    disabledActions={grillOffers.get(order.id)?.disabled}
                    actionLabels={grillOffers.get(order.id)?.labels}
                    frozen={editingOrderIds?.has(order.id) ?? false}
                    onFrozenPress={() => onEditOrder?.(order.id)}
                  />
                  {isGrill && menuItems && order.grillLoaded !== undefined && (
                    <PartLoadBadge
                      order={order}
                      menuItems={menuItems}
                      room={grillRoom ? grillRoom.capacity - grillRoom.used : 0}
                      onLoadMore={onLoadMore}
                    />
                  )}
                  {menuItems && (
                    // One muted line, the ticket's width, truncated rather than
                    // wrapped so every ticket in a row stays the same height.
                    <p
                      className="w-[225px] mt-[4px] text-[11.5px] text-[var(--app-text-muted)] truncate font-['Segoe_UI',sans-serif]"
                      data-ticket-tally={order.orderNumber}
                    >
                      {describeTally(cachedTicketTally(order.items, menuItems))}
                    </p>
                  )}
                  {showDelete && onDelete && (
                    <Tooltip label={HINT.voidOrder}>
                      <button
                        onClick={() => onDelete(order.id)}
                        data-void-order={order.orderNumber}
                        className={`absolute top-2 right-2 px-[11px] h-[26px] rounded-[8px] text-[12px] font-bold transition-all duration-150 ${
                          pendingDeleteId === order.id
                            ? 'opacity-100'
                            : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
                        }`}
                        style={pendingDeleteId === order.id
                          ? { background: DANGER, color: '#fff', boxShadow: `0 3px 12px -3px ${alpha(DANGER, 0.9)}` }
                          : { background: 'rgba(9,9,12,0.72)', color: '#fff', border: '1px solid rgba(255,255,255,0.14)' }}
                      >
                        {pendingDeleteId === order.id ? 'Void it?' : 'Void'}
                      </button>
                    </Tooltip>
                  )}
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>
      )}
    </div>
  );
}

/**
 * *2/3 on* under a part-loaded grill ticket (Phase 3, D5).
 *
 * Tapping it puts on as many more as now fit. It says so only when some do:
 * a badge that offers to load onto a full grill and then does nothing teaches
 * people to stop tapping it. A sibling of the ticket, never inside it, so a
 * tap here does not open the ticket menu.
 */
function PartLoadBadge({
  order, menuItems, room, onLoadMore,
}: {
  order: Order;
  menuItems: MenuItem[];
  room: number;
  onLoadMore?: (orderId: string) => void;
}) {
  const load = grillLoad(order, menuItems);
  const on = loadedOnGrill(order, menuItems);
  if (on >= load) return null;
  const canLoad = Boolean(onLoadMore) && room > 0;
  return (
    <button
      type="button"
      disabled={!canLoad}
      onClick={() => onLoadMore?.(order.id)}
      data-grill-partial={order.orderNumber}
      className="mt-[6px] flex items-center gap-[6px] px-[10px] min-h-[32px] rounded-full text-[12.5px] font-bold font-['Segoe_UI',sans-serif] disabled:cursor-default"
      style={{
        color: 'var(--dropzone-grill-icon)',
        background: 'var(--dropzone-grill-bg)',
        border: '1px solid var(--dropzone-grill-border)',
      }}
    >
      {on}/{load} on
      {canLoad && (
        <span className="font-semibold opacity-80">· tap to put {Math.min(room, load - on)} more on</span>
      )}
    </button>
  );
}
