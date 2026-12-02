// Customers, the membership lounge and store credit.
import { useState } from 'react';
import { MarketingDesk, ReachPanel } from './Marketing';
import { guarded } from '../ledger/staff';
import { orderTotal } from '../ledger/ledger';
import { addCustomer, adjustCredit, checkIn, checkedInToday, customerStats } from '../ledger/customers';
import { defaultPlan, enroll, planOf, pointsOf, renewalsDue } from '../ledger/membership';
import { MemberPanel, ProgramView, RenewalsView } from './Membership';
import type { LedgerState } from '../ledger/types';
import { Money, Pill, ViewProps, fmtDate, fmtTime, money, now } from '../ui';
import type { Go, Nav } from '../BackOffice';
import { Head, Seg } from './kit';

type Props = ViewProps & { go: Go; nav: Nav };

/** Attach a customer to a sale, so member price, points and store credit follow them. */
export function CustomerPicker({ s, value, onChange }: { s: LedgerState; value: string | null; onChange: (id: string | null) => void }) {
  const list = Object.values(s.customers).sort((a, b) => Number(b.member) - Number(a.member) || a.name.localeCompare(b.name));
  const c = value ? s.customers[value] : undefined;
  return (
    <label className="field">
      Customer
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">Walk-in (no account)</option>
        {list.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
            {x.member ? ' · member' : ''}
            {x.creditCents ? ` · ${money(x.creditCents)} credit` : ''}
          </option>
        ))}
      </select>
      {c && (
        <span className="small muted">
          {c.member ? `${planOf(s, c)?.name ?? 'Member'} since ${fmtDate(c.memberSince ?? now())}. ` : 'Not a member. '}
          {pointsOf(s, c.id).left} points
          {c.creditCents ? `, ${money(c.creditCents)} store credit` : ''}.
        </span>
      )}
    </label>
  );
}

export function Customers({ s, run, nav }: Props) {
  const [tab, setTab] = useState<'lounge' | 'members' | 'all' | 'renew' | 'program' | 'messages'>((nav.sub as 'lounge') ?? 'lounge');
  const [open, setOpen] = useState<string | null>(nav.pid ?? null);
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [nc, setNc] = useState({ name: '', contact: '', member: true });
  const all = Object.values(s.customers).sort((a, b) => a.name.localeCompare(b.name));
  const here = checkedInToday(s);
  const t = q.trim().toLowerCase();
  const shown = (tab === 'lounge' ? here : tab === 'members' ? all.filter((c) => c.member) : all).filter((c) => !t || c.name.toLowerCase().includes(t));
  const notHere = all.filter((c) => c.member && !here.includes(c) && (!t || c.name.toLowerCase().includes(t)));

  const due = renewalsDue(s, now().slice(0, 10));
  if (open && s.customers[open]) return <CustomerCard s={s} run={run} id={open} onClose={() => setOpen(null)} />;

  return (
    <>
      <Head
        title="Customers"
        sub={`${all.filter((c) => c.member).length} members · ${here.length} here today${due.length ? ` · ${due.length} to renew` : ''}`}
        action={
          <button className="btn primary" onClick={() => setAdding(!adding)}>
            Add customer
          </button>
        }
      />
      {adding && (
        <section className="panel stack" style={{ gap: 10 }}>
          <div className="fields">
            <label className="field">
              Name
              <input value={nc.name} onChange={(e) => setNc({ ...nc, name: e.target.value })} placeholder="First name and last initial" />
            </label>
            <label className="field">
              Phone or email (optional)
              <input value={nc.contact} onChange={(e) => setNc({ ...nc, contact: e.target.value })} />
            </label>
          </div>
          <label className="check">
            <input type="checkbox" checked={nc.member} onChange={(e) => setNc({ ...nc, member: e.target.checked })} /> Member{defaultPlan(s) ? ` on ${defaultPlan(s)!.name}` : ''}
          </label>
          <button
            className="btn primary big"
            onClick={() => {
              const plan = defaultPlan(s);
              const ok = run((x) => {
                const r = addCustomer(x, { name: nc.name, contact: nc.contact, member: nc.member, at: now() });
                return nc.member && plan ? enroll(r.state, r.customerId, plan.id, now()) : r.state;
              }, `${nc.name} added`);
              if (ok) {
                setAdding(false);
                setNc({ name: '', contact: '', member: true });
              }
            }}
          >
            Save customer
          </button>
        </section>
      )}
      <Seg value={tab} onChange={setTab} options={[['lounge', 'Lounge today', here.length], ['members', 'Members'], ['all', 'Everyone'], ['renew', 'Renewals', due.length], ['messages', 'Messages', Object.values(s.marketing.campaigns).filter((c) => c.status === 'draft').length], ['program', 'Program']]} />
      {tab === 'messages' && <MarketingDesk s={s} run={run} />}
      {tab === 'program' && <ProgramView s={s} run={run} />}
      {tab === 'renew' && <RenewalsView s={s} run={run} onOpen={setOpen} />}
      {tab !== 'program' && tab !== 'renew' && tab !== 'messages' && (
        <>
      <label className="field">
        Find a customer
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name" autoComplete="off" />
      </label>
      <section className="panel flush">
        <div className="list">
          {shown.length === 0 && <p className="muted" style={{ padding: 16 }}>{tab === 'lounge' ? 'Nobody checked in yet today.' : 'No customers match.'}</p>}
          {shown.map((c) => {
            return (
              <button className="list-row tap" key={c.id} onClick={() => setOpen(c.id)}>
                <span className="avatar" aria-hidden="true">{c.name.slice(0, 1)}</span>
                <span className="grow">
                  <b>{c.name}</b>
                  <span className="small muted" style={{ display: 'block' }}>
                    {c.visits.length} visits · {pointsOf(s, c.id).left} points{c.creditCents ? ` · ${money(c.creditCents)} credit` : ''}
                  </span>
                </span>
                {c.member ? <Pill tone="gold">{planOf(s, c)?.name ?? 'Member'}</Pill> : <Pill>Guest</Pill>}
              </button>
            );
          })}
        </div>
      </section>
      {tab === 'lounge' && notHere.length > 0 && (
        <section className="panel">
          <h2>Check someone in</h2>
          <div className="list">
            {notHere.map((c) => (
              <div className="list-row" key={c.id}>
                <span className="avatar" aria-hidden="true">{c.name.slice(0, 1)}</span>
                <span className="grow">{c.name}</span>
                <button className="btn" onClick={() => run((x) => checkIn(x, c.id, now()), `${c.name} checked in`)}>
                  Check in
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
        </>
      )}
    </>
  );
}

function CustomerCard({ s, run, id, onClose }: ViewProps & { id: string; onClose: () => void }) {
  const c = s.customers[id];
  const st = customerStats(s, id);
  const [credit, setCredit] = useState('');
  const orders = Object.values(s.orders)
    .filter((o) => o.memberId === id && o.status === 'paid')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 8);
  const today = c.visits.some((v) => v.slice(0, 10) === now().slice(0, 10));
  return (
    <>
      <Head
        title={c.name}
        sub={c.member ? `${planOf(s, c)?.name ?? 'Member'} since ${fmtDate(c.memberSince ?? now())}` : 'Guest, not a member'}
        action={
          <button className="btn" onClick={onClose}>
            Back to customers
          </button>
        }
      />
      <div className="kpis">
        <div className="kpi">
          <span className="muted small">Spent</span>
          <span className="v">{money(st.spentCents)}</span>
          <span className="small muted">{st.orders} orders</span>
        </div>
        <div className="kpi">
          <span className="muted small">Points</span>
          <span className="v">{pointsOf(s, id).left}</span>
          <span className="small muted">{pointsOf(s, id).rate ? `${pointsOf(s, id).rate} per dollar` : 'rate not set'}</span>
        </div>
        <div className="kpi">
          <span className="muted small">Store credit</span>
          <span className="v" style={{ color: c.creditCents ? 'var(--good)' : undefined }}>{money(c.creditCents)}</span>
          <span className="small muted">from trade-ins</span>
        </div>
        <div className="kpi">
          <span className="muted small">Lounge visits</span>
          <span className="v">{c.visits.length}</span>
          <span className="small muted">{c.visits[0] ? `last ${fmtDate(c.visits[0])}` : 'none yet'}</span>
        </div>
      </div>
      <div className="tiles">
        {c.member && (
          <button className="tile primary" disabled={today} onClick={() => run((x) => checkIn(x, id, now()), `${c.name} checked in`)}>
            <b>{today ? 'Checked in today' : 'Check in to the lounge'}</b>
            <span>{today ? 'See you next time' : 'Logs the visit'}</span>
          </button>
        )}
      </div>
      <MemberPanel s={s} run={run} id={id} />
      <ReachPanel s={s} run={run} id={id} />
      <section className="panel stack" style={{ gap: 10 }}>
        <h2>Store credit</h2>
        <div className="fields">
          <label className="field">
            Amount ($)
            <input inputMode="decimal" value={credit} onChange={(e) => setCredit(e.target.value)} placeholder="25.00" />
          </label>
        </div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button
            className="btn"
            onClick={() => {
              const v = Math.round(Number(credit) * 100);
              if (run(guarded('adjust_credit', (x) => adjustCredit(x, id, v, now(), 'added by staff')), `Added ${money(v)} credit`)) setCredit('');
            }}
          >
            Add credit
          </button>
          <button
            className="btn"
            onClick={() => {
              const v = Math.round(Number(credit) * 100);
              if (run(guarded('adjust_credit', (x) => adjustCredit(x, id, -v, now(), 'used by staff')), `Took off ${money(v)} credit`)) setCredit('');
            }}
          >
            Take off credit
          </button>
        </div>
        <p className="small muted">To spend credit on a sale, pick {c.name} at the counter. Credit from buying cards lands here on its own.</p>
      </section>
      <section className="panel">
        <h2>Recent orders</h2>
        {orders.length === 0 && <p className="muted">No orders on this account yet.</p>}
        <div className="list">
          {orders.map((o) => (
            <div className="list-row" key={o.id}>
              <span className="grow small">
                {o.number} · {o.lines.map((l) => s.products[l.productId]?.name).join(', ')}
              </span>
              <span className="muted small">{fmtTime(o.createdAt)}</span>
              <Money c={orderTotal(o)} />
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
