// The Shelf's singles and slabs case: filter by game, condition or grade, see the market price, reserve one for pickup.
// Cards at $250 and up get the showcase at the top and a cert check in the card's details.
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { cancelOrder, createOrder, orderTotal, recordPayment, setPaymentFee, stockOf } from '../ledger';
import { gradeLabel, marketFor } from '../ledger';
import type { LedgerState, Product } from '../ledger';
import { onFirstLook } from '../ledger';
import { Art, Money, Pill, ViewProps, money, now, pickupLine, testFee } from '../ui';
import { useSharedLedger } from '../shared';
import './showcase.css';

/** Cards at this price or more are the high end: the showcase and the $250 and up filter. */
export const HIGH_END_CENTS = 25000;

type Filter = 'all' | 'high' | 'raw' | 'graded' | 'pokemon' | 'sports';
const FILTERS: [Filter, string][] = [
  ['all', 'All'],
  ['high', '$250 and up'],
  ['pokemon', 'Pokémon'],
  ['sports', 'Sports'],
  ['raw', 'Raw'],
  ['graded', 'Graded slabs'],
];
type Sort = 'high' | 'low' | 'deal';

function inCase(s: LedgerState): Product[] {
  const at = new Date().toISOString();
  // A slab on first look for the slab list stays off the website until its time is up.
  return Object.values(s.products).filter((p) => p.kind !== 'sealed' && p.active && stockOf(s, p.id).available > 0 && !onFirstLook(s, p.id, at));
}

export function SinglesCase({ s, run, shopperId, initialOpen }: ViewProps & { shopperId: string | null; initialOpen?: string | null }) {
  const [f, setF] = useState<Filter>('all');
  const [sort, setSort] = useState<Sort>('high');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(initialOpen ?? null);
  const casePage = useRef<HTMLElement>(null);
  const caseHeading = useRef<HTMLHeadingElement>(null);
  const returnToCard = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (open) {
      returnToCard.current = open;
    } else if (returnToCard.current) {
      // A one-copy card can get a new button after cancellation, or leave the case after payment.
      const cards = casePage.current?.querySelectorAll<HTMLButtonElement>('[data-case-card]');
      const card = Array.from(cards ?? []).find(el => el.getAttribute('data-case-card') === returnToCard.current);
      (card ?? caseHeading.current)?.focus();
      returnToCard.current = null;
    }
  }, [open]);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    const rows = inCase(s)
      .filter((p) => {
        const g = p.card?.game ?? '';
        if (f === 'high') return p.shelfPriceCents >= HIGH_END_CENTS;
        if (f === 'raw') return p.kind === 'raw';
        if (f === 'graded') return p.kind === 'graded';
        if (f === 'pokemon') return g === 'Pokémon';
        if (f === 'sports') return ['Baseball', 'Football', 'Basketball', 'Hockey'].includes(g);
        return true;
      })
      .filter((p) => !t || p.name.toLowerCase().includes(t) || (p.card?.set ?? '').toLowerCase().includes(t));
    const deal = (p: Product) => {
      const m = marketFor(s, p.id);
      return m ? p.shelfPriceCents / m : 2;
    };
    return rows.sort((a, b) => (sort === 'high' ? b.shelfPriceCents - a.shelfPriceCents : sort === 'low' ? a.shelfPriceCents - b.shelfPriceCents : deal(a) - deal(b)));
  }, [s, f, sort, q]);
  // The showcase: the three priciest cards, shown big when nothing is filtered, and left out of the grid below.
  const showcase = f === 'all' && !q.trim() ? inCase(s).filter((p) => p.shelfPriceCents >= HIGH_END_CENTS).sort((a, b) => b.shelfPriceCents - a.shelfPriceCents).slice(0, 3) : [];
  const grid = list.filter((p) => !showcase.includes(p));

  const justSold = Object.values(s.products)
    .filter((p) => p.kind !== 'sealed' && p.active && stockOf(s, p.id).available === 0 && stockOf(s, p.id).held === 0 && stockOf(s, p.id).reserved === 0)
    .slice(0, 4);

  return (
    <main ref={casePage} className="wrap stack shop-page">
      <header className="shop-hero-lite">
        <h1 ref={caseHeading} tabIndex={-1}>Singles and slabs</h1>
        <p className="muted">The card you see is the card in our case. Pay online, pick it up at the counter. {pickupLine()}.</p>
      </header>
      <div className="shop-tools">
        <label className="field grow-field">
          Search cards
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Charizard, Umbreon, Skenes" autoComplete="off" />
        </label>
        <label className="field">
          Sort
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="high">Price, high to low</option>
            <option value="low">Price, low to high</option>
            <option value="deal">Best deal vs market</option>
          </select>
        </label>
      </div>
      <div className="chips" role="group" aria-label="Filter">
        {FILTERS.map(([k, label]) => (
          <button key={k} className="chip" aria-pressed={f === k} onClick={() => setF(k)}>
            {label}
          </button>
        ))}
      </div>
      {showcase.length > 0 && (
        <section className="stack showcase" aria-label="The showcase">
          <h2>The showcase</h2>
          <div className="showcase-grid">
            {showcase.map((p) => {
              const m = marketFor(s, p.id);
              return (
                <button className="single-card showcase-card" data-case-card={p.id} key={p.id} onClick={() => setOpen(p.id)}>
                  <span className="art">
                    <Art p={p} size={220} />
                  </span>
                  <span className="row" style={{ gap: 6 }}>
                    <Pill tone={p.kind === 'graded' ? 'gold' : undefined}>{gradeLabel(p.card) || p.kind}</Pill>
                    {p.card?.cert ? <span className="small muted">{`Cert ${p.card.cert}`}</span> : null}
                  </span>
                  <span className="name">{p.card ? `${p.card.name} ${p.card.number}` : p.name}</span>
                  <span className="small muted">{p.card?.set}</span>
                  <span className="spread">
                    <Money c={p.shelfPriceCents} strong />
                    {m ? <span className="small muted">market {money(m)}</span> : null}
                  </span>
                </button>
              );
            })}
          </div>
          {list.length > showcase.length && <h2>Everything in the case</h2>}
        </section>
      )}
      {list.length === 0 && (
        <div className="empty">
          <b>{inCase(s).length === 0 ? 'The case is being restocked.' : 'Nothing in the case matches that.'}</b>
          <span>New singles come in every week, and we can check the back stock at the counter.</span>
          {(q || f !== 'all') && (
            <button className="btn small" onClick={() => { setQ(''); setF('all'); }}>
              Show every card
            </button>
          )}
        </div>
      )}
      <div className="card-grid">
        {grid.map((p) => {
          const m = marketFor(s, p.id);
          const under = m && p.shelfPriceCents < m * 0.97;
          return (
            <button className="single-card" data-case-card={p.id} key={p.id} onClick={() => setOpen(p.id)}>
              <span className="art">
                <Art p={p} size={150} />
              </span>
              <span className="row" style={{ gap: 6 }}>
                <Pill tone={p.kind === 'graded' ? 'gold' : undefined}>{gradeLabel(p.card) || p.kind}</Pill>
                {under ? <Pill tone="good">Under market</Pill> : null}
              </span>
              <span className="name">{p.card ? `${p.card.name} ${p.card.number}` : p.name}</span>
              <span className="small muted">{p.card?.set}</span>
              <span className="spread">
                <Money c={p.shelfPriceCents} strong />
                {m ? <span className="small muted">market {money(m)}</span> : null}
              </span>
            </button>
          );
        })}
      </div>
      {justSold.length > 0 && (
        <section className="stack">
          <h2>Just sold</h2>
          <div className="card-grid">
            {justSold.map((p) => (
              <div className="single-card sold" key={p.id} aria-label={`${p.name}, sold`}>
                <span className="art">
                  <Art p={p} size={150} />
                </span>
                <Pill tone="bad">Sold</Pill>
                <span className="name">{p.card ? `${p.card.name} ${p.card.number}` : p.name}</span>
                <span className="small muted">{gradeLabel(p.card) || 'Raw'}</span>
              </div>
            ))}
          </div>
        </section>
      )}
      {open && s.products[open] && <HoldDrawer s={s} run={run} pid={open} shopperId={shopperId} onClose={() => setOpen(null)} />}
      <p className="small muted">Market is the TCGplayer price for Pokémon and the Scryfall price for Magic where the shop has it; other numbers in this demo are samples.</p>
    </main>
  );
}

function HoldDrawer({ s, run, pid, shopperId, onClose }: ViewProps & { pid: string; shopperId: string | null; onClose: () => void }) {
  const p = s.products[pid];
  const c = s.comps[pid];
  const m = marketFor(s, pid);
  const [orderId, setOrderId] = useState<string | null>(null);
  const order = orderId ? s.orders[orderId] : null;
  const shopper = shopperId ? s.customers[shopperId] : undefined;
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [cancelFailed, setCancelFailed] = useState(false);
  useLayoutEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal?.();
    closeButton.current?.focus();
    return () => { if (el?.open) el.close(); };
  }, []);
  useLayoutEffect(() => {
    if (!dialog.current?.contains(document.activeElement)) closeButton.current?.focus();
  }, [order?.status]);

  const start = () => {
    let id = '';
    const ok = run((x) => {
      const r = createOrder(x, {
        channel: 'web',
        at: now(),
        fulfillment: 'pickup',
        customerName: shopper?.name ?? 'Demo customer',
        memberId: shopper?.id,
        lines: [{ productId: pid, qty: 1 }],
      });
      id = r.orderId;
      return r.state;
    });
    if (ok) setOrderId(id);
  };
  const approve = () => {
    if (!order) return;
    const at = now();
    const amt = orderTotal(order);
    run((x) => setPaymentFee(recordPayment(x, order.id, { processor: 'north', transactionId: `test_${order.id}`, amountCents: amt, tipCents: 0, at }), order.id, testFee(amt), at), `Paid. Order ${order.number} is held for pickup.`);
  };
  const cancelPayment = (reason: string, message: string) => {
    if (order?.status !== 'awaiting_payment') return true;
    const ok = run((x) => cancelOrder(x, order.id, now(), reason), message);
    setCancelFailed(!ok);
    return ok;
  };
  const dismiss = () => {
    if (cancelPayment('shopper cancelled checkout', 'Checkout cancelled. The card is back in the case.')) onClose();
  };
  const decline = () => {
    if (cancelPayment('card declined online', 'Card declined. The card went back in the case.')) setOrderId(null);
  };

  return (
    <dialog
      ref={dialog}
      className="sheet singles-checkout"
      aria-modal="true"
      aria-label={p.name}
      onClick={dismiss}
      onCancel={e => { e.preventDefault(); dismiss(); }}
      onKeyDown={e => {
        if (e.key === 'Escape') {
          e.preventDefault();
          dismiss();
        } else if (e.key === 'Tab') {
          const stops = e.currentTarget.querySelectorAll<HTMLElement>('button:enabled, a[href], summary');
          const first = stops[0];
          const last = stops[stops.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
          if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
        }
      }}
    >
      <div className="sheet-body stack" onClick={(e) => e.stopPropagation()}>
        <div className="spread">
          <Pill tone={p.kind === 'graded' ? 'gold' : undefined}>{gradeLabel(p.card)}</Pill>
          <button ref={closeButton} className="btn small" onClick={dismiss}>
            {order?.status === 'awaiting_payment' ? 'Cancel checkout' : 'Close'}
          </button>
        </div>
        <div className="card-detail">
          <div className="card-art">
            <Art p={p} size={170} />
          </div>
          <div className="stack" style={{ gap: 8, minWidth: 0 }}>
            <h2>{p.card ? `${p.card.name} ${p.card.number}` : p.name}</h2>
            <span className="muted">{p.card?.set}</span>
            <CertLine p={p} />
            <span className="price-big">{money(p.shelfPriceCents)}</span>
            {m && <span className="small muted">Recent market for this copy: {money(m)}</span>}
            {p.description && <p className="small">{p.description}</p>}
          </div>
        </div>
        {c && c.sales.length > 0 && (
          <details>
            <summary className="small">Recent sales of this card</summary>
            <ul className="sales-list">
              {c.sales.slice(0, 5).map((x, i) => (
                <li key={i} className="spread small">
                  <span>
                    {x.grade} · {x.venue}
                  </span>
                  <Money c={x.priceCents} />
                </li>
              ))}
            </ul>
          </details>
        )}
        {!order && (
          <button className="btn primary big" onClick={start}>
            Pay now, pick up in store
          </button>
        )}
        {order && order.status === 'awaiting_payment' && (
          <div className="terminal">
            <span className="muted small">North checkout, test mode · order {order.number}</span>
            <span className="amount">{money(orderTotal(order))}</span>
            {order.taxCents ? <span className="small muted">Includes {money(order.taxCents)} sales tax</span> : null}
            <span className="small">The card is held while payment runs. No real card is asked for.</span>
            {cancelFailed && <p className="small" role="alert">Checkout is still open. Try cancelling again.</p>}
            <button className="btn primary big" onClick={approve}>
              Approve test payment
            </button>
            <button className="btn big" style={{ background: 'transparent', color: 'inherit' }} onClick={decline}>
              Decline
            </button>
          </div>
        )}
        {order && order.status === 'paid' && (
          <div className="notice good">
            <b>Paid.</b> Order {order.number} is reserved for pickup. We'll text when it's ready at the counter.
          </div>
        )}
      </div>
    </dialog>
  );
}

/** The slab's cert, with PSA's own lookup once the case shows the shop's real slabs. Sample slabs carry made-up numbers. */
function CertLine({ p }: { p: Product }) {
  const live = useSharedLedger();
  const c = p.card;
  if (!c?.cert || !c.grader) return null;
  if (!live) return <span className="small muted">{`${c.grader} cert ${c.cert} (sample number)`}</span>;
  if (c.grader === 'PSA')
    return (
      <span className="small">
        {`PSA cert ${c.cert} · `}
        <a href={`https://www.psacard.com/cert/${encodeURIComponent(c.cert)}`} target="_blank" rel="noopener noreferrer">
          Check it on PSA
        </a>
      </span>
    );
  return <span className="small muted">{`${c.grader} cert ${c.cert}. Look it up on the grader's site.`}</span>;
}
