/**
 * The standby phone's pure decisions (Phase 8): how fresh a copy is, what the
 * laptop's standby light shows, and when the battery banner appears.
 *
 * Pure and here, rather than inside the components, so each rule is in one
 * place and checked in `metrics.check.ts` — including the wrong answers.
 */

/** How old a confirmation may be before it reads amber, then red. */
export const FRESH_FOR_MS = 30_000;
export const STALE_FOR_MS = 120_000;

export type Freshness = 'fresh' | 'stale' | 'old';

/**
 * How current a copy is, from when it was last confirmed to match the till.
 *
 * The phone's "updated N s ago": amber past 30 s, red past 2 minutes. A copy
 * never confirmed is old. A confirmation from the future (a clock that moved)
 * counts as fresh rather than as an error: it is not evidence of staleness.
 */
export function freshness(confirmedAt: number | null | undefined, now: number): Freshness {
  if (confirmedAt == null || !Number.isFinite(confirmedAt)) return 'old';
  const age = now - confirmedAt;
  if (age <= FRESH_FOR_MS) return 'fresh';
  if (age <= STALE_FOR_MS) return 'stale';
  return 'old';
}

export type Light = 'green' | 'amber' | 'red';

export interface LightInput {
  connected: boolean;
  behind: boolean;
  lastAckAt: number | null;
}

/**
 * The laptop's standby light.
 *
 * - red: no standby connected — the honest signal that the phone has nothing
 *   new, whatever it last had
 * - amber: connected, but the phone has not confirmed the latest snapshot (or
 *   has not confirmed anything for a while)
 * - green: connected, and the phone holds exactly what the till holds
 *
 * Built on `freshness`, the same rule the phone uses for its own age.
 */
export function standbyLight(s: LightInput, now: number): Light {
  if (!s.connected) return 'red';
  if (s.behind) return 'amber';
  const f = freshness(s.lastAckAt, now);
  return f === 'fresh' ? 'green' : f === 'stale' ? 'amber' : 'red';
}

/** "updated 4 s ago", in whole units, for the phone's status bar. */
export function updatedAgo(confirmedAt: number | null | undefined, now: number): string {
  if (confirmedAt == null) return 'never updated';
  const s = Math.max(0, Math.round((now - confirmedAt) / 1000));
  if (s < 60) return `updated ${s} s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `updated ${m} min ago`;
  return `updated ${Math.floor(m / 60)} h ago`;
}

export type BatteryBanner = 'none' | 'warn' | 'urgent';

export interface BatteryInput {
  onBattery: boolean;
  percent: number;
}

/**
 * Whether the laptop shows its low-battery banner.
 *
 * Only on battery: a laptop at 5% on the charger is charging, not dying. At or
 * below `urgent` it is red; at or below `warn` it warns. A missing reading
 * (a desktop, or Windows not knowing) is no banner, never a crash. Thresholds
 * that arrive the wrong way round are read sensibly: the lower one is urgent.
 *
 * Only ever a banner. It never blocks the screen (ADR-048).
 */
export function batteryBanner(
  reading: BatteryInput | null | undefined,
  warn: number,
  urgent: number,
): BatteryBanner {
  if (!reading || !Number.isFinite(reading.percent)) return 'none';
  if (!reading.onBattery) return 'none';
  const hi = Math.max(warn, urgent);
  const lo = Math.min(warn, urgent);
  if (reading.percent <= lo) return 'urgent';
  if (reading.percent <= hi) return 'warn';
  return 'none';
}

/** How long the self-test waits to hear the phone before blaming the network. */
export const SELF_TEST_WAIT_MS = 10_000;
/** A beacon this recent counts as "seen now". Beacons come every 2 s. */
export const SEEN_RECENTLY_MS = 6_000;

export interface SelfTestInput {
  peerSeenAt: number | null;
  connected: boolean;
  behind: boolean;
  lastAckAt: number | null;
}

export interface SelfTest {
  seen: boolean;
  connected: boolean;
  upToDate: boolean;
  /** One plain sentence naming the likely problem, or null when there is none yet. */
  advice: string | null;
}

/**
 * The Settings panel's self-test: phone seen on the network, connected, up to
 * date — and when one fails, what is most likely wrong.
 *
 * Seen but not connected is what a Windows firewall block looks like: the
 * phone's beacon arrives, but its connection to the laptop is refused. Never
 * seen at all, ten seconds in, is a network that keeps devices apart (client
 * isolation), which no setting in the app can fix.
 */
export function selfTest(s: SelfTestInput, startedAt: number, now: number): SelfTest {
  const seen = s.peerSeenAt != null && now - s.peerSeenAt <= SEEN_RECENTLY_MS;
  const upToDate = standbyLight({ connected: s.connected, behind: s.behind, lastAckAt: s.lastAckAt }, now) === 'green';
  let advice: string | null = null;
  if (!seen && !s.connected && now - startedAt >= SELF_TEST_WAIT_MS) {
    advice = 'This network may block devices from seeing each other (common on venue and guest WiFi). Use the phone’s hotspot instead.';
  } else if (seen && !s.connected && now - startedAt >= SELF_TEST_WAIT_MS / 2) {
    advice = 'The phone can be seen but cannot connect: probably the Windows firewall. See the setup checklist.';
  }
  return { seen: seen || s.connected, connected: s.connected, upToDate, advice };
}
