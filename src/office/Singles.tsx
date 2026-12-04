// Singles and slabs: market prices, repricing, buying cards over the counter, and what's worth grading.
import { useEffect, useMemo, useRef, useState } from 'react';
import { guarded } from '../ledger';
import { setShelfPrice, stockOf } from '../ledger';
import { CONDITIONS, applyComps, buyCard, buyOffer, gradeLabel, gradingUpside, marketFor, priceGaps, setComps } from '../ledger';
import { freeQuote, hasFreeSource, refreshStale, searchLinks, withEntered } from '../pricing';
import type { CardInfo, Comps, Condition, Grader, LedgerState } from '../ledger';
import { Art, Money, Pill, ViewProps, fmtDate, money, now } from '../ui';
import type { Go, Nav } from '../BackOffice';
import { Head, ScanBox, Seg } from './kit';
import { CustomerPicker } from './Customers';
import { findBySkuOrUpc } from '../ledger';
import { openTrades } from '../ledger';
import { TradeRequests } from './Trades';
import { Grading } from './Grading';
import { BuyDesk } from './BuyDesk';
import { lateSubmissions } from '../ledger';
import { SlabList } from './SlabList';
import { DealFinder } from './DealFinder';
import { HotListPanel } from './HotList';
import { slabBoard } from '../ledger';

type Props = ViewProps & { go: Go; nav: Nav };
type Tab = 'case' | 'reprice' | 'buy' | 'lots' | 'trades' | 'grade' | 'slabs' | 'deals';
export interface BuyPrefill { card: CardInfo; customerId?: string; marketCents?: number }

/** Round to a shelf price that ends in .99. */
export const shelfFromMarket = (m: number) => Math.max(99, Math.round(m / 100) * 100 - 1);

const pct = (n: number) => `${n > 0 ? '+' : ''}${Math.round(n * 100)}%`;

function singlesInStock(s: LedgerState) {
  return Object.values(s.products)
    .filter((p) => p.kind !== 'sealed' && p.active)
    .filter((p) => {
      const st = stockOf(s, p.id);
      return st.available + st.reserved + st.held > 0;
    })
    .sort((a, b) => b.shelfPriceCents - a.shelfPriceCents);
}

export function Singles({ s, run, go, nav }: Props) {
  const tab = (nav.sub as Tab) ?? 'case';
  const setTab = (next: Tab) => go('singles', next);
  const open = nav.pid;
  const setOpen = (pid: string | null) => go('singles', tab, pid ?? undefined);
  const [prefill, setPrefill] = useState<BuyPrefill | null>(null);
  const [lotId, setLotId] = useState<string | null>(null);
  const trades = openTrades(s);
  const gaps = priceGaps(s);
  const list = singlesInStock(s);
  const gradeable = list.map((p) => [p, gradingUpside(s, p.id)] as const).filter(([, u]) => u !== undefined && u > 5000);
  const caseValue = list.reduce((n, p) => n + (marketFor(s, p.id) ?? p.shelfPriceCents) * stockOf(s, p.id).available, 0);
  const [priceNote, setPriceNote] = useState('');
  const sRef = useRef(s);
  sRef.current = s;
  const refresh = async (quiet: boolean) => {
    setPriceNote('Checking free prices…');
    const ids = singlesInStock(sRef.current).map((p) => p.id);
    const r = await refreshStale(sRef.current, ids);
    const n = Object.keys(r.updated).length;
    if (n) run((x) => applyComps(x, r.updated, now()), quiet ? undefined : `Updated ${n} prices`);
    if (r.failed && !n) setPriceNote("Couldn't reach TCGdex or Scryfall from this preview. On the shop's own site, Pokémon and Magic prices fill in by themselves. Sample prices are showing.");
    else setPriceNote(n ? `Updated ${n} Pokémon and Magic prices just now.` : 'Prices are up to date. They refresh once a day.');
  };
  useEffect(() => {
    void refresh(true);
    // Once when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (open && s.products[open]) return <CardDetail key={open} s={s} run={run} go={go} nav={nav} pid={open} onClose={() => setOpen(null)} />;

  return (
    <>
      <Head
        title="Singles and slabs"
        sub={`${list.length} cards in the case · ${money(caseValue)} at market`}
        action={
          <button className="btn" onClick={() => void refresh(false)}>
            Refresh prices
          </button>
        }
      />
      {priceNote && <p className="small muted">{priceNote}</p>}
      <ScanBox
        label="Scan a slab cert or barcode"
        placeholder="PSA cert number, SKU or barcode"
        onCode={(code) => {
          const hit = findBySkuOrUpc(s, code);
          if (hit) setOpen(hit.id);
          else run(() => { throw new Error(`Nothing in stock with ${code}. Buying it? Use Buy a card.`); });
        }}
      />
      <Seg
        value={tab}
        onChange={setTab}
        options={[
          ['case', 'In the case', list.length],
          ['reprice', 'Reprice', gaps.length],
          ['buy', 'Buy a card'],
          ['lots', 'Buy a collection', Object.values(s.buyLots).filter((l) => l.status === 'draft').length],
          ['trades', 'Trade-in requests', trades.filter((x) => x.status === 'new').length],
          ['grade', 'Grading', gradeable.length + lateSubmissions(s, now().slice(0, 10)).length],
          ['slabs', 'Slab buyers', slabBoard(s, now()).slabs.filter((x) => !x.firstLook).length],
          ['deals', 'Deal finder'],
        ]}
      />
      {tab === 'case' && <HotListPanel s={s} onOpen={setOpen} onAsks={() => setTab('slabs')} />}
      {tab === 'case' && (
        <section className="panel flush">
          <div className="list">
            {list.map((p) => {
              const m = marketFor(s, p.id);
              const gap = m ? (p.shelfPriceCents - m) / m : 0;
              return (
                <button className="list-row tap" key={p.id} onClick={() => setOpen(p.id)}>
                  <span className="thumb">
                    <Art p={p} size={40} />
                  </span>
                  <span className="grow">
                    <span style={{ display: 'block' }}>{p.card ? `${p.card.name} ${p.card.number}` : p.name}</span>
                    <span className="small muted">{p.card?.set}</span>
                  </span>
                  <Pill tone={p.card?.grader ? 'gold' : undefined}>{gradeLabel(p.card) || p.kind}</Pill>
                  <span className="price-pair">
                    <Money c={p.shelfPriceCents} strong />
                    <span className={`small ${Math.abs(gap) > 0.15 ? 'warn-text' : 'muted'}`}>{m ? `market ${money(m)}` : 'no comps'}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}
      {tab === 'reprice' && <Reprice s={s} run={run} onOpen={setOpen} />}
      {tab === 'buy' && <BuyCards key={prefill ? JSON.stringify(prefill) : 'blank'} s={s} run={run} initial={prefill} onDone={(pid) => setOpen(pid)} />}
      {tab === 'lots' && <BuyDesk key={lotId ?? 'desk'} s={s} run={run} onOpen={setOpen} initialLot={lotId} />}
      {tab === 'trades' && (
        <TradeRequests
          s={s}
          run={run}
          onPrice={(p) => {
            setPrefill(p);
            setTab('buy');
          }}
          onLot={(id) => {
            setLotId(id);
            setTab('lots');
          }}
        />
      )}
      {tab === 'grade' && <Grading s={s} run={run} onOpen={setOpen} />}
      {tab === 'slabs' && <SlabList s={s} run={run} onOpen={setOpen} />}
      {tab === 'deals' && <DealFinder s={s} />}
      <p className="small muted">Raw Pokémon prices are the TCGplayer market price (free, via TCGdex) and Magic prices come from Scryfall. PSA prices and sold listings are what staff look up and save. Anything marked sample is a demo number.</p>
    </>
  );
}

function Reprice({ s, run, onOpen }: ViewProps & { onOpen: (id: string) => void }) {
  const gaps = priceGaps(s);
  if (gaps.length === 0) return <section className="panel"><p className="muted">Every single in the case is within 15% of market.</p></section>;
  return (
    <section className="panel">
      <div className="spread">
        <h2>Priced more than 15% off market</h2>
        <button
          className="btn primary"
          onClick={() =>
            run(guarded('reprice', (x) => gaps.reduce((st, g) => setShelfPrice(st, g.productId, shelfFromMarket(g.marketCents), now()), x)), `Repriced ${gaps.length} cards to market`)
          }
        >
          Reprice all {gaps.length}
        </button>
      </div>
      <div className="list">
        {gaps.map((g) => {
          const p = s.products[g.productId];
          const to = shelfFromMarket(g.marketCents);
          return (
            <div className="list-row" key={g.productId}>
              <button className="thumb" onClick={() => onOpen(p.id)} aria-label={`Open ${p.name}`}>
                <Art p={p} size={40} />
              </button>
              <span className="grow">
                <span style={{ display: 'block' }}>{p.card ? `${p.card.name} ${p.card.number}` : p.name}</span>
                <span className="small muted">
                  {money(g.shelfCents)} on the shelf, market {money(g.marketCents)} ({pct(g.pct)})
                </span>
              </span>
              <button className="btn" onClick={() => run(guarded('reprice', (x) => setShelfPrice(x, p.id, to, now())), `${p.card?.name ?? p.name} now ${money(to)}`)}>
                Set {money(to)}
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function CardDetail({ s, run, pid, onClose }: Props & { pid: string; onClose: () => void }) {
  const p = s.products[pid];
  const c = s.comps[pid];
  const m = marketFor(s, pid);
  const up = gradingUpside(s, pid);
  const st = stockOf(s, pid);
  const to = m ? shelfFromMarket(m) : undefined;
  return (
    <>
      <Head
        title={p.card ? `${p.card.name} ${p.card.number}` : p.name}
        sub={[p.card?.set, gradeLabel(p.card), p.card?.cert ? `cert ${p.card.cert}` : ''].filter(Boolean).join(' · ')}
        action={
          <button className="btn" onClick={onClose}>
            Back to singles
          </button>
        }
      />
      <div className="card-detail">
        <div className="card-art">
          <Art p={p} size={180} />
        </div>
        <div className="stack" style={{ gap: 12, minWidth: 0 }}>
          <div className="kpis">
            <div className="kpi">
              <span className="muted small">Our price</span>
              <span className="v">{money(p.shelfPriceCents)}</span>
              <span className="small muted">{st.available} in the case</span>
            </div>
            <div className="kpi">
              <span className="muted small">Market for this copy</span>
              <span className="v">{m ? money(m) : '—'}</span>
              <span className="small muted">{p.card?.grader ? gradeLabel(p.card) : `${p.card?.condition ?? 'NM'} condition`}</span>
            </div>
          </div>
          {c && (
            <div className="kpis three">
              <div className="kpi">
                <span className="muted small">Raw NM</span>
                <span className="v">{c.rawCents ? money(c.rawCents) : '—'}</span>
              </div>
              <div className="kpi">
                <span className="muted small">PSA 9</span>
                <span className="v">{c.psa9Cents ? money(c.psa9Cents) : '—'}</span>
              </div>
              <div className="kpi">
                <span className="muted small">PSA 10</span>
                <span className="v">{c.psa10Cents ? money(c.psa10Cents) : '—'}</span>
              </div>
            </div>
          )}
          <div className="row">
            {to && to !== p.shelfPriceCents && (
              <button className="btn primary big" onClick={() => run(guarded('reprice', (x) => setShelfPrice(x, pid, to, now())), `Now ${money(to)}`)}>
                Set to market, {money(to)}
              </button>
            )}
            {up !== undefined && up > 5000 && <Pill tone="good">Worth grading: PSA 10 clears it by {money(up)}</Pill>}
          </div>
        </div>
      </div>
      {p.card && <LookItUp s={s} run={run} pid={pid} />}
      <section className="panel">
        <h2>Sold listings</h2>
        {!c || c.sales.length === 0 ? (
          <p className="muted">None saved yet. Open eBay sold above and save one or two.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Where</th>
                  <th>Grade</th>
                  <th style={{ textAlign: 'right' }}>Sold for</th>
                </tr>
              </thead>
              <tbody>
                {c.sales.map((x, i) => (
                  <tr key={i}>
                    <td>{fmtDate(x.at)}</td>
                    <td>{x.venue}</td>
                    <td>{x.grade}</td>
                    <td style={{ textAlign: 'right' }}>
                      <Money c={x.priceCents} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {c && <p className="small muted">Prices from {c.source}, updated {fmtDate(c.updatedAt)}.</p>}
      </section>
    </>
  );
}

function LookItUp({ s, run, pid }: ViewProps & { pid: string }) {
  const p = s.products[pid];
  const [kind, setKind] = useState<'psa10' | 'psa9' | 'raw' | 'sale'>('psa10');
  const [price, setPrice] = useState('');
  const [venue, setVenue] = useState('eBay sold');
  const [grade, setGrade] = useState(p.card?.grader ? `${p.card.grader} ${p.card.grade}` : 'Raw NM');
  const save = () => {
    const cents = Math.round(Number(price.replace(/[$,]/g, '')) * 100);
    if (!cents) return;
    const at = now();
    const e = kind === 'sale' ? { kind, sale: { at, priceCents: cents, venue, grade } } : { kind, cents };
    if (run((x) => setComps(x, pid, withEntered(x.comps[pid], e, at), at), 'Saved')) setPrice('');
  };
  return (
    <section className="panel stack" style={{ gap: 10 }}>
      <h2>Look it up</h2>
      <p className="small muted">PSA prices and sold listings aren't in any free feed. One tap opens the search for this exact card; save what you see.</p>
      <div className="link-row">
        {searchLinks(p.card!).map((l) => (
          <a key={l.label} className="btn" href={l.href} target="_blank" rel="noopener noreferrer">
            {l.label}
          </a>
        ))}
      </div>
      <div className="fields">
        <label className="field">
          Save
          <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
            <option value="psa10">PSA 10 price</option>
            <option value="psa9">PSA 9 price</option>
            <option value="raw">Raw near-mint price</option>
            <option value="sale">A sold listing</option>
          </select>
        </label>
        <label className="field">
          Price ($)
          <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0.00" />
        </label>
        {kind === 'sale' && (
          <>
            <label className="field">
              Where
              <select value={venue} onChange={(e) => setVenue(e.target.value)}>
                {['eBay sold', 'Whatnot', 'PSA auction prices', 'TCGplayer', 'In store'].map((v) => <option key={v}>{v}</option>)}
              </select>
            </label>
            <label className="field">
              Grade
              <input value={grade} onChange={(e) => setGrade(e.target.value)} />
            </label>
          </>
        )}
      </div>
      <button className="btn primary" style={{ alignSelf: 'start' }} disabled={!price} onClick={save}>
        Save price
      </button>
    </section>
  );
}

const GAMES: [string, string][] = [
  ['Pokémon', 'Pokémon singles'],
  ['Magic', 'Magic singles'],
  ['Baseball', 'Sports singles'],
  ['Football', 'Sports singles'],
  ['Basketball', 'Sports singles'],
  ['Hockey', 'Sports singles'],
  ['Other', 'Other singles'],
];

function BuyCards({ s, run, onDone, initial }: ViewProps & { onDone: (pid: string) => void; initial?: BuyPrefill | null }) {
  const [card, setCard] = useState<CardInfo>(initial?.card ?? { game: 'Pokémon', set: '', number: '', name: '', condition: 'NM' });
  const [graded, setGraded] = useState(!!initial?.card.grader);
  const [market, setMarket] = useState(initial?.marketCents ? (initial.marketCents / 100).toFixed(2) : '');
  const [cashPct, setCashPct] = useState(60);
  const [creditPct, setCreditPct] = useState(75);
  const [customerId, setCustomerId] = useState<string | null>(initial?.customerId ?? null);

  // Known comps for the same card, from anything already in the system.
  const known = useMemo(() => {
    const n = card.name.trim().toLowerCase();
    if (n.length < 3) return [];
    return Object.entries(s.comps)
      .map(([pid, c]) => ({ p: s.products[pid], c }))
      .filter(({ p }) => p?.card && p.card.name.toLowerCase().includes(n) && (!card.number || p.card.number.startsWith(card.number)))
      .filter((x, i, a) => a.findIndex((y) => y.p.card!.name === x.p.card!.name && y.p.card!.number === x.p.card!.number) === i)
      .slice(0, 4);
  }, [s, card.name, card.number]);

  const marketCents = Math.round(Number(market.replace(/[$,]/g, '')) * 100) || 0;
  const [lookNote, setLookNote] = useState('');
  const lookUp = async () => {
    setLookNote('Looking it up…');
    try {
      const qt = await freeQuote(card);
      if (!qt) return setLookNote('No match. Check the name and number, or use a search below.');
      const factor = graded ? 1 : CONDITIONS.find((x) => x[0] === (card.condition ?? 'NM'))![2];
      if (!graded) setMarket(((qt.rawCents * factor) / 100).toFixed(2));
      setLookNote(`${qt.source}: ${qt.matched}, raw near mint ${money(qt.rawCents)}.${graded ? ' Graded prices aren\u2019t free; use eBay sold or PSA below.' : ''}`);
    } catch {
      setLookNote("Couldn't reach the free price service from here. Use a search below.");
    }
  };
  const offer = buyOffer(marketCents, cashPct, creditPct);
  const ready = card.name.trim() && card.set.trim() && marketCents > 0 && (!graded || card.grade);

  const pickKnown = (p: LedgerState['products'][string], c: Comps) => {
    const base = { ...card, name: p.card!.name, set: p.card!.set, number: p.card!.number, game: p.card!.game };
    setCard(base);
    const m = graded ? (card.grade === '10' ? c.psa10Cents : card.grade === '9' ? c.psa9Cents : undefined) : c.rawCents && Math.round(c.rawCents * (CONDITIONS.find((x) => x[0] === (card.condition ?? 'NM'))![2]));
    if (m) setMarket((m / 100).toFixed(2));
  };

  const buy = (pay: 'cash' | 'credit') => {
    const paid = pay === 'cash' ? offer.cashCents : offer.creditCents;
    const cat = GAMES.find((g) => g[0] === card.game)?.[1] ?? 'Other singles';
    const info: CardInfo = graded ? { ...card, condition: undefined, grader: card.grader ?? 'PSA' } : { ...card, grader: undefined, grade: undefined, cert: undefined };
    const match = known.find((k) => k.p.card!.name === card.name && k.p.card!.number === card.number);
    let id = '';
    const ok = run((x) => {
      const r = buyCard(x, {
        card: info,
        kind: graded ? 'graded' : 'raw',
        category: graded ? 'Graded' : cat,
        shelfPriceCents: shelfFromMarket(marketCents),
        paidCents: paid,
        pay,
        customerId: customerId ?? undefined,
        comps: match ? { ...match.c } : { sales: [], source: 'Entered by staff', updatedAt: now(), ...(graded ? (info.grade === '10' ? { psa10Cents: marketCents } : { psa9Cents: marketCents }) : { rawCents: marketCents }) },
        at: now(),
      });
      id = r.productId;
      return r.state;
    }, `Bought for ${money(paid)} ${pay === 'credit' ? 'store credit' : 'cash'}. It's in the case at ${money(shelfFromMarket(marketCents))}.`);
    if (ok) onDone(id);
  };

  return (
    <section className="panel stack" style={{ gap: 12 }}>
      <h2>Price a trade-in</h2>
      <div className="seg" role="group">
        <button aria-pressed={!graded} onClick={() => setGraded(false)}>Raw card</button>
        <button aria-pressed={graded} onClick={() => setGraded(true)}>Graded slab</button>
      </div>
      <div className="fields">
        <label className="field">
          Game
          <select value={card.game} onChange={(e) => setCard({ ...card, game: e.target.value })}>
            {GAMES.map(([g]) => <option key={g}>{g}</option>)}
          </select>
        </label>
        <label className="field">
          Card name
          <input value={card.name} onChange={(e) => setCard({ ...card, name: e.target.value })} placeholder="Charizard ex" autoComplete="off" />
        </label>
        <label className="field">
          Set
          <input value={card.set} onChange={(e) => setCard({ ...card, set: e.target.value })} placeholder="151" />
        </label>
        <label className="field">
          Number
          <input value={card.number} onChange={(e) => setCard({ ...card, number: e.target.value })} placeholder="199/165" />
        </label>
        {!graded ? (
          <label className="field">
            Condition
            <select value={card.condition} onChange={(e) => setCard({ ...card, condition: e.target.value as Condition })}>
              {CONDITIONS.map(([c, label]) => <option key={c} value={c}>{c} · {label}</option>)}
            </select>
          </label>
        ) : (
          <>
            <label className="field">
              Grader
              <select value={card.grader ?? 'PSA'} onChange={(e) => setCard({ ...card, grader: e.target.value as Grader })}>
                {['PSA', 'BGS', 'CGC', 'SGC'].map((g) => <option key={g}>{g}</option>)}
              </select>
            </label>
            <label className="field">
              Grade
              <select value={card.grade ?? ''} onChange={(e) => setCard({ ...card, grade: e.target.value })}>
                <option value="">Pick</option>
                {['10', '9.5', '9', '8', '7'].map((g) => <option key={g}>{g}</option>)}
              </select>
            </label>
            <label className="field">
              Cert number
              <input value={card.cert ?? ''} onChange={(e) => setCard({ ...card, cert: e.target.value })} inputMode="numeric" />
            </label>
          </>
        )}
      </div>
      {known.length > 0 && (
        <div className="stack" style={{ gap: 6 }}>
          <span className="small muted">Prices on file for this card. Tap one to fill it in.</span>
          <div className="chips">
            {known.map(({ p, c }) => (
              <button className="chip" key={p.id} onClick={() => pickKnown(p, c)}>
                {p.card!.name} {p.card!.number} · raw {c.rawCents ? money(c.rawCents) : '—'} · PSA 10 {c.psa10Cents ? money(c.psa10Cents) : '—'}
              </button>
            ))}
          </div>
        </div>
      )}
      {card.name.trim() && (
        <div className="stack" style={{ gap: 6 }}>
          <div className="link-row">
            {hasFreeSource(card) && (
              <button className="btn" onClick={() => void lookUp()}>
                Look up free price
              </button>
            )}
            {searchLinks(card).map((l) => (
              <a key={l.label} className="btn" href={l.href} target="_blank" rel="noopener noreferrer">
                {l.label}
              </a>
            ))}
          </div>
          {lookNote && <span className="small muted">{lookNote}</span>}
        </div>
      )}
      <div className="fields">
        <label className="field">
          Market price for this copy ($)
          <input inputMode="decimal" value={market} onChange={(e) => setMarket(e.target.value)} placeholder="From comps" />
        </label>
        <label className="field">
          Cash offer (% of market)
          <input inputMode="numeric" value={cashPct} onChange={(e) => setCashPct(Number(e.target.value) || 0)} />
        </label>
        <label className="field">
          Credit offer (% of market)
          <input inputMode="numeric" value={creditPct} onChange={(e) => setCreditPct(Number(e.target.value) || 0)} />
        </label>
      </div>
      <CustomerPicker s={s} value={customerId} onChange={setCustomerId} />
      {marketCents > 0 && (
        <div className="offer">
          <div>
            <span className="muted small">Cash</span>
            <span className="v">{money(offer.cashCents)}</span>
          </div>
          <div>
            <span className="muted small">Store credit</span>
            <span className="v" style={{ color: 'var(--good)' }}>{money(offer.creditCents)}</span>
          </div>
          <div>
            <span className="muted small">Goes in the case at</span>
            <span className="v">{money(shelfFromMarket(marketCents))}</span>
          </div>
        </div>
      )}
      <div className="row">
        <button className="btn big" disabled={!ready} onClick={() => buy('cash')}>
          Buy for {money(offer.cashCents)} cash
        </button>
        <button className="btn primary big" disabled={!ready || !customerId} onClick={() => buy('credit')}>
          Buy for {money(offer.creditCents)} credit
        </button>
      </div>
      {!customerId && <p className="small muted">Pick a customer to pay in store credit.</p>}
      <p className="small muted">Cash paid out isn't a North charge. It's logged here so the card's cost and profit are exact.</p>
    </section>
  );
}
