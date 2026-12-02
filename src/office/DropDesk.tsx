// Back office Drop Desk: Depot's incoming orders, drop notes for the website, restock reports to review,
// and the alerts collectors have set. Reports come from collectors; nothing here reads another store's stock.
import { useState } from 'react';
import {
  KIND_LABEL, addIncoming, addNote, ageText, alertsFor, depotLineText, dropFeed, dropSummary, incomingBoard, mapPins, markIncomingShipped,
  moderateReport, receiveIncoming, removeNote, reviewQueue,
} from '../ledger/dropDesk';
import { guarded, onShift } from '../ledger/staff';
import type { LedgerState } from '../ledger/types';
import { Pill, ViewProps, fmtDate, money, now } from '../ui';
import { Head, Seg } from './kit';

type Tab = 'incoming' | 'notes' | 'reports' | 'alerts';
const dollars = (t: string) => {
  const v = Number(t.replace(/[$,\s]/g, ''));
  return Number.isFinite(v) && t.trim() ? Math.round(v * 100) : NaN;
};

export function DropDesk({ s, run, sub }: ViewProps & { sub?: string }) {
  const [tab, setTab] = useState<Tab>((sub as Tab) ?? 'incoming');
  const at = now();
  const sum = dropSummary(s, at);
  return (
    <>
      <Head title="Drop Desk" sub={`${sum.incoming} on order · ${sum.reports} restock reports today · ${sum.review} to review`} />
      <Seg
        value={tab}
        onChange={setTab}
        options={[
          ['incoming', 'Incoming', sum.incoming],
          ['notes', 'Drop notes', sum.notes],
          ['reports', 'Reports', sum.review],
          ['alerts', 'Alerts'],
        ]}
      />
      {tab === 'incoming' && <Incoming s={s} run={run} at={at} />}
      {tab === 'notes' && <Notes s={s} run={run} />}
      {tab === 'reports' && <Reports s={s} run={run} at={at} />}
      {tab === 'alerts' && <AlertList s={s} at={at} />}
    </>
  );
}

function Incoming({ s, run, at }: ViewProps & { at: string }) {
  const rows = incomingBoard(s, at);
  const sealed = Object.values(s.products).filter((p) => p.kind === 'sealed' && p.active).sort((a, b) => a.name.localeCompare(b.name));
  const [pid, setPid] = useState(sealed[0]?.id ?? '');
  const [qty, setQty] = useState('6');
  const [cost, setCost] = useState('');
  const [eta, setEta] = useState(new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10));
  const [supplier, setSupplier] = useState('Distributor');
  const add = () =>
    run(
      guarded('sell', (x) => addIncoming(x, { productId: pid, qty: Number(qty), unitCostCents: dollars(cost), eta, supplier, at: now() }).state),
      'Added to incoming. It shows on the website as arriving.',
    );
  return (
    <>
      <section className="panel stack">
        <h2>On order</h2>
        {rows.length === 0 ? (
          <p className="muted">Nothing on order.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Item</th>
                <th className="num">Qty</th>
                <th>Due</th>
                <th>Status</th>
                <th className="num">Waiting</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.shipment.id}>
                  <td>{r.product.name}</td>
                  <td className="num">{r.shipment.qty}</td>
                  <td>
                    {fmtDate(r.shipment.eta)} {r.late && <Pill tone="warn">Late</Pill>}
                  </td>
                  <td>{r.shipment.status === 'shipped' ? 'Shipped' : 'Ordered'}</td>
                  <td className="num">{r.waiting}</td>
                  <td className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                    {r.shipment.status === 'ordered' && (
                      <button className="btn small" onClick={() => run(guarded('sell', (x) => markIncomingShipped(x, r.shipment.id, now())), 'Marked shipped.')}>
                        Shipped
                      </button>
                    )}
                    <button className="btn small" onClick={() => run(guarded('sell', (x) => receiveIncoming(x, r.shipment.id, now())), `Counted in. ${r.shipment.qty} on the shelf.`)}>
                      Count in
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="small muted">Count in adds the stock at the order's cost. Collectors on the want list are then ready to text from Marketing.</p>
      </section>
      <section className="panel stack">
        <h2>Add an incoming order</h2>
        <div className="cols-2">
          <label>
            <span className="small muted">Item</span>
            <select value={pid} onChange={(e) => setPid(e.target.value)}>
              {sealed.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="small muted">Quantity</span>
            <input inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
          </label>
          <label>
            <span className="small muted">Cost each</span>
            <input inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="$0.00" />
          </label>
          <label>
            <span className="small muted">Due</span>
            <input type="date" value={eta} onChange={(e) => setEta(e.target.value)} />
          </label>
          <label>
            <span className="small muted">Supplier</span>
            <input value={supplier} onChange={(e) => setSupplier(e.target.value)} />
          </label>
        </div>
        <div>
          <button className="btn primary" onClick={add}>
            Add order
          </button>
        </div>
      </section>
      <section className="panel stack">
        <h2>Official retailer feeds</h2>
        <p className="small">{s.drops.officialFeed ? `${s.drops.officialFeed.name}: ${s.drops.officialFeed.terms}` : 'None connected.'}</p>
        <p className="small muted">Other stores' stock is never read from their websites. A retailer feed goes here only if a retailer offers one and its terms allow this use.</p>
      </section>
    </>
  );
}

function Notes({ s, run }: ViewProps) {
  const [text, setText] = useState('');
  const [pid, setPid] = useState('');
  const staff = onShift(s);
  const notes = dropFeed(s);
  const sealed = Object.values(s.products).filter((p) => p.kind === 'sealed' && p.active).sort((a, b) => a.name.localeCompare(b.name));
  const post = () => {
    if (run(guarded('sell', (x) => addNote(x, { by: staff?.name ?? 'Staff', text, productId: pid || undefined, at: now() }).state), 'Posted to the Drops page.')) setText('');
  };
  return (
    <>
      <section className="panel stack">
        <h2>Post a drop note</h2>
        <textarea rows={3} maxLength={280} value={text} onChange={(e) => setText(e.target.value)} placeholder="What's new at the counter" />
        <div className="row" style={{ gap: 8 }}>
          <select value={pid} onChange={(e) => setPid(e.target.value)} aria-label="Item">
            <option value="">No item</option>
            {sealed.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <span className="small muted">{280 - text.length} left</span>
          <button className="btn primary" onClick={post}>
            Post
          </button>
        </div>
        <p className="small muted">Notes show on the website's Drops page with the poster's name. An item in stock gets a Reserve button under the note.</p>
      </section>
      <section className="panel stack">
        <h2>On the Drops page</h2>
        {notes.length === 0 && <p className="muted">No notes yet.</p>}
        {notes.map((n) => (
          <div className="spread drop-row" key={n.id}>
            <span>
              <b>{n.by}</b> <span className="small muted">· {ageText(n.at, now())}</span>
              <br />
              {n.text}
            </span>
            <button className="btn small" onClick={() => run(guarded('sell', (x) => removeNote(x, n.id)), 'Note removed.')}>
              Remove
            </button>
          </div>
        ))}
      </section>
    </>
  );
}

function Reports({ s, run, at }: ViewProps & { at: string }) {
  const staff = onShift(s);
  const queue = reviewQueue(s);
  const live = mapPins(s, at);
  const mod = (id: string, hide: boolean) => run(guarded('sell', (x) => moderateReport(x, id, hide, now(), staff?.name ?? 'Staff')), hide ? 'Report removed from the map.' : 'Report back on the map.');
  return (
    <>
      <section className="panel stack">
        <h2>To review</h2>
        <p className="small muted">A report leaves the map once {s.drops.flagLimit} people flag it. Restore it if it was right, or remove it.</p>
        {queue.length === 0 && <p className="muted">Nothing flagged.</p>}
        {queue.map((r) => (
          <div className="spread drop-row" key={r.id}>
            <span>
              <b>{r.product}</b> at {s.drops.stores[r.storeId]?.name} · @{r.by} · {ageText(r.at, at)}
              <br />
              <span className="small muted">
                Flagged by {r.flags.length}
                {r.confirms.length ? ` · seen by ${r.confirms.length}` : ''} · {r.hidden === 'flags' ? 'Off the map (flags)' : r.hidden === 'staff' ? 'Removed by staff' : 'Still on the map'}
              </span>
            </span>
            <span className="row" style={{ gap: 6 }}>
              {r.hidden ? (
                <button className="btn small" onClick={() => mod(r.id, false)}>
                  Restore
                </button>
              ) : null}
              {r.hidden !== 'staff' && (
                <button className="btn small" onClick={() => mod(r.id, true)}>
                  Remove
                </button>
              )}
            </span>
          </div>
        ))}
      </section>
      <section className="panel stack">
        <h2>On the map now</h2>
        {live.length === 0 && <p className="muted">No reports in the last day.</p>}
        {live.map((p) => (
          <div className="spread drop-row" key={p.report.id}>
            <span>
              <b>{p.report.product}</b> · {KIND_LABEL[p.report.kind]} at {p.store.name}, {p.store.area} · {ageText(p.report.at, at)}
              {p.depot && (
                <>
                  <br />
                  <span className="small good-text">We have {p.depot.available} at {money(p.depot.priceCents)}</span>
                </>
              )}
            </span>
            <button className="btn small" onClick={() => mod(p.report.id, true)}>
              Remove
            </button>
          </div>
        ))}
      </section>
    </>
  );
}

function AlertList({ s, at }: { s: LedgerState; at: string }) {
  const watches = Object.values(s.drops.watches);
  const alerts = alertsFor(s, at);
  return (
    <section className="panel stack">
      <h2>Collector alerts</h2>
      <p className="small muted">{watches.length} collectors watching. Demo: no texts are sent.</p>
      {alerts.length === 0 && <p className="muted">No alerts would go out right now.</p>}
      {alerts.map((a) => (
        <div className="drop-row" key={`${a.watchId}|${a.pin.report.id}`}>
          <span className="small muted">To @{a.handle}</span>
          <br />
          {a.text}
          {a.pin.depot && (
            <>
              <br />
              <span className="small">{depotLineText(a.pin.depot)}</span>
            </>
          )}
        </div>
      ))}
    </section>
  );
}
