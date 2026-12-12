import { useEffect, useState } from 'react';
import { BatteryCharging, Laptop, RefreshCw } from 'lucide-react';
import {
  Button, Dialog, EmptyState, SectionTheme, SegmentedControl, Toggle,
  DANGER, PRIMARY, SUCCESS, WARNING, alpha, useNow,
} from '../ui';
import type { OrdersHandle, SessionsHandle } from '../state';
import type { MenuItem, Order, ParkedSession } from '../types';
import { groupLines } from '../lib/orders';
import { freshness, updatedAgo, type Freshness } from '../lib/standby';
import { reconnect, setLinkSettings } from '../../db/link-client';
import { useLink } from '../state/useLink';
import { PairingScreen } from './PairingScreen';
import { setBackgroundService, updateServiceStatus } from './androidBridge';

/**
 * The phone, as a standby (Phase 8A).
 *
 * **Minimal and temporary, on purpose.** The owner will design a custom phone
 * UI later; this folder is built to be replaced whole. It holds only what keeps
 * a service running when the laptop is gone: how fresh the copy is, the board,
 * and what is coming up. It reuses `ui/` primitives and adds nothing to them,
 * and it never renders the desktop screens at phone width.
 *
 * It reads the same state the laptop's board reads. In 8A nothing here
 * changes anything: the phone is read-only until 8B's take over.
 */
export function PhoneApp({
  orders, sessions, menuItems, dataLoaded,
}: {
  orders: OrdersHandle;
  sessions: SessionsHandle;
  menuItems: MenuItem[];
  dataLoaded: boolean;
}) {
  const { view } = useLink();
  const [tab, setTab] = useState<'board' | 'upcoming' | 'more'>('board');

  // Not paired, or paired but nothing received yet: the pairing screen. A
  // standby with an empty database must never look like a working till.
  const needsPairing = !!view && view.role === 'standby' && (!view.paired || !view.hasData);

  return (
    <SectionTheme section="order" className="screen-h screen-w bg-[var(--app-bg)] text-[var(--app-text)] flex flex-col overflow-hidden">
      {needsPairing || !dataLoaded ? (
        <PairingScreen />
      ) : (
        <>
          <StatusBar />
          <div className="px-[12px] pt-[10px]">
            <SegmentedControl
              block
              value={tab}
              onChange={setTab}
              options={[
                { value: 'board', label: 'Board' },
                { value: 'upcoming', label: 'Upcoming' },
                { value: 'more', label: 'More' },
              ]}
            />
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto px-[12px] py-[12px]">
            {tab === 'board' && <Board orders={orders} menuItems={menuItems} />}
            {tab === 'upcoming' && (
              <Upcoming parked={orders.state.parkedSessions} waiting={orders.state.preparing} />
            )}
            {tab === 'more' && <More liveSession={sessions.state.live?.name ?? null} />}
          </div>
        </>
      )}
    </SectionTheme>
  );
}

const FRESH_COLOR: Record<Freshness, string> = { fresh: SUCCESS, stale: WARNING, old: DANGER };

/**
 * Role, connection, how old the copy is in large type, Sync now, and the
 * background toggle. The age is the one number that matters when the laptop
 * dies: it says how much the phone can be trusted.
 */
function StatusBar() {
  const { view, status, refresh } = useLink();
  const now = useNow(1_000);
  const [samsungHelp, setSamsungHelp] = useState(false);
  const confirmedAt = status?.lastAckAt ?? null;
  const fresh = freshness(confirmedAt, now);
  const connected = status?.connected ?? false;
  const background = view?.backgroundLink ?? false;
  const ago = updatedAgo(confirmedAt, now);

  // The background service, if the owner turned it on, survives an app
  // restart: start it again whenever the app opens.
  useEffect(() => {
    if (background) setBackgroundService(true);
  }, [background]);

  // The service's notification says how fresh the copy is. Best effort: it
  // updates while the app's screen is running.
  useEffect(() => {
    if (!background) return;
    updateServiceStatus(`Hot Dads standby · ${connected ? 'connected' : 'not connected'} · ${ago.replace('updated ', '')}`);
  }, [background, connected, ago]);

  const toggleBackground = async (on: boolean) => {
    try {
      await setLinkSettings({ backgroundLink: on });
    } catch {
      // no Tauri; nothing to persist
    }
    setBackgroundService(on);
    await refresh();
    if (on) setSamsungHelp(true);
  };

  return (
    <div className="shrink-0 px-[14px] pt-[12px] pb-[10px] border-b border-[var(--app-border)]" style={{ background: 'var(--app-bg-darker)' }}>
      <div className="flex items-center gap-[10px]">
        <span
          className="block rounded-full shrink-0"
          style={{ width: 12, height: 12, background: connected ? SUCCESS : DANGER, boxShadow: `0 0 10px ${alpha(connected ? SUCCESS : DANGER, 0.8)}` }}
          aria-label={connected ? 'Connected to the laptop' : 'Not connected to the laptop'}
        />
        <span className="text-[14px] font-bold uppercase tracking-[0.6px] text-[var(--app-text-secondary)]">
          Standby · {connected ? `connected to ${status?.peerName ?? view?.peerName ?? 'the laptop'}` : 'laptop not connected'}
        </span>
        <Button
          size="sm"
          variant="secondary"
          icon={<RefreshCw size={15} />}
          className="ml-auto"
          onClick={() => { reconnect().catch(() => {}); }}
        >
          Sync now
        </Button>
      </div>
      <p className="text-[30px] font-bold leading-[38px] mt-[6px]" style={{ color: FRESH_COLOR[fresh] }} data-freshness={fresh}>
        {ago.charAt(0).toUpperCase() + ago.slice(1)}
      </p>
      {status?.error && !connected && (
        <p className="text-[13px] leading-[18px] mt-[2px]" style={{ color: WARNING }}>{status.error}</p>
      )}
      <div className="flex items-center gap-[10px] mt-[8px]">
        <div className="min-w-0">
          <p className="text-[14px] font-semibold text-[var(--app-text)]">Stay connected in the background</p>
          <p className="text-[12px] text-[var(--app-text-muted)] leading-[16px]">Keeps the copy current with the screen off. Uses more battery.</p>
        </div>
        <div className="ml-auto">
          <Toggle checked={background} onChange={toggleBackground} label="Stay connected in the background" />
        </div>
      </div>

      <Dialog
        open={samsungHelp}
        onClose={() => setSamsungHelp(false)}
        title="One more step on Samsung"
        icon={<BatteryCharging size={22} />}
        tone={PRIMARY}
        description="Samsung puts background apps to sleep on its own schedule. To stop it sleeping Hot Dads:"
        actions={<Button variant="primary" block onClick={() => setSamsungHelp(false)}>Done</Button>}
      >
        <ol className="list-decimal pl-[20px] text-[15px] leading-[24px] text-[var(--app-text)]">
          <li>Open the phone’s <b>Settings</b></li>
          <li><b>Battery</b> (on some phones, <b>Device care → Battery</b>)</li>
          <li><b>Background usage limits</b></li>
          <li><b>Never sleeping apps</b> → <b>+</b> → add <b>Hot Dads</b></li>
        </ol>
        <p className="text-[13px] text-[var(--app-text-muted)] leading-[19px] mt-[10px]">
          If Android asked to allow notifications or to ignore battery optimisation, choose Allow.
        </p>
      </Dialog>
    </div>
  );
}

const STAGES: { key: 'preparing' | 'grill' | 'ready'; label: string; color: string }[] = [
  { key: 'preparing', label: 'Preparing', color: '#F9624E' },
  { key: 'grill', label: 'On the grill', color: '#F79634' },
  { key: 'ready', label: 'Ready', color: '#76DFDA' },
];

/** The current tickets by stage, read-only, from the laptop board's own state. */
function Board({ orders, menuItems }: { orders: OrdersHandle; menuItems: MenuItem[] }) {
  void menuItems;
  const total = orders.state.preparing.length + orders.state.grill.length + orders.state.ready.length;
  if (total === 0) {
    return <EmptyState title="Nothing on the board" description="Tickets appear here as the laptop rings them up." />;
  }
  return (
    <div className="flex flex-col gap-[16px]">
      {STAGES.map(stage => {
        const list = orders.state[stage.key];
        return (
          <section key={stage.key}>
            <h2 className="flex items-center gap-[8px] text-[15px] font-bold uppercase tracking-[0.6px] mb-[8px]" style={{ color: stage.color }}>
              <span className="block rounded-full" style={{ width: 9, height: 9, background: stage.color }} />
              {stage.label} · {list.length}
            </h2>
            {list.length === 0 ? (
              <p className="text-[14px] text-[var(--app-text-muted)] pl-[17px]">None</p>
            ) : (
              <div className="flex flex-col gap-[8px]">
                {list.map(o => <OrderCard key={o.id} order={o} color={stage.color} />)}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

function OrderCard({ order, color }: { order: Order; color: string }) {
  return (
    <div className="rounded-[12px] px-[13px] py-[11px] border" style={{ background: 'var(--app-bg-darker)', borderColor: alpha(color, 0.4) }}>
      <div className="flex items-baseline gap-[10px]">
        <span className="text-[22px] font-bold" style={{ color }}>#{order.orderNumber}</span>
        <span className="text-[17px] font-semibold text-[var(--app-text)] truncate">{order.customerName}</span>
        <span className="ml-auto text-[13px] text-[var(--app-text-muted)] shrink-0">
          {new Date(order.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </span>
      </div>
      <Lines items={order.items} />
      {order.notes && <p className="text-[14px] mt-[5px] italic" style={{ color: WARNING }}>{order.notes}</p>}
    </div>
  );
}

function Lines({ items }: { items: Order['items'] }) {
  return (
    <ul className="mt-[5px] flex flex-col gap-[2px]">
      {groupLines(items).map(({ line, addOns }, i) => (
        <li key={i} className="text-[16px] text-[var(--app-text)]">
          <span className="font-semibold">{line.quantity}×</span> {line.name}
          {addOns.length > 0 && (
            <span className="text-[14px] text-[var(--app-text-secondary)]"> + {addOns.map(a => `${a.quantity > 1 ? `${a.quantity}× ` : ''}${a.name}`).join(', ')}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Parked carts, and orders rung up but not started on the grill. */
function Upcoming({ parked, waiting }: { parked: ParkedSession[]; waiting: Order[] }) {
  const carts = parked.filter(p => p.cart.length > 0 && !p.editingOrderId);
  if (carts.length === 0 && waiting.length === 0) {
    return <EmptyState title="Nothing waiting" description="Parked carts and orders not yet started appear here." />;
  }
  return (
    <div className="flex flex-col gap-[16px]">
      <section>
        <h2 className="text-[15px] font-bold uppercase tracking-[0.6px] mb-[8px] text-[var(--app-text-secondary)]">
          Parked carts · {carts.length}
        </h2>
        {carts.length === 0 ? (
          <p className="text-[14px] text-[var(--app-text-muted)]">None</p>
        ) : (
          <div className="flex flex-col gap-[8px]">
            {carts.map(p => (
              <div key={p.id} className="rounded-[12px] px-[13px] py-[11px] border border-[var(--app-border)]" style={{ background: 'var(--app-bg-darker)' }}>
                <p className="text-[20px] font-bold text-[var(--app-text)]">Cart {p.label}</p>
                <Lines items={p.cart} />
                {p.notes && <p className="text-[14px] mt-[5px] italic" style={{ color: WARNING }}>{p.notes}</p>}
              </div>
            ))}
          </div>
        )}
      </section>
      <section>
        <h2 className="text-[15px] font-bold uppercase tracking-[0.6px] mb-[8px]" style={{ color: '#F9624E' }}>
          Not started · {waiting.length}
        </h2>
        {waiting.length === 0 ? (
          <p className="text-[14px] text-[var(--app-text-muted)]">None</p>
        ) : (
          <div className="flex flex-col gap-[8px]">
            {waiting.map(o => <OrderCard key={o.id} order={o} color="#F9624E" />)}
          </div>
        )}
      </section>
    </div>
  );
}

/** Every other section, honestly: the phone does not do it. */
function More({ liveSession }: { liveSession: string | null }) {
  return (
    <div className="flex flex-col gap-[10px]">
      {liveSession && (
        <p className="text-[15px] text-[var(--app-text-secondary)]">Session: <b className="text-[var(--app-text)]">{liveSession}</b></p>
      )}
      {['Take order', 'Analytics', 'Stock', 'Menu', 'Settings'].map(name => (
        <div key={name} className="flex items-center gap-[12px] rounded-[12px] px-[14px] py-[13px] border border-[var(--app-border)]" style={{ background: 'var(--app-bg-darker)' }}>
          <Laptop size={20} className="text-[var(--app-text-muted)]" />
          <span className="text-[17px] font-semibold text-[var(--app-text)]">{name}</span>
          <span className="ml-auto text-[14px] text-[var(--app-text-muted)]">Use the laptop for this.</span>
        </div>
      ))}
    </div>
  );
}
