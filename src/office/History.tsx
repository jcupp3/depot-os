// Who changed what, and the shop's backups. On the shop's server this reads the full history from the
// command journal (never trimmed) and lists the daily backups; in the demo it shows this browser's log.
import { useCallback, useEffect, useState } from 'react';
import type { AuditEntryT, BackupsResponseT } from '../contract';
import { onShift, type LedgerState } from '../ledger';
import { useSharedLedger, type Shared } from '../shared';
import { Pill, fmtTime, type ViewProps } from '../ui';

const STEP: Record<string, string> = {
  'order.pay': 'Card charge on North',
  'lounge.join': 'Lounge sign-up',
};

export function HistoryDesk({ s }: ViewProps) {
  const live = useSharedLedger();
  const me = live?.me ?? onShift(s) ?? null;
  const role = me?.role;
  if (live && role === 'clerk') return <p className="panel muted">The owner or a manager can see the history.</p>;
  return (
    <>
      {live ? <LiveHistory live={live} /> : <DemoHistory s={s} />}
      {role === 'owner' || !live ? <Backups s={s} live={live} /> : null}
    </>
  );
}

function LiveHistory({ live }: { live: Shared }) {
  const [rows, setRows] = useState<AuditEntryT[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [status, setStatus] = useState<'loading' | 'ok' | 'error'>('loading');
  const [error, setError] = useState('');

  const load = useCallback(
    (before: number | null) =>
      live.api.audit(before).then(
        (r) => {
          setRows((old) => (before == null ? r.entries : [...old, ...r.entries]));
          setNext(r.next);
          setStatus('ok');
        },
        (e: unknown) => {
          setError(e instanceof Error ? e.message : String(e));
          setStatus('error');
        },
      ),
    [live.api],
  );
  // Reload from the top whenever someone saves a change.
  const { version } = live;
  useEffect(() => {
    let gone = false;
    live.api.audit(null).then(
      (r) => {
        if (gone) return;
        setRows(r.entries);
        setNext(r.next);
        setStatus('ok');
      },
      (e: unknown) => {
        if (gone) return;
        setError(e instanceof Error ? e.message : String(e));
        setStatus('error');
      },
    );
    return () => {
      gone = true;
    };
  }, [live.api, version]);

  return (
    <section className="panel stack" style={{ gap: 8 }}>
      <h2>History</h2>
      <p className="small muted">Every change saved on the shop's server, newest first, with who was signed in. Nothing here can be edited or deleted.</p>
      {status === 'error' && (
        <div className="row" style={{ gap: 8 }}>
          <Pill tone="bad">Couldn't load</Pill>
          <span className="small">{error}</span>
          <button
            className="btn small"
            onClick={() => {
              setStatus('loading');
              void load(null);
            }}
          >
            Try again
          </button>
        </div>
      )}
      {status !== 'error' && rows.length === 0 && <p className="muted">{status === 'loading' ? 'Loading…' : 'Nothing saved yet.'}</p>}
      <div className="list">
        {rows.map((e) => (
          <div className="list-row small" key={e.version} style={{ alignItems: 'start' }}>
            <span className="muted" style={{ minWidth: 120 }}>
              {fmtTime(e.at)}
            </span>
            <span className="grow">{e.lines.length ? e.lines.join('. ') : (STEP[e.command] ?? (e.steps.length ? `Changed: ${e.steps.join(', ')}` : e.command))}</span>
            <span className="muted">{e.staffName ?? 'Shop site'}</span>
          </div>
        ))}
      </div>
      {next != null && (
        <button
          className="btn small"
          style={{ alignSelf: 'start' }}
          disabled={status === 'loading'}
          onClick={() => {
            setStatus('loading');
            void load(next);
          }}
        >
          Show older
        </button>
      )}
    </section>
  );
}

function DemoHistory({ s }: { s: LedgerState }) {
  const [shown, setShown] = useState(50);
  return (
    <section className="panel stack" style={{ gap: 8 }}>
      <h2>History</h2>
      <p className="small muted">This demo keeps the latest {s.log.length} changes in this browser. On the shop's server every change is kept for good, with who made it.</p>
      {s.log.length === 0 && <p className="muted">Nothing changed yet.</p>}
      <div className="list">
        {s.log.slice(0, shown).map((l, i) => (
          <div className="list-row small" key={`${l.at}${i}`}>
            <span className="muted" style={{ minWidth: 120 }}>
              {fmtTime(l.at)}
            </span>
            <span className="grow">{l.text}</span>
            <span className="muted">{l.by ?? ''}</span>
          </div>
        ))}
      </div>
      {shown < s.log.length && (
        <button className="btn small" style={{ alignSelf: 'start' }} onClick={() => setShown(shown + 50)}>
          Show older
        </button>
      )}
    </section>
  );
}

/** The demo has no server, so its copy is built here from this browser's ledger, in the same file format. */
function downloadDemo(s: LedgerState) {
  const takenAt = new Date().toISOString();
  const blob = new Blob([JSON.stringify({ app: 'depot-os', kind: 'ledger', takenAt, version: s.seq, state: s }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `depot-ledger-${takenAt.slice(0, 10)}-demo.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function Backups({ s, live }: { s: LedgerState; live: Shared | null }) {
  const [list, setList] = useState<BackupsResponseT | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const api = live?.api;
  useEffect(() => {
    if (!api) return;
    api.backups().then(setList, (e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [api]);

  if (!live)
    return (
      <section className="panel stack" style={{ gap: 8 }}>
        <h2>Backups</h2>
        <p className="small muted">
          On the shop's server, a copy of the whole ledger is saved every day and the last 30 are kept. The owner downloads any of them here. This demo can download what is in this browser.
        </p>
        <button className="btn" style={{ alignSelf: 'start' }} onClick={() => downloadDemo(s)}>
          Download a copy
        </button>
      </section>
    );

  return (
    <section className="panel stack" style={{ gap: 8 }}>
      <div className="spread">
        <h2>Backups</h2>
        <a className="btn" href="/api/export">
          Download the ledger now
        </a>
      </div>
      <p className="small muted">
        A copy of the whole ledger is saved on the server every day. The last {list?.keep ?? 30} are kept. Keep a downloaded copy somewhere safe each month, and send one to the accountant at year end.
      </p>
      {error && <p className="small">{error}</p>}
      {list && list.backups.length === 0 && <p className="muted">No backups yet. The first one is taken within an hour of the server starting.</p>}
      <div className="list">
        {list?.backups.map((b) => (
          <div className="list-row small" key={b.id}>
            <span className="grow">
              {fmtTime(b.takenAt)} · {b.reason === 'nightly' ? 'Daily' : 'Taken by hand'}
            </span>
            <a className="btn small" href={`/api/backups/${encodeURIComponent(b.id)}`}>
              Download
            </a>
          </div>
        ))}
      </div>
      <button
        className="btn small"
        style={{ alignSelf: 'start' }}
        disabled={busy}
        onClick={() => {
          setBusy(true);
          live.api
            .takeBackup()
            .then(setList, (e: unknown) => setError(e instanceof Error ? e.message : String(e)))
            .finally(() => setBusy(false));
        }}
      >
        {busy ? 'Saving…' : 'Take a backup now'}
      </button>
    </section>
  );
}
