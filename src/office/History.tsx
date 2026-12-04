// Who changed what, and the shop's backups. On the shop's server this reads the full history from the
// command journal (never trimmed) and lists the daily backups; in the demo it shows this browser's log.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AuditEntryT, BackupsResponseT } from '../contract';
import { onShift, type LedgerState } from '../ledger';
import { useSharedLedger, type Shared } from '../shared';
import { Pill, fmtTime, type ViewProps } from '../ui';
import './history.css';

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
  const [result, setResult] = useState<{ version: number; status: 'loading' | 'ok' | 'error' }>();
  const status = result?.version === live.version ? result.status : 'loading';
  const [error, setError] = useState('');
  const [retryBefore, setRetryBefore] = useState<number | null>(null);
  const request = useRef({ id: 0 });

  const load = useCallback(
    (before: number | null) => {
      const id = ++request.current.id;
      return live.api.audit(before).then(
        (r) => {
          if (id !== request.current.id) return;
          setRows((old) => (before == null ? r.entries : [...old, ...r.entries]));
          setNext(r.next);
          setResult({ version: live.version, status: 'ok' });
        },
        (e: unknown) => {
          if (id !== request.current.id) return;
          setRetryBefore(before);
          setError(e instanceof Error ? e.message : String(e));
          setResult({ version: live.version, status: 'error' });
        },
      );
    },
    [live.api, live.version],
  );
  // Reload from the top whenever someone saves a change.
  useEffect(() => {
    const active = request.current;
    void load(null);
    return () => { ++active.id; };
  }, [load]);

  const requestPage = (before: number | null) => {
    setResult({ version: live.version, status: 'loading' });
    void load(before);
  };

  return (
    <section className="panel stack history-panel" style={{ gap: 8 }}>
      <h2>History</h2>
      <p className="small muted">Every change saved on the shop's server, newest first. Search and staff filters apply to loaded entries. Show older to include earlier changes.</p>
      {status === 'error' && (
        <div className="row" style={{ gap: 8 }}>
          <Pill tone="bad">Couldn't load</Pill>
          <span className="small" role="alert">{error}</span>
          <button className="btn small" onClick={() => requestPage(retryBefore)}>
            Try again
          </button>
        </div>
      )}
      {status === 'loading' && <p className="small muted" role="status">Loading history…</p>}
      {status === 'ok' && rows.length === 0 && <p className="muted">Nothing saved yet.</p>}
      <HistoryList shared entries={rows.map((e) => ({
        key: e.version, at: e.at, staffKey: e.staffId ?? 'shop-site', staff: e.staffName ?? 'Shop site',
        text: e.lines.length ? e.lines.join('. ') : (STEP[e.command] ?? (e.steps.length ? `Changed: ${e.steps.join(', ')}` : e.command)),
      }))} />
      {next != null && status !== 'error' && (
        <button
          className="btn small"
          style={{ alignSelf: 'start' }}
          disabled={status === 'loading'}
          onClick={() => requestPage(next)}
        >
          Show older
        </button>
      )}
    </section>
  );
}

function DemoHistory({ s }: { s: LedgerState }) {
  return (
    <section className="panel stack history-panel" style={{ gap: 8 }}>
      <h2>History</h2>
      <p className="small muted">This demo keeps the latest {s.log.length} changes in this browser. On the shop's server every change is kept for good, with who made it.</p>
      {s.log.length === 0 && <p className="muted">Nothing changed yet.</p>}
      <HistoryList entries={s.log.map((l, i) => ({
        key: `${l.at}-${i}`, at: l.at, text: l.text, staffKey: l.by ?? 'unrecorded', staff: l.by ?? 'Staff not recorded',
      }))} />
    </section>
  );
}

interface HistoryItem {
  key: string | number;
  at: string;
  text: string;
  staffKey: string;
  staff: string;
}

function HistoryList({ entries, shared = false }: { entries: HistoryItem[]; shared?: boolean }) {
  const [query, setQuery] = useState('');
  const [staff, setStaff] = useState({ id: '', name: '' });
  const [shown, setShown] = useState(50);
  const needle = query.trim().toLowerCase();
  const people = new Map(entries.map((e) => [e.staffKey, e.staff]));
  if (staff.id && !people.has(staff.id)) people.set(staff.id, staff.name);
  const matches = entries.filter((e) => (!staff.id || staff.id === e.staffKey) && (!needle || `${e.text} ${e.staff}`.toLowerCase().includes(needle)));
  const page = shared ? matches : matches.slice(0, shown);
  return (
    <>
      <div className="history-filters">
        <label className="field">Search history
          <input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setShown(50); }} />
        </label>
        <label className="field">Staff
          <select value={staff.id} onChange={(e) => {
            const id = e.target.value;
            setStaff({ id, name: people.get(id) ?? '' });
            setShown(50);
          }}>
            <option value="">All staff</option>
            {Array.from(people).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
      </div>
      {(staff.id || needle) && !matches.length && <p className="small muted">{shared ? 'No matches in the loaded entries.' : 'No matching changes.'}</p>}
      {page.length > 0 && <ul className="history-entries">{page.map((e) => (
        <li key={e.key}>
          <span className="history-detail">{e.text}</span>
          <time className="history-date" dateTime={e.at}>{fmtTime(e.at)}</time>
          <span className="history-staff">{e.staff}</span>
        </li>
      ))}</ul>}
      {!shared && matches.length > shown && <button className="btn small history-older" onClick={() => setShown(shown + 50)}>Show older</button>}
    </>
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
