import { useCallback, useMemo } from 'react';
import { SessionBar } from '../components/SessionBar';
import { ScreenShell } from '../components/ScreenShell';
import { Section } from '../components/Section';
import { NavSlot, OrdersTabs } from '../components/Navigation';
import { HINT, SegmentedControl } from '../ui';
import { withDisplayNumbers } from '../lib/sessions';
import { grillUsed } from '../lib/orders';
import type { OrdersHandle, SessionsHandle } from '../state';
import type { MenuItem, Order } from '../types';

/**
 * All orders — the second tab of Orders (ADR-041): the kitchen board, with the
 * session controls above it.
 *
 * Four bands and a bar. Everything it can do belongs to `useOrders` or
 * `useSessions`; this file decides only what is shown and in what order.
 */
export interface BoardScreenProps {
  orders: OrdersHandle;
  sessions: SessionsHandle;
  /** Patties that fit on the grill (Phase 3, D2). */
  grillPatties: number;
  onOtherBoard: () => void;
  /** For the burger tally under each ticket — the current menu (D10). */
  menuItems: MenuItem[];
}

export function BoardScreen({
  orders, sessions, grillPatties, onOtherBoard, menuItems,
}: BoardScreenProps) {
  const sessionIsLive = sessions.state.live !== null;
  // Patties on the grill against what fits, for the Grill header and for each
  // ticket's Grill target (Phase 3).
  const grillRoom = useMemo(
    () => ({ used: grillUsed(orders.state.grill, menuItems), capacity: grillPatties }),
    [orders.state.grill, menuItems, grillPatties],
  );

  /**
   * Re-labels a band with session ticket numbers while a session is live.
   * Display only — the stored orders keep their lifetime numbers throughout,
   * which is what lets ending a session reveal them again for free.
   */
  const liveId = sessions.state.live?.id ?? null;
  const numbered = useCallback(
    (list: Order[]) => withDisplayNumbers(list, liveId),
    [liveId],
  );

  // While a session runs the board can show only its own completed tickets,
  // which is what the kitchen wants; everything ever completed is a click away.
  const completedOrders = sessions.state.completedFilter === 'session' && sessionIsLive
    ? orders.state.completed.filter(o => o.sessionId === sessions.state.live?.id)
    : orders.state.completed;

  return (
      <ScreenShell section="orders" onOtherBoard={onOtherBoard}>
        <NavSlot>
          <OrdersTabs>
            {sessionIsLive && (
              <span className="ml-[10px] pl-[12px] border-l border-[var(--app-border)]">
                <SegmentedControl
                  value={sessions.state.completedFilter}
                  onChange={sessions.actions.setCompletedFilter}
                  options={[
                    { value: 'session' as const, label: 'This session', hint: HINT.completedThisSession },
                    { value: 'all' as const, label: 'Everything', hint: HINT.completedAll },
                  ]}
                />
              </span>
            )}
          </OrdersTabs>
        </NavSlot>

        <div className="flex-1 overflow-auto p-[20px] flex flex-col gap-[12px]">
          <SessionBar
            sessions={sessions.state.tradingSessions}
            events={sessions.state.tradingEvents}
            orders={orders.state.orders}
            onStart={sessions.actions.start}
            onPause={sessions.actions.pause}
            onResume={sessions.actions.resume}
            onEnd={sessions.actions.end}
            onRename={sessions.actions.rename}
            onGroup={sessions.actions.group}
            onUngroup={sessions.actions.ungroup}
            onMoveSession={sessions.actions.moveSessionToEvent}
            onMakeEvent={sessions.actions.makeSessionAnEvent}
            onCreateEvent={sessions.actions.addEvent}
            onEditEvent={sessions.actions.editEvent}
            onDeleteEvent={sessions.actions.deleteEvent}
          />
          <Section title="PREPARING" status="preparing" orders={numbered(orders.state.preparing)} editingOrderIds={orders.state.editingOrderIds} grillRoom={grillRoom} onEditOrder={orders.actions.startEditingOrder} showDelete={true} pendingDeleteId={orders.state.pendingDeleteId} onDelete={orders.actions.voidOrder} showTimestamp={true} menuItems={menuItems} />
          <Section title="ON THE GRILL" status="grill" orders={numbered(orders.state.grill)} onLoadMore={orders.actions.loadMoreOnGrill} editingOrderIds={orders.state.editingOrderIds} grillRoom={grillRoom} onEditOrder={orders.actions.startEditingOrder} showDelete={true} pendingDeleteId={orders.state.pendingDeleteId} onDelete={orders.actions.voidOrder} showTimestamp={true} menuItems={menuItems} />
          <Section title="READY" status="ready" orders={numbered(orders.state.ready)} editingOrderIds={orders.state.editingOrderIds} grillRoom={grillRoom} onEditOrder={orders.actions.startEditingOrder} showDelete={true} pendingDeleteId={orders.state.pendingDeleteId} onDelete={orders.actions.voidOrder} showTimestamp={true} menuItems={menuItems} />
          <Section
            title="COMPLETED"
            status="completed"
            orders={numbered(completedOrders)}
            editingOrderIds={orders.state.editingOrderIds}
            grillRoom={grillRoom}
            onEditOrder={orders.actions.startEditingOrder}
            showDelete={true}
            pendingDeleteId={orders.state.pendingDeleteId}
            onDelete={orders.actions.voidOrder}
            showTimestamp={true}
            menuItems={menuItems}
            note={sessionIsLive && sessions.state.completedFilter === 'session' ? 'Showing this session only' : undefined}
          />
        </div>
      </ScreenShell>  );
}
