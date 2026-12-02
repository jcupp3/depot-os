// The Shelf's lounge and account page: what members get, and a member's own card, points, credit and pickups.
import { useState } from 'react';
import { checkIn } from '../ledger/customers';
import { cancelJoin, finishJoin, startJoin } from '../ledger/joinOnline';
import { orderTotal } from '../ledger/ledger';
import { defaultPlan, memberStatus, planOf, planPerks, pointsOf } from '../ledger/membership';
import { Money, Pill, ViewProps, fmtDate, money, now, orderLabel, pickupLine, testFee } from '../ui';
import type { LedgerState } from '../ledger/types';

export function Lounge({ s, run, shopperId, setShopper }: ViewProps & { shopperId: string | null; setShopper: (id: string | null) => void }) {
  const me = shopperId ? s.customers[shopperId] : undefined;
  const members = Object.values(s.customers).filter((c) => c.member);
  const plan = defaultPlan(s);
  const perks = plan ? planPerks(plan) : [];

  if (!me) {
    return (
      <main className="wrap stack shop-page">
        <header className="lounge-hero">
          <span className="eyebrow">Card Depot 412</span>
          <h1>The Lounge</h1>
          <p>For regulars. Better prices on sealed, first look at drops, and a seat in the shop on show nights.</p>
        </header>
        <div className="perks">
          {perks.map((x) => (
            <div className="perk" key={x.text}>
              <b>{x.text}</b>
            </div>
          ))}
          <div className="perk">
            <b>Trade-ins for store credit</b>
            <span>Bring cards in. Credit lands on your account.</span>
          </div>
        </div>
        {plan?.priceCents != null && (
          <p className="small">
            {plan.name}: {money(plan.priceCents)}
            {plan.billing === 'monthly' ? ' a month' : plan.billing === 'yearly' ? ' a year' : ''}
          </p>
        )}
        {s.membership.howToJoin && <p className="small">{s.membership.howToJoin}</p>}
        {!s.membership.confirmedByShop && <p className="small muted">Demo price and perks. The shop sets the real ones.</p>}
        <section className="panel stack" style={{ gap: 10 }}>
          <h2>See a member's account</h2>
          <p className="small muted">Demo: pick a sample member. Real sign-in comes with the live site.</p>
          <div className="chips">
            {members.map((c) => (
              <button className="chip" key={c.id} onClick={() => setShopper(c.id)}>
                {c.name}
              </button>
            ))}
          </div>
          <JoinForm s={s} run={run} onJoined={setShopper} />
        </section>
      </main>
    );
  }

  const here = me.visits.some((v) => v.slice(0, 10) === now().slice(0, 10));
  const orders = Object.values(s.orders)
    .filter((o) => o.memberId === me.id && o.status !== 'cancelled')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 6);
  const ready = orders.filter((o) => o.fulfillmentStatus === 'ready');

  return (
    <main className="wrap stack shop-page">
      <div className="member-card">
        <div className="spread">
          <span className="eyebrow">Card Depot 412 Lounge</span>
          {me.member ? <Pill tone="gold">{planOf(s, me)?.name ?? 'Member'}</Pill> : <Pill>Guest</Pill>}
        </div>
        <h1>{me.name}</h1>
        {me.renewsOn && (
          <p className="small">
            {memberStatus(s, me, now()) === 'lapsed' ? `Membership lapsed ${fmtDate(me.renewsOn)}. Renew at the counter.` : `Renews ${fmtDate(me.renewsOn)}`}
          </p>
        )}
        <div className="member-stats">
          <div>
            <span className="v">{pointsOf(s, me.id).left}</span>
            <span className="small">points</span>
          </div>
          <div>
            <span className="v">{money(me.creditCents)}</span>
            <span className="small">store credit</span>
          </div>
          <div>
            <span className="v">{me.visits.length}</span>
            <span className="small">visits</span>
          </div>
        </div>
        <span className="member-id">Show at the counter · {me.id.toUpperCase()}</span>
      </div>
      {ready.length > 0 && (
        <div className="notice good">
          <b>Ready for pickup:</b> {ready.map((o) => o.number).join(', ')}. {pickupLine()}.
        </div>
      )}
      {me.member && (
        <button className="btn primary big" disabled={here} onClick={() => run((x) => checkIn(x, me.id, now()), "You're checked in. Grab a seat.")}>
          {here ? 'Checked in today' : "I'm here: check in"}
        </button>
      )}
      <section className="panel">
        <h2>Your orders</h2>
        {orders.length === 0 && <p className="muted">No orders yet.</p>}
        <div className="list">
          {orders.map((o) => (
            <div className="list-row" key={o.id}>
              <span className="grow small">
                {o.number} · {o.lines.map((l) => s.products[l.productId]?.name).join(', ')}
                <span className="muted" style={{ display: 'block' }}>{fmtDate(o.createdAt)}</span>
              </span>
              {orderLabel(o)}
              <Money c={orderTotal(o)} />
            </div>
          ))}
        </div>
      </section>
      <section className="panel">
        <h2>Trade in cards</h2>
        <p className="small">Bring cards to the counter. We price them from recent sales. Store credit pays more than cash and shows up here right away.</p>
      </section>
      <button className="btn" style={{ alignSelf: 'start' }} onClick={() => setShopper(null)}>
        Sign out (demo)
      </button>
    </main>
  );
}

/** Join online: name, then the first period's dues on North test mode. */
function JoinForm({ s, run, onJoined }: { s: LedgerState; run: ViewProps['run']; onJoined: (id: string) => void }) {
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [pending, setPending] = useState<{ orderId: string; customerId: string } | null>(null);
  const plan = defaultPlan(s);
  const order = pending ? s.orders[pending.orderId] : undefined;
  if (!plan || plan.priceCents == null || plan.billing == null) return null;
  const per = plan.billing === 'monthly' ? ' a month' : plan.billing === 'yearly' ? ' a year' : '';
  const start = () => {
    let got: { orderId: string; customerId: string } | null = null;
    if (
      run((x) => {
        const r = startJoin(x, { name, contact, at: now() });
        got = { orderId: r.orderId, customerId: r.customerId };
        return r.state;
      })
    )
      setPending(got);
  };
  if (pending && order) {
    const amt = orderTotal(order);
    return (
      <div className="terminal">
        <span className="muted small">North checkout, test mode · order {order.number}</span>
        <span className="amount">{money(amt)}</span>
        <span className="small">{plan.name}, first {plan.billing === 'yearly' ? 'year' : plan.billing === 'monthly' ? 'month' : 'payment'}. No real card is asked for.</span>
        <button
          className="btn primary"
          onClick={() => {
            if (run((x) => finishJoin(x, { ...pending, amountCents: amt, feeCents: testFee(amt), at: now() }), `Welcome to the lounge, ${name.trim().split(' ')[0]}.`)) onJoined(pending.customerId);
          }}
        >
          Approve test payment
        </button>
        <button
          className="btn"
          style={{ background: 'transparent', color: 'inherit' }}
          onClick={() => {
            run((x) => cancelJoin(x, pending.orderId, now()), 'Card declined. Nothing was charged.');
            setPending(null);
          }}
        >
          Decline
        </button>
      </div>
    );
  }
  return (
    <div className="stack" style={{ gap: 8 }}>
      <h2>Join</h2>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <input aria-label="Your name" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} />
        <input aria-label="Phone or email" placeholder="Phone or email (optional)" value={contact} onChange={(e) => setContact(e.target.value)} />
        <button className="btn primary" onClick={start}>
          Join for {money(plan.priceCents)}
          {per}
        </button>
      </div>
      <p className="small muted">Pay on North. Demo: test mode, nothing is charged.</p>
    </div>
  );
}
