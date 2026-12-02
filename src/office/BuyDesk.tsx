// Buying collections and bulk at the counter: count it, scan the hits, make the offer, take it in.
import { useState } from 'react';
import { guarded } from '../ledger/staff';
import { COST_METHOD_LABEL, buyReport, createLot, deleteDraft, exactBatches, lotOffer, parseScannerCsv, receiveLot, saveRates, saveTier, splitCost, updateLot } from '../ledger/bulk';
import type { BulkTier, BuyLot, Condition, CostMethod, LedgerState, LotHit } from '../ledger/types';
import { Money, Pill, ViewProps, fmtDate, money, now } from '../ui';
import { CustomerPicker } from './Customers';

const CONDS: Condition[] = ['NM', 'LP', 'MP', 'HP', 'DMG'];
const dollars = (t: string) => Math.round(Number(t.replace(/[$,\s]/g, '')) * 100);
const blankHit = (): LotHit => ({ name: '', game: 'Pokémon', set: '', number: '', condition: 'NM', qty: 1, marketCents: 0, marketSource: 'Staff' });

export function BuyDesk({ s, run, onOpen, initialLot }: ViewProps & { onOpen: (pid: string) => void; initialLot?: string | null }) {
  const r = buyReport(s);
  const lots = Object.values(s.buyLots).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const drafts = lots.filter((l) => l.status === 'draft');
  const done = lots.filter((l) => l.status === 'received');
  const [openLot, setOpenLot] = useState<string | null>(initialLot && s.buyLots[initialLot] ? initialLot : (drafts[0]?.id ?? null));
  const [seller, setSeller] = useState('');
  const [cid, setCid] = useState<string | null>(null);
  const [payout, setPayout] = useState<'cash' | 'credit'>('cash');
  const [showRates, setShowRates] = useState(false);

  return (
    <>
      <div className="kpis">
        <div className="kpi">
          <span className="muted small">Collections bought</span>
          <span className="v">{r.lots}</span>
          <span className="small muted">{r.drafts ? `${r.drafts} on the counter` : 'none on the counter'}</span>
        </div>
        <div className="kpi">
          <span className="muted small">Paid</span>
          <span className="v">{money(r.paidCents)}</span>
          <span className="small muted">{money(r.creditCents)} of it in store credit</span>
        </div>
        <div className="kpi">
          <span className="muted small">Hits market value</span>
          <span className="v">{money(r.hitMarketCents)}</span>
          <span className="small muted">at the time of buying</span>
        </div>
        <div className="kpi">
          <span className="muted small">Bulk cards in</span>
          <span className="v">{r.bulkCards.toLocaleString()}</span>
          <span className="small muted">counted, not one by one</span>
        </div>
      </div>

      {drafts.map((l) =>
        openLot === l.id ? (
          <LotEditor key={`${l.id}-${l.hits.length}-${l.bulk.length}`} s={s} run={run} l={l} onDone={(pid) => (pid ? onOpen(pid) : setOpenLot(null))} />
        ) : (
          <button className="panel list-row tap" key={l.id} onClick={() => setOpenLot(l.id)}>
            <span className="grow">
              <b>{l.number}</b> · {l.seller}
              <span className="small muted" style={{ display: 'block' }}>
                {l.hits.length} hits, {l.bulk.reduce((n, b) => n + b.count, 0).toLocaleString()} bulk · offer {money(lotOffer(s.buyRates, l).totalCents)}
              </span>
            </span>
            <Pill tone="warn">On the counter</Pill>
          </button>
        ),
      )}

      <section className="panel stack" style={{ gap: 10 }}>
        <h2>Start a buy</h2>
        <p className="small muted">One buy for the whole collection: one price, the good cards as their own items, the rest counted into bulk bins.</p>
        <div className="fields">
          <CustomerPicker s={s} value={cid} onChange={setCid} />
          {!cid && (
            <label className="field">
              Seller
              <input value={seller} onChange={(e) => setSeller(e.target.value)} placeholder="Walk-in" />
            </label>
          )}
          <label className="field">
            Pay out in
            <select value={payout} onChange={(e) => setPayout(e.target.value as 'cash' | 'credit')}>
              <option value="cash">Cash</option>
              <option value="credit">Store credit</option>
            </select>
          </label>
        </div>
        <button
          className="btn primary"
          style={{ alignSelf: 'start' }}
          onClick={() => {
            let id = '';
            if (
              run((x) => {
                const c = createLot(x, { seller, customerId: cid ?? undefined, payout, at: now() });
                id = c.lotId;
                return c.state;
              }, 'Buy started')
            ) {
              setOpenLot(id);
              setSeller('');
            }
          }}
        >
          Start buy
        </button>
      </section>

      <section className="panel stack" style={{ gap: 8 }}>
        <div className="spread">
          <h2>Buy rates</h2>
          <span className="row" style={{ gap: 8 }}>
            {s.buyRates.sample && <Pill tone="warn">Sample settings</Pill>}
            <button className="btn" onClick={() => setShowRates(!showRates)}>
              {showRates ? 'Close' : 'Edit rates'}
            </button>
          </span>
        </div>
        {s.buyRates.sample && <p className="small muted">These are sample rates in the range other shops publish, not the shop's buylist. Set the shop's own before taking real buys.</p>}
        <p className="small">
          Hits are cards at {money(s.buyRates.hitLineCents)} or more, bought at {s.buyRates.hitCashPct}% of market in cash or {s.buyRates.hitCreditPct}% in credit. Cost split: {COST_METHOD_LABEL[s.buyRates.costMethod].toLowerCase()}.
        </p>
        {showRates ? <RatesEditor s={s} run={run} /> : <TierTable tiers={Object.values(s.buyRates.tiers).filter((t) => t.active)} />}
      </section>

      <section className="panel">
        <h2>Bought</h2>
        {done.length === 0 && <p className="muted">Nothing bought yet.</p>}
        <div className="list">
          {done.map((l) => (
            <details key={l.id} className="list-row" style={{ display: 'block' }}>
              <summary className="spread">
                <span>
                  <b>{l.number}</b> · {l.seller} · {fmtDate(l.receivedAt!)}
                </span>
                <span className="small">
                  {money(l.paidCents ?? 0)} {l.payout === 'credit' ? 'credit' : 'cash'}
                </span>
              </summary>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Came in</th>
                      <th>Qty</th>
                      <th>Cost</th>
                      <th>Each</th>
                    </tr>
                  </thead>
                  <tbody>
                    {l.hits.map((h, i) => (
                      <tr key={`h${i}`}>
                        <td>
                          <button className="tap-text" onClick={() => h.productId && onOpen(h.productId)}>
                            {h.name} {h.number}
                          </button>
                        </td>
                        <td>{h.qty}</td>
                        <td>{money(h.costCents ?? 0)}</td>
                        <td>{money(Math.round((h.costCents ?? 0) / h.qty))}</td>
                      </tr>
                    ))}
                    {l.bulk.map((b, i) => (
                      <tr key={`b${i}`}>
                        <td>Bulk: {s.buyRates.tiers[b.tierId]?.label ?? b.tierId}</td>
                        <td>{b.count.toLocaleString()}</td>
                        <td>{money(b.costCents ?? 0)}</td>
                        <td>{((b.costCents ?? 0) / b.count / 100).toFixed(4).replace(/0+$/, '')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="small muted">Split by: {COST_METHOD_LABEL[l.costMethod ?? 'market_value'].toLowerCase()}.</p>
            </details>
          ))}
        </div>
      </section>
    </>
  );
}

function TierTable({ tiers }: { tiers: BulkTier[] }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Bulk tier</th>
            <th>Cash</th>
            <th>Credit</th>
            <th>Bin price</th>
          </tr>
        </thead>
        <tbody>
          {tiers.map((t) => (
            <tr key={t.id}>
              <td>
                {t.game}: {t.label}
              </td>
              <td>{t.unit === 'per_1000' ? `${money(t.cashCents)} per 1,000` : `${t.cashCents}¢ each`}</td>
              <td>{t.unit === 'per_1000' ? `${money(t.creditCents)} per 1,000` : `${t.creditCents}¢ each`}</td>
              <td>{t.binPriceCents}¢</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RatesEditor({ s, run }: ViewProps) {
  const b = s.buyRates;
  const [f, setF] = useState({ line: (b.hitLineCents / 100).toFixed(2), cash: String(b.hitCashPct), credit: String(b.hitCreditPct), method: b.costMethod });
  const tiers = Object.values(b.tiers);
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="fields">
        <label className="field">
          Hit line ($)
          <input inputMode="decimal" value={f.line} onChange={(e) => setF({ ...f, line: e.target.value })} />
        </label>
        <label className="field">
          Hits, cash (% of market)
          <input inputMode="decimal" value={f.cash} onChange={(e) => setF({ ...f, cash: e.target.value })} />
        </label>
        <label className="field">
          Hits, credit (% of market)
          <input inputMode="decimal" value={f.credit} onChange={(e) => setF({ ...f, credit: e.target.value })} />
        </label>
        <label className="field">
          Split the price
          <select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value as CostMethod })}>
            {(Object.keys(COST_METHOD_LABEL) as CostMethod[]).map((k) => (
              <option key={k} value={k}>
                {COST_METHOD_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="small muted">Pick one split with the shop's accountant and keep it, so cost of goods is consistent year to year.</p>
      <button
        className="btn primary"
        style={{ alignSelf: 'start' }}
        onClick={() => run(guarded('set_rates', (x) => saveRates(x, { hitLineCents: dollars(f.line), hitCashPct: Number(f.cash), hitCreditPct: Number(f.credit), costMethod: f.method }, now())), 'Buy rates saved')}
      >
        Save rates
      </button>
      {tiers.map((t) => (
        <TierRow key={t.id} t={t} run={run} />
      ))}
      <TierRow run={run} />
    </div>
  );
}

function TierRow({ t, run }: { t?: BulkTier; run: ViewProps['run'] }) {
  const [f, setF] = useState({ game: t?.game ?? '', label: t?.label ?? '', unit: t?.unit ?? 'per_1000', cash: t ? String(t.cashCents) : '', credit: t ? String(t.creditCents) : '', bin: t ? String(t.binPriceCents) : '', active: t?.active ?? true });
  return (
    <div className="fields">
      <label className="field">
        Game
        <input value={f.game} onChange={(e) => setF({ ...f, game: e.target.value })} placeholder="Pokémon" />
      </label>
      <label className="field">
        {t ? 'Tier' : 'New tier'}
        <input value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder="Commons and uncommons" />
      </label>
      <label className="field">
        Paid
        <select value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value as BulkTier['unit'] })}>
          <option value="per_1000">Per 1,000 cards</option>
          <option value="per_card">Per card</option>
        </select>
      </label>
      <label className="field">
        Cash (cents)
        <input inputMode="numeric" value={f.cash} onChange={(e) => setF({ ...f, cash: e.target.value })} />
      </label>
      <label className="field">
        Credit (cents)
        <input inputMode="numeric" value={f.credit} onChange={(e) => setF({ ...f, credit: e.target.value })} />
      </label>
      <label className="field">
        Bin price (cents)
        <input inputMode="numeric" value={f.bin} onChange={(e) => setF({ ...f, bin: e.target.value })} />
      </label>
      <button
        className="btn"
        onClick={() =>
          run(guarded('set_rates', (x) => saveTier(x, { id: t?.id, game: f.game, label: f.label, unit: f.unit, cashCents: Number(f.cash), creditCents: Number(f.credit), binPriceCents: Number(f.bin), active: f.active }, now()).state), t ? 'Tier saved' : 'Tier added')
        }
      >
        {t ? 'Save' : 'Add tier'}
      </button>
    </div>
  );
}

function LotEditor({ s, run, l, onDone }: ViewProps & { l: BuyLot; onDone: (pid?: string) => void }) {
  const tiers = Object.values(s.buyRates.tiers).filter((t) => t.active);
  const [hits, setHits] = useState<LotHit[]>(l.hits.length ? l.hits : [blankHit()]);
  const [counts, setCounts] = useState<Record<string, string>>(Object.fromEntries(tiers.map((t) => [t.id, String(l.bulk.find((b) => b.tierId === t.id)?.count ?? '')])));
  const [paid, setPaid] = useState(l.paidCents != null ? (l.paidCents / 100).toFixed(2) : '');
  const [csv, setCsv] = useState('');
  const [csvName, setCsvName] = useState('');
  const [note, setNote] = useState('');

  const cleanHits = hits.filter((h) => h.name.trim());
  const bulk = tiers.map((t) => ({ tierId: t.id, count: Math.max(0, Math.round(Number(counts[t.id]) || 0)) })).filter((b) => b.count > 0);
  const draft = { hits: cleanHits, bulk, payout: l.payout };
  const offer = lotOffer(s.buyRates, draft);
  const paidCents = paid.trim() ? dollars(paid) : offer.totalCents;
  const split = splitCost(s.buyRates, draft, Number.isFinite(paidCents) ? paidCents : 0, s.buyRates.costMethod);
  const save = (x: LedgerState) => updateLot(x, l.id, { hits: cleanHits, bulk, paidCents: paid.trim() ? paidCents : undefined });
  const setHit = (i: number, patch: Partial<LotHit>) => setHits(hits.map((h, k) => (k === i ? { ...h, ...patch } : h)));

  const readCsv = (text: string, name: string) => {
    try {
      const r = parseScannerCsv(text, name, s.buyRates);
      setHits([...cleanHits, ...r.hits]);
      if (r.underLine) {
        const t = tiers[0];
        if (t) setCounts({ ...counts, [t.id]: String((Number(counts[t.id]) || 0) + r.underLine) });
      }
      setNote(
        `Read ${r.hits.length} hits from ${name || 'the file'}${r.underLine ? `; ${r.underLine} cards under the hit line went into ${tiers[0]?.label.toLowerCase() ?? 'bulk'}, change the tier if needed` : ''}${r.skipped.length ? `; skipped ${r.skipped.length} rows (${r.skipped.slice(0, 3).map((x) => `row ${x.row}, ${x.reason}`).join('; ')})` : ''}.`,
      );
      setCsv('');
    } catch (e) {
      setNote((e as Error).message);
    }
  };

  return (
    <section className="panel stack" style={{ gap: 12 }}>
      <div className="spread">
        <h2>
          {l.number} · {l.seller}
        </h2>
        <label className="field" style={{ maxWidth: 200 }}>
          Pay out in
          <select value={l.payout} onChange={(e) => run((x) => updateLot(x, l.id, { payout: e.target.value as 'cash' | 'credit' }))}>
            <option value="cash">Cash</option>
            <option value="credit" disabled={!l.customerId}>
              Store credit{l.customerId ? '' : ' (needs a customer)'}
            </option>
          </select>
        </label>
      </div>
      {l.note && <p className="small">{l.note}</p>}

      <h3>Hits</h3>
      <p className="small muted">Cards worth {money(s.buyRates.hitLineCents)} or more. Each becomes its own item on the shelf, priced at market until you reprice it.</p>
      {hits.map((h, i) => {
        const o = offer.hits[cleanHits.indexOf(h)];
        return (
          <div className="fields" key={i}>
            <label className="field">
              Card
              <input value={h.name} onChange={(e) => setHit(i, { name: e.target.value })} placeholder="Umbreon ex" />
            </label>
            <label className="field">
              Set
              <input value={h.set} onChange={(e) => setHit(i, { set: e.target.value })} />
            </label>
            <label className="field">
              Number
              <input value={h.number} onChange={(e) => setHit(i, { number: e.target.value })} />
            </label>
            <label className="field">
              Condition
              <select value={h.condition} onChange={(e) => setHit(i, { condition: e.target.value as Condition })}>
                {CONDS.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="field">
              Qty
              <input inputMode="numeric" value={h.qty} onChange={(e) => setHit(i, { qty: Math.max(1, Math.round(Number(e.target.value) || 1)) })} />
            </label>
            <label className="field">
              Market each ($)
              <input inputMode="decimal" value={h.marketCents ? (h.marketCents / 100).toFixed(2) : ''} onChange={(e) => setHit(i, { marketCents: dollars(e.target.value) || 0, marketSource: 'Staff' })} />
              {o && <span className="small muted">Offer {money(o.offerCents)}{o.belowLine ? ' · under the hit line, count it in bulk instead?' : ''}</span>}
            </label>
          </div>
        );
      })}
      <button className="btn" style={{ alignSelf: 'start' }} onClick={() => setHits([...hits, blankHit()])}>
        Add a hit
      </button>

      <details>
        <summary className="small">Read hits from a scanner file</summary>
        <p className="small muted">
          Works with the CSV exports from card scanners and sorters (TCGplayer Scan &amp; Identify, PhyzBatch, SortSwift, Dragon Shield and others). It needs a card name and a price column. Cards under the hit line are counted into bulk.
        </p>
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) readCsv(await f.text(), f.name);
          }}
        />
        <label className="field">
          Or paste the file
          <textarea rows={3} value={csv} onChange={(e) => setCsv(e.target.value)} placeholder={'Name,Set,Number,Condition,Quantity,Market Price'} />
        </label>
        <div className="row" style={{ gap: 8 }}>
          <input value={csvName} onChange={(e) => setCsvName(e.target.value)} placeholder="Scanner name (optional)" />
          <button className="btn" disabled={!csv.trim()} onClick={() => readCsv(csv, csvName || 'Pasted scanner file')}>
            Read it
          </button>
        </div>
      </details>
      {note && <p className="small">{note}</p>}

      <h3>Bulk</h3>
      <p className="small muted">Count or weigh it. Bulk goes into its tier's bin as a count, not card by card.</p>
      <div className="fields">
        {tiers.map((t) => (
          <label className="field" key={t.id}>
            {t.game}: {t.label}
            <input inputMode="numeric" value={counts[t.id] ?? ''} onChange={(e) => setCounts({ ...counts, [t.id]: e.target.value })} placeholder="0" />
          </label>
        ))}
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Line</th>
              <th>Offer</th>
              <th>Cost on the books</th>
            </tr>
          </thead>
          <tbody>
            {cleanHits.map((h, i) => (
              <tr key={`h${i}`}>
                <td>
                  {h.name} ×{h.qty}
                </td>
                <td>{money(offer.hits[i].offerCents)}</td>
                <td>
                  {money(split.hits[i])}
                  {h.qty > 1 ? ` (${exactBatches(split.hits[i], h.qty).map((b) => `${b.qty} at ${money(b.unitCostCents)}`).join(', ')})` : ''}
                </td>
              </tr>
            ))}
            {bulk.map((b, i) => (
              <tr key={`b${i}`}>
                <td>
                  {s.buyRates.tiers[b.tierId].label} ×{b.count.toLocaleString()}
                </td>
                <td>{money(offer.bulk[i].offerCents)}</td>
                <td>{money(split.bulk[i])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="spread total">
        <span>Offer at the buy rates</span>
        <Money c={offer.totalCents} strong />
      </div>
      <div className="fields">
        <label className="field">
          Paying ($), if different from the offer
          <input inputMode="decimal" value={paid} onChange={(e) => setPaid(e.target.value)} placeholder={(offer.totalCents / 100).toFixed(2)} />
        </label>
      </div>
      {split.note && <p className="small muted">{split.note}</p>}
      {s.buyRates.sample && <p className="small muted">Offer uses sample buy rates, not the shop's buylist.</p>}
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button className="btn" onClick={() => run(save, 'Saved')}>
          Save for later
        </button>
        <button className="btn primary" onClick={() => run((x) => receiveLot(save(x), l.id, now()), `${l.number} taken in. ${l.payout === 'credit' ? 'Credit added.' : 'Pay the seller from the drawer.'}`) && onDone()}>
          Take it in and pay {money(paidCents || 0)}
        </button>
        <button className="btn" onClick={() => run((x) => deleteDraft(x, l.id), 'Buy thrown out') && onDone()}>
          Throw out
        </button>
      </div>
    </section>
  );
}
