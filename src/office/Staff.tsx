// Who's on the till, what each role can do, and closing out the day.
import { useSharedLedger } from '../shared';
import { useState } from 'react';
import { PERM_LABEL, ROLE_LABEL, ROLE_PERMS, addStaff, can, closeDay, daySheet, onShift, setFloat, setRole, shopDay, signIn, signOut, type Perm } from '../ledger';
import type { Role } from '../ledger';
import { Pill, ViewProps, fmtDate, fmtTime, money, now } from '../ui';
import { Head, Seg } from './kit';
import { TaxDesk } from './Tax';
import { BooksDesk } from './Books';
import { HistoryDesk } from './History';
import { ImportDesk } from './Imports';

type Tab = 'close' | 'books' | 'tax' | 'history' | 'import' | 'till' | 'staff';
const dollars = (t: string) => {
  const v = Number(t.replace(/[$,\s]/g, ''));
  return Number.isFinite(v) && t.trim() ? Math.round(v * 100) : NaN;
};

export function StaffDesk({ s, run, sub, onTabChange }: ViewProps & { sub?: string; onTabChange?: (tab: Tab) => void }) {
  const initialTab = (sub as Tab | undefined) ?? 'close';
  const [localTab, setLocalTab] = useState<Tab>(initialTab);
  const tab = onTabChange ? initialTab : localTab;
  const me = onShift(s);
  return (
    <>
      <Head title="Close and staff" sub={me ? `${me.name} is on the till (${ROLE_LABEL[me.role].toLowerCase()})` : 'Nobody signed in at the counter'} />
      <Seg value={tab} onChange={onTabChange ?? setLocalTab} options={[['close', 'Close the day'], ['books', 'Books'], ['tax', 'Sales tax'], ['history', 'History'], ['import', 'Bring records over'], ['till', 'Sign in'], ['staff', 'Staff and roles', Object.keys(s.staff.members).length]]} />
      {tab === 'close' && <CloseDay s={s} run={run} />}
      {tab === 'books' && <BooksDesk s={s} run={run} />}
      {tab === 'tax' && <TaxDesk s={s} run={run} />}
      {tab === 'history' && <HistoryDesk s={s} run={run} />}
      {tab === 'import' && <ImportDesk s={s} run={run} />}
      {tab === 'till' && <Till s={s} run={run} />}
      {tab === 'staff' && <StaffList s={s} run={run} />}
    </>
  );
}

export function Till({ s, run }: ViewProps) {
  const [pin, setPin] = useState('');
  const me = onShift(s);
  const live = useSharedLedger();
  if (live?.me)
    return (
      <section className="panel stack" style={{ gap: 10 }}>
        <h2>Signed in: {live.me.name}</h2>
        <p className="small muted">PINs are checked on the shop's server. To hand the till to someone else, sign out and they sign in with their own PIN.</p>
        <div className="row">
          <button className="btn" onClick={() => void live.signOut()}>
            Sign out
          </button>
        </div>
      </section>
    );
  return (
    <section className="panel stack" style={{ gap: 10 }}>
      <h2>{me ? `Signed in: ${me.name}` : 'Sign in at the counter'}</h2>
      <p className="small muted">Everyone signs in with their own PIN, so the history shows who rang up, bought, refunded or changed a price.</p>
      <label className="field" style={{ maxWidth: 220 }}>
        PIN
        <input type="password" inputMode="numeric" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} autoComplete="off" />
      </label>
      <div className="row" style={{ gap: 8 }}>
        <button
          className="btn primary"
          disabled={pin.length !== 4}
          onClick={() => {
            if (run((x) => signIn(x, pin, now()), 'Signed in')) setPin('');
          }}
        >
          {me ? 'Switch to this PIN' : 'Sign in'}
        </button>
        {me && (
          <button className="btn" onClick={() => run((x) => signOut(x, now()), 'Signed out')}>
            Sign out
          </button>
        )}
      </div>
      {Object.values(s.staff.members).some((m) => m.name.includes('(sample)')) && (
        <p className="small muted">Demo PINs: owner 1111, manager 2222, counter staff 3333. The real build checks PINs on the shop's server, not in the page.</p>
      )}
    </section>
  );
}

function CloseDay({ s, run }: ViewProps) {
  // The shop's day, not the UTC date: at 8 pm in Pittsburgh it is already tomorrow in UTC.
  const today = shopDay(now());
  const [date, setDate] = useState(today);
  const d = daySheet(s, date);
  const [count, setCount] = useState('');
  const [note, setNote] = useState('');
  const [float, setFloatV] = useState((s.staff.floatCents / 100).toFixed(2));
  const counted = dollars(count);
  const diff = Number.isFinite(counted) ? counted - d.expectedCashCents : null;
  const allowed = can(s, 'close_day');
  return (
    <>
      <div className="kpis">
        <div className="kpi">
          <span className="muted small">Sales</span>
          <span className="v">{money(d.salesCents)}</span>
          <span className="small muted">{d.orders} orders, plus {money(d.taxCents)} sales tax</span>
        </div>
        <div className="kpi">
          <span className="muted small">On North</span>
          <span className="v">{money(d.northCents)}</span>
          <span className="small muted">{d.northCount} charges{d.northFeesMissing ? `, ${d.northFeesMissing} fees not in yet` : ''}</span>
        </div>
        <div className="kpi">
          <span className="muted small">Cash in the drawer should be</span>
          <span className="v">{money(d.expectedCashCents)}</span>
          <span className="small muted">{money(d.floatCents)} float + {money(d.cashInCents)} in − {money(d.cashOutCents)} out</span>
        </div>
      </div>
      <section className="panel stack" style={{ gap: 10 }}>
        <div className="spread">
          <h2>Close out {date === today ? 'today' : fmtDate(`${date}T12:00:00`)}</h2>
          {d.closed && <Pill tone="good">Closed by {d.closed.by}</Pill>}
        </div>
        <label className="field" style={{ maxWidth: 220 }}>
          Day
          <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value || today)} />
        </label>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Cash</th>
                <th>Amount</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Float to start the day</td>
                <td>{money(d.floatCents)}</td>
              </tr>
              {d.cashIn.map((x, i) => (
                <tr key={`i${i}`}>
                  <td>{x.what}</td>
                  <td>+{money(x.cents)}</td>
                </tr>
              ))}
              {d.cashOut.map((x, i) => (
                <tr key={`o${i}`}>
                  <td>{x.what}</td>
                  <td>−{money(x.cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {d.closed ? (
          <p className="small">
            Counted {money(d.closed.countedCashCents)} at {fmtTime(d.closed.at)}, {d.closed.overShortCents === 0 ? 'even' : `${d.closed.overShortCents > 0 ? 'over' : 'short'} ${money(Math.abs(d.closed.overShortCents))}`}
            {d.closed.note ? `: ${d.closed.note}` : ''}.
          </p>
        ) : (
          <>
            <div className="fields">
              <label className="field">
                Cash counted in the drawer ($)
                <input inputMode="decimal" value={count} onChange={(e) => setCount(e.target.value)} />
                {diff !== null && <span className="small">{diff === 0 ? 'Even.' : `${diff > 0 ? 'Over' : 'Short'} ${money(Math.abs(diff))}.`}</span>}
              </label>
              <label className="field">
                Note {diff ? '(needed when it is off)' : '(optional)'}
                <input value={note} onChange={(e) => setNote(e.target.value)} />
              </label>
            </div>
            <button className="btn primary" style={{ alignSelf: 'start' }} disabled={!allowed} onClick={() => run((x) => closeDay(x, { date, countedCashCents: counted, note, at: now() }), 'Day closed')}>
              Close the day
            </button>
            {!allowed && <p className="small muted">A manager or the owner closes out the day. Sign in with their PIN.</p>}
          </>
        )}
        <p className="small muted">Check the North total against North's own batch report. Once North reporting is connected, Depot matches each charge and fills in the fees.</p>
      </section>
      <section className="panel stack" style={{ gap: 8 }}>
        <h2>Past closes</h2>
        {s.staff.closes.length === 0 && <p className="muted">No days closed yet.</p>}
        <div className="list">
          {s.staff.closes.slice(0, 10).map((c) => (
            <div className="list-row small" key={c.id}>
              <span className="grow">
                {fmtDate(`${c.date}T12:00:00`)} · {c.by}
                {c.note ? ` · ${c.note}` : ''}
              </span>
              <span>North {money(c.northCents)}</span>
              {c.overShortCents === 0 ? <Pill tone="good">Even</Pill> : <Pill tone="warn">{c.overShortCents > 0 ? 'Over' : 'Short'} {money(Math.abs(c.overShortCents))}</Pill>}
            </div>
          ))}
        </div>
        <div className="row" style={{ gap: 8, alignItems: 'end', flexWrap: 'wrap' }}>
          <label className="field" style={{ maxWidth: 200 }}>
            Drawer float ($)
            <input inputMode="decimal" value={float} onChange={(e) => setFloatV(e.target.value)} />
          </label>
          <button className="btn" onClick={() => run((x) => setFloat(x, dollars(float), now()), 'Float saved')}>
            Save float
          </button>
        </div>
      </section>
    </>
  );
}

function StaffList({ s, run }: ViewProps) {
  const [f, setF] = useState({ name: '', role: 'clerk' as Role, pin: '' });
  const list = Object.values(s.staff.members).sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
  const perms = Object.keys(PERM_LABEL) as Perm[];
  return (
    <>
      <section className="panel">
        <h2>Staff</h2>
        {list.length === 0 && <p className="muted">No staff yet. The first person added becomes the owner.</p>}
        <div className="list">
          {list.map((m) => (
            <div className="list-row" key={m.id}>
              <span className="grow">
                <b>{m.name}</b>
                {s.staff.onShift === m.id ? <span className="small muted"> · on the till</span> : null}
              </span>
              <select value={m.role} disabled={!m.active} onChange={(e) => run((x) => setRole(x, m.id, e.target.value as Role, true, now()), 'Role changed')}>
                {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </option>
                ))}
              </select>
              <button className="btn small" onClick={() => run((x) => setRole(x, m.id, m.role, !m.active, now()), m.active ? 'Taken off the list' : 'Back on the list')}>
                {m.active ? 'Remove' : 'Bring back'}
              </button>
            </div>
          ))}
        </div>
      </section>
      <section className="panel stack" style={{ gap: 10 }}>
        <h2>Add someone</h2>
        <div className="fields">
          <label className="field">
            Name
            <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          </label>
          <label className="field">
            Role
            <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>
              {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            4-digit PIN
            <input type="password" inputMode="numeric" maxLength={4} value={f.pin} onChange={(e) => setF({ ...f, pin: e.target.value.replace(/\D/g, '') })} autoComplete="off" />
          </label>
        </div>
        <button
          className="btn primary"
          style={{ alignSelf: 'start' }}
          onClick={() => {
            if (run((x) => addStaff(x, { ...f, at: now() }).state, `${f.name} added`)) setF({ name: '', role: 'clerk', pin: '' });
          }}
        >
          Add to staff
        </button>
      </section>
      <section className="panel">
        <h2>Who can do what</h2>
        <p className="small muted">A sample split. Tell us how the shop wants it and it changes here.</p>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Can</th>
                {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                  <th key={r}>{ROLE_LABEL[r]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {perms.map((p) => (
                <tr key={p}>
                  <td>{PERM_LABEL[p]}</td>
                  {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                    <td key={r}>{ROLE_PERMS[r].includes(p) ? 'Yes' : '—'}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

/** Small line in the side nav: who's on the till. */
export function OnTill({ s, onOpen }: { s: ViewProps['s']; onOpen: () => void }) {
  const me = onShift(s);
  if (Object.keys(s.staff.members).length === 0) return null;
  return (
    <button className="on-till" onClick={onOpen}>
      <span className="small muted">On the till</span>
      <b>{me ? me.name : 'Nobody, sign in'}</b>
    </button>
  );
}

