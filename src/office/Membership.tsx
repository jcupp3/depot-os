// Membership program settings, renewals and a member's plan panel.
// Anything the shop hasn't told us shows as "Shop to fill in"; sample values are labeled as samples.
import { useState } from 'react';
import { guarded } from '../ledger/staff';
import {
  BILLING_LABEL,
  PLAN_FIELDS,
  earlyAccessList,
  endMembership,
  enroll,
  memberStatus,
  missingSettings,
  planOf,
  planPerks,
  pointsOf,
  redeemReward,
  renew,
  renewalsDue,
  saveProgram,
  savePlan,
  setRenewal,
} from '../ledger/membership';
import type { Billing, LedgerState, MemberPlan } from '../ledger/types';
import { Pill, ViewProps, fmtDate, money, now } from '../ui';

const FILL = 'Shop to fill in';

function show(p: MemberPlan, k: keyof MemberPlan): string {
  const v = p[k];
  if (v == null) return FILL;
  if (k === 'priceCents') return money(v as number);
  if (k === 'billing') return BILLING_LABEL[v as Billing];
  if (k === 'sealedPct' || k === 'singlesPct') return `${v}%`;
  if (k === 'earlyAccessHours') return v ? `${v} hours` : 'None';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  return String(v);
}

/** Text to number or null: blank means "not set yet". */
const num = (t: string) => (t.trim() === '' ? null : Number(t));
const cents = (t: string) => (t.trim() === '' ? null : Math.round(Number(t) * 100));
const yesNo = (t: string) => (t === '' ? null : t === 'yes');

export function ProgramView({ s, run }: ViewProps) {
  const m = s.membership;
  const missing = missingSettings(m);
  const [editing, setEditing] = useState<string | null>(null);
  const [prog, setProg] = useState({ name: m.name ?? '', howToJoin: m.howToJoin ?? '', rewardPoints: m.rewardPoints?.toString() ?? '', reward: m.rewardCents != null ? (m.rewardCents / 100).toFixed(2) : '' });
  const plans = Object.values(m.plans);

  return (
    <>
      <section className="panel stack" style={{ gap: 10 }}>
        <div className="spread">
          <h2>{m.name ?? 'Membership program'}</h2>
          {m.confirmedByShop ? <Pill tone="good">Checked by the shop</Pill> : <Pill tone="warn">Not checked by the shop yet</Pill>}
        </div>
        <p className="small muted">
          Built to match the shop's current membership. Only what we could confirm is filled in. Blank settings say "{FILL}" and do nothing until staff set them. Sample values keep the demo working and are labeled as samples, not shop policy.
        </p>
        {missing.length > 0 && (
          <details>
            <summary className="small">{missing.length} settings waiting on the shop</summary>
            <ul className="small">
              {missing.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </details>
        )}
        <div className="fields">
          <label className="field">
            Program name
            <input value={prog.name} onChange={(e) => setProg({ ...prog, name: e.target.value })} placeholder={FILL} />
          </label>
          <label className="field">
            How people join
            <input value={prog.howToJoin} onChange={(e) => setProg({ ...prog, howToJoin: e.target.value })} placeholder={FILL} />
          </label>
          <label className="field">
            Points for a reward
            <input inputMode="numeric" value={prog.rewardPoints} onChange={(e) => setProg({ ...prog, rewardPoints: e.target.value })} placeholder={FILL} />
          </label>
          <label className="field">
            Reward, in store credit ($)
            <input inputMode="decimal" value={prog.reward} onChange={(e) => setProg({ ...prog, reward: e.target.value })} placeholder={FILL} />
          </label>
        </div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button
            className="btn primary"
            onClick={() =>
              run(
                guarded('set_policies', (x) => saveProgram(x, { name: prog.name.trim() || null, howToJoin: prog.howToJoin.trim() || null, rewardPoints: num(prog.rewardPoints), rewardCents: cents(prog.reward) }, now())),
                'Program settings saved',
              )
            }
          >
            Save program
          </button>
          <button className="btn" onClick={() => run(guarded('set_policies', (x) => saveProgram(x, { confirmedByShop: !m.confirmedByShop }, now())), m.confirmedByShop ? 'Marked as not checked' : 'Marked as checked by the shop')}>
            {m.confirmedByShop ? 'Mark not checked' : 'Shop checked these'}
          </button>
        </div>
      </section>

      {plans.map((p) =>
        editing === p.id ? (
          <PlanEditor key={p.id} s={s} run={run} p={p} onDone={() => setEditing(null)} />
        ) : (
          <section className="panel stack" key={p.id} style={{ gap: 8 }}>
            <div className="spread">
              <h2>{p.name}</h2>
              <button className="btn" onClick={() => setEditing(p.id)}>
                Edit plan
              </button>
            </div>
            <div className="table-wrap">
              <table>
                <tbody>
                  {PLAN_FIELDS.map((f) => (
                    <tr key={f.key}>
                      <td>{f.label}</td>
                      <td className={p[f.key] == null ? 'muted' : undefined}>
                        {show(p, f.key)} {p.sampleFields.includes(f.key) && <Pill tone="warn">Sample</Pill>}
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <td>Other perks</td>
                    <td className={p.perks.length ? undefined : 'muted'}>{p.perks.length ? p.perks.join('; ') : FILL}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="small muted">{Object.values(s.customers).filter((c) => planOf(s, c)?.id === p.id).length} members on this plan.</p>
          </section>
        ),
      )}
      {editing === 'new' ? (
        <PlanEditor s={s} run={run} onDone={() => setEditing(null)} />
      ) : (
        <button className="btn" style={{ alignSelf: 'start' }} onClick={() => setEditing('new')}>
          Add another plan
        </button>
      )}

      <section className="panel stack" style={{ gap: 6 }}>
        <h2>Where these came from</h2>
        <div className="list">
          {m.sources.map((x) => (
            <div className="list-row" key={x.field + x.source}>
              <span className="grow small">
                <b>{x.field}:</b> {x.text}
              </span>
              <span className="small muted">
                {x.source}, {fmtDate(x.checkedAt)}
              </span>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

function PlanEditor({ s, run, p, onDone }: { s: LedgerState; run: ViewProps['run']; p?: MemberPlan; onDone: () => void }) {
  void s;
  const [f, setF] = useState({
    name: p?.name ?? '',
    price: p?.priceCents != null ? (p.priceCents / 100).toFixed(2) : '',
    billing: p?.billing ?? '',
    sealedPct: p?.sealedPct?.toString() ?? '',
    singlesPct: p?.singlesPct?.toString() ?? '',
    pointsPerDollar: p?.pointsPerDollar?.toString() ?? '',
    earlyAccessHours: p?.earlyAccessHours?.toString() ?? '',
    loungeAccess: p?.loungeAccess == null ? '' : p.loungeAccess ? 'yes' : 'no',
    memberEvents: p?.memberEvents == null ? '' : p.memberEvents ? 'yes' : 'no',
    perks: p?.perks.join('\n') ?? '',
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = () => {
    const input: Partial<MemberPlan> & { name: string } = { id: p?.id, name: f.name };
    const changed = <K extends keyof MemberPlan>(k: K, v: MemberPlan[K]) => {
      if (!p || p[k] !== v) input[k] = v;
    };
    changed('priceCents', cents(f.price));
    changed('billing', (f.billing || null) as Billing | null);
    changed('sealedPct', num(f.sealedPct));
    changed('singlesPct', num(f.singlesPct));
    changed('pointsPerDollar', num(f.pointsPerDollar));
    changed('earlyAccessHours', num(f.earlyAccessHours));
    changed('loungeAccess', yesNo(f.loungeAccess));
    changed('memberEvents', yesNo(f.memberEvents));
    input.perks = f.perks.split('\n');
    if (run(guarded('set_policies', (x) => savePlan(x, input, now()).state), `${f.name || 'Plan'} saved`)) onDone();
  };
  const sel = (k: 'loungeAccess' | 'memberEvents', label: string) => (
    <label className="field">
      {label}
      <select value={f[k]} onChange={set(k)}>
        <option value="">{FILL}</option>
        <option value="yes">Yes</option>
        <option value="no">No</option>
      </select>
    </label>
  );
  return (
    <section className="panel stack" style={{ gap: 10 }}>
      <h2>{p ? `Edit ${p.name}` : 'New plan'}</h2>
      <p className="small muted">Leave a box blank if the shop hasn't said. Anything you change stops being a sample.</p>
      <div className="fields">
        <label className="field">
          Plan name
          <input value={f.name} onChange={set('name')} placeholder="Lounge member" />
        </label>
        <label className="field">
          Price ($)
          <input inputMode="decimal" value={f.price} onChange={set('price')} placeholder={FILL} />
        </label>
        <label className="field">
          Billing
          <select value={f.billing} onChange={set('billing')}>
            <option value="">{FILL}</option>
            <option value="monthly">Monthly</option>
            <option value="yearly">Yearly</option>
            <option value="one_time">One-time</option>
          </select>
        </label>
        <label className="field">
          Percent off sealed
          <input inputMode="decimal" value={f.sealedPct} onChange={set('sealedPct')} placeholder={FILL} />
        </label>
        <label className="field">
          Percent off singles and slabs
          <input inputMode="decimal" value={f.singlesPct} onChange={set('singlesPct')} placeholder={FILL} />
        </label>
        <label className="field">
          Points per dollar
          <input inputMode="decimal" value={f.pointsPerDollar} onChange={set('pointsPerDollar')} placeholder={FILL} />
        </label>
        <label className="field">
          Early access to drops (hours)
          <input inputMode="numeric" value={f.earlyAccessHours} onChange={set('earlyAccessHours')} placeholder={FILL} />
        </label>
        {sel('loungeAccess', 'Lounge access')}
        {sel('memberEvents', 'Member-only events')}
      </div>
      <label className="field">
        Other perks, one per line, in the shop's words
        <textarea rows={3} value={f.perks} onChange={set('perks')} placeholder={FILL} />
      </label>
      <div className="row" style={{ gap: 8 }}>
        <button className="btn primary" onClick={save}>
          Save plan
        </button>
        <button className="btn" onClick={onDone}>
          Cancel
        </button>
      </div>
    </section>
  );
}

export function RenewalsView({ s, run, onOpen }: ViewProps & { onOpen: (id: string) => void }) {
  const today = now().slice(0, 10);
  const due = renewalsDue(s, today);
  const early = earlyAccessList(s, today);
  const noDate = Object.values(s.customers).filter((c) => c.member && !c.renewsOn);
  return (
    <>
      <section className="panel flush">
        <div className="list">
          {due.length === 0 && <p className="muted" style={{ padding: 16 }}>Nobody's due to renew in the next two weeks.</p>}
          {due.map(({ c, status }) => (
            <div className="list-row" key={c.id}>
              <button className="grow tap-text" onClick={() => onOpen(c.id)} style={{ textAlign: 'left' }}>
                <b>{c.name}</b>
                <span className="small muted" style={{ display: 'block' }}>
                  {planOf(s, c)?.name} · {status === 'lapsed' ? `lapsed ${fmtDate(c.renewsOn!)}` : `renews ${fmtDate(c.renewsOn!)}`}
                </span>
              </button>
              {status === 'lapsed' ? <Pill tone="bad">Lapsed</Pill> : <Pill tone="warn">Due</Pill>}
              <button className="btn" onClick={() => run((x) => renew(x, c.id, now()), `${c.name} renewed`)}>
                Renew
              </button>
            </div>
          ))}
        </div>
      </section>
      <p className="small muted">
        Renew records the new date only. Charge the fee at the counter on North like any sale. {noDate.length ? `${noDate.length} members have no renewal date yet; add one on their card when the shop moves its list over.` : ''}
      </p>
      <section className="panel stack" style={{ gap: 6 }}>
        <h2>Members-first list for drops</h2>
        {early.length === 0 ? (
          <p className="small muted">No plan has early access set. Once the shop sets it, members who get a first look show up here for the next drop or event.</p>
        ) : (
          <div className="list">
            {early.map(({ c, hours }) => (
              <div className="list-row" key={c.id}>
                <span className="grow">{c.name}</span>
                <span className="small muted">{hours} hours early</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

/** The plan, renewal and points part of a customer's card. */
export function MemberPanel({ s, run, id }: ViewProps & { id: string }) {
  const c = s.customers[id];
  const today = now().slice(0, 10);
  const plans = Object.values(s.membership.plans).filter((p) => p.active);
  const [pick, setPick] = useState(plans[0]?.id ?? '');
  const [date, setDate] = useState(c.renewsOn ?? '');
  const p = planOf(s, c);
  const status = memberStatus(s, c, today);
  const pts = pointsOf(s, id);
  const m = s.membership;

  if (!c.member || !p) {
    return (
      <section className="panel stack" style={{ gap: 10 }}>
        <h2>Membership</h2>
        <p className="small muted">Not a member.</p>
        <div className="fields">
          <label className="field">
            Plan
            <select value={pick} onChange={(e) => setPick(e.target.value)}>
              {plans.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                  {x.priceCents != null ? ` · ${money(x.priceCents)}` : ''}
                </option>
              ))}
            </select>
          </label>
        </div>
        <button className="btn primary" style={{ alignSelf: 'start' }} disabled={!pick} onClick={() => run((x) => enroll(x, id, pick, now()), `${c.name} joined`)}>
          Make a member
        </button>
      </section>
    );
  }

  return (
    <section className="panel stack" style={{ gap: 10 }}>
      <div className="spread">
        <h2>{p.name}</h2>
        {status === 'lapsed' ? <Pill tone="bad">Lapsed</Pill> : status === 'due' ? <Pill tone="warn">Due soon</Pill> : <Pill tone="good">Active</Pill>}
      </div>
      <p className="small">
        {planPerks(p).map((x, i) => (
          <span key={x.text}>
            {i ? ' · ' : ''}
            {x.text}
            {x.sample ? ' (sample)' : ''}
          </span>
        ))}
        {planPerks(p).length === 0 && <span className="muted">Perks not set yet.</span>}
      </p>
      <div className="fields">
        <label className="field">
          Renews on
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
      </div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button className="btn" onClick={() => run((x) => setRenewal(x, id, date || undefined, now()), date ? `Renews ${fmtDate(date)}` : 'Renewal date cleared')}>
          Save date
        </button>
        <button className="btn" onClick={() => run((x) => renew(x, id, now()), `${c.name} renewed`)}>
          Renew
        </button>
      </div>
      <p className="small muted">
        Points: {pts.earned} earned{pts.rate ? ` at ${pts.rate} per dollar` : ''}
        {p.sampleFields.includes('pointsPerDollar') ? ' (sample rate)' : ''}, {pts.used} used, {pts.left} left.{' '}
        {m.rewardPoints && m.rewardCents ? `Every ${m.rewardPoints} points is ${money(m.rewardCents)} in store credit.` : 'The points reward is waiting on the shop.'}
      </p>
      {pts.rewardsReady > 0 && (
        <button className="btn primary" style={{ alignSelf: 'start' }} onClick={() => run((x) => redeemReward(x, id, now()), `Added ${money(m.rewardCents!)} credit for points`)}>
          Turn {m.rewardPoints} points into {money(m.rewardCents!)} credit
        </button>
      )}
      <button className="btn" style={{ alignSelf: 'start' }} onClick={() => run((x) => endMembership(x, id, now()), `${c.name} is no longer a member`)}>
        End membership
      </button>
    </section>
  );
}
