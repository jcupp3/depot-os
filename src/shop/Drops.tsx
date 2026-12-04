// The Shelf's Drops page: staff drop notes, the release calendar, collector restock reports on a drawn
// map, and what's arriving at Card Depot 412. Reports are unverified and anyone can flag one. Where the
// shop has an item in stock, a plain line offers to reserve one for pickup; checkout is North test mode.
import { useLayoutEffect, useRef, useState } from 'react';
import {
  AGE_LABEL, KIND_LABEL, SHELF_LABEL, addReport, addWatch, ageText, alertsFor, confirmReport, depotLine, depotLineText, dropCalendar, dropFeed,
  flagReport, incomingBoard, mapPins, removeWatch, truckReports, type DepotLine, type MapPin,
} from '../ledger';
import { addWant, cancelOrder, createOrder, orderTotal, recordPayment, setPaymentFee } from '../ledger';
import { sampleReleases } from '../ledger';
import type { LedgerState, ReportKind, ShelfCount } from '../ledger';
import { Art, Pill, Run, fmtDate, money, now, pickupLine, testFee } from '../ui';
import { Cal, calFor } from './Polish';
import './drop-reservation.css';

type OpenReservation = (item: DepotLine, triggerId: string) => void;

const RADII: [string, number | undefined][] = [
  ['5 mi', 5],
  ['10 mi', 10],
  ['25 mi', 25],
  ['Any', undefined],
];

export function Drops({ s, run, shopperId }: { s: LedgerState; run?: Run; shopperId?: string | null }) {
  const at = now();
  const shopper = shopperId ? s.customers[shopperId] : undefined;
  const [handle, setHandle] = useState(shopper?.name ?? '');
  const [reserve, setReserve] = useState<DepotLine | null>(null);
  const triggerToRestore = useRef('');
  const heading = useRef<HTMLHeadingElement>(null);
  const openReservation: OpenReservation = (item, triggerId) => {
    triggerToRestore.current = triggerId;
    setReserve(item);
  };
  useLayoutEffect(() => {
    if (reserve || !triggerToRestore.current) return;
    // Holding the last unit removes its Reserve button. Cancellation may have just restored it.
    (document.getElementById(triggerToRestore.current) ?? heading.current)?.focus();
    triggerToRestore.current = '';
  }, [reserve]);
  const notes = dropFeed(s).slice(0, 4);
  const cal = dropCalendar(s, sampleReleases(), at).slice(0, 8);

  return (
    <main className="wrap stack shop-page drops">
      <header className="shop-hero-lite">
        <span className="eyebrow">Drop Desk</span>
        <h1 ref={heading} tabIndex={-1}>Drops and restocks</h1>
        <p className="muted">Release dates, what's coming in, and restocks spotted around town.</p>
      </header>

      {notes.length > 0 && (
        <section className="stack" aria-labelledby="h-feed">
          <h2 id="h-feed">From the counter</h2>
          <div className="stack" style={{ gap: 8 }}>
            {notes.map((n) => {
              const d = depotLine(s, n.productId);
              return (
                <article className="panel drop-note" key={n.id}>
                  <div className="spread">
                    <b>{n.by.replace(/ \(sample\)$/, '')}</b>
                    <span className="small muted">{ageText(n.at, at)}</span>
                  </div>
                  <p>{n.text}</p>
                  {d && <InStock d={d} id={`reserve-note-${n.id}`} onReserve={run ? openReservation : undefined} />}
                </article>
              );
            })}
          </div>
        </section>
      )}

      <section className="stack" aria-labelledby="h-cal">
        <h2 id="h-cal">Release calendar</h2>
        {cal.length === 0 ? (
          <div className="empty">
            <b>No release dates on file.</b>
          </div>
        ) : (
          <div className="stack" style={{ gap: 8 }}>
            {cal.map((e) => (
              <article className="panel event" key={`${e.date}|${e.title}`}>
                <Cal {...calFor(e.date)} tone={e.kind === 'incoming' ? 'live' : undefined} />
                <div className="grow stack" style={{ gap: 4 }}>
                  <div className="spread">
                    <b>{e.title}</b>
                    <Pill tone={e.kind === 'incoming' ? 'good' : e.kind === 'restock_elsewhere' ? undefined : 'info'}>
                      {e.kind === 'incoming' ? 'Arriving here' : e.kind === 'release' ? 'Release' : e.kind === 'restock_elsewhere' ? 'Other store' : 'Announced'}
                    </Pill>
                  </div>
                  {(e.kind === 'incoming' || e.kind === 'restock_elsewhere' || e.kind === 'announcement') && (
                    <span className="small muted">{e.kind === 'restock_elsewhere' ? 'Spotted at another store.' : e.kind === 'announcement' ? 'No date yet.' : e.detail}</span>
                  )}
                  {e.depot && <InStock d={e.depot} id={`reserve-release-${e.date}-${encodeURIComponent(e.title)}`} onReserve={run ? openReservation : undefined} />}
                </div>
              </article>
            ))}
          </div>
        )}
        <p className="small muted">Sample dates for the demo.</p>
      </section>

      <RestockMap s={s} run={run} at={at} handle={handle} setHandle={setHandle} onReserve={run ? openReservation : undefined} />

      <Arriving s={s} run={run} at={at} handle={handle} />

      {run && <Alerts s={s} run={run} at={at} handle={handle} />}

      {reserve && run && <ReserveSheet s={s} run={run} d={reserve} shopperId={shopperId ?? null} onClose={() => setReserve(null)} />}
    </main>
  );
}

/** The one line shown when Card Depot 412 has the item. */
export function InStock({ d, id, onReserve }: { d: DepotLine; id?: string; onReserve?: OpenReservation }) {
  return (
    <div className="in-stock">
      <span>
        <b>We have it</b> · {money(d.priceCents)}
      </span>
      {onReserve && (
        <button id={id} className="btn small" onClick={e => onReserve(d, e.currentTarget.id)}>
          Reserve
        </button>
      )}
    </div>
  );
}

function RestockMap({
  s, run, at, handle, setHandle, onReserve,
}: { s: LedgerState; run?: Run; at: string; handle: string; setHandle: (h: string) => void; onReserve?: OpenReservation }) {
  const [q, setQ] = useState('');
  const [radius, setRadius] = useState<number | undefined>(10);
  const [pick, setPick] = useState<string | null>(null);
  const [form, setForm] = useState(false);
  const pins = mapPins(s, at, { query: q, radiusMi: radius });
  const stores = Object.values(s.drops.stores);
  const depot = stores.find((x) => x.depot);
  const need = () => {
    if (handle.trim()) return true;
    run?.(() => {
      throw new Error('Add your handle first, above the map.');
    });
    return false;
  };
  return (
    <section className="stack" aria-labelledby="h-map">
      <div className="spread">
        <h2 id="h-map">Restock map</h2>
        {run && (
          <button className="btn small" aria-pressed={form} onClick={() => setForm((f) => !f)}>
            Report a restock
          </button>
        )}
      </div>
      <p className="small muted">Reports come from collectors and are not checked by Card Depot 412. They fade as they age and drop off after a day.</p>
      {form && run && <ReportForm s={s} run={run} handle={handle} setHandle={setHandle} onDone={() => setForm(false)} />}
      <div className="row map-tools">
        <label className="grow">
          <span className="small muted">Product</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Prismatic, 151, Mega..." />
        </label>
        <div className="seg" role="group" aria-label="Distance">
          {RADII.map(([label, r]) => (
            <button key={label} aria-pressed={radius === r} onClick={() => setRadius(r)}>
              {label}
            </button>
          ))}
        </div>
        {run && (
          <label>
            <span className="small muted">Your handle</span>
            <input value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="@handle" />
          </label>
        )}
      </div>
      <div className="map-grid">
        <svg className="restock-map" viewBox="-15 -10 30 20" role="img" aria-label={`Map with ${pins.length} restock report${pins.length === 1 ? '' : 's'}`}>
          {[5, 10].map((r) => (
            <circle key={r} cx={0} cy={0} r={r} className="map-ring" />
          ))}
          {radius !== undefined && <circle cx={0} cy={0} r={radius} className="map-radius" />}
          {stores
            .filter((x) => !x.depot)
            .map((x) => (
              <circle key={x.id} cx={x.x} cy={-x.y} r={0.25} className="map-store" />
            ))}
          {depot && (
            <g className="map-depot">
              <rect x={-0.7} y={-0.7} width={1.4} height={1.4} rx={0.25} />
              <text x={0} y={1.9} textAnchor="middle">
                Card Depot 412
              </text>
            </g>
          )}
          {pins.map((p) => (
            <g
              key={p.report.id}
              className={`map-pin age-${p.bucket}${pick === p.report.id ? ' picked' : ''}`}
              transform={`translate(${p.store.x} ${-p.store.y})`}
              onClick={() => setPick(p.report.id)}
            >
              <circle r={0.75} />
              <title>{`${p.report.product} at ${p.store.name}, ${ageText(p.report.at, at)}`}</title>
            </g>
          ))}
        </svg>
        <div className="map-key small muted">
          <span>
            <i className="dot age-hour" /> {AGE_LABEL.hour}
          </span>
          <span>
            <i className="dot age-six" /> {AGE_LABEL.six}
          </span>
          <span>
            <i className="dot age-older" /> {AGE_LABEL.older}
          </span>
          <span>Drawn sample map. Rings at 5 and 10 miles.</span>
        </div>
      </div>
      {pins.length === 0 ? (
        <div className="empty">
          <b>No reports {radius ? `within ${radius} miles` : 'right now'}.</b>
          <span>Try a wider distance or clear the product filter.</span>
        </div>
      ) : (
        <div className="stack" style={{ gap: 8 }}>
          {pins.map((p) => (
            <ReportCard key={p.report.id} p={p} at={at} picked={pick === p.report.id} run={run} handle={handle} need={need} onReserve={onReserve} />
          ))}
        </div>
      )}
    </section>
  );
}

function ReportCard({
  p, at, picked, run, handle, need, onReserve,
}: { p: MapPin; at: string; picked: boolean; run?: Run; handle: string; need: () => boolean; onReserve?: OpenReservation }) {
  const r = p.report;
  const me = handle.trim().replace(/^@/, '').toLowerCase();
  return (
    <article className={`panel report age-${p.bucket}${picked ? ' picked' : ''}`}>
      <div className="spread">
        <b>{r.product}</b>
        <Pill>Unverified</Pill>
      </div>
      <span className="small">
        {KIND_LABEL[r.kind]} at {p.store.name}, {p.store.area} · {p.miles} mi
        {r.shelf ? ` · ${SHELF_LABEL[r.shelf]}` : ''}
      </span>
      <span className="small muted">
        @{r.by} · {ageText(r.at, at)}
        {r.confirms.length > 0 ? ` · ${r.confirms.length} saw it too` : ''}
        {r.flags.length > 0 ? ` · flagged by ${r.flags.length}` : ''}
      </span>
      {run && (
        <div className="row" style={{ gap: 8 }}>
          <button className="btn small" aria-pressed={r.confirms.includes(me)} onClick={() => need() && run((x) => confirmReport(x, r.id, handle), 'Thanks. Marked as seen.')}>
            I saw it too
          </button>
          <button className="btn small" aria-pressed={r.flags.includes(me)} onClick={() => need() && run((x) => flagReport(x, r.id, handle), 'Flagged. Staff will look at it.')}>
            Flag as wrong
          </button>
        </div>
      )}
      {p.depot && <InStock d={p.depot} id={`reserve-report-${r.id}`} onReserve={onReserve} />}
    </article>
  );
}

function ReportForm({ s, run, handle, setHandle, onDone }: { s: LedgerState; run: Run; handle: string; setHandle: (h: string) => void; onDone: () => void }) {
  const stores = Object.values(s.drops.stores).filter((x) => !x.depot);
  const [storeId, setStoreId] = useState(stores[0]?.id ?? '');
  const [product, setProduct] = useState('');
  const [kind, setKind] = useState<ReportKind>('restock');
  const [shelf, setShelf] = useState<ShelfCount | undefined>(undefined);
  const post = () => {
    if (run((x) => addReport(x, { storeId, product, kind, shelf: kind === 'restock' ? shelf : undefined, by: handle, at: now() }).state, 'Report posted. It shows as unverified.')) {
      setProduct('');
      setShelf(undefined);
      onDone();
    }
  };
  return (
    <div className="panel stack report-form">
      <div className="cols-2">
        <label>
          <span className="small muted">Store</span>
          <select value={storeId} onChange={(e) => setStoreId(e.target.value)}>
            {stores.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}, {x.area}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="small muted">What you saw</span>
          <input value={product} onChange={(e) => setProduct(e.target.value)} placeholder="Product name" />
        </label>
        <label>
          <span className="small muted">Type</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as ReportKind)}>
            {(Object.keys(KIND_LABEL) as ReportKind[]).map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="small muted">Your handle</span>
          <input value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="@handle" />
        </label>
      </div>
      {kind === 'restock' && (
        <div className="seg" role="group" aria-label="How many on the shelf">
          {(Object.keys(SHELF_LABEL) as ShelfCount[]).map((k) => (
            <button key={k} aria-pressed={shelf === k} onClick={() => setShelf(k)}>
              {k === 'under10' ? 'Under 10' : '10 or more'}
            </button>
          ))}
        </div>
      )}
      <div className="row" style={{ gap: 8 }}>
        <button className="btn primary" onClick={post}>
          Post report
        </button>
        <span className="small muted">Your handle shows on the report. Others can confirm or flag it.</span>
      </div>
    </div>
  );
}

function Arriving({ s, run, at, handle }: { s: LedgerState; run?: Run; at: string; handle: string }) {
  const rows = incomingBoard(s, at);
  const trucks = truckReports(s, at);
  const [asked, setAsked] = useState<Record<string, boolean>>({});
  const [contact, setContact] = useState('');
  return (
    <section className="stack" aria-labelledby="h-in">
      <h2 id="h-in">Arriving at Card Depot 412</h2>
      {rows.length === 0 ? (
        <p className="muted">Nothing on order right now.</p>
      ) : (
        <div className="stack" style={{ gap: 8 }}>
          {rows.map((r) => (
            <article className="panel incoming" key={r.shipment.id}>
              <span className="thumb">
                <Art p={r.product} size={48} />
              </span>
              <div className="grow stack" style={{ gap: 4 }}>
                <b>{r.product.name}</b>
                <span className="small">
                  {r.late ? `Was due ${fmtDate(r.shipment.eta)}` : `Arriving ${fmtDate(r.shipment.eta)}`} · {money(r.product.shelfPriceCents)}
                  {r.shipment.status === 'shipped' ? ' · Shipped from the distributor' : ''}
                </span>
                {run &&
                  (asked[r.shipment.id] ? (
                    <span className="small good-text">We'll text you when it's on the shelf.</span>
                  ) : (
                    <div className="row" style={{ gap: 8 }}>
                      <input className="grow" value={contact} onChange={(e) => setContact(e.target.value)} placeholder="Phone or email" aria-label="Phone or email" />
                      <button
                        className="btn small"
                        onClick={() =>
                          run((x) => addWant(x, { contact: contact || handle, productId: r.product.id, at: now() }), 'Added. You get a text when it lands.') &&
                          setAsked((a) => ({ ...a, [r.shipment.id]: true }))
                        }
                      >
                        Text me when it's in
                      </button>
                    </div>
                  ))}
              </div>
            </article>
          ))}
        </div>
      )}
      <p className="small muted">Dates come from our distributor and can move. Items can be reserved once they're counted in.</p>
      {trucks.length > 0 && (
        <>
          <h3>Delivery reports around town</h3>
          <ul className="truck-list">
            {trucks.map((p) => (
              <li key={p.report.id} className="small">
                <b>{KIND_LABEL[p.report.kind]}</b> at {p.store.name}, {p.store.area} · {p.report.product} · {ageText(p.report.at, at)} · <span className="muted">Unverified</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Alerts({ s, run, at, handle }: { s: LedgerState; run: Run; at: string; handle: string }) {
  const [query, setQuery] = useState('');
  const [radius, setRadius] = useState(10);
  const me = handle.trim().replace(/^@/, '').toLowerCase();
  const mine = me ? Object.values(s.drops.watches).filter((w) => w.handle === me) : [];
  const alerts = alertsFor(s, at).filter((a) => mine.some((w) => w.id === a.watchId));
  return (
    <section className="stack" aria-labelledby="h-alerts">
      <h2 id="h-alerts">Restock alerts</h2>
      <p className="small muted">{me ? 'Get a text when someone spots what you watch nearby.' : 'Add your handle above the map, then pick what to watch.'} Demo: no texts go out.</p>
      <div className="row map-tools">
        <label className="grow">
          <span className="small muted">Watch for</span>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Product name" />
        </label>
        <div className="seg" role="group" aria-label="Alert distance">
          {[5, 10, 25].map((r) => (
            <button key={r} aria-pressed={radius === r} onClick={() => setRadius(r)}>
              {r} mi
            </button>
          ))}
        </div>
        <button className="btn" onClick={() => run((x) => addWatch(x, { handle, query, radiusMi: radius }).state, 'Alert on.') && setQuery('')}>
          Turn on alert
        </button>
      </div>
      {mine.length > 0 && (
        <ul className="watch-list">
          {mine.map((w) => (
            <li key={w.id} className="spread small">
              <span>
                <b>{w.query}</b> within {w.radiusMi} mi
              </span>
              <button className="btn small" onClick={() => run((x) => removeWatch(x, w.id), 'Alert off.')}>
                Turn off
              </button>
            </li>
          ))}
        </ul>
      )}
      {alerts.length > 0 && (
        <div className="stack" style={{ gap: 8 }}>
          <h3>Your alerts right now</h3>
          {alerts.map((a) => (
            <div className="panel alert-preview" key={`${a.watchId}|${a.pin.report.id}`}>
              <span>{a.text}</span>
              {a.pin.depot && <span className="small">{depotLineText(a.pin.depot)}</span>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function ReserveSheet({ s, run, d, shopperId, onClose }: { s: LedgerState; run: Run; d: DepotLine; shopperId: string | null; onClose: () => void }) {
  const p = s.products[d.productId];
  const shopper = shopperId ? s.customers[shopperId] : undefined;
  const [orderId, setOrderId] = useState<string | null>(null);
  const order = orderId ? s.orders[orderId] : null;
  const [error, setError] = useState('');
  const reservationStarted = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal?.();
    closeButton.current?.focus();
    return () => { if (el?.open) el.close(); };
  }, []);
  useLayoutEffect(() => {
    if (!dialog.current?.contains(document.activeElement)) closeButton.current?.focus();
  }, [order?.status]);
  const runHoldChange: Run = (change, message) => {
    try { return run(change, message); }
    catch { return false; }
  };
  const start = () => {
    if (reservationStarted.current) return;
    reservationStarted.current = true;
    let id = '';
    const ok = runHoldChange((x) => {
      const r = createOrder(x, { channel: 'web', at: now(), fulfillment: 'pickup', customerName: shopper?.name ?? 'Demo customer', memberId: shopper?.id, lines: [{ productId: p.id, qty: 1 }] });
      id = r.orderId;
      return r.state;
    });
    if (ok) {
      setError('');
      setOrderId(id);
    } else {
      reservationStarted.current = false;
      setError('The reservation did not start. Try Reserve one again.');
    }
  };
  const pay = () => {
    if (!order) return;
    const at = now();
    const amt = orderTotal(order);
    run((x) => setPaymentFee(recordPayment(x, order.id, { processor: 'north', transactionId: `test_${order.id}`, amountCents: amt, tipCents: 0, at }), order.id, testFee(amt), at), `Paid. Order ${order.number} is held for pickup.`);
  };
  const cancel = () => {
    if (order?.status === 'awaiting_payment') {
      const released = runHoldChange((x) => cancelOrder(x, order.id, now(), 'shopper cancelled'), 'Reservation cancelled.');
      if (!released) {
        setError('This reservation is still open. Try Cancel again.');
        return;
      }
    }
    onClose();
  };
  return (
    <dialog
      ref={dialog}
      className="sheet drop-reservation"
      aria-modal="true"
      aria-label={`Reserve ${p.name}`}
      onClick={e => { if (e.target === e.currentTarget) cancel(); }}
      onCancel={e => { e.preventDefault(); cancel(); }}
      onKeyDown={e => {
        if (e.key !== 'Tab') return;
        const buttons = e.currentTarget.querySelectorAll('button');
        const first = buttons[0];
        const last = buttons[buttons.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
        if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
      }}
    >
      <div className="sheet-body stack">
        <div className="spread">
          <h2>Reserve for pickup</h2>
          <button ref={closeButton} className="btn small" onClick={cancel}>
            Close
          </button>
        </div>
        <div className="row" style={{ gap: 12 }}>
          <span className="thumb">
            <Art p={p} size={64} />
          </span>
          <div className="stack" style={{ gap: 4 }}>
            <b>{p.name}</b>
            <span>{money(p.shelfPriceCents)}</span>
            <span className="small muted">{d.available} in stock · {pickupLine()}</span>
          </div>
        </div>
        {error && order?.status !== 'paid' && <p role="alert">{error}</p>}
        {!order && (
          <button className="btn primary" onClick={start}>
            Reserve one
          </button>
        )}
        {order && order.status === 'awaiting_payment' && (
          <div className="stack" style={{ gap: 8 }}>
            <span>
              Order <b className="num">{order.number}</b> · {money(orderTotal(order))}
            </span>
            <p className="small muted">Closing cancels this reservation.</p>
            <div className="row" style={{ gap: 8 }}>
              <button className="btn primary" onClick={pay}>
                Pay with North (test)
              </button>
              <button className="btn" onClick={cancel}>
                Cancel
              </button>
            </div>
            <p className="small muted">Demo checkout: no card is asked for and nothing is charged.</p>
          </div>
        )}
        {order && order.status === 'paid' && (
          <div className="stack" style={{ gap: 8 }}>
            <span>
              Paid. Show order <b className="num">{order.number}</b> at the counter. {pickupLine()}.
            </span>
            <button className="btn" onClick={onClose}>
              Done
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}
