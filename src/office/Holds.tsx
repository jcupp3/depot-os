// Gift cards, layaway and consignment: money and items the shop is holding for someone else.
import { useState } from 'react';
import { guarded } from '../ledger/staff';
import { orderTotal } from '../ledger/ledger';
import {
  cancelLayaway, consignItem, consignedOnShelf, consignorBalance, findGiftCard, giftCardSummary, issueGiftCard, layawayPaid, layawayStatus, layawaySummary,
  payConsignor, payLayaway, returnToConsignor, savePolicies, validCode, voidGiftCard,
} from '../ledger/storeMoney';
import type { GiftCard, LedgerState } from '../ledger/types';
import { Pill, ViewProps, fmtDate, money, now, testFee } from '../ui';
import { CustomerPicker } from './Customers';
import { Head, Seg } from './kit';

type Tab = 'gift' | 'layaway' | 'consign' | 'policy';
const dollars = (t: string) => {
  const v = Number(t.replace(/[$,\s]/g, ''));
  return Number.isFinite(v) && t.trim() ? Math.round(v * 100) : NaN;
};

export function Holds({ s, run, sub }: ViewProps & { sub?: string }) {
  const [tab, setTab] = useState<Tab>((sub as Tab) ?? 'gift');
  const t = now();
  const g = giftCardSummary(s);
  const l = layawaySummary(s, t);
  const shelf = consignedOnShelf(s, t);
  const due = Object.keys(s.customers).map((id) => consignorBalance(s, id).dueCents).reduce((a, b) => a + b, 0);
  return (
    <>
      <Head title="Cards and holds" sub={`${money(g.owedCents)} on gift cards · ${l.open} on layaway · ${shelf.length} consigned on the shelf`} />
      {s.policies.sample && <p className="small muted">Deposit, days, fees and the consignment split are sample policies until the shop sets its own under Policies.</p>}
      <Seg
        value={tab}
        onChange={setTab}
        options={[
          ['gift', 'Gift cards', g.cards],
          ['layaway', 'Layaway', l.overdue.length || l.open],
          ['consign', 'Consignment', shelf.filter((x) => x.overdue).length || shelf.length],
          ['policy', 'Policies'],
        ]}
      />
      {tab === 'gift' && <GiftCards s={s} run={run} />}
      {tab === 'layaway' && <Layaways s={s} run={run} />}
      {tab === 'consign' && <Consignment s={s} run={run} due={due} />}
      {tab === 'policy' && <Policies s={s} run={run} />}
    </>
  );
}

function GiftCards({ s, run }: ViewProps) {
  const [amt, setAmt] = useState('25.00');
  const [via, setVia] = useState<GiftCard['soldVia']>('north');
  const [cid, setCid] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [made, setMade] = useState<string | null>(null);
  const [why, setWhy] = useState('');
  const found = code.trim() ? findGiftCard(s, code) : undefined;
  const sum = giftCardSummary(s);
  const list = Object.values(s.giftCards).sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  return (
    <>
      <div className="kpis">
        <div className="kpi">
          <span className="muted small">Owed on gift cards</span>
          <span className="v">{money(sum.owedCents)}</span>
          <span className="small muted">money held, not a sale yet</span>
        </div>
        <div className="kpi">
          <span className="muted small">Cards with money on them</span>
          <span className="v">{sum.cards}</span>
          <span className="small muted">{sum.sold} sold in all</span>
        </div>
      </div>
      <section className="panel stack" style={{ gap: 10 }}>
        <h2>Sell a gift card</h2>
        <div className="fields">
          <label className="field">
            Amount ($)
            <input inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} />
          </label>
          <label className="field">
            Paid by
            <select value={via} onChange={(e) => setVia(e.target.value as GiftCard['soldVia'])}>
              <option value="north">Card on North (test)</option>
              <option value="cash">Cash</option>
              <option value="promo">Given free (promo or prize)</option>
            </select>
          </label>
          <CustomerPicker s={s} value={cid} onChange={setCid} />
        </div>
        <button
          className="btn primary"
          style={{ alignSelf: 'start' }}
          onClick={() => {
            let c = '';
            if (
              run((x) => {
                const r = issueGiftCard(x, { amountCents: dollars(amt), soldVia: via, customerId: cid ?? undefined, at: now() });
                c = r.code;
                return r.state;
              }, 'Gift card made')
            )
              setMade(c);
          }}
        >
          Make the card
        </button>
        {made && (
          <p>
            Card number <b className="num">{made}</b>. Write it on the card or print it. Demo only: no card was charged.
          </p>
        )}
        <p className="small muted">A gift card is money held for whoever has it. It counts as a sale when it's spent, not when it's sold.</p>
      </section>
      <section className="panel stack" style={{ gap: 10 }}>
        <h2>Check a balance</h2>
        <label className="field">
          Card number
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="DG-0000-0000" autoComplete="off" />
        </label>
        {code.trim() && !found && <p className="small">{validCode(code) ? 'No card with that number.' : "That number doesn't check out. Look again at the card."}</p>}
        {found && (
          <>
            <p>
              <b>{money(found.balanceCents)}</b> left of {money(found.initialCents)}
              {found.status === 'void' ? ' · voided' : ''}
              {found.customerId ? ` · ${s.customers[found.customerId]?.name}` : ''}
            </p>
            <div className="list">
              {found.history.map((h, i) => (
                <div className="list-row small" key={i}>
                  <span className="grow">{h.ref}</span>
                  <span className="muted">{fmtDate(h.at)}</span>
                  <span>{h.cents > 0 ? '+' : ''}{money(h.cents)}</span>
                </div>
              ))}
            </div>
            {found.status === 'active' && (
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <input value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Why void it (lost, refunded)" />
                <button className="btn danger" onClick={() => run(guarded('void_gift', (x) => voidGiftCard(x, found.code, now(), why)), 'Card voided')}>
                  Void card
                </button>
              </div>
            )}
          </>
        )}
      </section>
      <section className="panel">
        <h2>All gift cards</h2>
        {list.length === 0 && <p className="muted">None sold yet.</p>}
        <div className="list">
          {list.map((x) => (
            <button className="list-row tap" key={x.id} onClick={() => setCode(x.code)}>
              <span className="num grow">{x.code}</span>
              <span className="small muted">{fmtDate(x.issuedAt)}</span>
              {x.status === 'void' ? <Pill>Void</Pill> : <span>{money(x.balanceCents)}</span>}
            </button>
          ))}
        </div>
      </section>
    </>
  );
}

function Layaways({ s, run }: ViewProps) {
  const t = now();
  const open = Object.values(s.layaways).filter((l) => l.status === 'open').sort((a, b) => a.dueBy.localeCompare(b.dueBy));
  const closed = Object.values(s.layaways).filter((l) => l.status !== 'open').sort((a, b) => (b.closedAt ?? '').localeCompare(a.closedAt ?? '')).slice(0, 6);
  const sum = layawaySummary(s, t);
  return (
    <>
      <div className="kpis">
        <div className="kpi">
          <span className="muted small">Paid in so far</span>
          <span className="v">{money(sum.heldCents)}</span>
          <span className="small muted">held for {sum.open} customer{sum.open === 1 ? '' : 's'}</span>
        </div>
        <div className="kpi">
          <span className="muted small">Still to come</span>
          <span className="v">{money(sum.leftCents)}</span>
          <span className="small muted">{sum.overdue.length ? `${sum.overdue.length} past due` : 'none past due'}</span>
        </div>
      </div>
      <p className="small muted">Start a layaway from Sell: pick the customer, add the items, then Put on layaway. Items stay off the shelf until it's paid off or cancelled.</p>
      {open.map((l) => (
        <LayawayCard key={l.id} s={s} run={run} id={l.id} />
      ))}
      {open.length === 0 && <section className="panel muted">No open layaways.</section>}
      {closed.length > 0 && (
        <section className="panel">
          <h3>Closed</h3>
          {closed.map((l) => (
            <div className="spread small" key={l.id}>
              <span>
                <span className="num">{l.number}</span> · {s.customers[l.customerId]?.name}
              </span>
              <span>
                {l.status === 'completed' ? <Pill tone="good">Paid off</Pill> : <Pill>Cancelled{l.refund ? `, ${money(l.refund.cents)} back by ${l.refund.to === 'credit' ? 'store credit' : l.refund.to}` : ''}</Pill>}
              </span>
            </div>
          ))}
        </section>
      )}
    </>
  );
}

function LayawayCard({ s, run, id }: ViewProps & { id: string }) {
  const l = s.layaways[id];
  const st = layawayStatus(s, id, now());
  const [amt, setAmt] = useState('');
  const [how, setHow] = useState<'north' | 'cash' | 'credit'>('cash');
  const o = s.orders[l.orderId];
  const c = s.customers[l.customerId];
  const v = dollars(amt);
  return (
    <article className="panel stack" style={{ gap: 8 }}>
      <div className="spread">
        <b>
          <span className="num">{l.number}</span> · {c?.name}
        </b>
        {st.overdue ? <Pill tone="bad">Past due</Pill> : <Pill tone="warn">{st.daysLeft} days left</Pill>}
      </div>
      <span className="small">{o.lines.map((x) => `${x.qty} × ${s.products[x.productId]?.name}`).join(', ')}</span>
      <div className="progress" aria-label={`${money(st.paid)} of ${money(st.total)} paid`}>
        <span style={{ width: `${Math.min(100, Math.round((st.paid / st.total) * 100))}%` }} />
      </div>
      <span className="small">
        {money(st.paid)} of {money(st.total)} paid · {money(st.left)} left · due {fmtDate(l.dueBy)}
      </span>
      <div className="fields">
        <label className="field">
          Payment ($)
          <input inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} placeholder={(st.left / 100).toFixed(2)} />
        </label>
        <label className="field">
          Paid by
          <select value={how} onChange={(e) => setHow(e.target.value as typeof how)}>
            <option value="cash">Cash</option>
            <option value="north">Card on North (test)</option>
            <option value="credit" disabled={!c?.creditCents}>
              Store credit{c?.creditCents ? ` (${money(c.creditCents)})` : ''}
            </option>
          </select>
        </label>
      </div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button
          className="btn primary"
          onClick={() => {
            const cents = amt.trim() ? v : st.left;
            if (run((x) => payLayaway(x, id, { at: now(), cents, processor: how, transactionId: how === 'north' ? `test_lay_${id}_${l.payments.length}` : undefined }), cents === st.left ? `${l.number} paid off. Ready for pickup.` : `${money(cents)} taken`)) setAmt('');
          }}
        >
          Take {money(amt.trim() && Number.isFinite(v) ? v : st.left)}
        </button>
        <button className="btn danger" onClick={() => run(guarded('cancel_layaway', (x) => cancelLayaway(x, id, 'credit', now())), `${l.number} cancelled. Items are back on the shelf.`)}>
          Cancel, refund to credit
        </button>
      </div>
      <p className="small muted">
        A cancel puts the items back and returns {money(Math.max(0, layawayPaid(l) - Math.min(layawayPaid(l), s.policies.layawayCancelFeeCents)))} as store credit, keeping a {money(s.policies.layawayCancelFeeCents)} fee.
      </p>
    </article>
  );
}

function Consignment({ s, run, due }: ViewProps & { due: number }) {
  const t = now();
  const shelf = consignedOnShelf(s, t);
  const owners = Object.values(s.customers)
    .map((c) => ({ c, b: consignorBalance(s, c.id) }))
    .filter((x) => x.b.sales.length || shelf.some((y) => y.product.consignment!.consignorId === x.c.id));
  const [f, setF] = useState({ owner: null as string | null, name: '', price: '', floor: '', qty: '1', pct: String(s.policies.consignPayoutPct), kind: 'graded' as 'raw' | 'graded' | 'sealed' });
  return (
    <>
      <div className="kpis">
        <div className="kpi">
          <span className="muted small">Owed to consignors</span>
          <span className="v">{money(due)}</span>
          <span className="small muted">from consigned items sold</span>
        </div>
        <div className="kpi">
          <span className="muted small">Consigned on the shelf</span>
          <span className="v">{shelf.length}</span>
          <span className="small muted">{shelf.filter((x) => x.overdue).length} past {s.policies.consignDays} days</span>
        </div>
      </div>
      <section className="panel stack" style={{ gap: 10 }}>
        <h2>Take in a consigned item</h2>
        <p className="small muted">It sells like anything else on the shelf, but it stays the owner's. When it sells, their share is owed to them and counts as the cost of the sale.</p>
        <div className="fields">
          <CustomerPicker s={s} value={f.owner} onChange={(v) => setF({ ...f, owner: v })} />
          <label className="field">
            Item
            <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Charizard 4/102 PSA 8" />
          </label>
          <label className="field">
            Kind
            <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as typeof f.kind })}>
              <option value="graded">Slab</option>
              <option value="raw">Raw card</option>
              <option value="sealed">Sealed</option>
            </select>
          </label>
          <label className="field">
            Shelf price ($)
            <input inputMode="decimal" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} />
          </label>
          <label className="field">
            Owner's lowest price ($, optional)
            <input inputMode="decimal" value={f.floor} onChange={(e) => setF({ ...f, floor: e.target.value })} />
          </label>
          <label className="field">
            Qty
            <input inputMode="numeric" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} />
          </label>
          <label className="field">
            Owner gets (%)
            <input inputMode="decimal" value={f.pct} onChange={(e) => setF({ ...f, pct: e.target.value })} />
          </label>
        </div>
        <button
          className="btn primary"
          style={{ alignSelf: 'start' }}
          onClick={() => {
            const ok = run(
              (x) =>
                consignItem(x, {
                  consignorId: f.owner ?? '',
                  sku: `CON-${1000 + Object.values(x.products).filter((p) => p.consignment).length + 1}`,
                  name: f.name.trim(),
                  kind: f.kind,
                  category: 'Consigned',
                  shelfPriceCents: dollars(f.price),
                  floorCents: f.floor.trim() ? dollars(f.floor) : undefined,
                  payoutPct: Number(f.pct),
                  qty: Math.max(1, Math.round(Number(f.qty) || 1)),
                  at: now(),
                }).state,
              'Consigned item on the shelf',
            );
            if (ok) setF({ ...f, name: '', price: '', floor: '', qty: '1' });
          }}
        >
          Put it on the shelf
        </button>
      </section>
      <section className="panel">
        <h2>Owners</h2>
        {owners.length === 0 && <p className="muted">Nobody has consigned anything yet.</p>}
        <div className="list">
          {owners.map(({ c, b }) => (
            <div className="list-row" key={c.id}>
              <span className="grow">
                <b>{c.name}</b>
                <span className="small muted" style={{ display: 'block' }}>
                  Sold {money(b.soldCents)} · their share {money(b.owedCents)} · paid {money(b.paidCents)}
                </span>
              </span>
              {b.dueCents > 0 ? (
                <span className="row" style={{ gap: 6 }}>
                  <button className="btn small" onClick={() => run(guarded('pay_consignor', (x) => payConsignor(x, c.id, b.dueCents, 'cash', now())), `Paid ${c.name} ${money(b.dueCents)} cash`)}>
                    Pay {money(b.dueCents)} cash
                  </button>
                  <button className="btn small" onClick={() => run(guarded('pay_consignor', (x) => payConsignor(x, c.id, b.dueCents, 'credit', now())), `${money(b.dueCents)} added to ${c.name}'s credit`)}>
                    As credit
                  </button>
                </span>
              ) : (
                <Pill>Nothing due</Pill>
              )}
            </div>
          ))}
        </div>
      </section>
      <section className="panel">
        <h2>On the shelf</h2>
        {shelf.length === 0 && <p className="muted">No consigned items on the shelf.</p>}
        <div className="list">
          {shelf.map((x) => (
            <div className="list-row" key={x.product.id}>
              <span className="grow">
                {x.product.name}
                <span className="small muted" style={{ display: 'block' }}>
                  {s.customers[x.product.consignment!.consignorId]?.name} · {money(x.product.shelfPriceCents)}
                  {x.product.consignment!.floorCents ? ` · lowest ${money(x.product.consignment!.floorCents)}` : ''} · {x.product.consignment!.payoutPct}% to owner · {x.days} days
                </span>
              </span>
              {x.overdue && <Pill tone="warn">Past {s.policies.consignDays} days</Pill>}
              <button className="btn small" onClick={() => run((y: LedgerState) => returnToConsignor(y, x.product.id, now()), 'Handed back to the owner')}>
                Hand back
              </button>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

function Policies({ s, run }: ViewProps) {
  const p = s.policies;
  const [f, setF] = useState({
    dep: String(p.layawayDepositPct),
    days: String(p.layawayDays),
    min: (p.layawayMinCents / 100).toFixed(2),
    fee: (p.layawayCancelFeeCents / 100).toFixed(2),
    pct: String(p.consignPayoutPct),
    cdays: String(p.consignDays),
    gmax: (p.giftCardMaxCents / 100).toFixed(2),
  });
  const row = (k: keyof typeof f, label: string) => (
    <label className="field" key={k}>
      {label}
      <input inputMode="decimal" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
    </label>
  );
  return (
    <section className="panel stack" style={{ gap: 10 }}>
      <div className="spread">
        <h2>Shop policies</h2>
        {p.sample ? <Pill tone="warn">Sample settings</Pill> : <Pill tone="good">Set by the shop</Pill>}
      </div>
      <h3>Layaway</h3>
      <div className="fields">
        {row('dep', 'Deposit (%)')}
        {row('days', 'Days to pay it off')}
        {row('min', 'Smallest layaway ($)')}
        {row('fee', 'Kept on a cancel ($)')}
      </div>
      <h3>Consignment</h3>
      <div className="fields">
        {row('pct', 'Owner gets (%)')}
        {row('cdays', 'Days on the shelf before it goes back')}
      </div>
      <h3>Gift cards</h3>
      <div className="fields">{row('gmax', 'Largest gift card ($)')}</div>
      <p className="small muted">Check gift card and layaway rules against Pennsylvania law with the shop's accountant before taking real money.</p>
      <button
        className="btn primary"
        style={{ alignSelf: 'start' }}
        onClick={() =>
          run(
            guarded('set_policies', (x) =>
              savePolicies(
                x,
                {
                  layawayDepositPct: Number(f.dep),
                  layawayDays: Math.round(Number(f.days)),
                  layawayMinCents: dollars(f.min),
                  layawayCancelFeeCents: dollars(f.fee),
                  consignPayoutPct: Number(f.pct),
                  consignDays: Math.round(Number(f.cdays)),
                  giftCardMaxCents: dollars(f.gmax),
                },
                now(),
              )),
            'Policies saved',
          )
        }
      >
        Save policies
      </button>
    </section>
  );
}

/** The counter's split payment: gift card and store credit first, then North or cash for the rest. */
export function SplitPay({ s, orderId, customerId, onPay }: { s: LedgerState; orderId: string; customerId?: string; onPay: (p: { gift?: { code: string; cents: number }; credit?: { customerId: string; cents: number }; rest: 'test' | 'cash'; fee: number }) => void }) {
  const o = s.orders[orderId];
  const total = orderTotal(o);
  const c = customerId ? s.customers[customerId] : undefined;
  const [code, setCode] = useState('');
  const [useCredit, setUseCredit] = useState(false);
  const g = code.trim() ? findGiftCard(s, code) : undefined;
  const giftCents = g && g.status === 'active' ? Math.min(g.balanceCents, total) : 0;
  const creditCents = c && useCredit ? Math.min(c.creditCents, total - giftCents) : 0;
  const rest = total - giftCents - creditCents;
  const pay = (r: 'test' | 'cash') =>
    onPay({ gift: giftCents ? { code: g!.code, cents: giftCents } : undefined, credit: creditCents ? { customerId: c!.id, cents: creditCents } : undefined, rest: r, fee: r === 'test' ? testFee(rest) : 0 });
  return (
    <details className="split-pay">
      <summary className="small">Gift card, store credit or cash</summary>
      <label className="field">
        Gift card number
        <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="DG-0000-0000" autoComplete="off" />
        {code.trim() && <span className="small">{g ? (g.status === 'void' ? 'This card was voided.' : `${money(g.balanceCents)} on the card, using ${money(giftCents)}`) : validCode(code) ? 'No card with that number.' : "That number doesn't check out."}</span>}
      </label>
      {c && c.creditCents > 0 && (
        <label className="check">
          <input type="checkbox" checked={useCredit} onChange={(e) => setUseCredit(e.target.checked)} /> Use {c.name}'s store credit ({money(c.creditCents)})
        </label>
      )}
      <p className="small">
        {rest === 0 ? 'Covered in full.' : `${money(rest)} left for a card or cash.`}
      </p>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        {rest > 0 && (
          <button className="btn" disabled={!giftCents && !creditCents} onClick={() => pay('test')}>
            Rest on North (test)
          </button>
        )}
        <button className="btn" onClick={() => pay('cash')}>
          {rest === 0 ? 'Finish the sale' : `Take ${money(rest)} cash`}
        </button>
      </div>
    </details>
  );
}
