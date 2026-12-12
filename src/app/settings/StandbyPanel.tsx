import { useEffect, useState } from 'react';
import { Check, Link2, Smartphone, Unlink, X } from 'lucide-react';
import {
  Button, ConfirmDialog, NumberStepper, SettingRow, DANGER, SUCCESS, WARNING, alpha, useNow,
} from '../ui';
import {
  cancelPairing, setLinkSettings, startPairing, unpair,
} from '../../db/link-client';
import { useLink } from '../state/useLink';
import { selfTest, standbyLight } from '../lib/standby';

/**
 * Settings → Standby phone (Phase 8A). The laptop's half of the standby link:
 * pair, unpair, who is paired and when it last confirmed, the low-battery
 * thresholds, and a self-test that says in plain words what is wrong.
 *
 * The full setup steps for the owner are in docs/STANDBY-SETUP.md.
 */
export function StandbyPanel() {
  const { view, status, refresh } = useLink();
  const now = useNow(1_000);
  const [testStartedAt, setTestStartedAt] = useState<number | null>(null);
  const [confirmUnpair, setConfirmUnpair] = useState(false);

  // Reading the panel starts the self-test clock, so its advice is about
  // now and not about the moment the program opened.
  useEffect(() => { setTestStartedAt(Date.now()); }, []);

  if (!view) {
    return (
      <SettingRow
        title="Standby phone"
        description="Only available in the installed program."
      />
    );
  }

  const pairingOpen = !!status?.pairingCode && (status.pairingExpiresAt ?? 0) > now;
  const secondsLeft = pairingOpen ? Math.max(0, Math.ceil(((status?.pairingExpiresAt ?? 0) - now) / 1000)) : 0;
  const light = standbyLight(
    { connected: status?.connected ?? false, behind: status?.behind ?? false, lastAckAt: status?.lastAckAt ?? null },
    now,
  );
  const test = selfTest(
    {
      peerSeenAt: status?.peerSeenAt ?? null,
      connected: status?.connected ?? false,
      behind: status?.behind ?? false,
      lastAckAt: status?.lastAckAt ?? null,
    },
    testStartedAt ?? now,
    now,
  );

  const setThreshold = async (key: 'batteryWarn' | 'batteryUrgent', value: number) => {
    try {
      await setLinkSettings({ [key]: value });
      await refresh();
    } catch {
      // outside Tauri; nothing to store
    }
  };

  return (
    <SettingRow
      title="Standby phone"
      description="A phone that keeps a live copy of the till over the stall’s WiFi, so a dead laptop never takes the board with it. Best on the phone’s own hotspot. Setup steps: docs/STANDBY-SETUP.md."
      control={
        view.paired ? (
          <Button variant="secondary" icon={<Unlink size={16} />} onClick={() => setConfirmUnpair(true)}>
            Unpair
          </Button>
        ) : pairingOpen ? (
          <Button variant="secondary" icon={<X size={16} />} onClick={() => { cancelPairing().catch(() => {}); }}>
            Cancel
          </Button>
        ) : (
          <Button variant="primary" icon={<Link2 size={16} />} onClick={() => { startPairing().catch(() => {}); }}>
            Pair
          </Button>
        )
      }
    >
      {pairingOpen && !view.paired && (
        <div className="flex flex-col items-center gap-[6px] py-[10px]">
          <p className="text-[14px] text-[var(--app-text-secondary)]">On the phone, open Hot Dads and type:</p>
          <p className="text-[48px] font-bold tracking-[12px] text-[var(--app-text)]" data-pairing-code>
            {status?.pairingCode}
          </p>
          <p className="text-[13px] text-[var(--app-text-muted)]">Open for {secondsLeft} s more</p>
        </div>
      )}

      {view.paired && (
        <div className="flex flex-col gap-[12px]">
          <div className="flex items-center gap-[10px]">
            <Smartphone size={18} className="text-[var(--app-text-muted)]" />
            <span className="text-[15px] font-semibold text-[var(--app-text)]">{view.peerName ?? 'Phone'}</span>
            <span className="text-[13px] text-[var(--app-text-muted)]">
              {status?.lastAckAt ? `last confirmed ${new Date(status.lastAckAt).toLocaleTimeString()}` : 'not confirmed yet'}
            </span>
            <span
              className="ml-auto text-[13px] font-bold px-[9px] py-[3px] rounded-full"
              style={{
                color: light === 'green' ? SUCCESS : light === 'amber' ? WARNING : DANGER,
                background: alpha(light === 'green' ? SUCCESS : light === 'amber' ? WARNING : DANGER, 0.14),
              }}
            >
              {light === 'green' ? 'Up to date' : light === 'amber' ? 'Behind' : 'Not connected'}
            </span>
          </div>

          <div className="flex flex-wrap gap-[8px]" data-self-test>
            <Check3 ok={test.seen} label="Phone seen on network" />
            <Check3 ok={test.connected} label="Connected" />
            <Check3 ok={test.upToDate} label="Up to date" />
          </div>
          {test.advice && (
            <p className="text-[14px] leading-[20px]" style={{ color: WARNING }}>{test.advice}</p>
          )}
        </div>
      )}

      {!view.paired && !pairingOpen && status?.error && (
        <p className="text-[13px] leading-[19px]" style={{ color: WARNING }}>{status.error}</p>
      )}

      <div className="flex flex-wrap items-center gap-x-[22px] gap-y-[10px] mt-[14px] pt-[14px] border-t border-[var(--app-border)]">
        <span className="text-[14px] text-[var(--app-text-secondary)]">Low-battery banner, on battery:</span>
        <label className="flex items-center gap-[8px] text-[14px] text-[var(--app-text)]">
          warn at
          <NumberStepper value={view.batteryWarn} min={5} max={60} onChange={v => setThreshold('batteryWarn', v)} />
          %
        </label>
        <label className="flex items-center gap-[8px] text-[14px] text-[var(--app-text)]">
          red at
          <NumberStepper value={view.batteryUrgent} min={2} max={50} onChange={v => setThreshold('batteryUrgent', v)} />
          %
        </label>
      </div>

      <ConfirmDialog
        open={confirmUnpair}
        onCancel={() => setConfirmUnpair(false)}
        onConfirm={async () => {
          setConfirmUnpair(false);
          try { await unpair(); } catch { /* outside Tauri */ }
          await refresh();
        }}
        title="Unpair the phone?"
        description="The phone stops receiving the till’s data. It keeps the copy it has. Pairing again takes a new code."
        confirmLabel="Unpair"
        cancelLabel="Keep paired"
        destructive
      />
    </SettingRow>
  );
}

function Check3({ ok, label }: { ok: boolean; label: string }) {
  const color = ok ? SUCCESS : 'var(--app-text-muted)';
  return (
    <span
      className="flex items-center gap-[6px] h-[30px] px-[11px] rounded-full text-[13px] font-semibold"
      style={{ color, border: `1px solid ${ok ? alpha(SUCCESS, 0.4) : 'var(--app-border)'}` }}
    >
      {ok ? <Check size={14} /> : <X size={14} />}
      {label}
    </span>
  );
}
