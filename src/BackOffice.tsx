// The owner's side: every screen reads and writes the same ledger as The Shelf.
import { WhatnotImportBox } from './office/WhatnotImport';
import { useSharedLedger } from './shared';
import { CounterNoticeOutlet } from './office/CounterNotice';
import { Fragment, useLayoutEffect, useMemo, useRef, useState } from 'react';
import './office/counter-terminal.css';
import './office/counter-phone.css';
import { useStickyHeight } from './useStickyHeight';
import { can, guarded } from './ledger';
import { Assistant } from './office/Assistant';
import { DropDesk } from './office/DropDesk';
import { reviewQueue } from './ledger';
import { PhotoGuide } from './office/PhotoGuide';
import { dailyList, waitingProposals, type DailyKey } from './ledger';
import { SEALED_CATEGORIES, isOtherTcgCategory, isSportsCategory } from './ledger';
import {
  addProduct,
  batchesFor,
  cancelOrder,
  createOrder,
  createShow,
  findBySkuOrUpc,
  markPickedUp,
  markReady,
  markShipped,
  orderTotal,
  receiveBatch,
  recordCount,
  recordPayment,
  recordReturn,
  refundMethod,
  releaseShow,
  reserveForShow,
  resolveInspect,
  returnableQty,
  setChannelHealth,
  setPaymentFee,
  setShelfPrice,
  splitCase,
  stockOf,
  taxOn,
} from './ledger';
import { inventoryValue, salesSummary, showSettlement, stockTable } from './ledger';
import { LedgerError, type LedgerState, type Order, type Product, type ProductKind } from './ledger';
import { runChecks } from './proof';
import { Head, Seg, Stepper, useWedgeScan } from './office/kit';
import { CustomerPicker } from './office/Customers';
import { Singles } from './office/Singles';
import { Customers } from './office/Customers';
import { Holds, SplitPay } from './office/Holds';
import { OnTill, StaffDesk } from './office/Staff';
import { ReceiptPanel } from './office/Receipt';
import { EventDesk } from './office/EventDesk';
import { AskDepot } from './office/AskDepot';
import { ShowDesk } from './office/ShowDesk';
import { layawaySummary, payOrder, startLayaway, belowFloor } from './ledger';
import { pctLabel, taxPreview } from './ledger';
import { payWithCredit, checkedInToday } from './ledger';
import { priceGaps } from './ledger';
import { defaultPlan, memberDiscountCents, memberStatus, planDiscountCents, planOf, planPerks } from './ledger';
import { Art, CH_LABEL, Money, MEMBER_PCT, Pill, ViewProps, bySku, fmtDate, fmtTime, memberPrice, money, now, orderLabel, testFee } from './ui';

// ---------------------------------------------------------------- navigation

import type { Nav, Section } from './navigation';
export type { Nav, Section } from './navigation';
export type Go = (section: Section, sub?: string, pid?: string) => void;
type Props = ViewProps & { go: Go; nav: Nav };

const SECTIONS: [Section, string, string][] = [
  ['today', 'Today', 'Numbers and what needs you'],
  ['assist', 'Assistant', 'Approvals and assistant calls'],
  ['sell', 'Sell', 'Ring up at the counter'],
  ['stock', 'Stock', 'Receive, split, count'],
  ['singles', 'Singles', 'Prices, buys, grading'],
  ['drops', 'Drop Desk', 'Incoming, drop notes, restock reports'],
  ['orders', 'Orders', 'Pull, hand over, ship'],
  ['shows', 'Shows', 'Whatnot: hold, sell, settle'],
  ['people', 'Customers', 'Follow-ups, lounge, members'],
  ['events', 'Events', 'Prereleases, leagues, pairings'],
  ['holds', 'Cards and holds', 'Gift cards, layaway, consignment'],
  ['close', 'Close and staff', 'End of day, sales tax, roles'],
  ['more', 'More', 'Tour, checks, photo guide'],
];

const dollars = (v: string) => {
  const n = Number(v.replace(/[$,\s]/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
};
const lineCost = (o: Order) => o.lines.reduce((n, l) => n + l.allocations.reduce((a, x) => a + x.qty * x.unitCostCents, 0), 0);
const plannedShows = (s: LedgerState) =>
  Object.values(s.shows)
    .filter((x) => x.status === 'planned')
    .sort((a, b) => a.date.localeCompare(b.date));
const onHandOf = (st: ReturnType<typeof stockOf>) => st.available + st.held + st.reserved + st.inspect;
const CATS: [string, (p: Product) => boolean][] = [
  ['All', () => true],
  ['Pokémon', (p) => p.category === 'Pokémon' && p.kind === 'sealed'],
  ['Sports', (p) => isSportsCategory(p.category) && p.kind === 'sealed'],
  ['Other TCG', (p) => isOtherTcgCategory(p.category)],
  ['Singles & slabs', (p) => p.kind !== 'sealed'],
  ['Supplies', (p) => p.category === 'Supplies'],
];

export function Thumb({ s, pid, big }: { s: LedgerState; pid: string; big?: boolean }) {
  return (
    <span className={`thumb ${big ? 'big' : ''}`}>
      <Art p={s.products[pid]} size={big ? 60 : 40} />
    </span>
  );
}

type BackOfficeProps = ViewProps & {
  reset: (blank?: boolean) => void;
  nav?: Nav;
  onNavigate?: (next: Nav) => void;
};

export function BackOffice({ s, run, reset, nav: route, onNavigate }: BackOfficeProps) {
  const side = useStickyHeight('--office-nav-height');
  const [localNav, setLocalNav] = useState<Nav>({ section: 'today' });
  const requested = route ?? localNav;
  const items = requested.section === 'shows' ? s.shows : requested.section === 'people' ? s.customers : s.products;
  const nav = requested.pid && !Object.hasOwn(items, requested.pid) ? { ...requested, pid: undefined } : requested;
  const go: Go = (section, sub, pid) => {
    const next = { section, sub, pid };
    if (onNavigate) onNavigate(next);
    else {
      setLocalNav(next);
      if (typeof window !== 'undefined') window.scrollTo?.(0, 0);
    }
  };
  const p = { s, run, go, nav };
  const badges: Partial<Record<Section, number>> = {
    orders: Object.values(s.orders).filter((o) => o.status === 'paid' && ['preparing', 'to_pack'].includes(o.fulfillmentStatus ?? '')).length,
    shows: plannedShows(s).length,
    singles: priceGaps(s).length,
    people: checkedInToday(s).length,
    assist: waitingProposals(s).length,
    holds: layawaySummary(s, now()).overdue.length,
    drops: reviewQueue(s).filter((r) => r.hidden !== 'staff').length,
  };
  return (
    <div className="wrap office">
      <nav ref={side} className="side" aria-label="Back office">
        <OnTill s={s} onOpen={() => go('close', 'till')} />
        {SECTIONS.map(([k, label, hint]) => (
          <button key={k} aria-current={nav.section === k ? 'page' : undefined} onClick={() => go(k)}>
            <span className="label">
              {label}
              {badges[k] ? <span className="count">{badges[k]}</span> : null}
            </span>
            <span className="hint">{hint}</span>
          </button>
        ))}
      </nav>
      <main className="stack office-main">
        {nav.section === 'today' && <Today {...p} />}
        {nav.section === 'assist' && <Assistant s={s} run={run} />}
        {nav.section === 'sell' && <Counter {...p} />}
        {nav.section === 'stock' && <Stock key={nav.pid} {...p} />}
        {nav.section === 'drops' && <DropDesk key={nav.sub ?? 'd'} s={s} run={run} sub={nav.sub} />}
        {nav.section === 'orders' && <Orders {...p} />}
        {nav.section === 'shows' && <Shows key={JSON.stringify([nav.sub, nav.pid])} {...p} />}
        {nav.section === 'singles' && <Singles {...p} />}
        {nav.section === 'people' && <Customers {...p} />}
        {nav.section === 'close' && <StaffDesk s={s} run={run} sub={nav.sub} onTabChange={(sub) => go('close', sub)} />}
        {nav.section === 'events' && <EventDesk key={nav.sub ?? 'e'} s={s} run={run} sub={nav.sub} />}
        {nav.section === 'holds' && <Holds key={nav.sub ?? 'h'} s={s} run={run} sub={nav.sub} />}
        {nav.section === 'more' && <More {...p} reset={reset} />}
      </main>
    </div>
  );
}

// ---------------------------------------------------------------- today

export function Today({ s, run, go }: Props) {
  const t = now();
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  const monthAgo = new Date(start);
  monthAgo.setDate(monthAgo.getDate() - 30);
  const today = useMemo(() => salesSummary(s, start.toISOString(), end.toISOString()), [s]);
  const month = useMemo(() => salesSummary(s, monthAgo.toISOString(), end.toISOString()), [s]);
  const inv = useMemo(() => inventoryValue(s, t), [s]);
  const next = plannedShows(s)[0];
  const maxAge = Math.max(1, ...inv.aging.map((a) => a.costCents));
  const jump: Record<DailyKey, [string, (pid?: string) => void]> = {
    approvals: ['Review', () => go('assist')],
    pull: ['Pull them', () => go('orders', 'pull')],
    pack: ['Pack them', () => go('orders', 'pack')],
    inspect: ['Check them', () => go('stock', 'inspect')],
    split: ['Split', (pid) => go('stock', 'onhand', pid)],
    ready: ['See them', () => go('orders', 'ready')],
    low: ['See stock', () => go('stock', 'onhand')],
    reprice: ['Reprice', () => go('singles', 'reprice')],
    lounge: ['See lounge', () => go('people', 'lounge')],
    trades: ['See them', () => go('singles', 'trades')],
    soldout: ['Restock or hide', (pid) => go('stock', 'onhand', pid)],
    nomarket: ['Look up', (pid) => go('singles', 'case', pid)],
    nodesc: ['Add one', (pid) => go('stock', 'onhand', pid)],
    grading: ['See grading', () => go('singles', 'grade')],
    renewals: ['See renewals', () => go('people', 'renew')],
    layaway: ['See layaways', () => go('holds', 'layaway')],
    consign: ['See consignment', () => go('holds', 'consign')],
    buys: ['Open the buy', () => go('singles', 'lots')],
    tax: ['Set it up', () => go('close', 'tax')],
    events: ['Open events', () => go('events')],
    prizes: ['Pay prizes', () => go('events')],
    messages: ['Look them over', () => go('people', 'messages')],
    wants: ['Draft the alerts', () => go('people', 'messages')],
    slabs: ['Give first look', () => go('singles', 'slabs')],
  };
  const todo = useMemo(() => dailyList(s, t), [s]).map((x) => ({ n: x.n, label: x.text, action: jump[x.key][0], to: () => jump[x.key][1](x.pid), tone: x.tone }));

  const dayName = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

  return (
    <>
      <Head title="Today" sub={dayName} />
      <div className="kpis">
        <div className="kpi">
          <span className="muted small">Sales today</span>
          <span className="v">{money(today.total.salesCents)}</span>
          <span className="small muted">{today.total.orders} order{today.total.orders === 1 ? '' : 's'}</span>
        </div>
        <div className="kpi">
          <span className="muted small">Kept today</span>
          <span className="v" style={{ color: 'var(--good)' }}>{money(today.total.keptCents)}</span>
          <span className="small muted">after cost and fees</span>
        </div>
        <div className="kpi">
          <span className="muted small">Kept, last 30 days</span>
          <span className="v">{money(month.total.keptCents)}</span>
          <span className="small muted">{month.total.marginPct.toFixed(0)}% margin</span>
        </div>
        <div className="kpi">
          <span className="muted small">Stock at cost</span>
          <span className="v">{money(inv.costCents)}</span>
          <span className="small muted">{inv.units.toLocaleString('en-US')} units on hand</span>
        </div>
      </div>

      <AskDepot s={s} go={go} />

      <div className="tiles">
        <button className="tile primary" onClick={() => go('sell')}>
          <b>Ring up a sale</b>
          <span>Scan, charge on North</span>
        </button>
        <button className="tile" onClick={() => go('stock', 'receive')}>
          <b>Receive stock</b>
          <span>A delivery just came in</span>
        </button>
        <button className="tile" onClick={() => go('shows', 'new')}>
          <b>Plan a show</b>
          <span>Hold stock for Whatnot</span>
        </button>
        <button className="tile" onClick={() => go('singles', 'buy')}>
          <b>Buy cards</b>
          <span>Price a trade-in from comps</span>
        </button>
      </div>

      <section className="panel">
        <h2>Needs you</h2>
        {todo.length === 0 && !next && <p className="muted">All caught up. Nothing to pull, pack or check.</p>}
        <div className="list">
          {todo.map((x) => (
            <div className="list-row" key={x.label}>
              <span className={`big-n ${x.tone ?? ''}`}>{x.n}</span>
              <span className="grow">{x.label}</span>
              <button className="btn" onClick={x.to}>
                {x.action}
              </button>
            </div>
          ))}
          {next && (
            <div className="list-row">
              <span className="big-n info">{Object.values(next.reservations).reduce((a, b) => a + b, 0)}</span>
              <span className="grow">
                {next.date < start.toLocaleDateString('en-CA') ? (
                  <>
                    still held from <b>{next.name}</b>, {fmtDate(next.date)}. Settle it to put the leftovers back on the shelf.
                  </>
                ) : (
                  <>
                    held for <b>{next.name}</b>, {fmtDate(next.date)} on {next.account}
                  </>
                )}
              </span>
              <button className="btn" onClick={() => go('shows', undefined, next.id)}>
                {next.date < start.toLocaleDateString('en-CA') ? 'Settle it' : 'Open show'}
              </button>
            </div>
          )}
        </div>
      </section>

      <div className="cols-2">
        <section className="panel">
          <h2>Last 30 days by channel</h2>
          <div className="list">
            {month.channels.map((c) => (
              <div className="list-row" key={c.channel}>
                <span className="grow">
                  <b>{CH_LABEL[c.channel]}</b>
                  <br />
                  <span className="muted small">
                    {c.orders} order{c.orders === 1 ? '' : 's'} · {money(c.salesCents)} sales · {money(c.feesCents)} fees
                  </span>
                </span>
                <span className="num" style={{ fontWeight: 700 }}>
                  {money(c.keptCents)}
                </span>
              </div>
            ))}
          </div>
          <p className="muted small">The right column is what the shop kept after product cost, card and Whatnot fees, and postage.</p>
        </section>
        <section className="panel">
          <h2>Selling channels</h2>
          <div className="list">
            {(['web', 'whatnot'] as const).map((ch) => {
              const h = s.channelHealth[ch];
              return (
                <div className="list-row" key={ch}>
                  <span className="grow">
                    <b>{CH_LABEL[ch]}</b> {h.status === 'ok' ? <Pill tone="good">Live</Pill> : <Pill tone="bad">Paused</Pill>}
                  </span>
                  <button
                    className="btn"
                    onClick={() => run((x) => setChannelHealth(x, ch, h.status === 'ok' ? 'paused' : 'ok', now(), 'paused by the owner'), h.status === 'ok' ? `${CH_LABEL[ch]} paused` : `${CH_LABEL[ch]} live again`)}
                  >
                    {h.status === 'ok' ? 'Pause' : 'Go live'}
                  </button>
                </div>
              );
            })}
          </div>
          <p className="muted small">The counter never pauses. If a sync stops, that channel pauses itself so nothing oversells.</p>
        </section>
      </div>

      <div className="cols-2">
        <section className="panel">
          <h2>How long money sits on the shelf</h2>
          {inv.aging.map((a, i) => (
            <div key={a.label} className="stack" style={{ gap: 4 }}>
              <div className="spread small">
                <span>{a.label}</span>
                <span className="num">
                  {a.units} units · {money(a.costCents)}
                </span>
              </div>
              <div className={`bar ${i === 3 ? 'old' : ''}`}>
                <i style={{ width: `${(a.costCents / maxAge) * 100}%` }} />
              </div>
            </div>
          ))}
          <p className="muted small">Stock past 90 days is the first thing to run as a show special.</p>
        </section>
        <section className="panel">
          <h2>Best earners, 30 days</h2>
          <div className="list">
            {month.products.filter((p) => !s.products[p.productId]?.ticketFor).slice(0, 5).map((p) => (
              <div className="list-row" key={p.productId}>
                <Thumb s={s} pid={p.productId} />
                <span className="grow small">
                  {p.name}
                  <br />
                  <span className="muted">{p.units} sold</span>
                </span>
                <b className="num">{money(p.grossProfitCents)}</b>
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- sell

export function Counter({ s, run }: Props) {
  const live = useSharedLedger();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('All');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [member, setMember] = useState(false);
  const [override, setOverride] = useState('');
  const [noTax, setNoTax] = useState(false);
  const [taxWhy, setTaxWhy] = useState('');
  const [useOverride, setUseOverride] = useState(false);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [deposit, setDeposit] = useState('');
  const [depositBy, setDepositBy] = useState<'cash' | 'north'>('cash');
  const [lastPaid, setLastPaid] = useState<string | null>(null);
  const [pending, setPending] = useState<'pay' | 'cancel' | null>(null);
  const [terminalError, setTerminalError] = useState('');
  const saleTotal = useRef<HTMLDivElement>(null);
  const creating = useRef(false);
  const submitting = useRef(false);
  const order = orderId ? s.orders[orderId] : null;
  const busy = pending !== null || order?.status === 'awaiting_payment';
  const pendingText = pending === 'pay' ? 'Confirming payment…' : 'Cancelling order…';
  const who = customerId ? s.customers[customerId] : undefined;
  // The create lock covers the event batch. The rendered order controls checkout after commit.
  useLayoutEffect(() => { creating.current = false; });

  const addToCart = (code: string) => {
    if (busy) return;
    const hit = findBySkuOrUpc(s, code);
    if (!hit) {
      run(() => {
        throw new LedgerError('not_found', `No item with barcode ${code}. Add it under Stock first.`);
      });
      return;
    }
    setCart((c) => ({ ...c, [hit.id]: (c[hit.id] ?? 0) + 1 }));
    setLastPaid(null);
    setQ('');
  };
  useWedgeScan(addToCart, !busy);

  const matches = useMemo(() => {
    const t = q.trim().toLowerCase();
    const f = CATS.find((c) => c[0] === cat)![1];
    const exact = t ? findBySkuOrUpc(s, q.trim()) : undefined;
    const list = Object.values(s.products)
      .filter((p) => p.active && !p.ticketFor && f(p) && stockOf(s, p.id).available + stockOf(s, p.id).reserved > 0)
      .filter((p) => !t || p.name.toLowerCase().includes(t) || p.sku.toLowerCase().includes(t))
      .sort((a, b) => a.name.localeCompare(b.name));
    return exact && !list.includes(exact) ? [exact, ...list] : list;
  }, [q, cat, s]);

  const lines = Object.entries(cart).filter(([, n]) => n > 0);
  const today = now().slice(0, 10);
  const counterPlan = who ? planOf(s, who) : member ? defaultPlan(s) : undefined;
  const lineTotal = (pid: string, n: number) => {
    const unit = s.products[pid].shelfPriceCents;
    const off = who ? memberDiscountCents(s, who.id, pid, today) : member ? planDiscountCents(s, counterPlan, pid) : 0;
    return (unit - off) * n;
  };
  const lapsed = memberStatus(s, who, today) === 'lapsed';
  const subtotal = lines.reduce((t, [pid, n]) => t + lineTotal(pid, n), 0);
  const tax = taxPreview(s, { channel: 'counter', subtotalCents: subtotal, exempt: noTax });
  const total = subtotal + tax.taxCents;
  const itemCount = lines.reduce((count, [, qty]) => count + qty, 0);
  const reviewSale = () => {
    saleTotal.current?.focus({ preventScroll: true });
    saleTotal.current?.scrollIntoView({ block: 'center', behavior: 'instant' });
  };
  const clear = () => {
    setNoTax(false);
    setTaxWhy('');
    setCart({});
    setOrderId(null);
    setMember(false);
    setCustomerId(null);
    setUseOverride(false);
    setOverride('');
  };
  /** Sale paid: empty the cart and offer the receipt until the next sale starts. */
  const finish = (id: string) => {
    clear();
    setLastPaid(id);
  };
  // A later shared refresh can confirm payment after the command's first reload failed.
  if (live && pending === null && order?.status === 'paid') finish(order.id);

  const charge = () => {
    if (busy || creating.current) return;
    creating.current = true;
    setTerminalError('');
    let oid = '';
    const makeOrder = (x: LedgerState) => {
      if (useOverride && !can(x, 'override_hold')) throw new LedgerError('bad_state', 'Selling a box held for a show needs a manager or the owner signed in.');
      if (noTax && !can(x, 'tax_exempt')) throw new LedgerError('bad_state', 'A sale with no tax needs a manager or the owner signed in.');
      const r = createOrder(x, {
        channel: 'counter',
        at: now(),
        fulfillment: 'in_store',
        memberId: customerId ?? (member ? 'member-counter' : undefined),
        customerName: who?.name,
        override: useOverride ? { reason: override || 'owner override' } : undefined,
        taxExempt: noTax ? taxWhy : undefined,
        lines: lines.map(([pid, n]) => ({ productId: pid, qty: n, discountCents: s.products[pid].shelfPriceCents * n - lineTotal(pid, n) })),
      });
      oid = r.orderId;
      return r.state;
    };
    let accepted = false;
    try {
      accepted = run(makeOrder);
      if (accepted) setOrderId(oid);
    } finally {
      if (!accepted) creating.current = false;
    }
  };
  const submitTerminal = async (action: 'pay' | 'cancel', request: () => Promise<boolean>) => {
    if (!order || order.status !== 'awaiting_payment' || submitting.current) return;
    submitting.current = true;
    setPending(action);
    setTerminalError('');
    const unconfirmed = action === 'pay'
      ? 'Payment unconfirmed. Check the order before trying again.'
      : 'Cancellation unconfirmed. Check the order before trying again.';
    try {
      const confirmed = await request();
      if (!confirmed) setTerminalError(unconfirmed);
      else if (action === 'pay') finish(order.id);
      else setOrderId(null);
    } catch {
      setTerminalError(unconfirmed);
    } finally {
      submitting.current = false;
      setPending(null);
    }
  };
  const approve = () => {
    if (!order) return;
    // On the shop's ledger the server charges the card through North; nothing card-related is recorded here.
    if (live) {
      void submitTerminal('pay', () => live.command('order.pay', { orderId: order.id, rest: { processor: 'north' } }, `Approved. Order ${order.number} done.`));
      return;
    }
    const at = now();
    const amt = orderTotal(order);
    const ok = run((x) => setPaymentFee(recordPayment(x, order.id, { processor: 'north', transactionId: `test_${order.id}`, amountCents: amt, tipCents: 0, at }), order.id, testFee(amt), at), `Approved. Order ${order.number} done.`);
    if (ok) finish(order.id);
  };
  const decline = () => {
    if (!order) return;
    const reason = 'card declined at the counter';
    const message = 'Declined. Items went back on the shelf.';
    if (live) {
      void submitTerminal('cancel', () => live.command('order.cancel', { orderId: order.id, reason }, message));
    } else if (run((x) => cancelOrder(x, order.id, now(), reason), message)) {
      setOrderId(null);
    }
  };

  return (
    <>
      <Head title="Sell" sub="Tap items or scan a barcode. The sale is a Depot order first, then North charges it." />
      <div className="sell">
        <div className="stack" style={{ minWidth: 0 }}>
          <label className="field">
            Scan a barcode or search
            <input
              id="counter-search"
              disabled={busy}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (!busy && e.key === 'Enter' && q.trim()) {
                  e.preventDefault();
                  if (findBySkuOrUpc(s, q.trim())) addToCart(q.trim());
                  else if (matches.length === 1) addToCart(matches[0].sku);
                }
              }}
              placeholder="Try 151, Umbreon, Topps or a slab cert"
              autoComplete="off"
              enterKeyHint="go"
            />
          </label>
          <div className="chips">
            {CATS.map(([c]) => (
              <button key={c} className="chip" aria-pressed={cat === c} onClick={() => setCat(c)}>
                {c}
              </button>
            ))}
          </div>
          <div className="pick-grid">
            {matches.map((p) => {
              const st = stockOf(s, p.id);
              const inCart = cart[p.id] ?? 0;
              return (
                <button
                  key={p.id}
                  className="pick"
                  aria-pressed={inCart > 0}
                  onClick={() => {
                    if (busy) return;
                    setCart({ ...cart, [p.id]: inCart + 1 });
                    setLastPaid(null);
                  }}
                  disabled={busy}
                >
                  <span className="art">
                    <Art p={p} size={84} />
                  </span>
                  <span className="name">{p.name}</span>
                  <span className="spread">
                    <span className="num">{money(p.shelfPriceCents)}</span>
                    <span className="muted small">{inCart ? `${inCart} in sale` : `${st.available} left`}</span>
                  </span>
                </button>
              );
            })}
          </div>
          {matches.length === 0 && <p className="muted">Nothing in stock matches. If it's new, add it under Stock first.</p>}
          {itemCount > 0 && !busy && (
            <div className="counter-sale-review">
              <span id="counter-sale-preview">{itemCount} {itemCount === 1 ? 'item' : 'items'} · {money(total)}</span>
              <button type="button" className="btn primary" onClick={reviewSale} aria-describedby="counter-sale-preview">
                Review sale
              </button>
            </div>
          )}
        </div>

        <aside className="cart">
          {busy && order && <CounterNoticeOutlet />}
          {busy && order ? (
            <fieldset className="terminal counter-terminal" disabled={pending !== null} aria-label="Payment actions">
              <span className="muted small">North terminal, test mode · order {order.number}</span>
              <span className="amount">{money(orderTotal(order))}</span>
              {order.taxCents ? <span className="small muted">Includes {money(order.taxCents)} sales tax ({pctLabel(order.taxBps ?? 0)})</span> : order.taxExempt ? <span className="small muted">No tax: {order.taxExempt}</span> : null}
              <span className="small">Items are held while the card runs. A decline puts them straight back.</span>
              {pending && <span className="small" role="status">{pendingText}</span>}
              {terminalError && <span className="small" role="alert">{terminalError}</span>}
              <button className="btn primary big" onClick={approve}>
                {live ? 'Charge on North' : 'Approve test card'}
              </button>
              {who && who.creditCents >= orderTotal(order) && (
                <button
                  className="btn big"
                  onClick={() => {
                    const message = `Paid with ${who.name}'s store credit.`;
                    if (live) {
                      const credit = { customerId: who.id, cents: orderTotal(order) };
                      void submitTerminal('pay', () => live.command('order.pay', { orderId: order.id, credit }, message));
                    } else if (run((x) => payWithCredit(x, order.id, who.id, now()), message)) {
                      finish(order.id);
                    }
                  }}
                >
                  Use {money(orderTotal(order))} store credit instead
                </button>
              )}
              <SplitPay
                s={s}
                orderId={order.id}
                customerId={who?.id}
                onPay={(x) => {
                  if (live) {
                    const rest = x.rest ? { processor: x.rest === 'cash' ? ('cash' as const) : ('north' as const) } : undefined;
                    void submitTerminal('pay', () => live.command('order.pay', { orderId: order.id, gift: x.gift, credit: x.credit, rest }, `Paid. Order ${order.number} done.`));
                    return;
                  }
                  const at = now();
                  if (run((y) => payOrder(y, { orderId: order.id, gift: x.gift, credit: x.credit, rest: { processor: x.rest, transactionId: x.rest === 'test' ? `test_${order.id}` : undefined, feeCents: x.fee }, at }), `Paid. Order ${order.number} done.`)) finish(order.id);
                }}
              />
              <button className="btn big" onClick={decline} style={{ background: 'transparent', color: 'inherit' }}>
                Decline
              </button>
            </fieldset>
          ) : pending ? (
            <p role="status">{pendingText}</p>
          ) : lastPaid && lines.length === 0 && s.orders[lastPaid] ? (
            <ReceiptPanel s={s} orderId={lastPaid} onClose={() => setLastPaid(null)} />
          ) : (
            <div className="panel">
              <div className="spread">
                <h2>This sale</h2>
                {lines.length > 0 && (
                  <button className="btn small" onClick={clear}>
                    Clear
                  </button>
                )}
              </div>
              {lines.length === 0 && <p className="muted">Tap an item to add it.</p>}
              {lines.map(([pid, n]) => (
                <div className="list-row" key={pid}>
                  <Thumb s={s} pid={pid} />
                  <span className="grow small">{s.products[pid].name}</span>
                  <span className="qty">
                    <button aria-label="Fewer" onClick={() => setCart({ ...cart, [pid]: n - 1 })}>
                      −
                    </button>
                    <span>{n}</span>
                    <button aria-label="More" onClick={() => setCart({ ...cart, [pid]: n + 1 })}>
                      +
                    </button>
                  </span>
                </div>
              ))}
              <CustomerPicker
                s={s}
                value={customerId}
                onChange={(id) => {
                  setCustomerId(id);
                  setMember(!!(id && s.customers[id].member));
                }}
              />
              <label className="check">
                <input type="checkbox" checked={member} onChange={(e) => setMember(e.target.checked)} disabled={!!who} /> Member pricing
                {counterPlan ? `: ${counterPlan.name}${planPerks(counterPlan).filter((x) => /off/.test(x.text)).map((x) => `, ${x.text}${x.sample ? ' (sample)' : ''}`).join('')}` : ''}
              </label>
              {lapsed && <p className="small" style={{ color: 'var(--bad)' }}>{who!.name}'s membership lapsed {fmtDate(who!.renewsOn!)}. No member pricing until it's renewed.</p>}
              <details>
                <summary className="small">Sell a box that's held for a show</summary>
                <label className="check">
                  <input type="checkbox" checked={useOverride} onChange={(e) => setUseOverride(e.target.checked)} /> Owner override
                </label>
                {useOverride && (
                  <label className="field">
                    Reason, saved in the history
                    <input value={override} onChange={(e) => setOverride(e.target.value)} placeholder="Regular asked; show has extras" />
                  </label>
                )}
              </details>
              {s.policies.tax.setUp && lines.length > 0 && (
                <details open={noTax}>
                  <summary className="small">No tax on this sale</summary>
                  <label className="check">
                    <input type="checkbox" checked={noTax} onChange={(e) => setNoTax(e.target.checked)} /> Customer has a resale or exemption certificate
                  </label>
                  {noTax && (
                    <label className="field">
                      Certificate or reason, saved with the sale
                      <input value={taxWhy} onChange={(e) => setTaxWhy(e.target.value)} placeholder="Resale certificate on file for Dana's shop" />
                    </label>
                  )}
                </details>
              )}
              {lines.length > 0 && s.policies.tax.setUp && (
                <>
                  <div className="spread small">
                    <span>Subtotal</span>
                    <Money c={subtotal} />
                  </div>
                  <div className="spread small">
                    <span>{noTax ? 'Sales tax (none)' : `Sales tax ${pctLabel(tax.bps)}`}</span>
                    <Money c={tax.taxCents} />
                  </div>
                </>
              )}
              <div className="spread total" ref={saleTotal} role="group" aria-label="Sale total" tabIndex={-1}>
                <span>Total</span>
                <Money c={total} strong />
              </div>
              {!s.policies.tax.setUp && lines.length > 0 && <p className="small" style={{ color: 'var(--bad)' }}>Sales tax isn't set up, so none is added. Close and staff, then Sales tax.</p>}
              {lines.some(([pid, n]) => belowFloor(s, pid, lineTotal(pid, n) / n)) && <p className="small" style={{ color: 'var(--bad)' }}>A consigned item would sell under its owner's lowest price. Ask the owner first.</p>}
              <button className="btn primary big" disabled={lines.length === 0} onClick={charge}>
                Charge on North
              </button>
              {who && lines.length > 0 && (
                <details>
                  <summary className="small">Put on layaway for {who.name}</summary>
                  <p className="small muted">
                    Deposit at least {money(Math.ceil((total * s.policies.layawayDepositPct) / 100))} ({s.policies.layawayDepositPct}%). {s.policies.layawayDays} days to pay it off.
                    {s.policies.sample ? ' Sample policy.' : ''}
                  </p>
                  <div className="fields">
                    <label className="field">
                      Deposit ($)
                      <input inputMode="decimal" value={deposit} onChange={(e) => setDeposit(e.target.value)} placeholder={(Math.ceil((total * s.policies.layawayDepositPct) / 100) / 100).toFixed(2)} />
                    </label>
                    <label className="field">
                      Paid by
                      <select value={depositBy} onChange={(e) => setDepositBy(e.target.value as 'cash' | 'north')}>
                        <option value="cash">Cash</option>
                        <option value="north">Card on North (test)</option>
                      </select>
                    </label>
                  </div>
                  <button
                    className="btn"
                    onClick={() => {
                      const at = now();
                      const cents = deposit.trim() ? dollars(deposit) : Math.ceil((total * s.policies.layawayDepositPct) / 100);
                      const ok = run(
                        (x) =>
                          startLayaway(x, {
                            customerId: who.id,
                            lines: lines.map(([pid, n]) => ({ productId: pid, qty: n, discountCents: s.products[pid].shelfPriceCents * n - lineTotal(pid, n) })),
                            deposit: { at, cents, processor: depositBy, transactionId: depositBy === 'north' ? `test_dep_${at}` : undefined },
                            at,
                          }).state,
                        `On layaway for ${who.name}. Items are held.`,
                      );
                      if (ok) {
                        clear();
                        setDeposit('');
                      }
                    }}
                  >
                    Start layaway
                  </button>
                </details>
              )}
            </div>
          )}
        </aside>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- stock

export function Stock({ s, run, go, nav }: Props) {
  const sub = (nav.sub as 'onhand' | 'receive' | 'inspect') ?? 'onhand';
  const inspectBatches = Object.values(s.batches).filter((b) => s.stock[b.id].inspect > 0);
  const inspectN = inspectBatches.reduce((n, b) => n + s.stock[b.id].inspect, 0);
  return (
    <>
      <Head title="Stock" sub="What's on hand, what it cost, and what came in." />
      <Seg
        value={sub}
        onChange={(v) => go('stock', v)}
        options={[
          ['onhand', 'On hand'],
          ['receive', 'Receive'],
          ['inspect', 'Seal check', inspectN],
        ]}
      />
      {sub === 'onhand' && <OnHand key={nav.pid ?? 'list'} s={s} run={run} go={go} nav={nav} />}
      {sub === 'receive' && <Receive key={nav.pid ?? 'none'} s={s} run={run} go={go} nav={nav} />}
      {sub === 'inspect' && (
        <section className="panel">
          <h2>Seal check</h2>
          <p className="muted">Returns wait here until someone looks at the seal. Nothing goes back on sale by itself.</p>
          {inspectBatches.length === 0 && <p className="muted">Nothing waiting.</p>}
          <div className="list">
            {inspectBatches.map((b) => (
              <div className="list-row" key={b.id}>
                <Thumb s={s} pid={b.productId} />
                <span className="grow">
                  {s.stock[b.id].inspect} × {s.products[b.productId].name}
                  <br />
                  <span className="muted small">cost {money(b.unitCostCents)} each</span>
                </span>
                <span className="row" style={{ gap: 8 }}>
                  <button className="btn primary" onClick={() => run((x) => resolveInspect(x, b.id, 1, 'available', now()), 'Seal is good; back on the shelf')}>
                    Seal good
                  </button>
                  <button className="btn danger" onClick={() => run((x) => resolveInspect(x, b.id, 1, 'damaged', now()), 'Marked damaged; it will never be sold as new')}>
                    Damaged
                  </button>
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function OnHand({ s, run, go, nav }: Props) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('All');
  const [open, setOpen] = useState<string | null>(nav.pid ?? null);
  const rows = useMemo(() => stockTable(s, now()), [s]);
  const f = CATS.find((c) => c[0] === cat)![1];
  const t = q.trim().toLowerCase();
  const list = rows
    .map((st) => ({ p: s.products[st.productId], st }))
    .filter(({ p }) => f(p) && (!t || p.name.toLowerCase().includes(t) || p.sku.toLowerCase().includes(t)))
    .filter(({ p, st }) => onHandOf(st) + st.damaged > 0 || p.releaseDate || p.contains)
    .sort((a, b) => a.p.name.localeCompare(b.p.name));

  return (
    <>
      <label className="field">
        Search
        <input id="stock-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or SKU" />
      </label>
      <div className="chips">
        {CATS.map(([c]) => (
          <button key={c} className="chip" aria-pressed={cat === c} onClick={() => setCat(c)}>
            {c}
          </button>
        ))}
      </div>
      <section className="panel flush">
        <div className="list">
          {list.map(({ p, st }) => {
            const avg = st.avgCostCents;
            return (
              <button className="list-row tap" key={p.id} onClick={() => setOpen(p.id)}>
                <Thumb s={s} pid={p.id} big />
                <span className="grow">
                  <b>{p.name}</b>
                  <span className="row" style={{ gap: 6, marginTop: 6 }}>
                    {st.available > 0 ? (
                      <Pill tone={st.available <= 2 ? 'warn' : 'good'}>{st.available} on shelf</Pill>
                    ) : (
                      <Pill tone={p.releaseDate ? 'info' : 'bad'}>{p.releaseDate ? 'Coming soon' : 'None on shelf'}</Pill>
                    )}
                    {st.reserved > 0 && <Pill tone="info">{st.reserved} for shows</Pill>}
                    {st.held > 0 && <Pill>{st.held} in orders</Pill>}
                    {st.inspect > 0 && <Pill tone="warn">{st.inspect} seal check</Pill>}
                    {st.damaged > 0 && <Pill tone="bad">{st.damaged} damaged</Pill>}
                    {p.contains && st.available > 0 && <Pill tone="gold">Ready to split</Pill>}
                  </span>
                </span>
                <span className="trail">
                  <span className="num">{money(p.shelfPriceCents)}</span>
                  <span className="muted small">{avg ? `cost ${money(avg)}` : ''}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>
      {open && s.products[open] && <ItemDrawer s={s} run={run} go={go} nav={nav} pid={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function HoldForShow({ s, run, pid, onDone }: ViewProps & { pid: string; onDone?: () => void }) {
  const shows = plannedShows(s);
  const [showId, setShowId] = useState(shows[0]?.id ?? '');
  const [qty, setQty] = useState(1);
  const avail = stockOf(s, pid).available;
  if (shows.length === 0) return <p className="muted small">No shows planned yet. Plan one under Shows.</p>;
  if (avail === 0) return <p className="muted small">None on the shelf to hold.</p>;
  return (
    <div className="stack" style={{ gap: 10 }}>
      <label className="field">
        Show
        <select value={showId} onChange={(e) => setShowId(e.target.value)}>
          {shows.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name} · {fmtDate(x.date)} · {x.account}
            </option>
          ))}
        </select>
      </label>
      <div className="spread">
        <span>How many</span>
        <span className="qty big">
          <button aria-label="Fewer" onClick={() => setQty(Math.max(1, qty - 1))}>
            −
          </button>
          <span>{qty}</span>
          <button aria-label="More" onClick={() => setQty(Math.min(avail, qty + 1))}>
            +
          </button>
        </span>
      </div>
      <button
        className="btn primary big"
        onClick={() => {
          if (run((x) => reserveForShow(x, showId, pid, qty, now()), `${qty} held for ${s.shows[showId]?.name}. They're off The Shelf now.`)) onDone?.();
        }}
      >
        Hold {qty} for the show
      </button>
    </div>
  );
}

function ItemDrawer({ s, run, go, pid, onClose }: Props & { pid: string; onClose: () => void }) {
  const p = s.products[pid];
  const st = stockOf(s, pid);
  const [action, setAction] = useState<'none' | 'price' | 'count' | 'hold'>('none');
  const [price, setPrice] = useState((p.shelfPriceCents / 100).toFixed(2));
  const [count, setCount] = useState(String(st.available));
  const inner = p.contains ? s.products[p.contains.productId] : undefined;
  const toggle = (a: typeof action) => setAction(action === a ? 'none' : a);
  return (
    <div className="scrim" onClick={onClose}>
      <div className="drawer" role="dialog" aria-label={p.name} onClick={(e) => e.stopPropagation()}>
        <div className="spread">
          <span className="eyebrow">{p.sku}</span>
          <button className="btn" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="art">
          <Art p={p} size={220} />
        </div>
        <h2>{p.name}</h2>
        <div className="kpis three">
          <div className="kpi">
            <span className="muted small">On shelf</span>
            <span className="v">{st.available}</span>
          </div>
          <div className="kpi">
            <span className="muted small">For shows</span>
            <span className="v">{st.reserved}</span>
          </div>
          <div className="kpi">
            <span className="muted small">Price</span>
            <span className="v">{money(p.shelfPriceCents)}</span>
          </div>
        </div>

        {p.contains && inner && st.available > 0 && (
          <div className="notice stack" style={{ gap: 10 }}>
            <span>
              <b>Next step: split it.</b> {st.available} sealed {st.available === 1 ? 'case' : 'cases'} of {p.contains.qty} × {inner.name}. Splitting puts the boxes on the shelf, each with its share of the case cost.
            </span>
            <button className="btn primary big" onClick={() => run((x) => splitCase(x, pid, 1, now()), `Split into ${p.contains!.qty} boxes, cost carried over`)}>
              Split 1 case into {p.contains.qty} boxes
            </button>
          </div>
        )}

        <div className="action-list">
          <button className="btn big" onClick={() => go('stock', 'receive', pid)}>
            Receive more
          </button>
          <button className="btn big" aria-pressed={action === 'hold'} onClick={() => toggle('hold')}>
            Hold for a show
          </button>
          <button className="btn big" aria-pressed={action === 'price'} onClick={() => toggle('price')}>
            Change price
          </button>
          <button className="btn big" aria-pressed={action === 'count'} onClick={() => toggle('count')}>
            Count the shelf
          </button>
        </div>
        {action === 'hold' && (
          <div className="panel">
            <HoldForShow s={s} run={run} pid={pid} onDone={() => setAction('none')} />
          </div>
        )}
        {action === 'price' && (
          <div className="panel">
            <label className="field">
              New shelf price ($)
              <input id="item-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
            </label>
            <button
              className="btn primary big"
              onClick={() => {
                if (run(guarded('reprice', (x) => setShelfPrice(x, pid, dollars(price), now())), 'Price changed on the shelf and at the counter')) setAction('none');
              }}
            >
              Save price
            </button>
          </div>
        )}
        {action === 'count' && (
          <div className="panel">
            <label className="field">
              How many are actually on the shelf?
              <input id="item-count" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} />
            </label>
            <button
              className="btn primary big"
              onClick={() => {
                if (run((x) => recordCount(x, pid, Number(count), now(), 'shelf count'), 'Count saved; any difference is in the history')) setAction('none');
              }}
            >
              Save count
            </button>
          </div>
        )}
        <section className="stack" style={{ gap: 6 }}>
          <h3>Deliveries</h3>
          {batchesFor(s, pid).length === 0 && <p className="muted small">None yet.</p>}
          {batchesFor(s, pid)
            .slice()
            .reverse()
            .map((b) => (
              <div className="spread small" key={b.id}>
                <span>
                  {fmtDate(b.receivedAt)} · {b.qtyReceived} × {money(b.unitCostCents)}
                  {b.sourceBatchId ? ' · from a case' : b.supplier ? ` · ${b.supplier}` : ''}
                </span>
                <span className="muted">{s.stock[b.id].available} left</span>
              </div>
            ))}
        </section>
      </div>
    </div>
  );
}

function Receive({ s, run, go, nav }: Props) {
  const [pid, setPid] = useState<string | null>(nav.pid ?? null);
  const [q, setQ] = useState('');
  const [qty, setQty] = useState(6);
  const [cost, setCost] = useState('');
  const [supplier, setSupplier] = useState('');
  const [ref, setRef] = useState('');
  const [done, setDone] = useState<{ pid: string; qty: number } | null>(null);
  const [adding, setAdding] = useState(false);
  const [np, setNp] = useState({ name: '', sku: '', upc: '', category: 'Pokémon', kind: 'sealed' as ProductKind, price: '' });

  const t = q.trim().toLowerCase();
  const exact = t ? findBySkuOrUpc(s, q.trim()) : undefined;
  const results = t ? Object.values(s.products).filter((p) => p.name.toLowerCase().includes(t) || p.sku.toLowerCase().includes(t)).slice(0, 8) : [];
  const shown = exact && !results.includes(exact) ? [exact, ...results] : results;
  const last = pid ? batchesFor(s, pid).filter((b) => !b.sourceBatchId).at(-1) : undefined;
  const p = pid ? s.products[pid] : undefined;
  const step = done ? 2 : pid ? 1 : 0;

  const onScan = (code: string) => {
    const hit = findBySkuOrUpc(s, code);
    if (step === 1 && hit && hit.id === pid) {
      setQty((n) => n + 1);
      return;
    }
    if (step === 2) restart();
    if (hit) {
      setPid(hit.id);
      setQty(1);
      setQ('');
    } else {
      setQ('');
      setAdding(true);
      setPid(null);
      setNp((v) => ({ ...v, upc: code, sku: v.sku || code }));
    }
  };
  useWedgeScan(onScan);

  const receive = () => {
    if (!pid) return;
    const c = cost ? dollars(cost) : (last?.unitCostCents ?? NaN);
    const ok = run((x) => receiveBatch(x, { productId: pid, qty, unitCostCents: c, at: now(), supplier: supplier || undefined, reference: ref || undefined }).state, `Received ${qty} × ${s.products[pid].name}`);
    if (ok) setDone({ pid, qty });
  };
  const restart = () => {
    setDone(null);
    setPid(null);
    setQ('');
    setCost('');
    setSupplier('');
    setRef('');
    setQty(6);
  };

  return (
    <>
      <Stepper steps={['Find the item', 'How many and cost', 'Next step']} at={step} />

      {step === 0 && (
        <section className="panel">
          <label className="field">
            Scan the barcode, or type the name or SKU
            <input
              id="receive-search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || !q.trim()) return;
                e.preventDefault();
                if (exact) onScan(q.trim());
                else if (/^\d{8,14}$/.test(q.trim())) onScan(q.trim());
                else if (shown.length === 1) setPid(shown[0].id);
              }}
              placeholder="Prismatic, PKM-PRE-ETB, Topps"
              autoComplete="off"
              enterKeyHint="go"
            />
          </label>
          <p className="muted small">With a barcode scanner, just scan: no need to tap the box. Scanning the same item again adds one more. An unknown barcode opens a new item with it filled in.</p>
          <div className="list">
            {shown.map((x) => (
              <button className="list-row tap" key={x.id} onClick={() => setPid(x.id)}>
                <Thumb s={s} pid={x.id} />
                <span className="grow">{x.name}</span>
                <span className="muted small">{stockOf(s, x.id).available} on shelf</span>
              </button>
            ))}
          </div>
          {!adding ? (
            <button className="btn big" onClick={() => setAdding(true)}>
              It's a new item
            </button>
          ) : (
            <div className="stack" style={{ gap: 10 }}>
              <h3>New item</h3>
              <label className="field">
                Name
                <input id="np-name" value={np.name} onChange={(e) => setNp({ ...np, name: e.target.value })} placeholder="Pokémon TCG: ... Booster Bundle" />
              </label>
              <div className="fields">
                <label className="field">
                  SKU
                  <input id="np-sku" value={np.sku} onChange={(e) => setNp({ ...np, sku: e.target.value })} />
                </label>
                <label className="field">
                  Barcode (optional)
                  <input id="np-upc" value={np.upc} onChange={(e) => setNp({ ...np, upc: e.target.value })} />
                </label>
                <label className="field">
                  Category
                  <select id="np-cat" value={np.category} onChange={(e) => setNp({ ...np, category: e.target.value })}>
                    {SEALED_CATEGORIES.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Type
                  <select id="np-kind" value={np.kind} onChange={(e) => setNp({ ...np, kind: e.target.value as ProductKind })}>
                    <option value="sealed">Sealed</option>
                    <option value="raw">Raw single</option>
                    <option value="graded">Graded slab</option>
                  </select>
                </label>
                <label className="field">
                  Shelf price ($)
                  <input id="np-price" inputMode="decimal" value={np.price} onChange={(e) => setNp({ ...np, price: e.target.value })} />
                </label>
              </div>
              <button
                className="btn primary big"
                onClick={() => {
                  let id = '';
                  const ok = run((x) => {
                    const r = addProduct(x, { sku: np.sku, upc: np.upc || undefined, name: np.name, category: np.category, kind: np.kind, shelfPriceCents: dollars(np.price), at: now() });
                    id = r.productId;
                    return r.state;
                  }, `${np.name} added`);
                  if (ok) {
                    setPid(id);
                    setAdding(false);
                  }
                }}
              >
                Add it and receive
              </button>
            </div>
          )}
        </section>
      )}

      {step === 1 && p && (
        <section className="panel">
          <div className="list-row" style={{ padding: 0, border: 0 }}>
            <Thumb s={s} pid={p.id} big />
            <span className="grow">
              <b>{p.name}</b>
              <br />
              <span className="muted small">{stockOf(s, p.id).available} on the shelf now</span>
            </span>
            <button className="btn" onClick={() => setPid(null)}>
              Change
            </button>
          </div>
          <div className="spread">
            <span>How many came in</span>
            <span className="qty big">
              <button aria-label="Fewer" onClick={() => setQty(Math.max(1, qty - 1))}>
                −
              </button>
              <span>{qty}</span>
              <button aria-label="More" onClick={() => setQty(qty + 1)}>
                +
              </button>
            </span>
          </div>
          <label className="field">
            Cost each from the invoice ($){last ? `. Last time ${money(last.unitCostCents)}` : ''}
            <input id="receive-cost" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} placeholder={last ? (last.unitCostCents / 100).toFixed(2) : '0.00'} />
          </label>
          <details>
            <summary className="small">Supplier and invoice number (optional)</summary>
            <div className="fields" style={{ marginTop: 8 }}>
              <label className="field">
                Supplier
                <input id="receive-supplier" value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="Distributor" />
              </label>
              <label className="field">
                Invoice #
                <input id="receive-ref" value={ref} onChange={(e) => setRef(e.target.value)} />
              </label>
            </div>
          </details>
          <button className="btn primary big" onClick={receive}>
            Receive {qty}
          </button>
          <p className="muted small">Each delivery keeps its own cost, so profit stays right when prices change.</p>
        </section>
      )}

      {step === 2 && done && <ReceiveNext s={s} run={run} go={go} nav={nav} pid={done.pid} qty={done.qty} onAgain={restart} />}
    </>
  );
}

function ReceiveNext({ s, run, go, pid, qty, onAgain }: Props & { pid: string; qty: number; onAgain: () => void }) {
  const p = s.products[pid];
  const inner = p.contains ? s.products[p.contains.productId] : undefined;
  const caseLeft = p.contains ? stockOf(s, pid).available : 0;
  const holdPid = inner && caseLeft < qty ? inner.id : pid;
  const [holding, setHolding] = useState(false);
  return (
    <section className="panel">
      <div className="notice good">
        <b>
          Received {qty} × {p.name}.
        </b>{' '}
        {p.contains ? (caseLeft > 0 ? 'Still sealed as cases.' : 'Split into boxes and on The Shelf.') : "On The Shelf and at the counter now."}
      </div>
      {p.contains && inner && caseLeft > 0 && (
        <div className="stack" style={{ gap: 8 }}>
          <h3>Next: split into boxes</h3>
          <p className="muted small">
            {caseLeft} {caseLeft === 1 ? 'case' : 'cases'} of {p.contains.qty} × {inner.name}. Each box carries its share of the case cost.
          </p>
          <button className="btn primary big" onClick={() => run((x) => splitCase(x, pid, 1, now()), `Split into ${p.contains!.qty} boxes, on the shelf now`)}>
            Split 1 case into {p.contains.qty} boxes
          </button>
        </div>
      )}
      {(!p.contains || holdPid !== pid) && (
        <div className="stack" style={{ gap: 8 }}>
          <h3>{p.contains ? 'Next: hold some for a Whatnot show?' : 'Holding some for a Whatnot show?'}</h3>
          {holding ? (
            <HoldForShow s={s} run={run} pid={holdPid} onDone={() => setHolding(false)} />
          ) : (
            <button className="btn big" onClick={() => setHolding(true)}>
              Hold some for a show
            </button>
          )}
        </div>
      )}
      <div className="action-list">
        <button className="btn big" onClick={onAgain}>
          Receive something else
        </button>
        <button className="btn big" onClick={() => go('stock', 'onhand', holdPid)}>
          Open the item
        </button>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- orders

export function Orders({ s, run, go, nav }: Props) {
  const [postage, setPostage] = useState<Record<string, string>>({});
  const [showReceipt, setShowReceipt] = useState<string | null>(null);
  const sub = (nav.sub as 'pull' | 'ready' | 'pack' | 'all') ?? 'pull';
  const paid = Object.values(s.orders).filter((o) => o.status !== 'awaiting_payment');
  const by = (f: string) => paid.filter((o) => o.status === 'paid' && o.fulfillmentStatus === f);
  const list = (sub === 'pull' ? by('preparing') : sub === 'ready' ? by('ready') : sub === 'pack' ? by('to_pack') : paid).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 40);

  const doReturn = (o: Order) => {
    const left = returnableQty(s, o.id);
    const lines = Object.entries(left)
      .filter(([, n]) => n > 0)
      .map(([pid, n]) => {
        const l = o.lines.find((x) => x.productId === pid)!;
        return { productId: pid, qty: n, refundCents: Math.round(((l.unitPriceCents * l.qty - l.discountCents) / l.qty) * n) };
      });
    const how = refundMethod(o, now());
    const back = lines.reduce((n, l) => n + l.refundCents + (o.taxCents && o.taxBps && !s.products[l.productId]?.noTax ? taxOn(l.refundCents, o.taxBps) : 0), 0);
    run(
      guarded('refund', (x) => recordReturn(x, { orderId: o.id, at: now(), lines, refundTransactionId: o.channel === 'whatnot' ? undefined : `test_refund_${o.id}`, reason: 'customer return' }).state),
      o.channel === 'whatnot' ? 'Return logged. Whatnot refunds the buyer; the box waits for a seal check.' : `${how === 'void' ? 'Voided same day' : 'Refunded'} ${money(back)}${o.taxCents ? ' with its tax' : ''} on North (test). The box waits for a seal check.`,
    );
  };

  const empty = { pull: 'Nothing to pull. Paid pickups from The Shelf land here.', ready: 'No pickups waiting on customers.', pack: 'Nothing to pack.', all: 'No orders yet.' }[sub];

  return (
    <>
      <Head title="Orders" sub="Every order from the counter, The Shelf and Whatnot, with its next step." />
      <Seg
        value={sub}
        onChange={(v) => go('orders', v)}
        options={[
          ['pull', 'To pull', by('preparing').length],
          ['ready', 'Ready for pickup', by('ready').length],
          ['pack', 'To pack', by('to_pack').length],
          ['all', 'All'],
        ]}
      />
      {list.length === 0 && <p className="muted">{empty}</p>}
      <div className="stack" style={{ gap: 10 }}>
        {list.map((o) => {
          const canReturn = o.status === 'paid' && Object.values(returnableQty(s, o.id)).some((n) => n > 0);
          return (
            <article key={o.id} className="panel">
              <div className="list-row" style={{ padding: 0, border: 0 }}>
                <Thumb s={s} pid={o.lines[0].productId} big />
                <span className="grow">
                  <span className="row" style={{ gap: 8 }}>
                    <b className="num">{o.number}</b>
                    {orderLabel(o)}
                    <Pill>{CH_LABEL[o.channel]}</Pill>
                  </span>
                  <span className="small" style={{ display: 'block', marginTop: 4 }}>
                    {o.lines.map((l) => `${l.qty} × ${s.products[l.productId].name}`).join(', ')}
                  </span>
                  <span className="muted small">
                    {o.customerName ?? 'Walk-in'} · {fmtTime(o.createdAt)}
                    {o.memberId ? ' · member' : ''}
                    {o.override ? ` · override: ${o.override.reason}` : ''}
                    {o.taxCents ? ` · ${money(o.taxCents)} tax` : o.taxExempt ? ` · no tax: ${o.taxExempt}` : ''}
                  </span>
                </span>
                <span className="trail">
                  <Money c={orderTotal(o)} strong />
                </span>
              </div>
              {(o.fulfillmentStatus === 'preparing' || o.fulfillmentStatus === 'ready' || o.fulfillmentStatus === 'to_pack' || canReturn) && (
                <div className="action-list">
                  {o.fulfillmentStatus === 'preparing' && (
                    <button className="btn primary big" onClick={() => run((x) => markReady(x, o.id, now()), 'Ready; customer texted')}>
                      Pulled it, text the customer
                    </button>
                  )}
                  {o.fulfillmentStatus === 'ready' && (
                    <button className="btn primary big" onClick={() => run((x) => markPickedUp(x, o.id, now()), 'Handed over')}>
                      Customer picked it up
                    </button>
                  )}
                  {o.fulfillmentStatus === 'to_pack' && (
                    <>
                      <label className="field" style={{ maxWidth: 160 }}>
                        Postage paid ($)
                        <input inputMode="decimal" placeholder="0.00" value={postage[o.id] ?? ''} onChange={(e) => setPostage({ ...postage, [o.id]: e.target.value })} />
                      </label>
                      <button className="btn primary big" onClick={() => run((x) => markShipped(x, o.id, now(), postage[o.id] ? dollars(postage[o.id]) : undefined), 'Shipped')}>
                        Packed and shipped
                      </button>
                    </>
                  )}
                  {canReturn && (
                    <button className="btn big" onClick={() => doReturn(o)}>
                      {o.channel === 'whatnot' ? 'Log a return' : refundMethod(o, now()) === 'void' ? 'Return (void, same day)' : 'Return (refund)'}
                    </button>
                  )}
                </div>
              )}
              {o.status === 'paid' &&
                (showReceipt === o.id ? (
                  <ReceiptPanel s={s} orderId={o.id} onClose={() => setShowReceipt(null)} bare />
                ) : (
                  <button className="btn small" style={{ marginTop: 8 }} onClick={() => setShowReceipt(o.id)}>
                    Receipt
                  </button>
                ))}
            </article>
          );
        })}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- shows

const ACCOUNTS = ['@carddepot412', '@fiasco.cards'];
const WHATNOT_FEE = 0.11;

export function Shows({ s, run, go, nav }: Props) {
  const [acct, setAcct] = useState('all');
  const [planning, setPlanning] = useState(nav.sub === 'new');
  const [name, setName] = useState('');
  const [date, setDate] = useState(new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10));
  const [account, setAccount] = useState(ACCOUNTS[0]);
  const all = Object.values(s.shows).sort((a, b) => (a.status === b.status ? a.date.localeCompare(b.date) : a.status === 'planned' ? -1 : 1));
  const shows = all.filter((x) => acct === 'all' || (x.account ?? ACCOUNTS[0]) === acct);
  return (
    <>
      <Head
        title="Shows"
        sub="Hold stock for a Whatnot show so the shelf can't sell it, record what sold, then settle."
        action={
          <button className="btn primary big" onClick={() => setPlanning(!planning)}>
            Plan a show
          </button>
        }
      />
      {planning && (
        <section className="panel">
          <h2>Plan a show</h2>
          <div className="fields">
            <label className="field">
              Name
              <input id="show-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Tuesday Wax Night" />
            </label>
            <label className="field">
              Date
              <input id="show-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
            <label className="field">
              Whatnot account
              <select id="show-account" value={account} onChange={(e) => setAccount(e.target.value)}>
                {ACCOUNTS.map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
            </label>
          </div>
          <button
            className="btn primary big"
            onClick={() => {
              let id = '';
              const ok = run((x) => {
                const r = createShow(x, name || 'New show', date, now(), account);
                id = r.showId;
                return r.state;
              }, 'Show planned. Next: hold stock for it.');
              if (ok) {
                setPlanning(false);
                setName('');
                go('shows', undefined, id);
              }
            }}
          >
            Save show
          </button>
        </section>
      )}
      <ShowDesk s={s} />
      <Seg value={acct} onChange={setAcct} options={[['all', 'All accounts'], ...ACCOUNTS.map((a) => [a, a] as [string, string])]} />
      {shows.map((sh) => (
        <ShowCard key={`${sh.id}-${nav.pid === sh.id ? 'focus' : ''}`} s={s} run={run} go={go} nav={nav} showId={sh.id} />
      ))}
    </>
  );
}

function ShowCard({ s, run, nav, showId }: Props & { showId: string }) {
  const sh = s.shows[showId];
  const st = showSettlement(s, showId);
  const held = st.rows.reduce((n, r) => n + r.stillReserved, 0);
  const auto = sh.status === 'ended' ? 3 : held === 0 && st.orders === 0 ? 0 : 1;
  const [stepPick, setStep] = useState<number | null>(null);
  const step = sh.status === 'ended' ? 3 : (stepPick ?? auto);
  const [open, setOpen] = useState(nav.pid ? nav.pid === showId : sh.status === 'planned');
  const sellable = Object.values(s.products)
    .filter((p) => !p.ticketFor && stockOf(s, p.id).available > 0)
    .sort((a, b) => a.name.localeCompare(b.name));
  const [pid, setPid] = useState('');
  const [qty, setQty] = useState(2);
  const reservedIds = st.rows.filter((r) => r.stillReserved > 0).map((r) => r.productId);
  const [salePid, setSalePid] = useState('');
  const [price, setPrice] = useState('');
  const [buyer, setBuyer] = useState('');
  const [lastExt, setLastExt] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const sp = reservedIds.includes(salePid) ? salePid : (reservedIds[0] ?? '');
  const holdPid = sellable.some((p) => p.id === pid) ? pid : (sellable[0]?.id ?? '');

  const recordSale = (ext: string) => {
    let dup = false;
    const ok = run((x) => {
      const cents = dollars(price || String(s.products[sp].shelfPriceCents / 100));
      const r = createOrder(x, {
        channel: 'whatnot',
        at: now(),
        showId,
        externalId: ext,
        customerName: buyer || 'Whatnot buyer',
        fulfillment: 'ship',
        lines: [{ productId: sp, qty: 1, unitPriceCents: cents }],
        channelFeeCents: Math.round(cents * WHATNOT_FEE),
      });
      dup = r.duplicate;
      if (dup) return r.state;
      const total = orderTotal(r.state.orders[r.orderId]);
      return recordPayment(r.state, r.orderId, { processor: 'whatnot', amountCents: total, tipCents: 0, at: now() });
    });
    if (ok && !dup) {
      setLastExt(ext);
      setPrice('');
      setBuyer('');
    }
    return { ok, dup };
  };

  const caption = [
    `LIVE ${fmtDate(sh.date)} on Whatnot ${sh.account ?? ''}: ${sh.name}`,
    ...st.rows.filter((r) => r.stillReserved > 0).map((r) => `• ${r.name} (${r.stillReserved})`),
    'Pickup at Card Depot 412 or shipped. Lounge members get first call.',
  ].join('\n');

  return (
    <article className="panel">
      <button className="show-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="grow">
          <span className="h">{sh.name}</span>
          <span className="muted small">
            {fmtDate(sh.date)} · {sh.account ?? ACCOUNTS[0]} · {held} held · {st.orders} sold
          </span>
        </span>
        {sh.status === 'ended' ? <Pill>Settled</Pill> : <Pill tone="info">Planned</Pill>}
        <span className="num" style={{ fontWeight: 700 }}>
          {money(st.keptCents)}
        </span>
      </button>
      {open && (
        <>
          <Stepper steps={['Hold stock', 'Record sales', 'Settle']} at={step} onPick={sh.status === 'planned' ? setStep : undefined} />

          {sh.status === 'planned' && step === 0 && (
            <div className="stack" style={{ gap: 10 }}>
              <p className="muted small">Held boxes come off The Shelf and the counter, so nobody sells what the stream needs.</p>
              {held > 0 && (
                <div className="row" style={{ gap: 6 }}>
                  {st.rows
                    .filter((r) => r.stillReserved > 0)
                    .map((r) => (
                      <Pill key={r.productId} tone="info">
                        {r.stillReserved} × {r.name}
                      </Pill>
                    ))}
                </div>
              )}
              <label className="field">
                Item
                <select value={holdPid} onChange={(e) => setPid(e.target.value)}>
                  {sellable.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({stockOf(s, p.id).available} on shelf)
                    </option>
                  ))}
                </select>
              </label>
              <div className="spread">
                <span>How many</span>
                <span className="qty big">
                  <button aria-label="Fewer" onClick={() => setQty(Math.max(1, qty - 1))}>
                    −
                  </button>
                  <span>{qty}</span>
                  <button aria-label="More" onClick={() => setQty(qty + 1)}>
                    +
                  </button>
                </span>
              </div>
              <div className="action-list">
                <button className="btn primary big" onClick={() => run((x) => reserveForShow(x, showId, holdPid, qty, now()), `${qty} held for the show`)}>
                  Hold {qty}
                </button>
                {held > 0 && (
                  <button className="btn big" onClick={() => setStep(1)}>
                    Done holding, go live
                  </button>
                )}
              </div>
            </div>
          )}

          {sh.status === 'planned' && step === 1 && (
            <div className="stack" style={{ gap: 10 }}>
              {reservedIds.length === 0 ? (
                <p className="muted">Nothing held right now. Hold stock first, or settle the show.</p>
              ) : (
                <>
                  <p className="muted small">Each Whatnot sale comes off the show's held stock. If Whatnot sends the same order twice, it counts once.</p>
                  <label className="field">
                    Sold
                    <select value={sp} onChange={(e) => setSalePid(e.target.value)}>
                      {reservedIds.map((id) => (
                        <option key={id} value={id}>
                          {s.products[id].name} ({st.rows.find((r) => r.productId === id)?.stillReserved} left)
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="fields">
                    <label className="field">
                      Sold for ($)
                      <input inputMode="decimal" placeholder={sp ? (s.products[sp].shelfPriceCents / 100).toFixed(2) : ''} value={price} onChange={(e) => setPrice(e.target.value)} />
                    </label>
                    <label className="field">
                      Buyer
                      <input placeholder="Whatnot handle" value={buyer} onChange={(e) => setBuyer(e.target.value)} />
                    </label>
                  </div>
                  <div className="action-list">
                    <button className="btn primary big" onClick={() => recordSale(`wn-${showId}-${Date.now()}`)}>
                      Record sale
                    </button>
                    {lastExt && (
                      <button
                        className="btn big"
                        onClick={() => {
                          const r = recordSale(lastExt);
                          if (r.ok && r.dup) run((x) => x, 'Same Whatnot order came in again: ignored, counted once');
                        }}
                      >
                        Test: Whatnot sends it twice
                      </button>
                    )}
                  </div>
                  <WhatnotImportBox s={s} run={run} showId={showId} />
                  <details>
                    <summary className="small">Post caption for Instagram and Whatnot</summary>
                    <pre className="caption">{caption}</pre>
                    <button
                      className="btn"
                      onClick={() => {
                        try {
                          navigator.clipboard.writeText(caption).then(
                            () => setCopied(true),
                            () => setCopied(false),
                          );
                        } catch {
                          setCopied(false);
                        }
                      }}
                    >
                      {copied ? 'Copied' : 'Copy caption'}
                    </button>
                  </details>
                </>
              )}
              <button className="btn big" onClick={() => setStep(2)}>
                Stream's over, settle it
              </button>
            </div>
          )}

          {step >= 2 && (
            <div className="stack" style={{ gap: 10 }}>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th className="r">Held</th>
                      <th className="r">Sold</th>
                      <th className="r">Left</th>
                    </tr>
                  </thead>
                  <tbody>
                    {st.rows.map((r) => (
                      <tr key={r.productId}>
                        <td>{r.name}</td>
                        <td className="r num">{r.reserved}</td>
                        <td className="r num">{r.sold}</td>
                        <td className="r num">{r.stillReserved}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="kpis three">
                <div className="kpi">
                  <span className="muted small">Sales</span>
                  <span className="v">{money(st.salesCents)}</span>
                </div>
                <div className="kpi">
                  <span className="muted small">Cost, fees, postage</span>
                  <span className="v">−{money(st.cogsCents + st.feesCents + st.sellerShippingCents + st.refundsCents)}</span>
                </div>
                <div className="kpi">
                  <span className="muted small">Show kept</span>
                  <span className="v" style={{ color: 'var(--good)' }}>{money(st.keptCents)}</span>
                </div>
              </div>
              {st.toPack > 0 && <div className="notice">{st.toPack} orders from this show still to pack. They're under Orders, To pack.</div>}
              {sh.status === 'planned' && (
                <button
                  className="btn primary big"
                  onClick={() =>
                    run(
                      (x) => releaseShow(x, showId, now(), Object.fromEntries(st.rows.filter((r) => r.stillReserved > 0).map((r) => [r.productId, r.stillReserved]))),
                      held ? `Settled. ${held} unsold sealed boxes back on The Shelf.` : 'Settled.',
                    )
                  }
                >
                  {held ? `Settle and put ${held} unsold back on the shelf` : 'Settle the show'}
                </button>
              )}
            </div>
          )}
        </>
      )}
    </article>
  );
}

// ---------------------------------------------------------------- more: tour, proof, history

function More({ s, run, go, nav, reset }: Props & { reset: (blank?: boolean) => void }) {
  const sub = (nav.sub as 'tour' | 'proof' | 'history' | 'photos') ?? 'tour';
  return (
    <>
      <Head title="More" />
      <Seg
        value={sub}
        onChange={(v) => go('more', v)}
        options={[
          ['tour', 'Six-tap tour'],
          ['proof', 'Safety checks'],
          ['history', 'History'],
          ['photos', 'Photo guide'],
        ]}
      />
      {sub === 'tour' && <Story s={s} run={run} reset={reset} />}
      {sub === 'proof' && <Proof />}
      {sub === 'history' && <Activity s={s} reset={reset} />}
      {sub === 'photos' && <PhotoGuide s={s} run={run} />}
    </>
  );
}

const STORY_CUSTOMER = 'Walkthrough customer';
const CASE_COST = 178000;

export function Story({ s, run, reset }: ViewProps & { reset: (blank?: boolean) => void }) {
  const kase = bySku(s, 'HK-UD-S1-CASE');
  const box = bySku(s, 'HK-UD-S1-HOB');
  const [refusal, setRefusal] = useState<string | null>(null);
  if (!kase || !box) {
    return (
      <div className="panel">
        <p>The tour needs the sample shop.</p>
        <button className="btn primary big" onClick={() => reset(false)}>
          Load the sample shop
        </button>
      </div>
    );
  }
  const caseBatches = batchesFor(s, kase.id);
  const splitBatches = batchesFor(s, box.id).filter((b) => b.sourceBatchId);
  const show = plannedShows(s).filter((x) => x.account === '@carddepot412')[0];
  const reserved = show ? (showSettlement(s, show.id).rows.find((r) => r.productId === box.id)?.stillReserved ?? 0) : 0;
  const order = Object.values(s.orders).find((o) => o.customerName === STORY_CUSTOMER && o.status === 'paid');
  const st = stockOf(s, box.id);

  const done = [caseBatches.length > 0, splitBatches.length > 0 && reserved > 0, refusal !== null, !!order, !!order && order.fulfillmentStatus !== 'preparing', !!order];
  const current = done.findIndex((d) => !d);
  const cls = (i: number) => `step ${done[i] && i !== 5 ? 'done' : current === i || (i === 5 && done[4]) ? 'now' : ''}`;

  const sale = order ? order.lines[0].unitPriceCents - order.lines[0].discountCents : 0;
  const cost = order ? lineCost(order) : 0;
  const fee = order?.payment?.feeCents ?? 0;

  return (
    <section className="panel stack">
      <div className="spread">
        <h2>One hockey case, start to finish</h2>
        <button
          className="btn"
          onClick={() => {
            setRefusal(null);
            reset(false);
          }}
        >
          Start over
        </button>
      </div>
      <p className="muted">Six taps that show the whole system. Each one changes the real numbers, so The Shelf, the counter and Today move with it.</p>

      <div className={cls(0)}>
        <span className="n">1</span>
        <div className="content">
          <b>A sealed case comes in from the distributor</b>
          <span className="muted small">
            {kase.name}: 12 hobby boxes, invoice cost {money(CASE_COST)}.
          </span>
          {caseBatches.length === 0 ? (
            <button className="btn primary big" onClick={() => run((x) => receiveBatch(x, { productId: kase.id, qty: 1, unitCostCents: CASE_COST, at: now(), supplier: 'Distributor (sample)', reference: 'INV-SAMPLE-1124' }).state, 'Case received at $1,780.00')}>
              Receive the case
            </button>
          ) : (
            <Pill tone="good">Received at {money(caseBatches[0].unitCostCents)}</Pill>
          )}
        </div>
      </div>

      <div className={cls(1)}>
        <span className="n">2</span>
        <div className="content">
          <b>Split it into boxes and hold 4 for Sunday's Whatnot show</b>
          <span className="muted small">Each box carries its share of the case cost, so profit is right later.</span>
          {done[1] ? (
            <Pill tone="good">
              {st.available} on the shelf · {reserved} held for {show?.name}
            </Pill>
          ) : (
            <button
              className="btn primary big"
              disabled={!done[0] || !show}
              onClick={() =>
                run((x) => {
                  let y = stockOf(x, kase.id).available > 0 ? splitCase(x, kase.id, 1, now()) : x;
                  if (show) y = reserveForShow(y, show.id, box.id, 4, now());
                  return y;
                }, `12 boxes at ${money(Math.floor(CASE_COST / 12))} each; 4 held for the show`)
              }
            >
              Split and hold 4
            </button>
          )}
        </div>
      </div>

      <div className={cls(2)}>
        <span className="n">3</span>
        <div className="content">
          <b>Someone tries to sell one more box than is really there</b>
          <span className="muted small">The register asks for {st.available + 1}. The show boxes aren't for sale here.</span>
          {refusal ? (
            <div className="notice bad">Refused before any card was touched: "{refusal}"</div>
          ) : (
            <button
              className="btn big"
              disabled={!done[1]}
              onClick={() => {
                try {
                  createOrder(s, { channel: 'counter', at: now(), lines: [{ productId: box.id, qty: st.available + 1 }] });
                  setRefusal('(it went through, which would be a bug)');
                } catch (e) {
                  setRefusal(e instanceof LedgerError ? e.message : String(e));
                }
              }}
            >
              Try to oversell at the counter
            </button>
          )}
        </div>
      </div>

      <div className={cls(3)}>
        <span className="n">4</span>
        <div className="content">
          <b>A collector pays for one box on The Shelf</b>
          <span className="muted small">Depot makes the order first, then North charges it with the order number attached (test mode).</span>
          {order ? (
            <Pill tone="good">
              Order {order.number} paid <Money c={orderTotal(order)} /> on North
            </Pill>
          ) : (
            <button
              className="btn primary big"
              disabled={!done[2]}
              onClick={() =>
                run((x) => {
                  const at = now();
                  const r = createOrder(x, { channel: 'web', at, fulfillment: 'pickup', customerName: STORY_CUSTOMER, memberId: 'member-walkthrough', lines: [{ productId: box.id, qty: 1, discountCents: box.shelfPriceCents - memberPrice(box.shelfPriceCents) }] });
                  const total = orderTotal(r.state.orders[r.orderId]);
                  const paid = recordPayment(r.state, r.orderId, { processor: 'north', transactionId: `test_${r.orderId}`, amountCents: total, tipCents: 0, at });
                  return setPaymentFee(paid, r.orderId, testFee(total), at);
                }, 'Paid on North (test). It shows under Orders, To pull.')
              }
            >
              Pay for pickup as a member
            </button>
          )}
        </div>
      </div>

      <div className={cls(4)}>
        <span className="n">5</span>
        <div className="content">
          <b>Pull it and tell them it's ready</b>
          {order && order.fulfillmentStatus !== 'preparing' ? (
            <div className="sms">Card Depot 412: order {order.number} is ready at the counter. Show this text at pickup.</div>
          ) : (
            <button className="btn primary big" disabled={!order} onClick={() => order && run((x) => markReady(x, order.id, now()), 'Marked ready; customer texted')}>
              Mark ready for pickup
            </button>
          )}
        </div>
      </div>

      <div className={cls(5)}>
        <span className="n">6</span>
        <div className="content">
          <b>What the shop actually kept on that box</b>
          {order ? (
            <div className="kpis">
              <div className="kpi">
                <span className="muted small">Sold for (member {MEMBER_PCT}% off)</span>
                <span className="v">{money(sale)}</span>
              </div>
              <div className="kpi">
                <span className="muted small">What that box cost (oldest sells first)</span>
                <span className="v">−{money(cost)}</span>
              </div>
              <div className="kpi">
                <span className="muted small">Card fee (demo rate)</span>
                <span className="v">−{money(fee)}</span>
              </div>
              <div className="kpi">
                <span className="muted small">Kept</span>
                <span className="v" style={{ color: 'var(--good)' }}>{money(sale - cost - fee)}</span>
              </div>
            </div>
          ) : (
            <span className="muted small">Shows up after step 4.</span>
          )}
        </div>
      </div>
    </section>
  );
}

export function Proof() {
  const checks = useMemo(() => runChecks(), []);
  const passed = checks.filter((c) => c.pass).length;
  return (
    <section className="panel">
      <div className="spread">
        <h2>The things that must never go wrong</h2>
        <Pill tone={passed === checks.length ? 'good' : 'bad'}>
          {passed} of {checks.length} pass
        </Pill>
      </div>
      <p className="muted small">These run live on a fresh copy of the system every time this screen opens.</p>
      <div className="list">
        {checks.map((c) => (
          <div key={c.name} className="list-row">
            {c.pass ? <Pill tone="good">Pass</Pill> : <Pill tone="bad">Fail</Pill>}
            <span className="grow">
              <b>{c.name}</b>
              <br />
              <span className="muted small">{c.detail}</span>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function Activity({ s, reset }: { s: LedgerState; reset: (blank?: boolean) => void }) {
  return (
    <section className="panel">
      <div className="spread">
        <h2>Everything that happened</h2>
        <span className="row" style={{ gap: 8 }}>
          <button className="btn" onClick={() => reset(false)}>
            Reload sample shop
          </button>
          <button className="btn danger" onClick={() => reset(true)}>
            Empty shop
          </button>
        </span>
      </div>
      <ul className="log">
        {[...s.log]
          .reverse()
          .slice(0, 120)
          .map((l, i) => (
            <Fragment key={i}>
              <li>
                <span className="muted num" style={{ whiteSpace: 'nowrap' }}>
                  {fmtTime(l.at)}
                </span>
                <span>{l.text}</span>
              </li>
            </Fragment>
          ))}
      </ul>
      <p className="muted small">This demo keeps its data in this browser only.</p>
    </section>
  );
}
