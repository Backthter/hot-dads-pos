import {
  createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode,
} from 'react';
import {
  batteryStatus, getLinkState, onLinkStatus, reconnect,
  type BatteryReading, type LinkStateView, type LinkStatus,
} from '../../db/link-client';

/**
 * The standby link, as the front end sees it (Phase 8).
 *
 * One provider at the top, so the laptop's standby light in the bar, the
 * Settings panel and the phone's screens all read the same status rather than
 * each subscribing on its own. Status arrives from Rust once a second; only
 * the components that read this context re-render for it.
 *
 * Absent Tauri (a browser), `view` stays null and everything here is inert:
 * the program behaves exactly as it did before the phase.
 */
export interface LinkHandle {
  view: LinkStateView | null;
  status: LinkStatus | null;
  /** This device is a standby: read-only, no saves, no undo. */
  standby: boolean;
  /** Re-read `device_link` (after pairing, unpairing or a settings change). */
  refresh: () => Promise<void>;
}

const LinkContext = createContext<LinkHandle>({
  view: null,
  status: null,
  standby: false,
  refresh: async () => {},
});

export function LinkProvider({ initial, children }: { initial: LinkStateView | null; children: ReactNode }) {
  const [view, setView] = useState<LinkStateView | null>(initial);
  const [status, setStatus] = useState<LinkStatus | null>(null);

  const refresh = useCallback(async () => {
    try {
      setView(await getLinkState());
    } catch {
      // no Tauri: stay as we were
    }
  }, []);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let alive = true;
    onLinkStatus(s => {
      setStatus(s);
      // Pairing changes are rare and come from either side; follow them here
      // rather than threading callbacks through every screen.
      setView(v => (v && v.paired !== s.paired ? { ...v, paired: s.paired, peerName: s.peerName } : v));
    })
      .then(u => { if (alive) unlisten = u; else u(); })
      .catch(() => {});
    return () => { alive = false; unlisten?.(); };
  }, []);

  /**
   * The phone, without the background link, only runs the link while the app
   * is open. Coming back to the front reconnects at once, and a reconnect
   * always brings a full snapshot, so opening the app is how it catches up.
   */
  const mobile = view?.isMobile ?? false;
  useEffect(() => {
    if (!mobile) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        reconnect().catch(() => {});
        refresh();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [mobile, refresh]);

  const value = useMemo<LinkHandle>(() => ({
    view,
    status,
    standby: view?.role === 'standby',
    refresh,
  }), [view, status, refresh]);

  return <LinkContext.Provider value={value}>{children}</LinkContext.Provider>;
}

export function useLink(): LinkHandle {
  return useContext(LinkContext);
}

/** Every 30 s, or every 10 s once on battery, when the reading matters most. */
const POLL_MS = 30_000;
const POLL_ON_BATTERY_MS = 10_000;

/**
 * The laptop's battery, polled. Null when there is nothing to report (a
 * desktop, the phone, a browser). Never throws.
 */
export function useBattery(enabled: boolean): BatteryReading | null {
  const [reading, setReading] = useState<BatteryReading | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let timer: number | undefined;
    let alive = true;
    const tick = async () => {
      let next: BatteryReading | null = null;
      try {
        next = await batteryStatus();
      } catch {
        next = null;
      }
      if (!alive) return;
      setReading(next);
      timer = window.setTimeout(tick, next?.onBattery ? POLL_ON_BATTERY_MS : POLL_MS);
    };
    tick();
    return () => { alive = false; if (timer) clearTimeout(timer); };
  }, [enabled]);
  return reading;
}
