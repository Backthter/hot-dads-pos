import { useState } from 'react';
import { Link2, Loader2, Wifi, WifiOff } from 'lucide-react';
import { Button, PRIMARY, SUCCESS, WARNING, alpha } from '../ui';
import { enterPairingCode } from '../../db/link-client';
import { useLink } from '../state/useLink';

/**
 * The phone's first screen, until it is paired and holds the till's data.
 *
 * Temporary, like everything in this folder: the owner will design the phone's
 * screens later. It does the least that gets a phone from installed to
 * mirroring: find the laptop, take the six digits, wait for the first snapshot.
 */
export function PairingScreen() {
  const { view, status, refresh } = useLink();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const paired = view?.paired ?? false;
  const laptop = status?.tillInRange ?? null;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await enterPairingCode(code);
      setCode('');
      await refresh();
    } catch (e) {
      setError(typeof e === 'string' ? e : 'Pairing failed. Try again.');
    }
    setBusy(false);
  };

  if (paired) {
    return (
      <Centered>
        <Loader2 size={40} className="animate-spin" style={{ color: PRIMARY }} />
        <h1 className="text-[24px] font-bold text-[var(--app-text)] text-center">
          Paired with {view?.peerName ?? 'the laptop'}
        </h1>
        <p className="text-[16px] text-[var(--app-text-secondary)] text-center leading-[23px]">
          {status?.connected
            ? 'Connected. Receiving the till’s data…'
            : 'Waiting for the laptop. Keep both on the same WiFi, with Hot Dads open on the laptop.'}
        </p>
        {status?.error && !status.connected && (
          <p className="text-[14px] text-center" style={{ color: WARNING }}>{status.error}</p>
        )}
      </Centered>
    );
  }

  return (
    <Centered>
      <Link2 size={40} style={{ color: PRIMARY }} />
      <h1 className="text-[26px] font-bold text-[var(--app-text)] text-center">Pair with the laptop</h1>
      <p className="text-[16px] text-[var(--app-text-secondary)] text-center leading-[23px]">
        On the laptop: Settings → Standby phone → Pair. Type the six digits it shows.
      </p>

      <div
        className="flex items-center gap-[9px] px-[13px] py-[9px] rounded-[11px] text-[15px] font-semibold"
        style={{
          color: laptop ? SUCCESS : WARNING,
          background: alpha(laptop ? SUCCESS : WARNING, 0.12),
          border: `1px solid ${alpha(laptop ? SUCCESS : WARNING, 0.3)}`,
        }}
      >
        {laptop ? <Wifi size={18} /> : <WifiOff size={18} />}
        {laptop ? `Found ${laptop}` : 'Looking for the laptop on this WiFi…'}
      </div>

      <input
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={code}
        onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
        onKeyDown={e => { if (e.key === 'Enter' && code.length === 6) submit(); }}
        placeholder="000000"
        aria-label="Pairing code"
        className="w-full max-w-[280px] bg-[var(--app-surface)] text-[var(--app-text)] text-center text-[36px] tracking-[10px] rounded-[14px] px-4 py-3 focus:outline-none border border-[var(--app-border)]"
      />
      <Button variant="primary" size="lg" block disabled={code.length !== 6 || busy} onClick={submit}>
        {busy ? 'Pairing…' : 'Pair'}
      </Button>
      {error && <p className="text-[15px] text-center leading-[21px]" style={{ color: WARNING }}>{error}</p>}
      <p className="text-[13px] text-[var(--app-text-muted)] text-center leading-[19px]">
        Best on the phone’s own hotspot, with mobile data off. Venue WiFi often blocks devices from seeing each other.
      </p>
    </Centered>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center gap-[16px] px-[24px] py-[32px] max-w-[460px] mx-auto w-full">
      {children}
    </div>
  );
}
