// Customers, the membership lounge and store credit.
import { useEffect, useRef, useState } from 'react';
import './customer-list.css';
import { MarketingDesk, ReachPanel } from './Marketing';
import { guarded } from '../ledger';
import { orderTotal } from '../ledger';
import { addCustomer, adjustCredit, checkIn, checkedInToday, customerStats } from '../ledger';
import { defaultPlan, enroll, planOf, pointsOf, renewalsDue } from '../ledger';
import { MemberPanel, ProgramView, RenewalsView } from './Membership';
import { AudiencesDesk, CrmProfile, CrmToday, DuplicatesPanel, EmailDesk, FlowsDesk, NotesPanel, ResultsDesk, StagePill, StageRules, TimelinePanel } from './Crm';
import { STAGES, STAGE_NAME, allTags, findCustomers, flowQueue, shopDate, stageOf } from '../ledger';
import type { LedgerState, Stage } from '../ledger';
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

type Tab = 'today' | 'lounge' | 'all' | 'members' | 'renew' | 'messages' | 'auto' | 'program';
type MsgTab = 'drafts' | 'lists' | 'look' | 'results';

export function Customers({ s, run, nav, go }: Props) {
  const tab = (nav.sub as Tab) ?? 'today';
  const lastEveryone = useRef<'all' | 'members'>('all');
  useEffect(() => {
    if (tab === 'all' || tab === 'members') lastEveryone.current = tab;
  }, [tab]);
  const [msg, setMsg] = useState<MsgTab>('drafts');
  const open = nav.pid;
  const setOpen = (pid: string | null) => go('people', nav.sub, pid ?? undefined);
  const [q, setQ] = useState('');
  const [stages, setStages] = useState<Stage[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const membersOnly = tab === 'members';
  const [adding, setAdding] = useState(false);
  const [nc, setNc] = useState({ name: '', contact: '', member: true });
  const setTab = (v: Tab) => go('people', v === 'all' ? lastEveryone.current : v);
  const view: Tab = tab === 'members' ? 'all' : tab;
  const at = now();
  const all = Object.values(s.customers).sort((a, b) => a.name.localeCompare(b.name));
  const here = checkedInToday(s);
  const t = q.trim().toLowerCase();
  const loungeShown = here.filter((c) => !t || c.name.toLowerCase().includes(t));
  const notHere = all.filter((c) => c.member && !here.includes(c) && (!t || c.name.toLowerCase().includes(t)));
  const facts = new Map(all.map((c) => [c.id, stageOf(s, c, at)]));
  const everyone = findCustomers(s, q).filter(
    (c) =>
      (!membersOnly || c.member) &&
      (stages.length === 0 || stages.includes(facts.get(c.id)!.stage)) &&
      tags.every((g) => (c.tags ?? []).some((x) => x.toLowerCase() === g.toLowerCase())),
  );
  const tagList = allTags(s).slice(0, 12);
  const toggle = <T,>(xs: T[], x: T) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);

  const due = renewalsDue(s, shopDate(at));
  const ready = flowQueue(s, at).filter((d) => d.step >= 0).length;
  const drafts = Object.values(s.marketing.campaigns).filter((c) => c.status === 'draft').length;
  if (open && Object.hasOwn(s.customers, open)) return <CustomerCard key={open} s={s} run={run} id={open} onClose={() => setOpen(null)} />;

  return (
    <>
      <Head
        title="Customers"
        sub={`${all.length} customers · ${all.filter((c) => c.member).length} members · ${here.length} here today${due.length ? ` · ${due.length} to renew` : ''}`}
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
      <Seg
        value={view}
        onChange={setTab}
        options={[
          ['today', 'Today'],
          ['lounge', 'Lounge', here.length],
          ['all', 'Everyone'],
          ['renew', 'Renewals', due.length],
          ['messages', 'Messages', drafts],
          ['auto', 'Automations', ready],
          ['program', 'Program'],
        ]}
      />
      {view === 'today' && <CrmToday s={s} onOpen={setOpen} onTab={(v) => setTab(v)} />}
      {view === 'messages' && (
        <>
          <Seg
            value={msg}
            onChange={setMsg}
            options={[
              ['drafts', 'Drafts', drafts],
              ['lists', 'Saved lists'],
              ['look', 'Email look'],
              ['results', 'Results'],
            ]}
          />
          {msg === 'drafts' && <MarketingDesk s={s} run={run} />}
          {msg === 'lists' && <AudiencesDesk s={s} run={run} onDrafted={() => setMsg('drafts')} />}
          {msg === 'look' && <EmailDesk s={s} run={run} />}
          {msg === 'results' && <ResultsDesk s={s} />}
        </>
      )}
      {view === 'auto' && <FlowsDesk s={s} run={run} />}
      {view === 'program' && <ProgramView s={s} run={run} />}
      {view === 'renew' && <RenewalsView s={s} run={run} onOpen={setOpen} />}
      {view === 'all' && (
        <>
          <label className="field">
            Find a customer
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, phone, email, handle or tag" autoComplete="off" />
          </label>
          <div className="chips" role="group" aria-label="Filter by stage">
            <button className="chip" aria-pressed={membersOnly} onClick={() => go('people', membersOnly ? 'all' : 'members')}>
              Members only
            </button>
            {STAGES.map((st) => (
              <button className="chip" key={st} aria-pressed={stages.includes(st)} onClick={() => setStages(toggle(stages, st))}>
                {STAGE_NAME[st]}
              </button>
            ))}
          </div>
          {tagList.length > 0 && (
            <div className="chips" role="group" aria-label="Filter by tag">
              {tagList.map((g) => (
                <button className="chip" key={g.tag} aria-pressed={tags.includes(g.tag)} onClick={() => setTags(toggle(tags, g.tag))}>
                  {g.tag} <span className="muted num">{g.n}</span>
                </button>
              ))}
            </div>
          )}
          <section className="panel flush">
            <div className="list">
              {everyone.length === 0 && (
                <p className="muted" style={{ padding: 16 }}>
                  No customers match.
                </p>
              )}
              {everyone.map((c) => {
                const f = facts.get(c.id)!;
                return (
                  <button className="list-row tap customer-list-row" key={c.id} onClick={() => setOpen(c.id)}>
                    <span className="avatar" aria-hidden="true">
                      {c.name.slice(0, 1)}
                    </span>
                    <span className="grow">
                      <b>{c.name}</b>
                      <span className="small muted" style={{ display: 'block' }}>
                        {f.orders ? `${money(f.spentCents)} over ${f.orders} ${f.orders === 1 ? 'order' : 'orders'}` : 'No orders yet'}
                        {f.lastSeen ? ` · last in ${fmtDate(f.lastSeen)}` : ''}
                        {c.creditCents ? ` · ${money(c.creditCents)} credit` : ''}
                      </span>
                    </span>
                    <span className="customer-list-badges">
                      {c.member && <Pill tone="gold">{planOf(s, c)?.name ?? 'Member'}</Pill>}
                      <StagePill s={s} c={c} />
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
          <DuplicatesPanel s={s} run={run} />
          <StageRules s={s} run={run} />
        </>
      )}
      {view === 'lounge' && (
        <>
          <label className="field">
            Find a customer
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name" autoComplete="off" />
          </label>
          <section className="panel flush">
            <div className="list">
              {loungeShown.length === 0 && (
                <p className="muted" style={{ padding: 16 }}>
                  Nobody checked in yet today.
                </p>
              )}
              {loungeShown.map((c) => (
                <button className="list-row tap" key={c.id} onClick={() => setOpen(c.id)}>
                  <span className="avatar" aria-hidden="true">
                    {c.name.slice(0, 1)}
                  </span>
                  <span className="grow">
                    <b>{c.name}</b>
                    <span className="small muted" style={{ display: 'block' }}>
                      {c.visits.length} visits · {pointsOf(s, c.id).left} points{c.creditCents ? ` · ${money(c.creditCents)} credit` : ''}
                    </span>
                  </span>
                  {c.member ? <Pill tone="gold">{planOf(s, c)?.name ?? 'Member'}</Pill> : <Pill>Guest</Pill>}
                </button>
              ))}
            </div>
          </section>
          {notHere.length > 0 && (
            <section className="panel">
              <h2>Check someone in</h2>
              <div className="list">
                {notHere.map((c) => (
                  <div className="list-row" key={c.id}>
                    <span className="avatar" aria-hidden="true">
                      {c.name.slice(0, 1)}
                    </span>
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
  const today = c.visits.some((v) => shopDate(v) === shopDate(now()));
  const stage = stageOf(s, c, now());
  return (
    <>
      <Head
        title={c.name}
        sub={`${STAGE_NAME[stage.stage]}: ${stage.why}. ${c.member ? `${planOf(s, c)?.name ?? 'Member'} since ${fmtDate(c.memberSince ?? now())}` : 'Not a member'}`}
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
      <CrmProfile s={s} run={run} id={id} />
      <NotesPanel s={s} run={run} id={id} />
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
      <TimelinePanel s={s} id={id} />
    </>
  );
}
