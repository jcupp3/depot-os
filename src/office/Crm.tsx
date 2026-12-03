// The customer CRM screens: today's list, profiles, notes, timelines, saved lists, automations,
// message results, the email look and duplicates. The demo never sends anything.
import { useState } from 'react';
import {
  CH_NAME,
  FLOW_RULE,
  SOURCE_NAME,
  STAGES,
  STAGE_NAME,
  addCustomerNote,
  allGames,
  allTags,
  approveFlow,
  audienceCsv,
  audienceMembers,
  audiences,
  campaignResults,
  clearBounce,
  crmSettings,
  crmSummary,
  crmToday,
  customerNotes,
  customerProfile,
  customerTimeline,
  deleteAudience,
  deleteCustomerNote,
  draftCampaign,
  editFlow,
  emailHtml,
  findDuplicates,
  flowMessage,
  flowQueue,
  flowStats,
  flowsOf,
  guarded,
  markBounced,
  mergeCustomers,
  onShift,
  pinCustomerNote,
  reachOf,
  saveAudience,
  saveCrmSettings,
  segmentLabel,
  setFeatured,
  setFlowOn,
  setProfile,
  setTags,
  stageOf,
} from '../ledger';
import type { Customer, CustomerSource, Flow, FlowStep, LedgerState, MsgChannel, Segment, Stage, TimelineKind } from '../ledger';
import { Pill, ViewProps, fmtDate, fmtTime, money, now } from '../ui';
import { Seg } from './kit';

type Tone = 'good' | 'warn' | 'bad' | 'info' | 'gold' | undefined;
export const STAGE_TONE: Record<Stage, Tone> = { vip: 'gold', regular: 'good', new: 'info', slipping: 'warn', lapsed: 'bad', prospect: undefined };

export function StagePill({ s, c }: { s: LedgerState; c: Customer }) {
  const st = stageOf(s, c, now()).stage;
  return <Pill tone={STAGE_TONE[st]}>{STAGE_NAME[st]}</Pill>;
}

const ago = (iso?: string) => {
  if (!iso) return 'never';
  const d = Math.floor((Date.parse(now()) - Date.parse(iso)) / 86_400_000);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
};

// ---------------------------------------------------------------- today

export function CrmToday({ s, onOpen, onTab }: { s: LedgerState; onOpen: (id: string) => void; onTab: (tab: 'all' | 'auto') => void }) {
  const at = now();
  const sum = crmSummary(s, at);
  const list = crmToday(s, at);
  const ready = flowQueue(s, at).filter((d) => d.step >= 0).length;
  const quiet = sum.byStage.slipping + sum.byStage.lapsed;
  return (
    <>
      <div className="kpis">
        <div className="kpi">
          <span className="muted small">Customers</span>
          <span className="v">{sum.total}</span>
          <span className="small muted">{sum.newThisMonth} new this month</span>
        </div>
        <div className="kpi">
          <span className="muted small">Bought more than once</span>
          <span className="v">{sum.repeatPct}%</span>
          <span className="small muted">of everyone who bought</span>
        </div>
        <div className="kpi">
          <span className="muted small">Gone quiet</span>
          <span className="v" style={{ color: quiet ? 'var(--warn)' : undefined }}>{quiet}</span>
          <span className="small muted">
            {sum.byStage.slipping} slipping, {sum.byStage.lapsed} lapsed
          </span>
        </div>
        <div className="kpi">
          <span className="muted small">Can be messaged</span>
          <span className="v">{sum.reachable}</span>
          <span className="small muted">said yes to texts or email</span>
        </div>
      </div>
      <section className="panel">
        <h2>Stages</h2>
        <div className="chips">
          {STAGES.map((st) => (
            <span className="chip" key={st}>
              {STAGE_NAME[st]} <b className="num">{sum.byStage[st]}</b>
            </span>
          ))}
        </div>
        <p className="small muted" style={{ marginTop: 8 }}>
          Worked out from orders, lounge check-ins, event seats and cards sold to the shop. Staff never set it by hand.
        </p>
      </section>
      <section className="panel flush">
        <div style={{ padding: '16px 16px 0' }}>
          <h2>Reach out today</h2>
        </div>
        {list.length === 0 && (
          <p className="muted" style={{ padding: 16 }}>
            Nobody needs a follow-up today.
          </p>
        )}
        <div className="list">
          {list.slice(0, 15).map((x) => (
            <button className="list-row tap" key={x.customerId} onClick={() => onOpen(x.customerId)}>
              <span className="avatar" aria-hidden="true">
                {x.name.slice(0, 1)}
              </span>
              <span className="grow">
                <b>{x.name}</b>
                <span className="small muted" style={{ display: 'block' }}>
                  {x.why}
                </span>
              </span>
              <StagePill s={s} c={s.customers[x.customerId]} />
            </button>
          ))}
        </div>
        {list.length > 15 && (
          <p className="small muted" style={{ padding: '0 16px 16px' }}>
            {list.length - 15} more on the list.{' '}
            <button className="link-btn" onClick={() => onTab('all')}>
              See everyone
            </button>
          </p>
        )}
      </section>
      {ready > 0 && (
        <section className="panel spread">
          <span>
            <b>{ready} automation {ready === 1 ? 'message is' : 'messages are'} ready to look over</b>
            <span className="small muted" style={{ display: 'block' }}>
              Nothing counts until staff approve it.
            </span>
          </span>
          <button className="btn" onClick={() => onTab('auto')}>
            Look over
          </button>
        </section>
      )}
    </>
  );
}

// ---------------------------------------------------------------- profile

export function CrmProfile({ s, run, id }: ViewProps & { id: string }) {
  const c = s.customers[id];
  const p = customerProfile(s, id, now());
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ source: (c.source ?? '') as CustomerSource | '', birthday: c.birthday ?? '', whatnot: c.whatnot ?? '', instagram: c.instagram ?? '', referredBy: c.referredBy ?? '' });
  const [tag, setTag] = useState('');
  const others = Object.values(s.customers)
    .filter((x) => x.id !== id)
    .sort((a, b) => a.name.localeCompare(b.name));
  const ch = p.channels;
  const facts: [string, string][] = [
    ['First seen', p.firstSeen ? fmtDate(p.firstSeen) : 'not yet'],
    ['Last seen', ago(p.lastSeen)],
    ['Usually in', p.cadenceDays ? `every ${p.cadenceDays} days` : 'not enough visits yet'],
    ['Spent this year', money(p.spent12mCents)],
    ['Average order', p.orders ? money(p.avgOrderCents) : 'no orders'],
    ['Buys', [ch.counter && `${ch.counter} at the counter`, ch.web && `${ch.web} online`, ch.whatnot && `${ch.whatnot} on Whatnot`].filter(Boolean).join(', ') || 'nothing yet'],
    ['Plays or collects', p.games.map((g) => g.game).join(', ') || 'not known yet'],
    ['Sold us cards', p.boughtFromCents ? money(p.boughtFromCents) : 'no'],
    ['Events played', String(p.eventsPlayed)],
  ];
  const ref = c.referredBy ? s.customers[c.referredBy] : undefined;
  const sent = Object.values(s.customers).filter((x) => x.referredBy === id);
  return (
    <section className="panel stack" style={{ gap: 12 }}>
      <div className="spread">
        <h2>Profile</h2>
        <Pill tone={STAGE_TONE[p.stage]}>{STAGE_NAME[p.stage]}</Pill>
      </div>
      <p className="small">
        <b>{p.why}.</b> {p.next}
      </p>
      <div className="list">
        {facts.map(([k, v]) => (
          <div className="list-row" key={k}>
            <span className="grow small muted">{k}</span>
            <span className="small">{v}</span>
          </div>
        ))}
        <div className="list-row">
          <span className="grow small muted">Found us</span>
          <span className="small">
            {c.source ? SOURCE_NAME[c.source] : 'not asked'}
            {ref ? `, sent by ${ref.name}` : ''}
          </span>
        </div>
        {sent.length > 0 && (
          <div className="list-row">
            <span className="grow small muted">Sent us</span>
            <span className="small">{sent.map((x) => x.name).join(', ')}</span>
          </div>
        )}
        <div className="list-row">
          <span className="grow small muted">Birthday</span>
          <span className="small">{c.birthday ? fmtDate(`2000-${c.birthday}`).replace(/^\w+, /, '') : 'not on file'}</span>
        </div>
        {(c.whatnot || c.instagram) && (
          <div className="list-row">
            <span className="grow small muted">Handles</span>
            <span className="small">{[c.whatnot && `Whatnot ${c.whatnot}`, c.instagram && `Instagram ${c.instagram}`].filter(Boolean).join(', ')}</span>
          </div>
        )}
        {c.email && (
          <div className="list-row">
            <span className="grow small muted">Email delivery</span>
            {c.emailBouncedAt ? (
              <>
                <Pill tone="bad">Bounced {fmtDate(c.emailBouncedAt)}</Pill>
                <button className="btn small" onClick={() => run((x) => clearBounce(x, id, now()), 'Email turned back on')}>
                  Address fixed
                </button>
              </>
            ) : (
              <button className="btn small" onClick={() => run((x) => markBounced(x, id, now()), 'Email paused for this customer')}>
                Mark as bounced
              </button>
            )}
          </div>
        )}
      </div>
      <div>
        <span className="small muted">Tags</span>
        <div className="chips" style={{ flexWrap: 'wrap', marginTop: 6 }}>
          {(c.tags ?? []).map((t) => (
            <button className="chip" key={t} aria-label={`Remove tag ${t}`} onClick={() => run((x) => setTags(x, id, (c.tags ?? []).filter((y) => y !== t), now()), `Removed ${t}`)}>
              {t} ×
            </button>
          ))}
          {!(c.tags ?? []).length && <span className="small muted">No tags yet.</span>}
        </div>
        <form
          className="row"
          style={{ gap: 8, marginTop: 8 }}
          onSubmit={(e) => {
            e.preventDefault();
            if (tag.trim() && run((x) => setTags(x, id, [...(c.tags ?? []), tag], now()), `Tagged ${tag.trim()}`)) setTag('');
          }}
        >
          <label className="field grow">
            <span className="sr-only">New tag</span>
            <input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="Add a tag, like Breaks or Vintage" list="crm-tags" />
          </label>
          <datalist id="crm-tags">
            {allTags(s).map((t) => (
              <option key={t.tag} value={t.tag} />
            ))}
          </datalist>
          <button className="btn" type="submit">
            Add tag
          </button>
        </form>
      </div>
      {!edit && (
        <button className="btn" onClick={() => setEdit(true)}>
          Edit profile
        </button>
      )}
      {edit && (
        <div className="stack" style={{ gap: 10 }}>
          <div className="fields">
            <label className="field">
              How they found us
              <select value={f.source} onChange={(e) => setF({ ...f, source: e.target.value as CustomerSource | '' })}>
                <option value="">Not asked</option>
                {(Object.keys(SOURCE_NAME) as CustomerSource[]).map((k) => (
                  <option key={k} value={k}>
                    {SOURCE_NAME[k]}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Sent by
              <select value={f.referredBy} onChange={(e) => setF({ ...f, referredBy: e.target.value })}>
                <option value="">Nobody</option>
                {others.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Birthday (month-day)
              <input value={f.birthday} onChange={(e) => setF({ ...f, birthday: e.target.value })} placeholder="07-14" inputMode="numeric" />
            </label>
            <label className="field">
              Whatnot handle
              <input value={f.whatnot} onChange={(e) => setF({ ...f, whatnot: e.target.value })} placeholder="@handle" autoComplete="off" />
            </label>
            <label className="field">
              Instagram handle
              <input value={f.instagram} onChange={(e) => setF({ ...f, instagram: e.target.value })} placeholder="@handle" autoComplete="off" />
            </label>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn primary" onClick={() => run((x) => setProfile(x, id, f, now()), 'Profile saved') && setEdit(false)}>
              Save profile
            </button>
            <button className="btn" onClick={() => setEdit(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

export function NotesPanel({ s, run, id }: ViewProps & { id: string }) {
  const c = s.customers[id];
  const [text, setText] = useState('');
  const [pin, setPin] = useState(false);
  const notes = customerNotes(c);
  return (
    <section className="panel stack" style={{ gap: 10 }}>
      <h2>Notes</h2>
      {notes.length === 0 && <p className="muted small">No notes yet. Write down what they collect, what they asked for, anything the next person at the counter should know.</p>}
      <div className="list">
        {notes.map((n) => (
          <div className="list-row" key={n.id} style={{ alignItems: 'flex-start' }}>
            <span className="grow">
              {n.pinned && <Pill tone="gold">Pinned</Pill>} <span>{n.text}</span>
              <span className="small muted" style={{ display: 'block' }}>
                {fmtTime(n.at)}
                {n.by ? ` · ${n.by}` : ''}
              </span>
            </span>
            <button className="btn small" onClick={() => run((x) => pinCustomerNote(x, id, n.id, !n.pinned, now()))}>
              {n.pinned ? 'Unpin' : 'Pin'}
            </button>
            <button className="btn small" onClick={() => run((x) => deleteCustomerNote(x, id, n.id, now()), 'Note deleted')}>
              Delete
            </button>
          </div>
        ))}
      </div>
      <label className="field">
        New note
        <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Collects PSA 10 Umbreon. Text first when one comes in." />
      </label>
      <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
        <label className="check">
          <input type="checkbox" checked={pin} onChange={(e) => setPin(e.target.checked)} /> Pin to the top
        </label>
        <button
          className="btn"
          onClick={() => {
            if (run((x) => addCustomerNote(x, id, { text, pinned: pin, by: onShift(x)?.name, at: now() }), 'Note saved')) {
              setText('');
              setPin(false);
            }
          }}
        >
          Save note
        </button>
      </div>
    </section>
  );
}

const TL_FILTER: [string, string, TimelineKind[]][] = [
  ['all', 'Everything', []],
  ['buy', 'Orders and selling', ['order', 'sold', 'trade']],
  ['visit', 'Visits and events', ['visit', 'event']],
  ['msg', 'Messages and consent', ['message', 'consent']],
  ['note', 'Notes and wants', ['note', 'want']],
];

export function TimelinePanel({ s, id }: { s: LedgerState; id: string }) {
  const [f, setF] = useState('all');
  const [more, setMore] = useState(false);
  const kinds = TL_FILTER.find((x) => x[0] === f)?.[2] ?? [];
  const all = customerTimeline(s, id).filter((x) => !kinds.length || kinds.includes(x.kind));
  const shown = more ? all : all.slice(0, 12);
  return (
    <section className="panel stack" style={{ gap: 10 }}>
      <h2>Timeline</h2>
      <div className="chips">
        {TL_FILTER.map(([k, label]) => (
          <button className="chip" key={k} aria-pressed={f === k} onClick={() => setF(k)}>
            {label}
          </button>
        ))}
      </div>
      {all.length === 0 && <p className="muted small">Nothing here yet.</p>}
      <div className="list">
        {shown.map((x, i) => (
          <div className="list-row" key={`${x.at}-${i}`} style={{ alignItems: 'flex-start' }}>
            <span className="small muted" style={{ minWidth: 92 }}>
              {fmtDate(x.at)}
            </span>
            <span className="grow">
              <span>{x.title}</span>
              {x.detail && (
                <span className="small muted" style={{ display: 'block' }}>
                  {x.detail}
                </span>
              )}
            </span>
            {x.cents !== undefined && <span className="num small">{money(x.cents)}</span>}
          </div>
        ))}
      </div>
      {all.length > 12 && (
        <button className="btn" onClick={() => setMore(!more)}>
          {more ? 'Show less' : `Show all ${all.length}`}
        </button>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- saved lists

const emptySeg = { stages: [] as Stage[], tags: [] as string[], games: '', members: '', sources: [] as CustomerSource[], birthday: '', slab: false, sold: false, minSpend: '', lapsed: '', minOrders: '' };
type SegForm = typeof emptySeg;

const toSegment = (f: SegForm): Segment => ({
  stages: f.stages.length ? f.stages : undefined,
  tags: f.tags.length ? f.tags : undefined,
  games: f.games ? [f.games] : undefined,
  members: (f.members || undefined) as Segment['members'],
  sources: f.sources.length ? f.sources : undefined,
  birthdayWithinDays: f.birthday ? Number(f.birthday) : undefined,
  hasSlabWant: f.slab || undefined,
  soldToUs: f.sold || undefined,
  minSpendCents: f.minSpend ? Math.round(Number(f.minSpend) * 100) : undefined,
  lapsedDays: f.lapsed ? Number(f.lapsed) : undefined,
  minOrders: f.minOrders ? Number(f.minOrders) : undefined,
});

const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AudiencesDesk({ s, run, onDrafted }: ViewProps & { onDrafted: () => void }) {
  const [f, setF] = useState<SegForm>(emptySeg);
  const [name, setName] = useState('');
  const [ch, setCh] = useState<MsgChannel>('text');
  const at = now();
  const seg = toSegment(f);
  const members = audienceMembers(s, seg, at);
  const reach = reachOf(s, seg, at);
  const tags = allTags(s);
  const games = allGames(s);
  const saved = audiences(s);
  const draftFor = (segment: Segment, label: string) => {
    if (
      run(
        (x) =>
          draftCampaign(x, {
            name: label,
            channel: ch,
            segment,
            subject: ch === 'email' ? label : undefined,
            body: ch === 'text' ? 'Hi {first}, ' : 'Hi {first},\n\n',
            by: onShift(x)?.name,
            at: now(),
          }).state,
        `Draft made for ${label}. Finish the words under Drafts.`,
      )
    )
      onDrafted();
  };
  return (
    <>
      <section className="panel stack" style={{ gap: 12 }}>
        <h2>Build a list</h2>
        <div>
          <span className="small muted">Stage</span>
          <div className="chips" style={{ flexWrap: 'wrap', marginTop: 6 }}>
            {STAGES.map((st) => (
              <button className="chip" key={st} aria-pressed={f.stages.includes(st)} onClick={() => setF({ ...f, stages: toggle(f.stages, st) })}>
                {STAGE_NAME[st]}
              </button>
            ))}
          </div>
        </div>
        {tags.length > 0 && (
          <div>
            <span className="small muted">Tagged</span>
            <div className="chips" style={{ flexWrap: 'wrap', marginTop: 6 }}>
              {tags.map((t) => (
                <button className="chip" key={t.tag} aria-pressed={f.tags.includes(t.tag)} onClick={() => setF({ ...f, tags: toggle(f.tags, t.tag) })}>
                  {t.tag} <span className="count">{t.n}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <div>
          <span className="small muted">Found us through</span>
          <div className="chips" style={{ flexWrap: 'wrap', marginTop: 6 }}>
            {(Object.keys(SOURCE_NAME) as CustomerSource[]).map((k) => (
              <button className="chip" key={k} aria-pressed={f.sources.includes(k)} onClick={() => setF({ ...f, sources: toggle(f.sources, k) })}>
                {SOURCE_NAME[k]}
              </button>
            ))}
          </div>
        </div>
        <div className="fields">
          <label className="field">
            Game
            <select value={f.games} onChange={(e) => setF({ ...f, games: e.target.value })}>
              <option value="">Any</option>
              {games.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Membership
            <select value={f.members} onChange={(e) => setF({ ...f, members: e.target.value })}>
              <option value="">Anyone</option>
              <option value="members">Lounge members</option>
              <option value="non_members">Not members</option>
            </select>
          </label>
          <label className="field">
            Spent at least ($)
            <input inputMode="decimal" value={f.minSpend} onChange={(e) => setF({ ...f, minSpend: e.target.value })} placeholder="200" />
          </label>
          <label className="field">
            Orders at least
            <input inputMode="numeric" value={f.minOrders} onChange={(e) => setF({ ...f, minOrders: e.target.value })} placeholder="2" />
          </label>
          <label className="field">
            Not seen in (days)
            <input inputMode="numeric" value={f.lapsed} onChange={(e) => setF({ ...f, lapsed: e.target.value })} placeholder="30" />
          </label>
          <label className="field">
            Birthday in the next (days)
            <input inputMode="numeric" value={f.birthday} onChange={(e) => setF({ ...f, birthday: e.target.value })} placeholder="7" />
          </label>
        </div>
        <div className="row" style={{ gap: 16, flexWrap: 'wrap' }}>
          <label className="check">
            <input type="checkbox" checked={f.slab} onChange={(e) => setF({ ...f, slab: e.target.checked })} /> Waiting on a slab
          </label>
          <label className="check">
            <input type="checkbox" checked={f.sold} onChange={(e) => setF({ ...f, sold: e.target.checked })} /> Has sold us cards
          </label>
        </div>
        <p className="small">
          <b>
            {members.length} {members.length === 1 ? 'customer' : 'customers'}
          </b>{' '}
          match {segmentLabel(seg, s)}. {reach.text.to.length} can get a text, {reach.email.to.length} can get an email.
        </p>
        {members.length > 0 && <p className="small muted">{members.slice(0, 12).map((c) => c.name).join(', ')}{members.length > 12 ? ` and ${members.length - 12} more` : ''}</p>}
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <label className="field grow">
            List name
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Sports breakers" />
          </label>
        </div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button
            className="btn primary"
            onClick={() => {
              if (run((x) => saveAudience(x, { name, segment: seg, at: now() }).state, `Saved ${name.trim()}`)) {
                setName('');
                setF(emptySeg);
              }
            }}
          >
            Save list
          </button>
          <button className="btn" onClick={() => setF(emptySeg)}>
            Clear
          </button>
        </div>
      </section>
      <section className="panel stack" style={{ gap: 10 }}>
        <div className="spread">
          <h2>Saved lists</h2>
          <Seg value={ch} onChange={setCh} options={[['text', 'Text'], ['email', 'Email']]} />
        </div>
        {saved.length === 0 && <p className="muted small">No saved lists yet. Build one above.</p>}
        <div className="list">
          {saved.map((a) => {
            const n = audienceMembers(s, a.segment, at).length;
            const r = reachOf(s, a.segment, at)[ch].to.length;
            return (
              <div className="list-row" key={a.id} style={{ flexWrap: 'wrap' }}>
                <span className="grow">
                  <b>{a.name}</b>
                  <span className="small muted" style={{ display: 'block' }}>
                    {segmentLabel(a.segment, s)} · {n} customers · {r} can get {ch === 'text' ? 'a text' : 'an email'}
                  </span>
                </span>
                <button className="btn small" disabled={r === 0} onClick={() => draftFor(a.segment, a.name)}>
                  Write to them
                </button>
                <button
                  className="btn small"
                  disabled={r === 0}
                  onClick={() => {
                    const out = audienceCsv(s, a.segment, ch, now());
                    download(`${a.name.replace(/[^\w-]+/g, '-').toLowerCase()}-${ch}.csv`, out.csv);
                  }}
                >
                  Export
                </button>
                <button className="btn small" onClick={() => run((x) => deleteAudience(x, a.id, now()), `Deleted ${a.name}`)}>
                  Delete
                </button>
              </div>
            );
          })}
        </div>
        <p className="small muted">Exports hold only people who said yes on that channel, with when and how they said it. Lists update themselves as customers change.</p>
      </section>
    </>
  );
}

// ---------------------------------------------------------------- automations

export function FlowsDesk({ s, run }: ViewProps) {
  const at = now();
  return (
    <>
      <p className="small muted">
        Each automation lines up a few messages over time. Nothing goes anywhere until staff approve it, and each message still checks for a yes, a stop reply and the days-between rule.
      </p>
      {flowsOf(s).map((f) => (
        <FlowCard key={f.id} s={s} run={run} f={f} at={at} />
      ))}
    </>
  );
}

function FlowCard({ s, run, f, at }: ViewProps & { f: Flow; at: string }) {
  const [edit, setEdit] = useState(false);
  const [steps, setSteps] = useState<FlowStep[]>(f.steps);
  const [perk, setPerk] = useState(f.perk ?? '');
  const st = flowStats(s, f.id, at);
  const due = flowQueue(s, at).filter((d) => d.flowId === f.id);
  const ready = due.filter((d) => d.step >= 0);
  const sample = ready[0] ? s.customers[ready[0].customerId] : undefined;
  return (
    <section className="panel stack" style={{ gap: 10 }}>
      <div className="spread">
        <h2>{f.name}</h2>
        <label className="check">
          <input type="checkbox" checked={f.on} onChange={(e) => run(guarded('send_marketing', (x) => setFlowOn(x, f.id, e.target.checked, now())), `${f.name} ${e.target.checked ? 'on' : 'off'}`)} /> {f.on ? 'On' : 'Off'}
        </label>
      </div>
      <p className="small muted">{FLOW_RULE[f.trigger]}</p>
      <div className="list">
        {f.steps.map((x, i) => (
          <div className="list-row" key={i} style={{ alignItems: 'flex-start' }}>
            <span className="small muted" style={{ minWidth: 72 }}>
              {x.day === 0 ? 'Right away' : `Day ${x.day}`}
            </span>
            <span className="grow small">
              <b>{CH_NAME[x.channel]}</b>
              {x.subject ? `: ${x.subject}` : ''}
              <span className="muted" style={{ display: 'block' }}>
                {x.body}
              </span>
            </span>
          </div>
        ))}
      </div>
      {f.on && (
        <p className="small">
          {st.active} in it now · {st.done} finished · {st.left} left early{st.cameBack ? `, ${st.cameBack} because they came back` : ''}
        </p>
      )}
      {f.on && !edit && ready.length > 0 && (
        <div className="stack" style={{ gap: 8 }}>
          <p className="small">
            <b>
              {ready.length} ready: {ready.slice(0, 6).map((d) => d.name).join(', ')}
              {ready.length > 6 ? ` and ${ready.length - 6} more` : ''}
            </b>
          </p>
          {sample && (
            <p className="small muted" style={{ whiteSpace: 'pre-wrap' }}>
              {sample.name} would get: {flowMessage(s, f, ready[0].step, sample)}
            </p>
          )}
          <button
            className="btn primary"
            onClick={() => {
              let note = 'Approved';
              try {
                const r = approveFlow(s, f.id, now());
                note = `Approved ${r.sent} ${r.sent === 1 ? 'message' : 'messages'}${r.held ? `, ${r.held} held by the days-between rule` : ''}. The demo sends nothing.`;
              } catch {
                // the real run below reports the error
              }
              run(guarded('send_marketing', (x) => approveFlow(x, f.id, now(), onShift(x)?.name).state), note);
            }}
          >
            Approve {ready.length} {ready.length === 1 ? 'message' : 'messages'}
          </button>
        </div>
      )}
      {f.on && ready.length === 0 && <p className="small muted">Nothing ready right now.</p>}
      {!edit && (
        <button
          className="btn"
          onClick={() => {
            setSteps(f.steps);
            setPerk(f.perk ?? '');
            setEdit(true);
          }}
        >
          Edit messages
        </button>
      )}
      {edit && (
        <div className="stack" style={{ gap: 10 }}>
          {f.trigger === 'birthday' && (
            <label className="field">
              Birthday perk
              <input value={perk} onChange={(e) => setPerk(e.target.value)} placeholder="a free pack on us this week" />
            </label>
          )}
          {steps.map((x, i) => (
            <div className="fields" key={i}>
              <label className="field">
                Day
                <input inputMode="numeric" value={String(x.day)} onChange={(e) => setSteps(steps.map((y, j) => (j === i ? { ...y, day: Number(e.target.value) || 0 } : y)))} />
              </label>
              <label className="field">
                Channel
                <select value={x.channel} onChange={(e) => setSteps(steps.map((y, j) => (j === i ? { ...y, channel: e.target.value as MsgChannel } : y)))}>
                  <option value="text">Text</option>
                  <option value="email">Email</option>
                </select>
              </label>
              {x.channel === 'email' && (
                <label className="field">
                  Subject
                  <input value={x.subject ?? ''} onChange={(e) => setSteps(steps.map((y, j) => (j === i ? { ...y, subject: e.target.value } : y)))} />
                </label>
              )}
              <label className="field" style={{ gridColumn: '1 / -1' }}>
                Message {i + 1}
                <textarea rows={3} value={x.body} onChange={(e) => setSteps(steps.map((y, j) => (j === i ? { ...y, body: e.target.value } : y)))} />
              </label>
              {steps.length > 1 && (
                <button className="btn small" onClick={() => setSteps(steps.filter((_, j) => j !== i))}>
                  Remove message {i + 1}
                </button>
              )}
            </div>
          ))}
          <p className="small muted">Use {'{first}'} for their first name{f.trigger === 'credit' ? ', {credit} for their credit' : ''}{f.trigger === 'birthday' ? ', {perk} for the perk' : ''}{f.trigger === 'renewal' ? ', {renews} for the date and {plan} for the plan' : ''}. The stop or unsubscribe line is added for you.</p>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {steps.length < 6 && (
              <button className="btn" onClick={() => setSteps([...steps, { day: (steps[steps.length - 1]?.day ?? 0) + 7, channel: 'text', body: 'Hi {first}, ' }])}>
                Add a message
              </button>
            )}
            <button className="btn primary" onClick={() => run(guarded('send_marketing', (x) => editFlow(x, f.id, { steps, perk }, now())), 'Automation saved') && setEdit(false)}>
              Save messages
            </button>
            <button className="btn" onClick={() => setEdit(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- results

export function ResultsDesk({ s }: { s: LedgerState }) {
  const [days, setDays] = useState<'7' | '14' | '30'>('7');
  const list = Object.values(s.marketing.campaigns)
    .filter((c) => c.status === 'approved')
    .sort((a, b) => (b.approvedAt ?? '').localeCompare(a.approvedAt ?? ''));
  const rows = list.map((c) => ({ c, r: campaignResults(s, c.id, Number(days)) }));
  const total = rows.reduce((n, x) => n + x.r.revenueCents, 0);
  return (
    <section className="panel stack" style={{ gap: 10 }}>
      <div className="spread">
        <h2>What happened after</h2>
        <Seg value={days} onChange={setDays} options={[['7', '7 days'], ['14', '14 days'], ['30', '30 days']]} />
      </div>
      {list.length === 0 && <p className="muted small">No approved messages yet.</p>}
      <div className="list">
        {rows.map(({ c, r }) => (
          <div className="list-row" key={c.id}>
            <span className="num small">{c.number}</span>
            <span className="grow">
              <b>{c.name}</b>
              <span className="small muted" style={{ display: 'block' }}>
                {CH_NAME[c.channel]} · {fmtDate(c.approvedAt!)} · {r.reached} on it · {r.buyers} bought, {r.visits} came in
              </span>
            </span>
            <span className="num">{money(r.revenueCents)}</span>
          </div>
        ))}
      </div>
      {list.length > 0 && (
        <p className="small">
          <b>{money(total)}</b> spent by people within {days} days of a message they were on.
        </p>
      )}
      <p className="small muted">This counts who came back after a message, not proof the message brought them. In the demo nothing is sent, so these come from the sample orders.</p>
    </section>
  );
}

// ---------------------------------------------------------------- email look

export function EmailDesk({ s, run }: ViewProps) {
  const drafts = Object.values(s.marketing.campaigns)
    .filter((c) => c.channel === 'email' && c.status !== 'cancelled')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const [pick, setPick] = useState(drafts[0]?.id ?? '');
  const c = s.marketing.campaigns[pick] ?? drafts[0];
  const items = Object.values(s.products)
    .filter((p) => p.active && !p.ticketFor)
    .sort((a, b) => b.shelfPriceCents - a.shelfPriceCents)
    .slice(0, 40);
  if (!c) return <p className="muted panel">No email drafts yet. Write one under Drafts, then see how it looks here.</p>;
  const sampleTo = c.recipients?.[0]?.name ?? 'Sam K.';
  const featured = c.featured ?? [];
  return (
    <section className="panel stack" style={{ gap: 10 }}>
      <h2>How the email looks</h2>
      <label className="field">
        Email
        <select value={c.id} onChange={(e) => setPick(e.target.value)}>
          {drafts.map((d) => (
            <option key={d.id} value={d.id}>
              {d.number} · {d.name} ({d.status === 'draft' ? 'draft' : 'approved'})
            </option>
          ))}
        </select>
      </label>
      {c.status === 'draft' && (
        <label className="field">
          Show items (up to 4)
          <select
            value=""
            onChange={(e) => {
              const v = e.target.value;
              if (v) run((x) => setFeatured(x, c.id, [...featured, v], now()));
            }}
            disabled={featured.length >= 4}
          >
            <option value="">Add an item</option>
            {items
              .filter((p) => !featured.includes(p.id))
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {money(p.shelfPriceCents)}
                </option>
              ))}
          </select>
        </label>
      )}
      {featured.length > 0 && (
        <div className="chips" style={{ flexWrap: 'wrap' }}>
          {featured.map((id) => (
            <button className="chip" key={id} disabled={c.status !== 'draft'} onClick={() => run((x) => setFeatured(x, c.id, featured.filter((y) => y !== id), now()))}>
              {s.products[id]?.name ?? 'item'} {c.status === 'draft' ? '×' : ''}
            </button>
          ))}
        </div>
      )}
      <iframe title="Email preview" sandbox="" srcDoc={emailHtml(s, c, sampleTo)} style={{ width: '100%', height: 520, border: '1px solid var(--line)', borderRadius: 12, background: '#fff' }} />
      <p className="small muted">Shown as {sampleTo} would see it. No images load from outside and nothing is sent.</p>
    </section>
  );
}

// ---------------------------------------------------------------- duplicates and stage rules

export function DuplicatesPanel({ s, run }: ViewProps) {
  const pairs = findDuplicates(s);
  const [confirm, setConfirm] = useState<string | null>(null);
  if (pairs.length === 0) return null;
  return (
    <section className="panel stack" style={{ gap: 10 }}>
      <h2>Possible duplicates</h2>
      <div className="list">
        {pairs.map((p) => {
          const k = `${p.keep}|${p.merge}`;
          const a = s.customers[p.keep];
          const b = s.customers[p.merge];
          return (
            <div className="list-row" key={k} style={{ flexWrap: 'wrap' }}>
              <span className="grow">
                <b>
                  {b.name} and {a.name}
                </b>
                <span className="small muted" style={{ display: 'block' }}>
                  {p.why}. Merging moves {b.name}'s orders, visits, credit, notes and wants onto {a.name}. A no to texts or email on either one stays a no.
                </span>
              </span>
              {confirm === k ? (
                <>
                  <button className="btn" onClick={() => run(guarded('adjust_credit', (x) => mergeCustomers(x, p.keep, p.merge, now())), `Merged into ${a.name}`) && setConfirm(null)}>
                    Yes, merge into {a.name}
                  </button>
                  <button className="btn small" onClick={() => setConfirm(null)}>
                    Cancel
                  </button>
                </>
              ) : (
                <button className="btn small" onClick={() => setConfirm(k)}>
                  Merge
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function StageRules({ s, run }: ViewProps) {
  const cur = crmSettings(s);
  const [f, setF] = useState({ vip: String(cur.vipCents / 100), slipping: String(cur.slippingDays), lapsed: String(cur.lapsedDays), fresh: String(cur.newDays) });
  return (
    <details className="panel">
      <summary>Stage rules</summary>
      <div className="stack" style={{ gap: 10 }}>
        <div className="fields">
          <label className="field">
            VIP: spent this year ($)
            <input inputMode="decimal" value={f.vip} onChange={(e) => setF({ ...f, vip: e.target.value })} />
          </label>
          <label className="field">
            New for (days)
            <input inputMode="numeric" value={f.fresh} onChange={(e) => setF({ ...f, fresh: e.target.value })} />
          </label>
          <label className="field">
            Slipping after (days)
            <input inputMode="numeric" value={f.slipping} onChange={(e) => setF({ ...f, slipping: e.target.value })} />
          </label>
          <label className="field">
            Lapsed after (days)
            <input inputMode="numeric" value={f.lapsed} onChange={(e) => setF({ ...f, lapsed: e.target.value })} />
          </label>
        </div>
        <p className="small muted">Regulars who come in on a rhythm also show as slipping when they're gone twice as long as usual.</p>
        <button
          className="btn"
          onClick={() =>
            run(
              guarded('set_policies', (x) =>
                saveCrmSettings(x, { vipCents: Math.round(Number(f.vip) * 100), slippingDays: Number(f.slipping), lapsedDays: Number(f.lapsed), newDays: Number(f.fresh) }, now()),
              ),
              'Stage rules saved',
            )
          }
        >
          Save rules
        </button>
      </div>
    </details>
  );
}
