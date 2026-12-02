// Customer messages: drafts staff approve. The demo never sends anything.
import { useState } from 'react';
import { upcomingEvents } from '../ledger/events';
import {
  CH_NAME,
  allGames,
  approveCampaign,
  audience,
  cancelCampaign,
  draftArrivals,
  draftCampaign,
  draftEventInvite,
  draftShowReminder,
  draftWantAlerts,
  editCampaign,
  handleReply,
  marketingSummary,
  saveMarketingPolicy,
  segmentLabel,
  setConsent,
  setContact,
} from '../ledger/marketing';
import { guarded, onShift } from '../ledger/staff';
import type { Campaign, LedgerState, MsgChannel, Segment } from '../ledger/types';
import { Pill, ViewProps, fmtDate, fmtTime, now } from '../ui';
import { Seg } from './kit';

const STATUS: Record<Campaign['status'], [string, 'good' | 'warn' | 'bad' | 'info' | undefined]> = {
  draft: ['Draft', 'warn'],
  approved: ['Approved, not sent (demo)', 'good'],
  cancelled: ['Dropped', undefined],
};

export function MarketingDesk({ s, run }: ViewProps) {
  const [tab, setTab] = useState<'drafts' | 'new' | 'list' | 'rules'>('drafts');
  const [open, setOpen] = useState<string | null>(null);
  const m = marketingSummary(s);
  const all = Object.values(s.marketing.campaigns).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (open && s.marketing.campaigns[open]) return <CampaignPage s={s} run={run} c={s.marketing.campaigns[open]} onBack={() => setOpen(null)} />;
  return (
    <>
      <div className="kpis">
        <div className="kpi">
          <span className="muted small">Yes to texts</span>
          <span className="v">{m.textYes}</span>
          <span className="small muted">of {Object.keys(s.customers).length} customers</span>
        </div>
        <div className="kpi">
          <span className="muted small">Yes to email</span>
          <span className="v">{m.emailYes}</span>
          <span className="small muted">{m.noAnswer} never asked</span>
        </div>
        <div className="kpi">
          <span className="muted small">Drafts to look at</span>
          <span className="v">{m.drafts}</span>
          <span className="small muted">nothing goes out without a yes</span>
        </div>
        <div className="kpi">
          <span className="muted small">Wants back in stock</span>
          <span className="v">{m.wantsBack}</span>
          <span className="small muted">people asked to hear</span>
        </div>
      </div>
      <Seg value={tab} onChange={setTab} options={[['drafts', 'Messages', m.drafts], ['new', 'Write one'], ['list', 'Stops'], ['rules', 'Rules']]} />
      {tab === 'drafts' && (
        <section className="panel">
          <h2>Messages</h2>
          {all.length === 0 && <p className="muted">No messages yet. Start one from an event, a show, new stock or the want list.</p>}
          <div className="list">
            {all.map((c) => {
              const a = audience(s, c, now());
              return (
                <div className="list-row" key={c.id}>
                  <span className="num small">{c.number}</span>
                  <span className="grow">
                    <b>{c.name}</b>
                    <span className="small muted" style={{ display: 'block' }}>
                      {CH_NAME[c.channel]} · {c.kind === 'want' ? 'people who asked' : segmentLabel(c.segment, s)} · {a.to.length} {c.status === 'approved' ? 'got it' : 'would get it'}
                      {c.createdBy ? ` · drafted by ${c.createdBy}` : ''}
                    </span>
                  </span>
                  <Pill tone={STATUS[c.status][1]}>{STATUS[c.status][0]}</Pill>
                  <button className="btn small" onClick={() => setOpen(c.id)}>
                    Open
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}
      {tab === 'new' && <NewMessage s={s} run={run} onMade={(id) => setOpen(id)} />}
      {tab === 'list' && <StopList s={s} run={run} />}
      {tab === 'rules' && <Rules s={s} run={run} />}
      <p className="small muted">
        Texts go only to people who said yes to texts, emails only to a yes to email. Every message says how to stop, and a STOP reply turns it off. Have the shop check its sign-up form wording and texting rules with its adviser before going live.
      </p>
    </>
  );
}

function NewMessage({ s, run, onMade }: ViewProps & { onMade: (id: string) => void }) {
  const [ch, setCh] = useState<MsgChannel>('text');
  const at = now();
  const events = upcomingEvents(s, at).filter((e) => e.status === 'planned');
  const shows = Object.values(s.shows).filter((x) => x.status === 'planned');
  const [custom, setCustom] = useState({ name: '', body: '', subject: '', members: '', game: '', lapsed: '', credit: false });
  const make = (fn: (x: LedgerState) => { state: LedgerState; campaignId: string }, msg: string) => {
    let id = '';
    const ok = run((x) => {
      const r = fn(x);
      id = r.campaignId;
      return r.state;
    }, msg);
    if (ok) onMade(id);
  };
  const by = onShift(s)?.name;
  const seg: Segment = {
    members: (custom.members || undefined) as Segment['members'],
    games: custom.game ? [custom.game] : undefined,
    lapsedDays: custom.lapsed ? Number(custom.lapsed) : undefined,
    hasCredit: custom.credit || undefined,
  };
  return (
    <>
      <section className="panel stack" style={{ gap: 10 }}>
        <div className="spread">
          <h2>Start from something in the shop</h2>
          <Seg value={ch} onChange={setCh} options={[['text', 'Text'], ['email', 'Email']]} />
        </div>
        <div className="list">
          {events.map((e) => (
            <div className="list-row" key={e.id}>
              <span className="grow">
                <b>Invite to {e.name}</b>
                <span className="small muted" style={{ display: 'block' }}>
                  {e.game} players without a seat · {fmtDate(e.startsAt)}
                </span>
              </span>
              <button className="btn small" onClick={() => make((x) => draftEventInvite(x, e.id, ch, at, by), 'Draft ready to look over')}>
                Draft it
              </button>
            </div>
          ))}
          {shows.map((sh) => (
            <div className="list-row" key={sh.id}>
              <span className="grow">
                <b>Remind about {sh.name}</b>
                <span className="small muted" style={{ display: 'block' }}>
                  Whatnot {sh.account ?? ''} · {fmtDate(sh.date)}
                </span>
              </span>
              <button className="btn small" onClick={() => make((x) => draftShowReminder(x, sh.id, ch, at, by), 'Draft ready to look over')}>
                Draft it
              </button>
            </div>
          ))}
          <div className="list-row">
            <span className="grow">
              <b>New in this week</b>
              <span className="small muted" style={{ display: 'block' }}>
                Stock received in the last 7 days, to people who buy those games
              </span>
            </span>
            <button className="btn small" onClick={() => make((x) => draftArrivals(x, 7, ch, at, by), 'Draft ready to look over')}>
              Draft it
            </button>
          </div>
          <div className="list-row">
            <span className="grow">
              <b>Want list: back in stock</b>
              <span className="small muted" style={{ display: 'block' }}>
                One note each to people who asked about an item that's back
              </span>
            </span>
            <button
              className="btn small"
              onClick={() =>
                make((x) => {
                  const r = draftWantAlerts(x, at, by);
                  return r;
                }, 'Draft ready to look over')
              }
            >
              Draft it
            </button>
          </div>
        </div>
      </section>
      <section className="panel stack" style={{ gap: 10 }}>
        <h2>Write your own</h2>
        <div className="fields">
          <label className="field">
            Name (for staff)
            <input value={custom.name} onChange={(e) => setCustom({ ...custom, name: e.target.value })} placeholder="Members: new slab case" />
          </label>
          {ch === 'email' && (
            <label className="field">
              Subject
              <input value={custom.subject} onChange={(e) => setCustom({ ...custom, subject: e.target.value })} />
            </label>
          )}
          <label className="field">
            Who
            <select value={custom.members} onChange={(e) => setCustom({ ...custom, members: e.target.value })}>
              <option value="">Members and guests</option>
              <option value="members">Lounge members</option>
              <option value="non_members">Not members</option>
            </select>
          </label>
          <label className="field">
            Game
            <select value={custom.game} onChange={(e) => setCustom({ ...custom, game: e.target.value })}>
              <option value="">Any game</option>
              {allGames(s).map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Not seen in (days, optional)
            <input inputMode="numeric" value={custom.lapsed} onChange={(e) => setCustom({ ...custom, lapsed: e.target.value })} />
          </label>
        </div>
        <label className="check">
          <input type="checkbox" checked={custom.credit} onChange={(e) => setCustom({ ...custom, credit: e.target.checked })} /> Only people with store credit
        </label>
        <label className="field">
          Message ({'{first}'} puts in their first name)
          <textarea rows={3} value={custom.body} onChange={(e) => setCustom({ ...custom, body: e.target.value })} placeholder="Hi {first}, ..." />
        </label>
        {ch === 'text' && <span className="small muted">{custom.body.length} of 300 characters, plus the shop name and the stop line.</span>}
        <button
          className="btn primary"
          style={{ alignSelf: 'start' }}
          onClick={() => make((x) => draftCampaign(x, { name: custom.name, channel: ch, segment: seg, subject: custom.subject, body: custom.body, by, at }), 'Draft saved')}
        >
          Save draft
        </button>
      </section>
    </>
  );
}

function CampaignPage({ s, run, c, onBack }: ViewProps & { c: Campaign; onBack: () => void }) {
  const at = now();
  const a = audience(s, c, at);
  const [body, setBody] = useState(c.body);
  const [showAll, setShowAll] = useState(false);
  const draft = c.status === 'draft';
  return (
    <>
      <div className="spread">
        <h2>
          {c.number} · {c.name}
        </h2>
        <button className="btn small" onClick={onBack}>
          All messages
        </button>
      </div>
      <section className="panel stack" style={{ gap: 8 }}>
        <div className="spread">
          <span className="small muted">
            {CH_NAME[c.channel]} · {c.kind === 'want' ? 'people who asked about an item' : segmentLabel(c.segment, s)}
            {c.createdBy ? ` · drafted by ${c.createdBy}` : ''}
          </span>
          <Pill tone={STATUS[c.status][1]}>{STATUS[c.status][0]}</Pill>
        </div>
        {c.subject && <span className="small">Subject: {c.subject}</span>}
        {draft && c.kind !== 'want' ? (
          <>
            <textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} aria-label="Message" />
            {body !== c.body && (
              <button className="btn small" style={{ alignSelf: 'start' }} onClick={() => run((x) => editCampaign(x, c.id, { body }, at), 'Draft saved')}>
                Save changes
              </button>
            )}
          </>
        ) : null}
        {a.to[0] && (
          <div className="notice">
            <span className="small muted">What {a.to[0].name.split(' ')[0]} would see</span>
            <p className="small" style={{ whiteSpace: 'pre-wrap', margin: '4px 0 0' }}>
              {a.to[0].text}
            </p>
          </div>
        )}
      </section>
      <section className="panel stack" style={{ gap: 6 }}>
        <h2>
          {c.status === 'approved' ? 'Went to' : 'Goes to'} {a.to.length} {a.to.length === 1 ? 'person' : 'people'}
        </h2>
        <div className="list">
          {(showAll ? a.to : a.to.slice(0, 6)).map((r) => (
            <div className="list-row small" key={r.to}>
              <span className="grow">{r.name}</span>
              <span className="muted">{r.to}</span>
            </div>
          ))}
        </div>
        {a.to.length > 6 && !showAll && (
          <button className="btn small" style={{ alignSelf: 'start' }} onClick={() => setShowAll(true)}>
            Show all {a.to.length}
          </button>
        )}
        {a.skipped.length > 0 && (
          <>
            <h3 className="small">Left out ({a.skipped.length})</h3>
            <div className="list">
              {a.skipped.map((x) => (
                <div className="list-row small" key={x.name}>
                  <span className="grow">{x.name}</span>
                  <span className="muted">{x.reason}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </section>
      {draft ? (
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn primary" disabled={a.to.length === 0} onClick={() => run(guarded('send_marketing', (x) => approveCampaign(x, c.id, at, onShift(x)?.name)), 'Approved. The demo keeps it here and sends nothing.')}>
            Approve for {a.to.length} {a.to.length === 1 ? 'person' : 'people'}
          </button>
          <button className="btn" onClick={() => run((x) => cancelCampaign(x, c.id, at), 'Draft dropped')}>
            Drop draft
          </button>
        </div>
      ) : c.status === 'approved' ? (
        <p className="small muted">
          Approved {fmtTime(c.approvedAt!)}
          {c.approvedBy ? ` by ${c.approvedBy}` : ''}.{c.sendAfter && c.sendAfter !== c.approvedAt ? ` Texts would wait until ${fmtTime(c.sendAfter)}, inside sending hours.` : ''} Nothing was sent: the demo isn't connected to a texting or email service.
        </p>
      ) : null}
    </>
  );
}

function StopList({ s, run }: ViewProps) {
  const [from, setFrom] = useState('');
  const [text, setText] = useState('STOP');
  return (
    <section className="panel stack" style={{ gap: 10 }}>
      <h2>Stop replies</h2>
      <p className="small muted">When someone replies STOP or UNSUBSCRIBE, Depot turns that channel off for them and keeps the reply here. Try one below.</p>
      <div className="fields">
        <label className="field">
          From (phone or email)
          <input value={from} onChange={(e) => setFrom(e.target.value)} placeholder="412-555-0101" />
        </label>
        <label className="field">
          Reply
          <input value={text} onChange={(e) => setText(e.target.value)} />
        </label>
      </div>
      <button
        className="btn"
        style={{ alignSelf: 'start' }}
        onClick={() =>
          run((x) => {
            const r = handleReply(x, { from, text, at: now() });
            if (!r.stopped) throw new Error("That reply isn't a stop word, so nothing changed");
            return r.state;
          }, 'Turned off and kept on the stop list')
        }
      >
        Log the reply
      </button>
      <div className="list">
        {s.marketing.optOuts.length === 0 && <p className="muted small">No stop replies yet.</p>}
        {s.marketing.optOuts.map((o, i) => (
          <div className="list-row small" key={i}>
            <span className="grow">
              <b>{o.customerId ? s.customers[o.customerId]?.name : o.from}</b> replied "{o.text}"
            </span>
            <span className="muted">{fmtTime(o.at)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function Rules({ s, run }: ViewProps) {
  const p = s.marketing.policy;
  const [f, setF] = useState({ capDays: String(p.capDays), sendFrom: String(p.sendFrom), sendUntil: String(p.sendUntil), textFooter: p.textFooter, emailFooter: p.emailFooter });
  return (
    <section className="panel stack" style={{ gap: 10 }}>
      <h2>Rules for every message</h2>
      <div className="fields">
        <label className="field">
          Days between marketing messages to one person
          <input inputMode="numeric" value={f.capDays} onChange={(e) => setF({ ...f, capDays: e.target.value })} />
        </label>
        <label className="field">
          Texts go out from (hour, 24h)
          <input inputMode="numeric" value={f.sendFrom} onChange={(e) => setF({ ...f, sendFrom: e.target.value })} />
        </label>
        <label className="field">
          Until (hour, 24h)
          <input inputMode="numeric" value={f.sendUntil} onChange={(e) => setF({ ...f, sendUntil: e.target.value })} />
        </label>
      </div>
      <label className="field">
        Last line of every text
        <input value={f.textFooter} onChange={(e) => setF({ ...f, textFooter: e.target.value })} />
      </label>
      <label className="field">
        Last line of every email
        <textarea rows={2} value={f.emailFooter} onChange={(e) => setF({ ...f, emailFooter: e.target.value })} />
      </label>
      <button
        className="btn primary"
        style={{ alignSelf: 'start' }}
        onClick={() =>
          run(
            guarded('set_policies', (x) => saveMarketingPolicy(x, { capDays: Number(f.capDays), sendFrom: Number(f.sendFrom), sendUntil: Number(f.sendUntil), textFooter: f.textFooter, emailFooter: f.emailFooter }, now())),
            'Rules saved',
          )
        }
      >
        Save rules
      </button>
      <p className="small muted">Want-list alerts answer someone who asked to hear about an item, so they go out even without a marketing yes. A stop reply still wins.</p>
    </section>
  );
}

/** On a customer's page: how to reach them and what they said yes to. */
export function ReachPanel({ s, run, id }: ViewProps & { id: string }) {
  const c = s.customers[id];
  const [phone, setPhone] = useState(c.phone ?? '');
  const [email, setEmail] = useState(c.email ?? '');
  const [how, setHow] = useState('Signed the sign-up form at the counter');
  const at = now();
  const row = (ch: MsgChannel) => {
    const k = c.consent?.[ch];
    return (
      <div className="list-row small" key={ch}>
        <span className="grow">
          <b>{ch === 'text' ? 'Marketing texts' : 'Marketing email'}</b>
          <span className="muted" style={{ display: 'block' }}>
            {k ? `${k.on ? 'Yes' : 'No'} · ${k.how} · ${fmtDate(k.at)}` : 'Not asked yet'}
          </span>
        </span>
        {k?.on ? (
          <button className="btn small" onClick={() => run((x) => setConsent(x, id, ch, false, 'Turned off by staff', at), 'Turned off')}>
            Turn off
          </button>
        ) : (
          <button className="btn small" onClick={() => run((x) => setConsent(x, id, ch, true, how, at), 'Yes recorded')}>
            They said yes
          </button>
        )}
      </div>
    );
  };
  return (
    <section className="panel stack" style={{ gap: 8 }}>
      <h2>Reaching {c.name.split(' ')[0]}</h2>
      <div className="fields">
        <label className="field">
          Mobile number
          <input inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </label>
        <label className="field">
          Email
          <input inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
      </div>
      {(phone !== (c.phone ?? '') || email !== (c.email ?? '')) && (
        <button className="btn small" style={{ alignSelf: 'start' }} onClick={() => run((x) => setContact(x, id, { phone, email }, at), 'Saved')}>
          Save contact
        </button>
      )}
      <div className="list">{(['text', 'email'] as MsgChannel[]).map(row)}</div>
      <label className="field">
        How they said yes
        <input value={how} onChange={(e) => setHow(e.target.value)} />
      </label>
      <p className="small muted">Only record a yes the customer gave. Asking at the counter or a ticked box on the sign-up form both count; buying something doesn't.</p>
    </section>
  );
}
