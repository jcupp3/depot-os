// Sales tax: the rate, what gets taxed, and what to put on the PA return.
import { useState } from 'react';
import { guarded, monthLabel, shopDay, shopTimeToIso } from '../ledger';
import { pctLabel, saveTax, taxReport } from '../ledger';
import type { TaxPart } from '../ledger';
import { Pill, ViewProps, fmtDate, money, now } from '../ui';

export function TaxDesk({ s, run }: ViewProps) {
  const t = s.policies.tax;
  const [parts, setParts] = useState<{ name: string; pct: string }[]>(t.parts.map((p) => ({ name: p.name, pct: (p.bps / 100).toString() })));
  const [ago, setAgo] = useState(0);
  const today = shopDay(now());
  // Select calendar months independently of the viewer's device timezone.
  const start = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 - ago, 1));
  const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
  const from = shopTimeToIso(start.getUTCFullYear(), start.getUTCMonth() + 1, 1, 0, 0)!;
  const to = shopTimeToIso(end.getUTCFullYear(), end.getUTCMonth() + 1, 1, 0, 0)!;
  const r = taxReport(s, from, to);
  const rate = t.parts.reduce((n, p) => n + p.bps, 0);
  const monthName = monthLabel(start.toISOString().slice(0, 7));

  const parsed = (): TaxPart[] => parts.map((p) => ({ name: p.name.trim(), bps: Math.round(Number(p.pct.replace('%', '')) * 100) }));
  const save = (patch: Parameters<typeof saveTax>[1], msg: string) => run(guarded('set_policies', (x) => saveTax(x, patch, now())), msg);

  return (
    <>
      <div className="kpis">
        <div className="kpi">
          <span className="muted small">Tax collected, {monthName}</span>
          <span className="v">{money(r.taxCents)}</span>
          <span className="small muted">on {money(r.taxableCents)} of taxable sales</span>
        </div>
        {r.byPart.map((p) => (
          <div className="kpi" key={p.name}>
            <span className="muted small">{p.name} ({pctLabel(p.bps)})</span>
            <span className="v">{money(p.cents)}</span>
            <span className="small muted">its share of the tax</span>
          </div>
        ))}
      </div>

      <section className="panel stack" style={{ gap: 10 }}>
        <div className="spread">
          <h2>Sales tax</h2>
          {t.setUp ? <Pill tone="good">On at {pctLabel(rate)}</Pill> : <Pill tone="bad">Off</Pill>}
        </div>
        <p className="small muted">
          PA's Department of Revenue lists 6% state tax plus 1% for Allegheny County, so 7% in Pittsburgh. Have the shop's accountant confirm the rate and what's taxed before it goes live.
        </p>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Tax</th>
                <th>Rate (%)</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {parts.map((p, i) => (
                <tr key={i}>
                  <td>
                    <input aria-label="Tax name" value={p.name} onChange={(e) => setParts(parts.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                  </td>
                  <td>
                    <input aria-label="Rate" inputMode="decimal" style={{ maxWidth: 90 }} value={p.pct} onChange={(e) => setParts(parts.map((x, j) => (j === i ? { ...x, pct: e.target.value } : x)))} />
                  </td>
                  <td>
                    {parts.length > 1 && (
                      <button className="btn small" onClick={() => setParts(parts.filter((_, j) => j !== i))}>
                        Remove
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn" onClick={() => setParts([...parts, { name: '', pct: '0' }])}>
            Add a rate
          </button>
          <button className="btn primary" onClick={() => save({ parts: parsed(), setUp: true }, 'Sales tax saved')}>
            {t.setUp ? 'Save rates' : 'Save and turn on'}
          </button>
          {t.setUp && (
            <button className="btn" onClick={() => save({ setUp: false }, 'Sales tax turned off')}>
              Turn off
            </button>
          )}
        </div>
        <label className="check">
          <input type="checkbox" checked={t.onShipping} onChange={(e) => save({ onShipping: e.target.checked }, 'Saved')} /> Tax delivery charges on taxable items
        </label>
        <label className="check">
          <input type="checkbox" checked={t.webOrders} onChange={(e) => save({ webOrders: e.target.checked }, 'Saved')} /> Add tax to website orders
        </label>
        {!t.webOrders && <p className="small" style={{ color: 'var(--bad)' }}>Website orders are going through with no tax.</p>}
        <p className="small muted">Whatnot collects and pays the tax on its own sales, so Depot adds none there. Gift cards aren't taxed when sold; the sale they pay for is. A sale with no tax needs a certificate or reason and a manager.</p>
      </section>

      <section className="panel stack" style={{ gap: 8 }}>
        <div className="spread">
          <h2>For the PA return: {monthName}</h2>
          <div className="row" style={{ gap: 6 }}>
            <button className="btn small" onClick={() => setAgo(ago + 1)}>
              Earlier
            </button>
            <button className="btn small" disabled={ago === 0} onClick={() => setAgo(Math.max(0, ago - 1))}>
              Later
            </button>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <tbody>
              <tr>
                <td>Taxable sales, after returns</td>
                <td>{money(r.taxableCents)}</td>
              </tr>
              <tr>
                <td>Tax collected ({r.orders} sales)</td>
                <td>{money(r.taxCents + r.taxBackCents)}</td>
              </tr>
              <tr>
                <td>Tax given back on returns</td>
                <td>−{money(r.taxBackCents)}</td>
              </tr>
              <tr>
                <td>
                  <b>Tax to pay</b>
                </td>
                <td>
                  <b>{money(r.taxCents)}</b>
                </td>
              </tr>
              <tr>
                <td>Sales with a certificate, no tax</td>
                <td>{money(r.exemptCents)}</td>
              </tr>
              <tr>
                <td>Whatnot sales (Whatnot pays the tax)</td>
                <td>{money(r.marketplaceCents)}</td>
              </tr>
              {r.nonTaxableCents > 0 && (
                <tr>
                  <td>Items set as not taxed (event entries)</td>
                  <td>{money(r.nonTaxableCents)}</td>
                </tr>
              )}
              {r.untaxedWebCents > 0 && (
                <tr>
                  <td>Website sales taken with website tax off</td>
                  <td>{money(r.untaxedWebCents)}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {r.exempt.length > 0 && (
          <div className="list">
            {r.exempt.map((x) => (
              <div className="list-row small" key={x.number}>
                <span className="num">{x.number}</span>
                <span className="grow">
                  {fmtDate(x.at)} · {x.reason}
                </span>
                <span>{money(x.cents)}</span>
              </div>
            ))}
          </div>
        )}
        <p className="small muted">Depot doesn't file. The shop or its accountant files the return on myPATH from these numbers.</p>
      </section>
    </>
  );
}
