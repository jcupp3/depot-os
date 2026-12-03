// Shows and events: the next Whatnot streams from the ledger, plus the weekly nights in the shop.
import { useMemo, useState } from 'react';
import { Cal, calFor } from './Polish';
import { cancelEntry, entryStatus, feeFor, registerEntry, seatsLeft, SHOP_TZ, shopDay, upcomingEvents } from '../ledger';
import { orderTotal, recordPayment, setPaymentFee } from '../ledger';
import type { LedgerState, StoreEvent } from '../ledger';
import { Art, Pill, Run, fmtDate, fmtClock, money, now, testFee } from '../ui';
import { STORE, WEEKLY } from './storeInfo';
import { eventCalendar, eventFormat, eventInstant } from './eventCalendar';
import './event-calendar.css';

const shopDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeZone: SHOP_TZ });

export function Events({ s, run, shopperId }: { s: LedgerState; run?: Run; shopperId?: string | null }) {
  const [saved, setSaved] = useState<Record<string, boolean>>({});
  const at = now();
  const inShop = upcomingEvents(s, at);
  const today = shopDay(at);
  const planned = Object.values(s.shows)
    .filter((x) => x.status === 'planned' && x.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date));
  const past = Object.values(s.shows)
    .filter((x) => x.status === 'ended')
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 3);

  return (
    <main className="wrap stack shop-page">
      <header className="shop-hero-lite">
        <h1>Shows and events</h1>
        <p className="muted">Live breaks and auctions on Whatnot, and table nights in the shop. Lounge members get first seats.</p>
      </header>

      <section className="stack">
        <h2>Live on Whatnot</h2>
        {planned.length === 0 ? (
          <div className="empty">
            <b>No live shows on the calendar yet.</b>
            <span>Follow {STORE.whatnot.join(' and ')} on Whatnot to get the next one.</span>
          </div>
        ) : (
          <div className="stack" style={{ gap: 10 }}>
            {planned.map((sh) => {
              const pids = Object.keys(sh.reservations);
              return (
                <article className="panel event" key={sh.id}>
                  <Cal {...calFor(sh.date)} tone="live" />
                  <div className="grow stack" style={{ gap: 6 }}>
                    <div className="spread">
                      <b>{sh.name}</b>
                      <Pill tone="info">Whatnot {sh.account ?? STORE.whatnot[0]}</Pill>
                    </div>
                    {pids.length > 0 && (
                      <div className="row" style={{ gap: 8 }}>
                        {pids.map((pid) => (
                          <span key={pid} className="row" style={{ gap: 6 }}>
                            <span className="thumb">
                              <Art p={s.products[pid]} size={40} />
                            </span>
                            <span className="small">{s.products[pid].name}</span>
                          </span>
                        ))}
                      </div>
                    )}
                    <p className="small muted">Held for the stream. Anything left goes back on this site after the show.</p>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="stack">
        <h2>In the shop</h2>
        {inShop.length === 0 && <p className="muted">No prereleases or tournaments on the calendar yet. Weekly nights are below.</p>}
        {inShop.map((e) => (
          <SeatCard key={e.id} s={s} e={e} run={run} shopperId={shopperId ?? undefined} />
        ))}
      </section>

      {inShop.length === 0 && (
      <section className="stack">
        <h2>Every week in the shop</h2>
        <div className="cols-2">
          {WEEKLY.map((w) => (
            <article className="panel event" key={w.name}>
              <Cal band="Weekly" big={w.day.slice(0, 3)} small={w.time} tone="weekly" />
              <div className="grow stack" style={{ gap: 6 }}>
                <b>{w.name}</b>
                <p className="small muted">{w.note}</p>
                <button className="btn small" aria-pressed={!!saved[w.name]} onClick={() => setSaved((x) => ({ ...x, [w.name]: !x[w.name] }))}>
                  {saved[w.name] ? 'Spot saved (demo)' : 'Save my spot'}
                </button>
              </div>
            </article>
          ))}
        </div>
        <p className="small muted">Sample schedule. The shop sets its real nights before launch.</p>
      </section>
      )}

      {past.length > 0 && (
        <section className="stack">
          <h2>Recent shows</h2>
          {past.map((sh) => (
            <div className="spread panel" key={sh.id}>
              <span>
                <b>{sh.name}</b> <span className="small muted">· {fmtDate(sh.date)}</span>
              </span>
              <Pill tone="good">Ended</Pill>
            </div>
          ))}
        </section>
      )}
    </main>
  );
}

function SeatCard({ s, e, run, shopperId }: { s: LedgerState; e: StoreEvent; run?: Run; shopperId?: string }) {
  const [name, setName] = useState('');
  const [entryId, setEntryId] = useState<string | null>(null);
  const starts = eventInstant(e.startsAt);
  const calendarHref = useMemo(() => {
    const file = eventCalendar(e, STORE.name);
    return file && `data:text/calendar;charset=utf-8,${encodeURIComponent(file)}`;
  }, [e]);
  const shopper = shopperId ? s.customers[shopperId] : undefined;
  const left = seatsLeft(s, e);
  const fee = feeFor(s, e, shopper?.id, now());
  const mine = shopper ? e.entries.find((x) => x.customerId === shopper.id && entryStatus(s, x) !== 'cancelled') : undefined;
  const entry = entryId ? e.entries.find((x) => x.id === entryId) : mine;
  const order = entry?.orderId ? s.orders[entry.orderId] : undefined;
  const st = entry ? entryStatus(s, entry) : undefined;
  const start = () => {
    if (!run) return;
    let id = '';
    const ok = run((x) => {
      const r = registerEntry(x, { eventId: e.id, name: shopper ? '' : name, customerId: shopper?.id, channel: 'web', at: now() });
      id = r.entryId;
      return r.state;
    });
    if (ok) setEntryId(id);
  };
  const approve = () => {
    if (!run || !order) return;
    const at = now();
    const amt = orderTotal(order);
    run((x) => setPaymentFee(recordPayment(x, order.id, { processor: 'north', transactionId: `test_${order.id}`, amountCents: amt, tipCents: 0, at }), order.id, testFee(amt), at), `Seat saved. See you ${fmtDate(e.startsAt)}.`);
  };
  const decline = () => {
    if (!run || !entry) return;
    run((x) => cancelEntry(x, e.id, entry.id, now()), 'Card declined. The seat went back on sale.');
    setEntryId(null);
  };
  return (
    <article className="panel event seat-card">
      {starts && <Cal {...calFor(shopDay(e.startsAt))} />}
      <div className="grow stack" style={{ gap: 6 }}>
        <div className="spread">
          <b>{e.name}</b>
          {e.status === 'running' ? <Pill tone="warn">Playing now</Pill> : left > 0 ? <Pill tone="info">{left} seats left</Pill> : <Pill tone="bad">Full</Pill>}
        </div>
        <span className="small muted">
          {e.game} · {eventFormat(e.format)} · {e.feeCents ? `${money(e.feeCents)} entry` : 'Free'}
          {e.memberFeeCents !== undefined && e.memberFeeCents < e.feeCents ? `, ${money(e.memberFeeCents)} for lounge members` : ''}
          {e.kit ? ' · kit included' : ''}
        </span>
        {starts && <time className="small" dateTime={e.startsAt}>{shopDate.format(starts)} at {fmtClock(e.startsAt)} Pittsburgh time</time>}
        {e.note && <p className="small">{e.note}</p>}
        {calendarHref && (
          <a className="btn calendar-link" download={`depot-${e.number}.ics`} href={calendarHref} aria-label={`Add to calendar: ${e.name}`}>
            Add to calendar
          </a>
        )}
        {e.status === 'planned' && !entry && run && (
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {!shopper && <input aria-label="Your name" placeholder="Your name" value={name} onChange={(ev) => setName(ev.target.value)} />}
            <button className="btn primary" onClick={start}>
              {left > 0 ? (fee ? `Save a seat, ${money(fee)}` : 'Save a free seat') : 'Join the waitlist'}
            </button>
          </div>
        )}
        {order && st === 'pending' && (
          <div className="terminal">
            <span className="muted small">North checkout, test mode · order {order.number}</span>
            <span className="amount">{money(orderTotal(order))}</span>
            {order.taxCents ? <span className="small muted">Includes {money(order.taxCents)} sales tax</span> : null}
            <span className="small">The seat is held while payment runs. No real card is asked for.</span>
            <button className="btn primary" onClick={approve}>
              Approve test payment
            </button>
            <button className="btn" style={{ background: 'transparent', color: 'inherit' }} onClick={decline}>
              Decline
            </button>
          </div>
        )}
        {st === 'paid' && (
          <div className="notice good">
            <b>Your seat is saved.</b> Check in at the counter when you get here.
          </div>
        )}
        {st === 'waitlist' && (
          <div className="notice">
            <b>You're on the waitlist.</b> If a seat opens, the shop holds it for you to pay.
          </div>
        )}
      </div>
    </article>
  );
}
