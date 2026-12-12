import { BatteryWarning, Smartphone } from 'lucide-react';
import { Tooltip, DANGER, SUCCESS, WARNING, alpha, useNow } from '../ui';
import { useBattery, useLink } from '../state/useLink';
import { batteryBanner, standbyLight, type Light } from '../lib/standby';

/**
 * The laptop's two standby signals (Phase 8): a light in the bar saying
 * whether the phone holds the latest, and a banner when the battery is low.
 *
 * Both only inform. Neither is ever modal or in the way of a tap: the service
 * that started this phase ended because the laptop died, and a till that
 * stopped itself to warn about dying would have ended it sooner.
 */

const LIGHT_COLOR: Record<Light, string> = { green: SUCCESS, amber: WARNING, red: DANGER };

const LIGHT_TEXT: Record<Light, string> = {
  green: 'Standby phone is up to date',
  amber: 'Standby phone is connected but behind',
  red: 'No standby phone connected',
};

/**
 * Shown only once a phone is paired. A laptop that has never paired looks and
 * behaves exactly as it did before the phase, with no red light nagging about
 * a phone nobody set up.
 */
export function StandbyLight() {
  const { view, status } = useLink();
  const now = useNow(1_000);
  if (!view || view.isMobile || view.role !== 'till' || !view.paired) return null;
  const light = standbyLight(
    { connected: status?.connected ?? false, behind: status?.behind ?? false, lastAckAt: status?.lastAckAt ?? null },
    now,
  );
  const color = LIGHT_COLOR[light];
  return (
    <Tooltip label={`${LIGHT_TEXT[light]}${view.peerName ? ` (${view.peerName})` : ''}`}>
      <span
        className="flex items-center gap-[7px] h-[36px] px-[11px] rounded-[10px] shrink-0"
        style={{ background: alpha(color, 0.12), border: `1px solid ${alpha(color, 0.34)}`, color }}
        data-standby-light={light}
        aria-label={LIGHT_TEXT[light]}
      >
        <Smartphone size={16} strokeWidth={2.3} />
        <span
          className="block rounded-full"
          style={{ width: 9, height: 9, background: color, boxShadow: `0 0 8px ${alpha(color, 0.8)}` }}
        />
      </span>
    </Tooltip>
  );
}

/**
 * The low-battery banner. Fixed along the bottom, and `pointer-events: none`
 * on everything: it sits over the screen but never catches a tap.
 */
export function BatteryBanner() {
  const { view, status } = useLink();
  const enabled = !!view && !view.isMobile;
  const reading = useBattery(enabled);
  const now = useNow(1_000);
  if (!enabled) return null;
  const level = batteryBanner(reading, view.batteryWarn, view.batteryUrgent);
  if (level === 'none' || !reading) return null;

  const urgent = level === 'urgent';
  const color = urgent ? DANGER : WARNING;
  const light = standbyLight(
    { connected: status?.connected ?? false, behind: status?.behind ?? false, lastAckAt: status?.lastAckAt ?? null },
    now,
  );
  const standbyLine = !view.paired
    ? 'No standby phone is paired.'
    : light === 'green' ? 'Standby is up to date.' : 'Standby is NOT up to date.';

  return (
    <div
      className="fixed inset-x-0 bottom-[14px] z-[200] flex justify-center"
      style={{ pointerEvents: 'none' }}
      role="status"
      aria-live="polite"
      data-battery-banner={level}
    >
      <div
        className="flex items-center gap-[10px] px-[16px] py-[10px] rounded-[12px] text-[15px] font-bold"
        style={{
          pointerEvents: 'none',
          background: urgent ? alpha(DANGER, 0.92) : 'rgba(24,24,27,0.94)',
          border: `1px solid ${alpha(color, 0.7)}`,
          color: urgent ? '#fff' : color,
          boxShadow: '0 8px 28px rgba(0,0,0,0.45)',
        }}
      >
        <BatteryWarning size={20} />
        <span>Battery {reading.percent}%. Open Hot Dads on the phone.</span>
        {urgent && <span className="font-semibold">{standbyLine}</span>}
      </div>
    </div>
  );
}
