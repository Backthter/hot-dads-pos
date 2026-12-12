import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';

/**
 * The standby link's commands and events (src-tauri/src/link.rs).
 *
 * Every call here fails quietly in a browser, where there is no Tauri: the
 * callers treat a failure as "no link", which is the laptop exactly as it was
 * before Phase 8.
 */

export type Role = 'till' | 'standby';

/** This device's `device_link` row, minus the secret, plus two facts. */
export interface LinkStateView {
  deviceId: string;
  role: Role;
  epoch: number;
  deviceName: string;
  peerId: string | null;
  peerName: string | null;
  backgroundLink: boolean;
  batteryWarn: number;
  batteryUrgent: number;
  paired: boolean;
  isMobile: boolean;
  /** The replicated database has data. A standby without it opens on pairing. */
  hasData: boolean;
}

/** `link://status`, once a second and on every change. */
export interface LinkStatus {
  role: Role;
  paired: boolean;
  connected: boolean;
  peerName: string | null;
  lastSnapshotAt: number | null;
  /** Till: when the phone last confirmed the latest. Phone: when the till last confirmed this copy. */
  lastAckAt: number | null;
  behind: boolean;
  peerSeenAt: number | null;
  anySeenAt: number | null;
  tillInRange: string | null;
  pairingCode: string | null;
  pairingExpiresAt: number | null;
  error: string | null;
  epoch: number;
}

export interface BatteryReading {
  onBattery: boolean;
  percent: number;
}

export function getLinkState(): Promise<LinkStateView> {
  return invoke<LinkStateView>('link_get_state');
}

export function getLinkStatus(): Promise<LinkStatus> {
  return invoke<LinkStatus>('link_get_status');
}

/** Tells Rust which database file this build trades on, so the link replicates that one. */
export function setLinkDataDb(file: string): Promise<void> {
  return invoke('link_set_data_db', { file });
}

export function startPairing(): Promise<LinkStatus> {
  return invoke<LinkStatus>('link_pair_start');
}

export function cancelPairing(): Promise<void> {
  return invoke('link_pair_cancel');
}

/** Phone: the six digits the laptop shows. Resolves to the laptop's name. */
export function enterPairingCode(code: string): Promise<string> {
  return invoke<string>('link_pair_enter', { code });
}

export function unpair(): Promise<void> {
  return invoke('link_unpair');
}

/** Drop the connection and reconnect now; a full snapshot always follows. */
export function reconnect(): Promise<void> {
  return invoke('link_reconnect');
}

export function setLinkSettings(settings: {
  backgroundLink?: boolean;
  batteryWarn?: number;
  batteryUrgent?: number;
  deviceName?: string;
}): Promise<unknown> {
  // Resolves to the raw row; callers re-read `getLinkState` for the full view.
  return invoke('link_set_settings', { settings });
}

export function batteryStatus(): Promise<BatteryReading | null> {
  return invoke<BatteryReading | null>('battery_status');
}

export function onLinkStatus(handler: (s: LinkStatus) => void): Promise<UnlistenFn> {
  return listen<LinkStatus>('link://status', e => handler(e.payload));
}

export function onSnapshotApplied(handler: () => void): Promise<UnlistenFn> {
  return listen('link://snapshot-applied', () => handler());
}
