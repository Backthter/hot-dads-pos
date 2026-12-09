import { ScreenShell } from '../components/ScreenShell';
import { InventoryView } from '../inventory/InventoryView';
import type { MenuHandle, StockHandle } from '../state';
import type { Order, TradingEvent, TradingSession } from '../types';

/**
 * Inventory.
 *
 * The recipe editor writes to `useMenu` while everything else writes to
 * `useStock`, which is the split described in `useMenu`'s own note: an
 * assignment is a fact about a menu item, not about the shelf.
 */
export interface InventoryScreenProps {
  menu: MenuHandle;
  stock: StockHandle;
  onPrintReorder: (lines: string[], title?: string) => void;
  /** For the prep list (1E). */
  orders: Order[];
  sessions: TradingSession[];
  events: TradingEvent[];
  onOtherBoard: () => void;
  /** A menu item to open Recipes on, arrived at from the Settings menu row. */
  assignTarget?: string | null;
  /** Called once the target has been acted on, so it is not honoured twice. */
  onAssignTargetTaken?: () => void;
}

export function InventoryScreen({
  menu, stock, onPrintReorder, orders, sessions, events, onOtherBoard, assignTarget, onAssignTargetTaken,
}: InventoryScreenProps) {
  return (

  <ScreenShell section="inventory" onOtherBoard={onOtherBoard}>
    <InventoryView
      stockItems={stock.state.stockItems}
      menuItems={menu.state.menuItems}
      assignments={menu.state.stockAssignments}
      movements={stock.state.stockMovements}
      onAdjustStock={stock.actions.adjustStock}
      onSaveStockItem={stock.actions.saveStockItem}
      onDeleteStockItem={stock.actions.deleteStockItem}
      onSaveAssignments={menu.actions.saveAssignments}
      onUndoMovement={stock.actions.undoMovement}
      onStockTake={stock.actions.stockTake}
      onPrintReorder={onPrintReorder}
      orders={orders}
      sessions={sessions}
      events={events}
      onDrainStock={stock.actions.drainStock}
      assignTarget={assignTarget}
      onAssignTargetTaken={onAssignTargetTaken}
    />
  </ScreenShell>
  );
}
