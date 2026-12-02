// Events in the shop: set one up, sell seats, check players in, pair rounds, pay prizes.
import { useState } from 'react';
import {
  cancelEntry,
  cancelEvent,
  createEvent,
  dropPlayer,
  entryStatus,
  eventMoney,
  feeFor,
  finishEvent,
  linkCustomer,
  nextRound,
  payPrizes,
  players,
  prizeLines,
  promoteWaitlist,
  recordResult,
  registerEntry,
  roundDone,
  seatsLeft,
  setCheckedIn,
  standings,
  startEvent,
  suggestedRounds,
  updateEvent,
  type EntryStatus,
} from '../ledger/events';
import { payWithCredit } from '../ledger/customers';
import { orderTotal, recordPayment, setPaymentFee, stockOf } from '../ledger/ledger';
import { guarded } from '../ledger/staff';
import type { LedgerState, StoreEvent } from '../ledger/types';
import { Pill, ViewProps, fmtDate, fmtClock, money, now, testFee } from '../ui';
import { CustomerPicker } from './Customers';
import { Head, Seg } from './kit';

export const GAMES = ['Pokémon', 'One Piece', 'Magic: The Gathering', 'Disney Lorcana', 'Yu-Gi-Oh!', 'Other'];

const dollars = (t: string) => {
  const v = Number(t.replace(/[$,\s]/g, ''));
  return Number.isFinite(v) && t.trim() ? Math.round(v * 100) : NaN;
};

const STATUS: Record<StoreEvent['status'], [string, 'good' | 'warn' | 'bad' | 'info' | undefined]> = {
  planned: ['Coming up', 'info'],
  running: ['Running', 'warn'],
  done: ['Finished', 'good'],
  cancelled: ['Cancelled', 'bad'],
};

const ENTRY: Record<EntryStatus, [string, 'good' | 'warn' | 'bad' | 'info' | undefined]> = {
  paid: ['Paid', 'good'],
  pending: ['Waiting on payment', 'warn'],
  waitlist: ['Waitlist', 'info'],
  cancelled: ['Gave up seat', undefined],
};

type Pay = 'north' | 'cash' | 'credit';

/** Pay a seat's order at the counter. */
export function payEntry(x: LedgerState, orderId: string, how: Pay, customerId: string | undefined, at: string): LedgerState {
  const amt = orderTotal(x.orders[orderId]);
  if (how === 'credit') {
    if (!customerId) throw new Error('Pick the customer to use their store credit');
    return payWithCredit(x, orderId, customerId, at);
  }
  const paid = recordPayment(x, orderId, { processor: how, transactionId: how === 'north' ? `test_${orderId}` : undefined, amountCents: amt, tipCents: 0, at });
  return how === 'north' ? setPaymentFee(paid, orderId, testFee(amt), at) : paid;
}

export function EventDesk({ s, run, sub }: ViewProps & { sub?: string }) {
  const [open, setOpen] = useState<string | null>(sub && s.events[sub] ? sub : null);
  const [tab, setTab] = useState<'list' | 'new'>(sub === 'new' ? 'new' : 'list');
  if (open && s.events[open]) return <EventPage s={s} run={run} e={s.events[open]} onBack={() => setOpen(null)} />;
  const all = Object.values(s.events ?? {});
  const coming = all.filter((e) => e.status === 'planned' || e.status === 'running').sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const past = all.filter((e) => e.status === 'done' || e.status === 'cancelled').sort((a, b) => b.startsAt.localeCompare(a.startsAt));
  return (
    <>
      <Head title="Events" sub="Prereleases, leagues and tournaments: seats, check-in, pairings and prizes." />
      <Seg value={tab} onChange={setTab} options={[['list', 'Events', coming.length], ['new', 'Set up an event']]} />
      {tab === 'new' ? (
        <NewEvent
          s={s}
          run={run}
          onMade={(id) => {
            setTab('list');
            setOpen(id);
          }}
        />
      ) : (
        <>
          <section className="panel">
            <h2>Coming up</h2>
            {coming.length === 0 && <p className="muted">No events on the calendar. Set one up and it shows on the website's Events page.</p>}
            <div className="list">{coming.map((e) => <EventRow key={e.id} s={s} e={e} onOpen={() => setOpen(e.id)} />)}</div>
          </section>
          {past.length > 0 && (
            <section className="panel">
              <h2>Past events</h2>
              <div className="list">{past.slice(0, 10).map((e) => <EventRow key={e.id} s={s} e={e} onOpen={() => setOpen(e.id)} />)}</div>
            </section>
          )}
          <p className="small muted">Store play only. Sanctioned events still get reported in the game's own tournament software.</p>
        </>
      )}
    </>
  );
}

function EventRow({ s, e, onOpen }: { s: LedgerState; e: StoreEvent; onOpen: () => void }) {
  const taken = players(s, e).length;
  const wait = e.entries.filter((x) => entryStatus(s, x) === 'waitlist').length;
  const prizesDue = e.status === 'done' && !e.prizesPaid && prizeLines(s, e).length > 0;
  return (
    <div className="list-row">
      <span className="date-chip">{fmtDate(e.startsAt)}</span>
      <span className="grow">
        <b>{e.name}</b>
        <span className="small muted" style={{ display: 'block' }}>
          {e.game} · {fmtClock(e.startsAt)} · {taken}/{e.seats} seats{wait ? ` · ${wait} waiting` : ''} · {e.feeCents ? money(e.feeCents) : 'Free'}
        </span>
      </span>
      {prizesDue ? <Pill tone="warn">Prizes to pay</Pill> : <Pill tone={STATUS[e.status][1]}>{STATUS[e.status][0]}</Pill>}
      <button className="btn small" onClick={onOpen}>
        Open
      </button>
    </div>
  );
}

function NewEvent({ s, run, onMade }: ViewProps & { onMade: (id: string) => void }) {
  const kits = Object.values(s.products)
    .filter((p) => p.kind === 'sealed' && !p.ticketFor && p.active && stockOf(s, p.id).available > 0)
    .sort((a, b) => a.name.localeCompare(b.name));
  const [f, setF] = useState({ name: '', game: GAMES[0], format: 'swiss' as 'swiss' | 'casual', date: '', time: '18:00', seats: '32', fee: '35', member: '', kit: '', kitQty: '1', tax: true, pool: '0', split: '40/30/20/10', each: '0' });
  const make = () => {
    let id = '';
    const ok = run(
      guarded('run_events', (x) => {
        if (!f.date) throw new Error('Pick a date');
        const startsAt = new Date(`${f.date}T${f.time || '18:00'}`).toISOString();
        const r = createEvent(x, {
          name: f.name,
          game: f.game,
          format: f.format,
          startsAt,
          seats: Number(f.seats),
          feeCents: dollars(f.fee || '0'),
          memberFeeCents: f.member.trim() ? dollars(f.member) : undefined,
          kit: f.kit ? { productId: f.kit, qty: Number(f.kitQty) || 1 } : undefined,
          taxEntry: f.tax,
          prizes: { poolCents: dollars(f.pool || '0'), splitPct: f.split.split(/[\/,\s]+/).filter(Boolean).map(Number), perPlayerCents: dollars(f.each || '0') },
          at: now(),
        });
        id = r.eventId;
        return r.state;
      }),
      'Event set up. It shows on the website now.',
    );
    if (ok) onMade(id);
  };
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <section className="panel stack" style={{ gap: 10 }}>
      <h2>Set up an event</h2>
      <div className="fields">
        <label className="field">
          Name
          <input value={f.name} onChange={set('name')} placeholder="Prerelease, Saturday 1 PM" />
        </label>
        <label className="field">
          Game
          <select value={f.game} onChange={set('game')}>
            {GAMES.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Format
          <select value={f.format} onChange={set('format')}>
            <option value="swiss">Swiss rounds with standings</option>
            <option value="casual">Casual, no pairings</option>
          </select>
        </label>
        <label className="field">
          Date
          <input type="date" value={f.date} onChange={set('date')} />
        </label>
        <label className="field">
          Start time
          <input type="time" value={f.time} onChange={set('time')} />
        </label>
        <label className="field">
          Seats
          <input inputMode="numeric" value={f.seats} onChange={set('seats')} />
        </label>
        <label className="field">
          Entry ($)
          <input inputMode="decimal" value={f.fee} onChange={set('fee')} />
        </label>
        <label className="field">
          Member entry ($, optional)
          <input inputMode="decimal" value={f.member} onChange={set('member')} />
        </label>
        <label className="field">
          Kit each player gets (optional)
          <select value={f.kit} onChange={set('kit')}>
            <option value="">No kit</option>
            {kits.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({stockOf(s, p.id).available} on hand)
              </option>
            ))}
          </select>
        </label>
        {f.kit && (
          <label className="field">
            Kits per player
            <input inputMode="numeric" value={f.kitQty} onChange={set('kitQty')} />
          </label>
        )}
        <label className="field">
          Store credit prize pool ($)
          <input inputMode="decimal" value={f.pool} onChange={set('pool')} />
        </label>
        <label className="field">
          Pool split by place (%)
          <input value={f.split} onChange={set('split')} />
        </label>
        <label className="field">
          Store credit for everyone who plays ($)
          <input inputMode="decimal" value={f.each} onChange={set('each')} />
        </label>
      </div>
      <label className="check">
        <input type="checkbox" checked={f.tax} onChange={(e) => setF({ ...f, tax: e.target.checked })} /> Charge sales tax on the entry
      </label>
      <p className="small muted">An entry that includes a kit is usually taxed like the kit. Check entries with no product in them with the shop's accountant.</p>
      <button className="btn primary" style={{ alignSelf: 'start' }} onClick={make}>
        Set up event
      </button>
    </section>
  );
}

function EventPage({ s, run, e, onBack }: ViewProps & { e: StoreEvent; onBack: () => void }) {
  const at = now();
  const m = eventMoney(s, e);
  const left = seatsLeft(s, e);
  const ps = players(s, e);
  const here = ps.filter((x) => x.checkedIn && !x.dropped);
  return (
    <>
      <Head
        title={e.name}
        sub={`${e.game} · ${fmtDate(e.startsAt)} at ${fmtClock(e.startsAt)} · ${e.format === 'swiss' ? 'Swiss rounds' : 'Casual'}`}
        action={
          <button className="btn small" onClick={onBack}>
            All events
          </button>
        }
      />
      <div className="kpis">
        <div className="kpi">
          <span className="muted small">Seats</span>
          <span className="v">
            {ps.length}/{e.seats}
          </span>
          <span className="small muted">{e.status === 'planned' ? `${left} open` : `${here.length} playing`}</span>
        </div>
        <div className="kpi">
          <span className="muted small">Entries</span>
          <span className="v">{money(m.entriesCents)}</span>
          <span className="small muted">before tax, after refunds</span>
        </div>
        <div className="kpi">
          <span className="muted small">Kits and prizes</span>
          <span className="v">{money(m.kitCostCents + m.prizeCents)}</span>
          <span className="small muted">
            {money(m.kitCostCents)} kits at cost{e.kit && !e.kitsUsed ? ' (taken at start)' : ''}, {money(m.prizeCents)} credit
          </span>
        </div>
        <div className="kpi">
          <span className="muted small">Event kept</span>
          <span className="v" style={{ color: m.keptCents >= 0 ? 'var(--good)' : 'var(--bad)' }}>
            {money(m.keptCents)}
          </span>
          <span className="small muted">before what players spend in the shop</span>
        </div>
      </div>

      {e.status === 'planned' && <AddPlayer s={s} run={run} e={e} />}
      <Entries s={s} run={run} e={e} />
      {e.status === 'planned' && <StartPanel s={s} run={run} e={e} />}
      {e.format === 'swiss' && e.rounds.length > 0 && <Rounds s={s} run={run} e={e} />}
      {e.status === 'running' && e.format === 'casual' && (
        <section className="panel">
          <button className="btn primary" onClick={() => run((x) => finishEvent(x, e.id, at), 'Event finished')}>
            Finish the night
          </button>
        </section>
      )}
      {(e.status === 'done' || e.status === 'running') && <Prizes s={s} run={run} e={e} />}
    </>
  );
}

function AddPlayer({ s, run, e }: ViewProps & { e: StoreEvent }) {
  const [cid, setCid] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [how, setHow] = useState<Pay>('north');
  const at = now();
  const full = seatsLeft(s, e) === 0;
  const fee = feeFor(s, e, cid ?? undefined, at);
  const add = () => {
    const ok = run((x) => {
      const r = registerEntry(x, { eventId: e.id, name, customerId: cid ?? undefined, channel: 'counter', at });
      if (!r.orderId || r.state.orders[r.orderId].status === 'paid') return r.state;
      return payEntry(r.state, r.orderId, how, cid ?? undefined, at);
    }, full ? 'On the waitlist' : 'Seat sold');
    if (ok) {
      setCid(null);
      setName('');
    }
  };
  return (
    <section className="panel stack" style={{ gap: 10 }}>
      <h2>{full ? 'Full: add to the waitlist' : 'Sell a seat'}</h2>
      <div className="fields">
        <CustomerPicker s={s} value={cid} onChange={setCid} />
        {!cid && (
          <label className="field">
            Or a walk-in's name
            <input value={name} onChange={(ev) => setName(ev.target.value)} />
          </label>
        )}
        {!full && fee > 0 && (
          <label className="field">
            Paid with
            <select value={how} onChange={(ev) => setHow(ev.target.value as Pay)}>
              <option value="north">Card on North (test)</option>
              <option value="cash">Cash</option>
              {cid && <option value="credit">Store credit ({money(s.customers[cid].creditCents)})</option>}
            </select>
          </label>
        )}
      </div>
      <button className="btn primary" style={{ alignSelf: 'start' }} onClick={add}>
        {full ? 'Add to waitlist' : fee ? `Sell seat for ${money(fee)}${e.taxEntry && s.policies.tax.setUp ? ' plus tax' : ''}` : 'Add free seat'}
      </button>
      {e.memberFeeCents !== undefined && <p className="small muted">Members pay {money(e.memberFeeCents)}.</p>}
    </section>
  );
}

function Entries({ s, run, e }: ViewProps & { e: StoreEvent }) {
  const at = now();
  const started = e.rounds.length > 0 || e.status !== 'planned';
  const list = e.entries.filter((x) => entryStatus(s, x) !== 'cancelled');
  const gone = e.entries.length - list.length;
  return (
    <section className="panel">
      <div className="spread">
        <h2>Players</h2>
        <span className="small muted">
          {list.filter((x) => x.checkedIn).length} checked in{gone ? ` · ${gone} gave up seats` : ''}
        </span>
      </div>
      {list.length === 0 && <p className="muted">No one signed up yet. Seats sell here and on the website.</p>}
      <div className="list">
        {list.map((x) => {
          const st = entryStatus(s, x);
          return (
            <div className="list-row" key={x.id}>
              <span className="grow">
                <b>{x.name}</b>
                {x.customerId ? null : <span className="small muted"> · walk-in</span>}
                {x.dropped ? <span className="small muted"> · dropped</span> : null}
              </span>
              <Pill tone={ENTRY[st][1]}>{ENTRY[st][0]}</Pill>
              {st === 'paid' && !started && (
                <label className="check small">
                  <input type="checkbox" checked={!!x.checkedIn} onChange={(ev) => run((y) => setCheckedIn(y, e.id, x.id, ev.target.checked, at))} /> Here
                </label>
              )}
              {st === 'pending' && x.orderId && (
                <>
                  <button className="btn small" onClick={() => run((y) => payEntry(y, x.orderId!, 'north', x.customerId, at), 'Paid')}>
                    Card approved (test)
                  </button>
                  <button className="btn small" onClick={() => run((y) => payEntry(y, x.orderId!, 'cash', x.customerId, at), 'Paid cash')}>
                    Paid cash
                  </button>
                </>
              )}
              {st === 'waitlist' && seatsLeft(s, e) > 0 && e.status === 'planned' && (
                <button className="btn small" onClick={() => run((y) => promoteWaitlist(y, e.id, x.id, 'counter', at).state, `${x.name} has the seat, waiting on payment`)}>
                  Give them the seat
                </button>
              )}
              {!started && (
                <button className="btn small" onClick={() => run(guarded('refund', (y) => cancelEntry(y, e.id, x.id, at)), st === 'paid' ? 'Seat refunded and back on sale' : 'Removed')}>
                  {st === 'paid' ? 'Refund seat' : 'Remove'}
                </button>
              )}
              {started && st === 'paid' && x.checkedIn && !x.dropped && e.status === 'running' && (
                <button className="btn small" onClick={() => run((y) => dropPlayer(y, e.id, x.id, at), `${x.name} dropped`)}>
                  Drop
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function StartPanel({ s, run, e }: ViewProps & { e: StoreEvent }) {
  const at = now();
  const here = players(s, e).filter((x) => x.checkedIn).length;
  const [rounds, setRounds] = useState('');
  const kitLine = e.kit ? `${here * e.kit.qty} × ${s.products[e.kit.productId]?.name} come out of stock (${stockOf(s, e.kit.productId).available} on hand).` : '';
  return (
    <section className="panel stack" style={{ gap: 10 }}>
      <h2>Start</h2>
      <p className="small">
        {here} checked in.{' '}
        {e.format === 'swiss' ? `${suggestedRounds(here) || 'No'} Swiss rounds suggested for ${here} players. ` : ''}
        {kitLine}
      </p>
      {e.format === 'swiss' && (
        <label className="field" style={{ maxWidth: 200 }}>
          Rounds (optional)
          <input inputMode="numeric" value={rounds} onChange={(ev) => setRounds(ev.target.value)} placeholder={String(suggestedRounds(here) || '')} />
        </label>
      )}
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button
          className="btn primary"
          disabled={here < 2}
          onClick={() => run((x) => startEvent(rounds.trim() ? updateEvent(x, e.id, { roundsPlanned: Number(rounds) }, at) : x, e.id, at), e.format === 'swiss' ? 'Round 1 paired' : 'Event started')}
        >
          {e.format === 'swiss' ? 'Start and pair round 1' : 'Start'}
        </button>
        <button className="btn" onClick={() => run(guarded('run_events', (x) => cancelEvent(x, e.id, at)), 'Event cancelled, seats refunded')}>
          Cancel event and refund seats
        </button>
      </div>
    </section>
  );
}

function Rounds({ s, run, e }: ViewProps & { e: StoreEvent }) {
  const at = now();
  const name = (id?: string) => e.entries.find((x) => x.id === id)?.name ?? '';
  const cur = e.rounds[e.rounds.length - 1];
  const st = standings(s, e);
  const last = e.rounds.length >= (e.roundsPlanned ?? 0);
  return (
    <>
      {e.status === 'running' && (
        <section className="panel stack" style={{ gap: 8 }}>
          <div className="spread">
            <h2>
              Round {cur.n} of {e.roundsPlanned}
            </h2>
            <span className="small muted">{cur.pairings.filter((p) => p.result).length} of {cur.pairings.length} tables in</span>
          </div>
          <div className="list">
            {cur.pairings.map((p) => (
              <div className="list-row" key={p.table}>
                <span className="num small">Table {p.table}</span>
                {p.b ? (
                  <>
                    <span className="grow small">
                      <b style={{ opacity: p.result === 'b' ? 0.5 : 1 }}>{name(p.a)}</b> vs <b style={{ opacity: p.result === 'a' ? 0.5 : 1 }}>{name(p.b)}</b>
                    </span>
                    <button className="btn small" aria-pressed={p.result === 'a'} onClick={() => run((x) => recordResult(x, e.id, cur.n, p.table, 'a', at))}>
                      {name(p.a).split(' ')[0]} won
                    </button>
                    <button className="btn small" aria-pressed={p.result === 'draw'} onClick={() => run((x) => recordResult(x, e.id, cur.n, p.table, 'draw', at))}>
                      Draw
                    </button>
                    <button className="btn small" aria-pressed={p.result === 'b'} onClick={() => run((x) => recordResult(x, e.id, cur.n, p.table, 'b', at))}>
                      {name(p.b).split(' ')[0]} won
                    </button>
                  </>
                ) : (
                  <span className="grow small">
                    <b>{name(p.a)}</b> has a bye (counts as a win)
                  </span>
                )}
              </div>
            ))}
          </div>
          <div className="row" style={{ gap: 8 }}>
            {last ? (
              <button className="btn primary" disabled={!roundDone(e)} onClick={() => run((x) => finishEvent(x, e.id, at), 'Event finished. Final standings are in.')}>
                Finish and lock standings
              </button>
            ) : (
              <button className="btn primary" disabled={!roundDone(e)} onClick={() => run((x) => nextRound(x, e.id, at), `Round ${cur.n + 1} paired`)}>
                Pair round {cur.n + 1}
              </button>
            )}
          </div>
        </section>
      )}
      <section className="panel">
        <h2>{e.status === 'done' ? 'Final standings' : 'Standings'}</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Player</th>
                <th>Record</th>
                <th>Points</th>
                <th>Opp. win %</th>
              </tr>
            </thead>
            <tbody>
              {st.map((x, i) => (
                <tr key={x.entryId}>
                  <td>{i + 1}</td>
                  <td>
                    {x.name}
                    {x.dropped ? ' (dropped)' : ''}
                  </td>
                  <td>
                    {x.wins}-{x.losses}-{x.draws}
                  </td>
                  <td>{x.points}</td>
                  <td>{x.omw ? `${(x.omw * 100).toFixed(1)}%` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small muted">3 points a win, 1 a draw, byes count as wins. Ties go to the higher opponents' win rate, floored at 33%.</p>
      </section>
    </>
  );
}

function Prizes({ s, run, e }: ViewProps & { e: StoreEvent }) {
  const at = now();
  const lines = e.prizesPaid ? e.prizesPaid.lines.map((l) => ({ ...l, name: e.entries.find((x) => x.id === l.entryId)?.name ?? '' })) : prizeLines(s, e);
  const [link, setLink] = useState<Record<string, string | null>>({});
  if (lines.length === 0) return null;
  return (
    <section className="panel stack" style={{ gap: 8 }}>
      <div className="spread">
        <h2>Prizes in store credit</h2>
        {e.prizesPaid ? <Pill tone="good">Paid {fmtDate(e.prizesPaid.at)}</Pill> : e.status === 'done' ? <Pill tone="warn">To pay</Pill> : <Pill>So far</Pill>}
      </div>
      <div className="list">
        {lines.map((l) => (
          <div className="list-row small" key={l.entryId}>
            <span className="num">{l.place ? `#${l.place}` : ''}</span>
            <span className="grow">{l.name}</span>
            {!l.customerId && !e.prizesPaid && (
              <span style={{ minWidth: 200 }}>
                <CustomerPicker s={s} value={link[l.entryId] ?? null} onChange={(id) => setLink({ ...link, [l.entryId]: id })} />
                {link[l.entryId] && (
                  <button className="btn small" onClick={() => run((x) => linkCustomer(x, e.id, l.entryId, link[l.entryId]!, at), 'Linked')}>
                    Link
                  </button>
                )}
              </span>
            )}
            <b>{money(l.cents)}</b>
          </div>
        ))}
      </div>
      {e.status === 'done' && !e.prizesPaid && (
        <button className="btn primary" style={{ alignSelf: 'start' }} onClick={() => run(guarded('run_events', (x) => payPrizes(x, e.id, at)), 'Prizes added to store credit')}>
          Add {money(lines.reduce((n, l) => n + l.cents, 0))} to store credit
        </button>
      )}
      <p className="small muted">Walk-ins need a customer record for credit. Credit isn't a sale, so there's no tax on it; tax comes when they spend it.</p>
    </section>
  );
}
