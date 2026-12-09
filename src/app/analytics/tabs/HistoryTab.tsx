import { motion } from 'motion/react';
import { SegmentedControl } from '../../ui';
import { OrdersExplorer } from '../OrdersExplorer';
import { MoneyLedger } from '../MoneyLedger';
import { StockHistory } from '../StockHistory';
import type { StockHistoryPreset } from './InventoryTab';
import { HISTORY_SOURCES, type HistorySource } from './model';
import type { MoneyLedgerResult, MoneyRow } from '../metrics';
import type {
  MenuItem, Order, StockItem, StockMovement, TradingEvent, TradingSession,
} from '../../types';

/**
 * History — what happened?
 *
 * One tab over three record sets, chosen by a selector rather than by three
 * tabs. They answer the same question about different rows, and the shop is
 * more likely to want "what happened on Saturday" than "the orders screen".
 *
 * Orders is `OrdersExplorer`, moved in 1C-i and otherwise unchanged; Money is
 * the ledger 1C-iii-b built; Stock is the ledger of the shelf, 1C-iv's.
 *
 * The lock is per source, not per tab. Orders is open with the revenue PIN set
 * because it always was; Stock draws with its Cost column withheld, because it
 * is quantities with one money column; Money is closed entirely.
 * `AnalyticsView` resolves that before this renders; nothing here reads
 * `revenueLocked` to decide, only to pass it on to `OrdersExplorer`, which
 * hides the money *inside* its own rows.
 */
export function HistoryTab({
  source, onChangeSource, orders, menuItems, sessions, events, stockItems,
  ledger, moneyWidened, onToggleMoneyWiden, revenueLocked, onOpenExplainer,
  stockRows, stockMoneyHidden, stockPreset, onStockPresetUsed,
}: {
  source: HistorySource;
  onChangeSource: (next: HistorySource) => void;
  orders: Order[];
  menuItems: MenuItem[];
  sessions: TradingSession[];
  events: TradingEvent[];
  stockItems: StockItem[];
  /** Computed in `AnalyticsView`'s memo wall, never here (ADR-009). */
  ledger: MoneyLedgerResult;
  moneyWidened: boolean;
  onToggleMoneyWiden: (next: boolean) => void;
  revenueLocked: boolean;
  /** Money is where "which of these is what stock cost me" gets asked. */
  onOpenExplainer: () => void;
  /** Ledger lines in the period, newest first, from the memo wall. */
  stockRows: StockMovement[];
  /** The Cost column under the PIN (ADR-019), resolved by `AnalyticsView`. */
  stockMoneyHidden: boolean;
  stockPreset: StockHistoryPreset | null;
  onStockPresetUsed: () => void;
}) {
  return (
    <motion.div
      key="history"
      initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
      className="flex flex-col gap-[14px] h-full min-h-0"
    >
      <span className="shrink-0" data-history-source={source}>
        <SegmentedControl
          size="sm"
          value={source}
          onChange={onChangeSource}
          options={HISTORY_SOURCES.map(s => ({
            value: s.id,
            label: s.label,
            hint: s.arriving
              ? `${s.label} history arrives in Phase ${s.arriving}.`
              : undefined,
          }))}
        />
      </span>

      {source === 'orders' && (
        <div className="flex-1 min-h-0">
          <OrdersExplorer
            orders={orders}
            menuItems={menuItems}
            sessions={sessions}
            events={events}
            revenueLocked={revenueLocked}
          />
        </div>
      )}

      {source === 'stock' && (
        <div className="flex-1 min-h-0">
          <StockHistory
            rows={stockRows}
            stockItems={stockItems}
            moneyHidden={stockMoneyHidden}
            preset={stockPreset}
            onPresetUsed={onStockPresetUsed}
          />
        </div>
      )}

      {source === 'money' && (
        <div className="flex-1 min-h-0">
          <MoneyLedger
            ledger={ledger}
            sessions={sessions}
            events={events}
            stockItems={stockItems}
            widened={moneyWidened}
            onToggleWiden={onToggleMoneyWiden}
            onOpenExplainer={onOpenExplainer}
          />
        </div>
      )}
    </motion.div>
  );
}
