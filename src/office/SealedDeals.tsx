// Sealed sports deals: hobby boxes and cases listed elsewhere next to the shop's shelf price, recent sales
// and its own distributor cost; what's selling and what to preorder; and an offer price for walk-ins. Reads only.
import { useMemo, useState } from 'react';
import {
  COST_LABEL,
  SPEED_LABEL,
  boxOf,
  findSealedDeals,
  isSportsSealed,
  sampleSealedListings,
  sampleSealedSold,
  sampleSportsReleases,
  sealedDealSummary,
  sealedOffer,
  sportsPreorders,
  sportsSpeedBoard,
  type CostOnRecord,
  type SealedDealRow,
  type Speed,
} from '../ledger';
import type { LedgerState } from '../ledger';
import { Money, Pill, fmtDate, fmtTime, money, now } from '../ui';
import { Seg } from './kit';
import './sealed-deals.css';

const TONE = { deal: 'good', fair: 'info', over: 'bad', unknown: 'warn' } as const;
const LABEL = { deal: 'Deal', fair: 'Thin margin', over: 'Over your price', unknown: 'No price to compare' } as const;
const RISK_TONE = { low: undefined, medium: 'warn', high: 'bad' } as const;
const SPEED_TONE: Record<Speed['status'], 'good' | 'warn' | 'bad' | 'info' | undefined> = { low: 'warn', healthy: 'good', over: 'bad', no_sales: 'bad', none: undefined };

function costLine(c: CostOnRecord | undefined) {
  if (!c) return 'No distributor cost on record.';
  return `Your cost ${money(c.cents)} a box, from ${COST_LABEL[c.from]} (${c.detail}).`;
}

export function SealedDeals({ s }: { s: LedgerState }) {
  const [tab, setTab] = useState<'deals' | 'restock' | 'offer'>('deals');
  const [pct, setPct] = useState<'10' | '15' | '25'>('15');
  const [at] = useState(now);
  const listings = useMemo(() => sampleSealedListings(s, at), [s, at]);
  const sold = useMemo(() => sampleSealedSold(s, at), [s, at]);
  const rows = findSealedDeals(s, listings, sold, at, Number(pct) / 100);
  const sum = sealedDealSummary(rows);
  return (
    <>
      <Seg
        value={tab}
        onChange={setTab}
        options={[
          ['deals', 'Box and case deals', sum.deals],
          ['restock', 'Restock and preorders'],
          ['offer', 'Buy from a walk-in'],
        ]}
      />
      {tab === 'deals' && (
        <>
          <section className="panel stack" style={{ gap: 8 }}>
            <div className="spread">
              <h2>Sealed sports deals</h2>
              <Pill tone="warn">Sample listings</Pill>
            </div>
            <p className="small muted">
              Hobby boxes and cases listed elsewhere, priced per box with shipping and held against your shelf price, recent sales and your own distributor cost. {sum.deals} clean deals,{' '}
              {sum.risky} with a high resealed risk, {sum.overstock} you already have plenty of. Nothing is bid on or bought from here.
            </p>
            <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span className="small">Counts as a deal at</span>
              <Seg
                value={pct}
                onChange={setPct}
                options={[
                  ['10', '10% margin'],
                  ['15', '15% margin'],
                  ['25', '25% margin'],
                ]}
              />
            </div>
          </section>
          <section className="panel flush">
            <div className="list">
              {rows.map((r) => (
                <SealedLine key={r.listing.id} r={r} />
              ))}
            </div>
          </section>
          <p className="small muted">
            Profit uses the lower of your shelf price and the middle of the last 30 days of sales, so it doesn't count on a price the market won't pay. Your cost comes only from stock you received or a distributor order on file.
          </p>
        </>
      )}
      {tab === 'restock' && <Restock s={s} at={at} />}
      {tab === 'offer' && <WalkIn s={s} at={at} />}
    </>
  );
}

function SealedLine({ r }: { r: SealedDealRow }) {
  const l = r.listing;
  return (
    <div className="list-row sealed-result">
      <span className="sealed-result-heading">
        <b>{l.title}</b>
        <span className="small muted">
          {`${l.kind === 'auction' ? 'Auction' : 'Buy it now'} ${money(l.priceCents)} ${l.shippingCents ? `+ ${money(l.shippingCents)} shipping` : 'with free shipping'}`}
          {l.boxes > 1 ? ` · ${l.boxes} boxes` : ''} · read {fmtTime(l.fetchedAt)}
          {l.endsAt ? ` · ends ${fmtTime(l.endsAt)}` : ''}
        </span>
      </span>
      <div className="sealed-result-summary">
        <div className="sealed-badges">
          <Pill tone={TONE[r.verdict]}>{LABEL[r.verdict]}</Pill>
          {r.risk !== 'low' && <Pill tone={RISK_TONE[r.risk]}>{r.risk === 'high' ? 'High risk' : 'Check the wrap'}</Pill>}
        </div>
        <div className="sealed-unit-price">
          <Money c={r.perBoxCents} strong />
          <span className="small muted">a box landed</span>
        </div>
        <div className="sealed-metrics">
          {r.marginPct !== undefined && <span className={`small ${r.marginPct > 0 ? 'good-text' : 'bad-text'}`}>{Math.round(r.marginPct * 100)}% margin</span>}
          {r.totalProfitCents !== undefined && l.boxes > 1 && r.totalProfitCents > 0 && <span className="small muted">{money(r.totalProfitCents)} on all {l.boxes}</span>}
          {r.maxPerBoxCents !== undefined && <span className="small muted">pay up to {money(r.maxPerBoxCents)}</span>}
        </div>
      </div>
      <span className="sealed-result-details">
        <span className="small">{r.why}</span>
        {r.box && <span className="small muted">{costLine(r.cost)}{r.vsCostCents !== undefined && r.vsCostCents > 0 ? ` This listing is ${money(r.vsCostCents)} a box under it.` : ''}</span>}
        {r.overstock && <span className="small warn-text">{r.overstock}</span>}
        {r.risk !== 'low' && (
          <span className="small" style={{ fontWeight: 600 }}>
            {`Resealed risk ${r.risk}: ${r.riskWhy.join(' ')}`}
          </span>
        )}
        {r.flags.length > 0 && (
          <span className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
            {r.flags.map((f) => (
              <Pill key={f} tone={f === 'Sample listing' ? undefined : 'warn'}>
                {f}
              </Pill>
            ))}
          </span>
        )}
      </span>
    </div>
  );
}

export function Restock({ s, at }: { s: LedgerState; at: string }) {
  const board = sportsSpeedBoard(s, at);
  const pre = sportsPreorders(s, sampleSportsReleases(Date.parse(at)), at);
  const low = board.filter((r) => r.reorder > 0);
  return (
    <>
      <section className="panel stack" style={{ gap: 8 }}>
        <h2>What's selling</h2>
        <p className="small muted">
          Sports boxes you stock, fastest first, from your own sales over the last 90 days (or since the first box came in). {low.length ? `${low.length} running low.` : 'Nothing is running low.'}
        </p>
      </section>
      <section className="panel flush">
        <div className="list">
          {board.map((r) => (
            <div className="list-row sealed-result" key={r.box.id}>
              <span className="sealed-result-heading">
                <b>{r.box.name}</b>
                <span className="small muted">
                  {r.speed.onHand} on hand{r.speed.incoming ? `, ${r.speed.incoming} on order` : ''} · {r.speed.sold30} sold in 30 days
                </span>
              </span>
              <span className="sealed-result-summary">
                <Pill tone={SPEED_TONE[r.speed.status]}>{SPEED_LABEL[r.speed.status]}</Pill>
                <span className="small muted">{r.speed.perWeek} a week</span>
              </span>
              <span className="sealed-result-details">
                <span className="small">{r.speed.note}{r.reorder ? ` Reorder ${r.reorder} to cover 30 days.` : ''}</span>
                <span className="small muted">{costLine(r.cost)}</span>
              </span>
            </div>
          ))}
        </div>
      </section>
      <section className="panel stack" style={{ gap: 8 }}>
        <div className="spread">
          <h2>Upcoming releases</h2>
          <Pill tone="warn">Sample release news</Pill>
        </div>
        <p className="small muted">Sports releases on the drop calendar, with how your closest boxes sold and a preorder count for about four weeks of sales.</p>
      </section>
      <section className="panel flush">
        <div className="list">
          {pre.length === 0 && <div className="list-row muted sealed-empty">No sports releases on the calendar.</div>}
          {pre.map((r) => (
            <div className="list-row sealed-result" key={`${r.title}|${r.date}`}>
              <span className="sealed-result-heading">
                <b>{r.title}</b>
                <span className="small muted">
                  {fmtDate(r.date)}
                  {r.history.length ? ` · like ${r.history.map((h) => h.name).join(', ')}` : ''}
                </span>
              </span>
              <span className="sealed-result-summary">
                <span className="v">{r.suggest}</span>
                <span className="small muted">to preorder</span>
              </span>
              <span className="sealed-result-details">
                <span className="small">{r.why}</span>
                {r.stale && <span className="small warn-text">Read more than two days ago. Check the date with your distributor.</span>}
              </span>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

export function WalkIn({ s, at }: { s: LedgerState; at: string }) {
  const options = Object.values(s.products)
    .filter((p) => isSportsSealed(p) && p.active)
    .sort((a, b) => a.name.localeCompare(b.name));
  const [pid, setPid] = useState(options[0]?.id ?? '');
  const [qty, setQty] = useState('1');
  const sold = useMemo(() => sampleSealedSold(s, at), [s, at]);
  if (!options.length) return <section className="panel"><p className="muted">No sports boxes in the catalog yet.</p></section>;
  const p = s.products[pid] ?? options[0];
  const units = Math.max(1, Math.min(500, Math.round(Number(qty) || 1)));
  const o = sealedOffer(s, p.id, units, sold, at);
  const perCase = boxOf(s, p).perUnit;
  return (
    <section className="panel stack" style={{ gap: 10 }}>
      <div className="spread">
        <h2>Buy sealed from a walk-in</h2>
        <Pill tone="warn">Sample rates</Pill>
      </div>
      <div className="fields">
        <label className="field">
          What they brought
          <select value={p.id} onChange={(e) => setPid(e.target.value)}>
            {options.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          {perCase > 1 ? 'Cases' : 'Boxes'}
          <input value={qty} onChange={(e) => setQty(e.target.value)} inputMode="numeric" autoComplete="off" />
        </label>
      </div>
      {o.cashCents !== undefined ? (
        <div className="kpis">
          <div className="kpi">
            <span className="muted small">Cash offer</span>
            <span className="v">{money(o.cashTotalCents!)}</span>
            <span className="small muted">{money(o.cashCents)} a box · {o.boxes} boxes</span>
          </div>
          <div className="kpi">
            <span className="muted small">Store credit offer</span>
            <span className="v">{money(o.creditTotalCents!)}</span>
            <span className="small muted">{money(o.creditCents!)} a box</span>
          </div>
          <div className="kpi">
            <span className="muted small">Sells for</span>
            <span className="v">{money(o.sellCents!)}</span>
            <span className="small muted">{o.sellFrom === 'sold' ? `middle of ${o.sold?.count} recent sales` : 'your shelf price'}</span>
          </div>
        </div>
      ) : null}
      <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
        {o.notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
        <li>{costLine(o.cost)}</li>
      </ul>
      <h3>Check before you pay</h3>
      <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
        {o.checks.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <p className="small muted">This only works out the offer. Take the boxes in through receiving so the cost lands on the books.</p>
    </section>
  );
}
