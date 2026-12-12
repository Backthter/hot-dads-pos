import { useCallback, useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Lock } from 'lucide-react';
import { HomeScreen } from './components/HomeScreen';
import { DragProvider } from './components/DragContext';
import LoginPage from './components/LoginPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TicketMenuProvider } from './components/TicketActionMenu';
import { OrderModeScreen } from './screens/OrderModeScreen';
import { BoardScreen } from './screens/BoardScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { AnalyticsScreen } from './screens/AnalyticsScreen';
import { InventoryScreen } from './screens/InventoryScreen';
import { NavigationProvider, useNavigation } from './lib/navigation';
import { HistoryProvider, useHistory } from './lib/history';
import { clearScreenState } from './lib/screenState';
import { ensureSystemCategories } from './lib/menu';
import { isLowStock, itemsWithoutRecipe } from './lib/inventory';
import { grillUsed } from './lib/orders';
import {
  Button, ConfirmDialog, Dialog, SectionTheme, ToastProvider,
  DANGER, DURATION, EASE, useReducedMotion, useToast,
} from './ui';
import {
  useDataCore, useDataPersistence, useDesktopShell, useMenu, useNotUndoable, useOrders,
  useSessions, useSettings, useSettingsPersistence, useStock, type DataSnapshot,
} from './state';
import {
  INITIAL_CATEGORIES, INITIAL_CATEGORY, INITIAL_MENU_ITEMS, INITIAL_SNAPSHOT,
} from './state/initial';
import type { WipeScope } from './components/WipeDataPanel';
import {
  loadAllData, saveAllData, clearAllData, clearTransactionalData, setPersistenceReadOnly,
} from '../db/persistence';
import type { PersistedData } from '../db/persistence';
import { DB_FILE } from '../db/database';
import {
  getLinkState, onSnapshotApplied, setLinkDataDb, type LinkStateView,
} from '../db/link-client';
import { detectPlatform } from './lib/platform';
import { LinkProvider, useLink } from './state/useLink';
import { BatteryBanner } from './components/StandbyIndicators';
import { PhoneApp } from './phone/PhoneApp';

/**
 * Composition.
 *
 * Every mutation in the program lives in one of the five hooks below; this
 * function decides which screen is on, wires the hooks to each other, and owns
 * nothing of its own beyond the two dialogs that belong to the window rather
 * than to any screen.
 *
 * The order the hooks are called in is a dependency order and is not
 * arbitrary — see docs/00-ARCHITECTURE.md.
 */
function AppInner({ onLogout }: { onLogout: () => void }) {
  const { view: currentView, navigate: navigateTo } = useNavigation();
  const history = useHistory();
  const reduceMotion = useReducedMotion();
  const explainNotUndoable = useNotUndoable();

  const [dataLoaded, setDataLoaded] = useState(false);

  // Phase 8. A standby (the phone, normally) only ever reads: no saves, no
  // undo, and its state is replaced wholesale whenever the till's snapshot
  // lands. The laptop, paired or not, is the till exactly as before.
  const link = useLink();
  const standby = link.standby;
  const mobile = link.view?.isMobile ?? false;

  const core = useDataCore(INITIAL_SNAPSHOT, standby);

  const settings = useSettings(currentView);
  const menu = useMenu(core, {
    menuItems: INITIAL_MENU_ITEMS,
    categories: INITIAL_CATEGORIES,
    selectedCategory: INITIAL_CATEGORY,
  });
  const stock = useStock(core, {
    assignments: menu.state.stockAssignments,
    setAssignments: menu.actions.setStockAssignments,
    menuItems: menu.state.menuItems,
    dataLoaded,
  });
  const sessions = useSessions(core, explainNotUndoable);
  const orders = useOrders(core, {
    menuItems: menu.state.menuItems,
    assignments: menu.state.stockAssignments,
    stockItems: stock.state.stockItems,
    applyStockChanges: stock.actions.applyStockChanges,
    deductStockForCart: stock.actions.deductStockForCart,
    returnStockForCart: stock.actions.returnStockForCart,
    logOversell: stock.actions.logOversell,
    claimPendingOversells: stock.actions.claimPendingOversells,
    claimTicket: sessions.actions.claimTicket,
    sessionsRef: sessions.state.sessionsRef,
    activeTaxRate: settings.state.activeTaxRate,
    grillPattiesRef: settings.state.grillPattiesRef,
    revenuePin: settings.state.currentRevenuePin,
    printOrderIfNeeded: settings.actions.printOrderIfNeeded,
    printEditedOrder: settings.actions.printEditedOrder,
    explainNotUndoable,
    currentView,
    navigateTo,
  });

  /* ------------------------------------------------------------ the world */

  const snapshot: DataSnapshot = {
    menuItems: menu.state.menuItems,
    categories: menu.state.categories,
    stockAssignments: menu.state.stockAssignments,
    orders: orders.state.orders,
    parkedSessions: orders.state.parkedSessions,
    orderCounter: orders.state.orderCounter,
    stockItems: stock.state.stockItems,
    stockMovements: stock.state.stockMovements,
    inventorySnapshots: stock.state.inventorySnapshots,
    oversellEvents: stock.state.oversellEvents,
    tradingSessions: sessions.state.tradingSessions,
    tradingEvents: sessions.state.tradingEvents,
    costEntries: sessions.state.costEntries,
  };

  useDataPersistence(core, snapshot, dataLoaded, standby);
  useSettingsPersistence(settings, dataLoaded && !standby);
  // Cloud sync and the close dialog are the laptop's. The phone has neither
  // command compiled in.
  const shell = useDesktopShell(core, dataLoaded && !mobile);

  /* -------------------------------------------------------------- startup */

  /**
   * Reads everything from the database into state.
   *
   * At startup, and on a standby every time a snapshot lands: the snapshot is
   * applied in Rust in one transaction, and then the front end replaces its
   * state wholesale from `loadAllData`, the same read as startup. No merging,
   * so there is nothing for a standby's screen to get subtly wrong.
   *
   * An empty database is seeded with the starter menu on the till, as before.
   * A standby is never seeded: it has no data until the till sends some, and
   * it opens on the pairing screen until then.
   */
  const reload = useCallback(async (seedIfEmpty: boolean) => {
    // `demoFallback` is a no-op unless this is a demo build, and even
    // then only fires when the database had nothing — which in practice
    // means the browser, where there is no SQLite to talk to at all.
    const saved = (await loadAllData()) ?? (await demoFallback());
    if (saved) {
      menu.actions.hydrate({
        menuItems: saved.menuItems,
        // Adopts or creates the deals category if this menu predates it, so
        // an existing shop keeps working without anyone having to notice.
        categories: ensureSystemCategories(saved.categories, saved.menuItems),
        stockAssignments: saved.stockAssignments,
      });
      orders.actions.hydrate({
        orders: saved.orders,
        parkedSessions: saved.parkedSessions,
        orderCounter: saved.orderCounter,
      });
      stock.actions.hydrate({
        stockItems: saved.stockItems,
        stockMovements: saved.stockMovements ?? [],
        inventorySnapshots: saved.inventorySnapshots ?? [],
        oversellEvents: saved.oversellEvents ?? [],
      });
      sessions.actions.hydrate({
        tradingSessions: saved.tradingSessions ?? [],
        tradingEvents: saved.tradingEvents ?? [],
        costEntries: saved.costEntries ?? [],
      });
    } else if (seedIfEmpty) {
      try {
        await saveAllData(core.snapshot.current);
      } catch (e) {
        console.error('Failed to seed initial data:', e);
      }
    }

    await settings.actions.hydrate();
    // The hydrate actions are stable; this is a bootstrap and a reload, not a
    // subscription.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    (async () => {
      try {
        await reload(!standby);
      } catch (e) {
        console.error('Persistence unavailable, running in-memory:', e);
      }
      setDataLoaded(true);
    })();
    // Runs once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** A standby reloads whenever the till's snapshot has been applied. */
  const refreshLink = link.refresh;
  useEffect(() => {
    if (!standby) return;
    let unlisten: (() => void) | undefined;
    let alive = true;
    onSnapshotApplied(() => {
      reload(false).catch(e => console.error('Reload after snapshot failed:', e));
      refreshLink();
    })
      .then(u => { if (alive) unlisten = u; else u(); })
      .catch(() => {});
    return () => { alive = false; unlisten?.(); };
  }, [standby, reload, refreshLink]);

  /**
   * Clears history, then resets the in-memory state to match rather than
   * relying on a reload — the app has to be usable the moment it returns.
   *
   * Cross-domain by nature, which is why it lives here rather than in a hook:
   * every one of them has something to forget.
   */
  const handleWipeData = useCallback(async (scope: WipeScope) => {
    if (scope === 'everything') {
      await clearAllData();
      menu.actions.clear();
      stock.actions.clearItems();
    } else {
      await clearTransactionalData();
    }
    orders.actions.clear();
    stock.actions.clearHistory();
    sessions.actions.clear();
    // Nothing on the undo stack can mean anything once the data it refers to
    // has gone, and offering to "take back" a wipe that genuinely cannot be
    // taken back would be a lie. Remembered screen positions go with it — a
    // saved period or filter over data that no longer exists is worse than none.
    history.reset();
    clearScreenState();
  }, [menu.actions, stock.actions, orders.actions, sessions.actions, history]);

  /**
   * A menu item to open Assign Stock on, set by the cost read-out in Settings.
   *
   * It lives here rather than in either screen because it crosses between them,
   * and it is cleared the moment Inventory has taken it: left set, coming back
   * to Inventory later by any other route would drop you into an editor you did
   * not ask for.
   */
  const [assignTarget, setAssignTarget] = useState<string | null>(null);

  const handleAssignStock = useCallback((menuItemId: string) => {
    setAssignTarget(menuItemId);
    navigateTo('inventory');
  }, [navigateTo]);

  // Stable, because Inventory reads it from an effect: a fresh arrow every
  // render would re-run that effect and could re-open the editor somebody had
  // just backed out of.
  const handleAssignTargetTaken = useCallback(() => setAssignTarget(null), []);

  /* --------------------------------------------------------------- screens */

  const lowStockItems = stock.state.stockItems.filter(isLowStock);

  /**
   * A void from the ticket menu or from Order Mode: at once, then a toast.
   *
   * No confirm step in front of it (ADR-030). Releasing on the Void target is
   * the deliberate act, and the safety net is undo, which already confirms
   * before putting a sale back (invariant 6). The toast names the order so a
   * wrong ticket is noticed while undo is one press away.
   */
  const toast = useToast();
  const commitVoid = orders.actions.commitVoid;
  const voidNow = useCallback(async (orderId: string) => {
    const number = await commitVoid(orderId);
    if (number !== null) {
      toast.show(`Order #${number} voided`, { detail: 'Undo is at the top if that was a mistake.' });
    }
  }, [commitVoid, toast]);
  const openOrderCount =
    orders.state.preparing.length + orders.state.grill.length + orders.state.ready.length;

  // The phone has screens of its own (src/app/phone/), and never the desktop
  // ones squeezed to phone width. They read the same state the laptop does.
  if (mobile) {
    return (
      <PhoneApp
        orders={orders}
        sessions={sessions}
        menuItems={menu.state.menuItems}
        dataLoaded={dataLoaded}
      />
    );
  }

  let pageContent: React.ReactNode;

  if (currentView === 'home') {
    pageContent = (
      <SectionTheme section="home" className="contents">
        <HomeScreen
          onNavigate={navigateTo}
          onLogout={onLogout}
          lowStockCount={lowStockItems.length}
          noRecipeCount={itemsWithoutRecipe(menu.state.menuItems, menu.state.stockAssignments).length}
          liveSessionName={sessions.state.live?.name ?? null}
          openOrderCount={openOrderCount}
        />
      </SectionTheme>
    );
  } else if (currentView === 'settings') {
    pageContent = (
      <SettingsScreen
        menu={menu}
        settings={settings}
        stock={stock}
        grillOnBoard={grillUsed(orders.state.grill, menu.state.menuItems)}
        onWipe={handleWipeData}
        onAssignStock={handleAssignStock}
      />
    );
  } else if (currentView === 'analytics') {
    pageContent = (
      <AnalyticsScreen
        menu={menu}
        stock={stock}
        sessions={sessions}
        settings={settings}
        orders={orders.state.orders}
        onOpenInventory={() => navigateTo('inventory')}
      />
    );
  } else if (currentView === 'inventory') {
    pageContent = (
      <InventoryScreen
        menu={menu}
        stock={stock}
        onPrintReorder={settings.actions.printReorderList}
        orders={orders.state.orders}
        sessions={sessions.state.tradingSessions}
        events={sessions.state.tradingEvents}
        assignTarget={assignTarget}
        onAssignTargetTaken={handleAssignTargetTaken}
      />
    );
  } else if (currentView === 'allOrders') {
    pageContent = (
      <BoardScreen
        orders={orders}
        sessions={sessions}
        grillPatties={settings.state.grillPatties}
        menuItems={menu.state.menuItems}
      />
    );
  } else {
    pageContent = (
      <OrderModeScreen
        orders={orders}
        menu={menu}
        lowStockItems={lowStockItems}
        liveSessionId={sessions.state.live?.id ?? null}
        grillPatties={settings.state.grillPatties}
        activeTaxRate={settings.state.activeTaxRate}
        tapToExpandParked={settings.state.tapToExpandParked}
        discountRequiresPin={settings.state.discountRequiresPin}
        onLogOversell={stock.actions.logOversell}
        onOpenInventory={() => navigateTo('inventory')}
        onVoidOrder={voidNow}
        onOpenRecipe={handleAssignStock}
      />
    );
  }

  return (
    <TicketMenuProvider onAction={orders.actions.handleTicketAction} onVoid={voidNow}>
      {/* Sections cross-dissolve rather than swapping outright.
          The old code swapped instantly, on the reasoning that fading two
          full-screen pages let the background flash through between them. That
          is true of a symmetric fade; here the outgoing page holds full opacity
          and sits underneath while the incoming one paints over it, so there is
          never a frame with nothing on it. */}
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={currentView}
          style={{ position: 'fixed', inset: 0 }}
          initial={reduceMotion ? false : { opacity: 0, scale: 0.99 }}
          animate={{ opacity: 1, scale: 1, zIndex: 2 }}
          exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 1.004, zIndex: 1 }}
          transition={reduceMotion ? { duration: 0 } : { duration: DURATION.base, ease: EASE }}
        >
          {pageContent}
        </motion.div>
      </AnimatePresence>

      <Dialog
        open={orders.state.discountPinPrompt !== null}
        onClose={orders.actions.dismissDiscountPin}
        title="Manager PIN"
        description="Discounts are protected on this till. Enter the money PIN to take the amount off."
        icon={<Lock size={22} />}
        tone="#FE9A00"
        actions={
          <>
            <Button variant="secondary" block onClick={orders.actions.dismissDiscountPin}>
              Cancel
            </Button>
            <Button variant="primary" block onClick={orders.actions.submitDiscountPin}>
              Apply discount
            </Button>
          </>
        }
      >
        <input
          type="password"
          autoFocus
          value={orders.state.discountPinInput}
          onChange={e => {
            orders.actions.setDiscountPinInput(e.target.value);
            orders.actions.setDiscountPinError(false);
          }}
          onKeyDown={e => { if (e.key === 'Enter') orders.actions.submitDiscountPin(); }}
          className="w-full bg-[var(--app-surface)] text-[var(--app-text)] text-center text-2xl tracking-[8px] rounded-xl px-4 py-3 focus:outline-none border"
          style={{ borderColor: orders.state.discountPinError ? DANGER : 'transparent' }}
        />
        {orders.state.discountPinError && (
          <p className="text-center text-[13px] -mt-[8px]" style={{ color: DANGER }}>
            That is not the PIN. Try again, or cancel and ring the order up at full price.
          </p>
        )}
      </Dialog>

      <ConfirmDialog
        open={shell.closeRequested}
        onCancel={shell.cancelClose}
        onConfirm={shell.confirmClose}
        title="Close the till?"
        description="Everything is saved before the program closes, so nothing on the board or in stock will be lost."
        confirmLabel="Close the till"
        cancelLabel="Keep working"
        destructive
      />

      {/* Never modal and never in the way: the till works to the last percent. */}
      <BatteryBanner />
    </TicketMenuProvider>
  );
}

/**
 * The demo dataset, when this is a demo build and nothing else can supply one.
 *
 * Reached only when the database had nothing to give: a `tauri dev` demo build
 * finds `hotdads-demo.db` and never gets here, so anything changed while poking
 * around survives a reload. The browser has no SQLite at all and always does.
 *
 * Dynamically imported and guarded by a build-time constant, so a production
 * bundle contains no part of it — `demo/data.ts` is six weeks of generated
 * trading and has no business being shipped to a till.
 */
async function demoFallback(): Promise<PersistedData | null> {
  // Written against `import.meta.env` directly rather than against the
  // `USING_DEMO_DB` constant beside it, and that is not a style choice: Vite
  // replaces this expression with a literal at build time, so Rollup can fold
  // the branch and drop the `import()` below with it. Testing an *imported*
  // boolean leaves the import reachable as far as the bundler is concerned, and
  // six weeks of invented trading is emitted as a lazy chunk that ships to a
  // real till and is never loaded. Checked by grepping `dist/`.
  if (import.meta.env.VITE_DEMO_DB !== '1') return null;
  const { buildDemoSnapshot } = await import('../../demo/data');
  console.info('[DEMO] no database available — generating the demo dataset in memory');
  return buildDemoSnapshot();
}

/**
 * What the program needs to know before its first screen: whether this is the
 * phone, and what role this device plays. Asked once.
 */
interface Boot {
  mobile: boolean;
  link: LinkStateView | null;
}

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [boot, setBoot] = useState<Boot | null>(null);

  useEffect(() => {
    (async () => {
      const mobile = await detectPlatform();
      let link: LinkStateView | null = null;
      try {
        // The link replicates whichever file this build trades on, so a demo
        // build mirrors its demo data and never the real shop's.
        await setLinkDataDb(DB_FILE);
        link = await getLinkState();
      } catch {
        // No Tauri (a browser): no link, and the laptop as it always was.
      }
      // The backstop under the save coordinator: a standby cannot write.
      setPersistenceReadOnly(link?.role === 'standby');
      setBoot({ mobile, link });
    })();
  }, []);

  if (!boot) {
    return <div className="screen-h screen-w bg-[var(--app-bg)]" />;
  }

  // The phone has no sign-in (owner's decision: the owner controls who gets
  // the APK), in any role, and so never runs the sign-in's first-run write.
  // The laptop's sign-in is unchanged.
  if (!boot.mobile && !isAuthenticated) {
    return <LoginPage onLogin={() => setIsAuthenticated(true)} />;
  }

  const standby = boot.link?.role === 'standby';

  /**
   * The order matters. Toasts are how undo reports what it did, so the history
   * has to sit inside them; navigation and history are both read by the
   * permanent bar, so both have to sit outside everything that renders it.
   */
  return (
    <ErrorBoundary>
      <ToastProvider>
        <HistoryProvider disabled={standby}>
          <NavigationProvider>
            <DragProvider>
              <LinkProvider initial={boot.link}>
                <AppInner onLogout={() => setIsAuthenticated(false)} />
              </LinkProvider>
            </DragProvider>
          </NavigationProvider>
        </HistoryProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
