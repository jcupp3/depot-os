// The Shelf: what a collector sees on their phone. Every number comes from the ledger.
import { useMemo, useState } from 'react';
import {
  addWant, cancelOrder, createOrder, orderTotal, pctLabel, recordPayment, setPaymentFee, shopCatalog, stockOf, taxPreview,
  type LedgerState, type ShopItem,
} from './ledger';
import { Art, Money, Pill, ViewProps, fmtDate, memberPrice, MEMBER_PCT, now, orderLabel, pickupLine, testFee } from './ui';

const FILTERS: { key: string; label: string; match: (cat: string, kind: string) => boolean }[] = [
  { key: 'all', label: 'All', match: () => true },
  { key: 'pokemon', label: 'Pokémon', match: (c, k) => c === 'Pokémon' && k === 'sealed' },
  { key: 'sports', label: 'Sports wax', match: (c) => ['Football', 'Baseball', 'Hockey', 'Basketball'].includes(c) },
  { key: 'tcg', label: 'Lorcana, DBS, Marvel', match: (c) => ['Disney Lorcana', 'Dragon Ball Super', 'Marvel'].includes(c) },
  { key: 'singles', label: 'Singles and slabs', match: (_c, k) => k === 'raw' || k === 'graded' },
  { key: 'supplies', label: 'Supplies', match: (c) => c === 'Supplies' },
];

function Avail({ i }: { i: ShopItem }) {
  switch (i.availability) {
    case 'in_stock':
      return <Pill tone="good">In stock · {i.available}</Pill>;
    case 'low':
      return <Pill tone="warn">Only {i.available} left</Pill>;
    case 'sold_out':
      return <Pill tone="bad">Sold out</Pill>;
    case 'upcoming':
      return <Pill tone="info">Out {i.releaseDate ? fmtDate(i.releaseDate) : 'soon'}</Pill>;
    case 'paused':
      return <Pill tone="warn">Checking stock</Pill>;
  }
}

function formatLabel(s: LedgerState, i: ShopItem) {
  const p = s.products[i.productId];
  if (p.kind === 'graded') return 'Graded slab';
  if (p.kind === 'raw') return 'Raw single';
  if (i.format === 'case') return `Case of ${i.contains?.qty}`;
  return null;
}

export function Shelf({ s, run, openId, onOpen }: ViewProps & { openId: string | null; onOpen: (id: string | null) => void }) {
  const [filter, setFilter] = useState('all');
  const items = useMemo(() => shopCatalog(s), [s]);
  const f = FILTERS.find((x) => x.key === filter)!;
  const shown = items.filter((i) => f.match(i.category ?? '', s.products[i.productId].kind));
  const inStock = shown.filter((i) => (i.availability === 'in_stock' || i.availability === 'low' || i.availability === 'paused') && s.products[i.productId].kind === 'sealed');
  const singles = shown.filter((i) => s.products[i.productId].kind !== 'sealed' && i.availability !== 'sold_out');
  const upcoming = items.filter((i) => i.availability === 'upcoming');
  const soldOut = shown.filter((i) => i.availability === 'sold_out' && !s.products[i.productId].contains);
  const shows = Object.values(s.shows)
    .filter((x) => x.status === 'planned')
    .sort((a, b) => a.date.localeCompare(b.date));
  const paused = s.channelHealth.web.status === 'paused';
  const myOrders = Object.values(s.orders)
    .filter((o) => o.channel === 'web' && o.customerName === 'Demo customer' && o.status === 'paid')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const Grid = ({ list }: { list: ShopItem[] }) => (
    <div className="grid">
      {list.map((i) => {
        const fl = formatLabel(s, i);
        return (
          <button key={i.productId} className="card" onClick={() => onOpen(i.productId)}>
            <div className="art">
              <Art p={s.products[i.productId]} />
            </div>
            <div className="body">
              <div className="row" style={{ gap: 6 }}>
                <Avail i={i} />
                {fl && <Pill>{fl}</Pill>}
              </div>
              <div className="name">{i.name}</div>
              <div className="spread" style={{ marginTop: 'auto' }}>
                <span className="price">
                  <Money c={i.priceCents} />
                </span>
                {s.products[i.productId].kind === 'sealed' && i.category !== 'Supplies' && (
                  <span className="member">Members <Money c={memberPrice(i.priceCents)} /></span>
                )}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );

  return (
    <>
      <section className="hero">
        <div className="wrap">
          <span className="eyebrow" style={{ color: '#f2b705' }}>The Shelf · Mt. Lebanon</span>
          <h1>See what's on the shelf today. Pay now, pick up when it's ready.</h1>
          <p>No calling to ask if it's in. We text you the moment your order is pulled and waiting at the counter.</p>
          <div className="row">
            <Pill tone="gold">{pickupLine()}</Pill>
            <span className="small" style={{ color: '#aeb6c4' }}>Mon, Wed–Fri 4–9 · Sat 12–6 · Sun 1–7 · Closed Tue</span>
          </div>
        </div>
      </section>
      <main className="wrap stack">
        {paused && (
          <div className="notice bad">
            Online stock is paused while the shop's count syncs. Nothing here can be bought until it's back, so nobody pays for a box that's gone.
          </div>
        )}
        {myOrders.length > 0 && (
          <div className="panel">
            <h3>Your pickups</h3>
            {myOrders.map((o) => (
              <div className="spread" key={o.id}>
                <span>
                  <b className="num">{o.number}</b> · {o.lines.map((l) => `${l.qty} × ${s.products[l.productId].name}`).join(', ')}
                </span>
                {orderLabel(o)}
              </div>
            ))}
          </div>
        )}
        <div className="chips" role="group" aria-label="Filter">
          {FILTERS.map((x) => (
            <button key={x.key} className="chip" aria-pressed={filter === x.key} onClick={() => setFilter(x.key)}>
              {x.label}
            </button>
          ))}
        </div>

        {inStock.length > 0 && (
          <section className="stack">
            <div className="section-head">
              <h2>In stock for pickup</h2>
              <span className="muted small">{inStock.length} items · counts update with every sale</span>
            </div>
            <Grid list={inStock} />
          </section>
        )}

        {singles.length > 0 && (
          <section className="stack">
            <div className="section-head">
              <h2>Singles and slabs</h2>
              <span className="muted small">The exact card, one of one</span>
            </div>
            <Grid list={singles} />
          </section>
        )}

        {filter === 'all' && upcoming.length > 0 && (
          <section className="stack">
            <h2>New and upcoming</h2>
            <Grid list={upcoming} />
          </section>
        )}

        {filter === 'all' && shows.length > 0 && (
          <section className="stack">
            <h2>Next live shows</h2>
            <div className="cols-2">
              {shows.map((sh) => (
                <div className="panel" key={sh.id}>
                  <div className="spread">
                    <h3>{sh.name}</h3>
                    <Pill tone="info">Whatnot {sh.account ?? ''}</Pill>
                  </div>
                  <p className="muted small">{fmtDate(sh.date)} · live on Whatnot. Show stock is held for the stream, so it isn't sold here.</p>
                  <div className="row">
                    {Object.keys(sh.reservations).map((pid) => (
                      <span key={pid} className="row" style={{ gap: 6 }}>
                        <span style={{ width: 44, height: 44, display: 'inline-grid', placeItems: 'center', background: 'var(--art-bg)', borderRadius: 8 }}>
                          <Art p={s.products[pid]} size={42} />
                        </span>
                        <span className="small">{s.products[pid].name}</span>
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {soldOut.length > 0 && (
          <section className="stack">
            <h2>Sold out</h2>
            <Grid list={soldOut} />
          </section>
        )}
      </main>
      {openId && <ProductDrawer s={s} run={run} id={openId} onClose={() => onOpen(null)} />}
    </>
  );
}

function ProductDrawer({ s, run, id, onClose }: ViewProps & { id: string; onClose: () => void }) {
  const p = s.products[id];
  const item = shopCatalog(s).find((i) => i.productId === id)!;
  const [qty, setQty] = useState(1);
  const [member, setMember] = useState(true);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [declined, setDeclined] = useState(false);
  const [contact, setContact] = useState('');
  const order = orderId ? s.orders[orderId] : null;
  const perk = member && p.kind === 'sealed' && p.category !== 'Supplies';
  const unit = p.shelfPriceCents;
  const discount = perk ? unit * qty - memberPrice(unit) * qty : 0;
  const subtotal = unit * qty - discount;
  const tax = taxPreview(s, { channel: 'web', subtotalCents: subtotal, exempt: p.noTax });
  const canBuy = item.availability === 'in_stock' || item.availability === 'low';
  const st = stockOf(s, id);

  const startCheckout = () => {
    let oid = '';
    const ok = run((x) => {
      const r = createOrder(x, {
        channel: 'web',
        at: now(),
        fulfillment: 'pickup',
        customerName: 'Demo customer',
        memberId: perk ? 'member-demo' : undefined,
        lines: [{ productId: id, qty, discountCents: discount }],
      });
      oid = r.orderId;
      return r.state;
    });
    if (ok) {
      setDeclined(false);
      setOrderId(oid);
    }
  };
  const approve = () => {
    if (!order) return;
    const at = now();
    run((x) => {
      const amount = orderTotal(x.orders[order.id]);
      const paid = recordPayment(x, order.id, { processor: 'north', transactionId: `test_${order.id}`, amountCents: amount, tipCents: 0, at });
      return setPaymentFee(paid, order.id, testFee(amount), at);
    }, `Paid. Order ${order.number} is in the pickup queue.`);
  };
  const decline = () => {
    if (!order) return;
    run((x) => cancelOrder(x, order.id, now(), 'card declined'));
    setOrderId(null);
    setDeclined(true);
  };

  return (
    <div className="scrim" onClick={onClose}>
      <div className="drawer" role="dialog" aria-label={p.name} onClick={(e) => e.stopPropagation()}>
        <div className="spread">
          <Avail i={item} />
          <button className="btn small" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="art">
          <Art p={p} size={280} />
        </div>
        <h2>{p.name}</h2>
        {p.description && <p className="muted">{p.description}</p>}
        {item.contains && (
          <p className="small">
            Sealed case of {item.contains.qty} × {item.contains.name}.
          </p>
        )}
        <div className="spread">
          <span className="price num" style={{ fontSize: '1.5rem', fontWeight: 700 }}>
            <Money c={unit} />
          </span>
          {p.kind === 'sealed' && p.category !== 'Supplies' && (
            <span className="member">
              Collectors Club price <Money c={memberPrice(unit)} /> ({MEMBER_PCT}% off)
            </span>
          )}
        </div>

        {!order || order.status === 'cancelled' ? (
          canBuy ? (
            <div className="panel">
              <div className="spread">
                <span>Quantity</span>
                <span className="qty">
                  <button aria-label="Fewer" onClick={() => setQty(Math.max(1, qty - 1))}>
                    −
                  </button>
                  <span>{qty}</span>
                  <button aria-label="More" onClick={() => setQty(Math.min(st.available, qty + 1))}>
                    +
                  </button>
                </span>
              </div>
              {p.kind === 'sealed' && p.category !== 'Supplies' && (
                <label className="check">
                  <input type="checkbox" checked={member} onChange={(e) => setMember(e.target.checked)} /> I'm a Collectors Club member
                </label>
              )}
              <div className="spread">
                <span>Subtotal</span>
                <Money c={subtotal} />
              </div>
              <div className="spread">
                <span>Sales tax{tax.bps > 0 && ` (${pctLabel(tax.bps)})`}</span>
                <Money c={tax.taxCents} />
              </div>
              <div className="spread">
                <b>Total for pickup</b>
                <Money c={subtotal + tax.taxCents} strong />
              </div>
              <button className="btn primary" onClick={startCheckout}>
                Pay for pickup
              </button>
              <p className="muted small">{pickupLine()}. Demo checkout: no card is asked for and nothing is charged.</p>
              {declined && <div className="notice bad">Card declined. The box went straight back on the shelf for the next person.</div>}
            </div>
          ) : item.availability === 'upcoming' || item.availability === 'sold_out' ? (
            <div className="panel">
              <h3>{item.availability === 'upcoming' ? 'Get told the day it lands' : 'Get told when it restocks'}</h3>
              <label className="field">
                Name or phone (demo, not saved anywhere but this page)
                <input id="want-contact" value={contact} onChange={(e) => setContact(e.target.value)} placeholder="Demo collector" />
              </label>
              <button
                className="btn primary"
                onClick={() => run((x) => addWant(x, { contact: contact || 'Demo collector', productId: id, at: now() }), "You're on the list.")}
              >
                Join the want list
              </button>
            </div>
          ) : (
            <div className="notice">Online stock is paused while the count syncs.</div>
          )
        ) : order.status === 'awaiting_payment' ? (
          <div className="terminal">
            <span className="muted small">North checkout (test mode)</span>
            <span className="amount">
              <Money c={orderTotal(order)} />
            </span>
            <span className="small">
              Depot order <b className="num">{order.number}</b> sent with the payment. The box is held for you while you pay.
            </span>
            <div className="row">
              <button className="btn primary" onClick={approve}>
                Approve test payment
              </button>
              <button className="btn" onClick={decline} style={{ background: 'transparent', color: 'inherit' }}>
                Decline
              </button>
            </div>
          </div>
        ) : (
          <div className="panel">
            <div className="spread">
              <h3>Order {order.number}</h3>
              {orderLabel(order)}
            </div>
            <p>
              Paid <Money c={orderTotal(order)} />. We'll text you when it's pulled and waiting at the counter. No need to call.
            </p>
            {order.fulfillmentStatus === 'ready' && (
              <div className="sms">Card Depot 412: your order {order.number} is ready at the counter. Show this text at pickup.</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
