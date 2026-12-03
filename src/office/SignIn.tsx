// Staff sign-in for the shared ledger: a PIN checked on the shop's server, never in the page.
import { useState } from 'react';

export function StaffSignIn({ onSignIn }: { onSignIn: (pin: string) => Promise<boolean> }) {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (pin.length < 4 || busy) return;
    setBusy(true);
    const ok = await onSignIn(pin);
    setBusy(false);
    if (!ok) setPin('');
  };
  return (
    <main className="wrap" style={{ paddingBlock: 32 }}>
      <section className="panel stack" style={{ gap: 12, maxWidth: 360, marginInline: 'auto' }} aria-label="Staff sign-in">
        <h2>Sign in to the back office</h2>
        <p className="small muted">Use your own PIN, so the history shows who rang up, bought, refunded or changed a price.</p>
        <form
          className="stack"
          style={{ gap: 10 }}
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <label className="field">
            PIN
            <input type="password" inputMode="numeric" autoComplete="off" maxLength={8} value={pin} autoFocus onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
          </label>
          <button className="btn primary big" type="submit" disabled={pin.length < 4 || busy}>
            {busy ? 'Checking' : 'Sign in'}
          </button>
        </form>
        <p className="small muted">Forgot your PIN? The owner sets a new one.</p>
      </section>
    </main>
  );
}

export function Connecting() {
  return (
    <main className="wrap" style={{ paddingBlock: 32 }}>
      <section className="panel" aria-busy="true">
        <p className="muted">Connecting to the shop's ledger.</p>
      </section>
    </main>
  );
}
