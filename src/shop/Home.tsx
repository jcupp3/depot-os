// The site's front door: what's hot on the shelf, the case, the next shows, the lounge, and how to find the shop.
import { useMemo, useState } from 'react';
import { batchesFor, shopDay, stockOf } from '../ledger';
import { BoxSpin } from './BoxSpin';
import { foil } from './fx';
import { shopCatalog, type ShopItem } from '../ledger';
import { gradeLabel, marketFor } from '../ledger';
import type { LedgerState, Product } from '../ledger';
import { Art, Money, Pill, fmtDate, fmtTime, money, orderLabel, pickupLine } from '../ui';
import { defaultPlan, planDiscountCents, planPerks } from '../ledger';
import { onFirstLook } from '../ledger';
import { PHONE_TEXT, STORE, WEEKLY, addressLine, hoursRows, type ShopTab } from './storeInfo';
import { BrandLockup, Cal, EventCard, calFor, HeroHand, PromiseTicker, ShopTiles, SiteFooter, StatStrip, upcomingEvents, useReveal } from './Polish';
import './home-sections.css';

interface Props {
  s: LedgerState;
  go: (tab: ShopTab) => void;
  openSealed: (pid: string) => void;
  openSingle: (pid: string) => void;
}

/** Big hits that landed in the case in the last three weeks: new slabs back from grading, fresh pulls and buys. */
export function justPulled(s: LedgerState, at = new Date().toISOString(), days = 21) {
  const since = new Date(new Date(at).getTime() - days * 86400000).toISOString();
  return Object.values(s.products)
    .filter((p) => p.kind !== 'sealed' && p.active && stockOf(s, p.id).available > 0 && p.shelfPriceCents >= 10000 && !onFirstLook(s, p.id, at))
    .map((p) => ({ p, landed: batchesFor(s, p.id).reduce((m, b) => (b.receivedAt > m ? b.receivedAt : m), '') }))
    .filter((x) => x.landed >= since)
    .sort((a, b) => b.p.shelfPriceCents - a.p.shelfPriceCents)
    .slice(0, 6);
}

const sellable = (i: ShopItem) => i.availability === 'in_stock' || i.availability === 'low';

function availPill(i: ShopItem) {
  if (i.availability === 'low') return <Pill tone="warn">Only {i.available} left</Pill>;
  if (i.availability === 'sold_out') return <Pill tone="bad">Sold out</Pill>;
  if (i.availability === 'upcoming') return <Pill tone="info">Out {i.releaseDate ? fmtDate(i.releaseDate) : 'soon'}</Pill>;
  if (i.availability === 'paused') return <Pill tone="warn">Checking stock</Pill>;
  return <Pill tone="good">In stock</Pill>;
}

export function Home({ s, go, openSealed, openSingle }: Props) {
  const lp = defaultPlan(s);
  const pct = lp?.sealedPct ?? 0;
  const memberPrice = (item: ShopItem) => item.priceCents - planDiscountCents(s, lp, item.productId, item.priceCents);
  const perkLine = lp ? planPerks(lp).map((x) => x.text) : [];
  const [q, setQ] = useState('');
  const items = useMemo(() => shopCatalog(s), [s]);
  const kind = (id: string) => s.products[id].kind;
  const sealed = items
    .filter((i) => kind(i.productId) === 'sealed' && i.category !== 'Supplies' && sellable(i))
    .sort((a, b) => b.priceCents - a.priceCents)
    .slice(0, 4);
  const upcoming = items.filter((i) => i.availability === 'upcoming').slice(0, 2);
  const singles = Object.values(s.products)
    .filter((p) => p.kind !== 'sealed' && p.active && stockOf(s, p.id).available > 0 && !onFirstLook(s, p.id, new Date().toISOString()))
    .sort((a, b) => b.shelfPriceCents - a.shelfPriceCents)
    .slice(0, 4);
  const showDay = shopDay(new Date().toISOString());
  const shows = Object.values(s.shows)
    .filter((x) => x.status === 'planned' && x.date >= showDay)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 2);
  const paused = s.channelHealth.web.status === 'paused';
  const pulled = useMemo(() => justPulled(s), [s]);
  const spot = sealed[0];
  const fx = foil();
  const events = upcomingEvents(s);
  const page = useReveal<HTMLElement>();

  const t = q.trim().toLowerCase();
  const results = t
    ? items
        .filter((i) => {
          const p = s.products[i.productId];
          const hay = [i.name, i.category, p.card?.name, p.card?.set, p.card?.number, p.sku].join(' ').toLowerCase();
          return hay.includes(t);
        })
        .sort((a, b) => Number(sellable(b)) - Number(sellable(a)))
        .slice(0, 8)
    : [];
  const open = (pid: string) => (kind(pid) === 'sealed' ? openSealed(pid) : openSingle(pid));

  return (
    <>
      <section className="hero home-hero">
        <div className="hero-fx" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
          <span />
        </div>
        <div className="wrap hero-grid">
          <div className="stack hero-copy" style={{ gap: 10 }}>
          <BrandLockup sub={false} />
          <h1>Pittsburgh's home for cards.</h1>
          <p className="muted">Pokémon, sports wax and slabs. Pay online, pick up today.</p>
          <div className="row">
            <Pill tone="gold">{pickupLine()}</Pill>
          </div>
          <label className="home-search">
            <span className="sr-only">Search the shop</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search boxes, cards and slabs" autoComplete="off" type="search" />
          </label>
          <StatStrip s={s} />
          </div>
          <HeroHand s={s} onOpen={openSingle} />
        </div>
      </section>
      <PromiseTicker memberPct={pct} />
      <main className="wrap stack shop-page home-sections" ref={page}>
        {paused && (
          <div className="notice bad">Online stock is paused while the shop's count syncs. You can browse, and buying comes back as soon as the count matches.</div>
        )}

        {t && (
          <section className="panel stack" style={{ gap: 8 }} aria-live="polite">
            <div className="spread">
              <h2>Results for “{q.trim()}”</h2>
              <button className="btn small" onClick={() => setQ('')}>Clear</button>
            </div>
            {results.length === 0 ? (
              <div className="empty">
                <b>Nothing by that name on the shelf right now.</b>
                <span>New stock lands every week. Ask at the counter or check back after the next release.</span>
              </div>
            ) : (
              results.map((i) => {
                const p = s.products[i.productId];
                return (
                  <button key={i.productId} className="result-row" onClick={() => open(i.productId)}>
                    <span className="thumb">
                      <Art p={p} size={40} />
                    </span>
                    <span className="grow">
                      <b>{p.card ? `${p.card.name} ${p.card.number}` : i.name}</b>
                      <span className="small muted">{p.kind === 'sealed' ? i.category : `${gradeLabel(p.card) || 'Single'} · ${p.card?.set ?? ''}`}</span>
                    </span>
                    <span className="stack" style={{ gap: 4, alignItems: 'flex-end' }}>
                      <Money c={i.priceCents} strong />
                      {availPill(i)}
                    </span>
                  </button>
                );
              })
            )}
          </section>
        )}

        <ShopTiles go={go} memberPct={pct} />

        {spot && (
          <section data-reveal className="spotlight">
            <BoxSpin p={s.products[spot.productId]} size={240} label={spot.name} />
            <div className="stack" style={{ gap: 8 }}>
              <span className="eyebrow">Box of the week</span>
              <h2>{spot.name}</h2>
              <div className="row" style={{ gap: 10 }}>
                <Money c={spot.priceCents} strong />
                {pct > 0 && <span className="small" style={{ color: 'var(--gold-ink)', fontWeight: 600 }}>Members {money(memberPrice(spot))}</span>}
                {availPill(spot)}
              </div>
              <p className="small muted">Factory sealed, from our shelf.</p>
              <button className="btn primary" onClick={() => openSealed(spot.productId)}>
                See it
              </button>
            </div>
          </section>
        )}

        {pulled.length > 0 && (
          <section data-reveal className="pulled" aria-label="Just pulled">
            <div className="section-head">
              <h2>Just pulled</h2>
              <span className="small">New in the case this week</span>
            </div>
            <div className="pulled-row">
              {pulled.map(({ p }) => (
                <button key={p.id} className={`pulled-card foil ${p.kind === 'graded' ? 'slab' : ''}`} onClick={() => openSingle(p.id)} {...fx}>
                  <span className="art">
                    <Art p={p} size={120} />
                  </span>
                  <span className="hit-badge">{gradeLabel(p.card) || 'Raw'}</span>
                  <span className="name">{p.card ? `${p.card.name} ${p.card.number}` : p.name}</span>
                  <Money c={p.shelfPriceCents} strong />
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="stack home-products" data-reveal>
          <div className="section-head">
            <h2>Best sellers</h2>
            <button className="link-btn" onClick={() => go('sealed')}>See all sealed</button>
          </div>
          {sealed.length === 0 ? (
            <div className="empty">
              <b>The sealed shelf is between restocks.</b>
              <span>Check New and upcoming below, or join the Lounge to hear first when boxes land.</span>
            </div>
          ) : (
            <div className="card-grid">
              {sealed.map((i) => (
                <button key={i.productId} className="single-card foil" onClick={() => openSealed(i.productId)} {...fx}>
                  <span className="art">
                    <Art p={s.products[i.productId]} size={150} />
                  </span>
                  {availPill(i)}
                  <span className="name">{i.name}</span>
                  <span className="spread">
                    <Money c={i.priceCents} strong />
                    {pct > 0 && <span className="small" style={{ color: 'var(--gold-ink)', fontWeight: 600 }}>Members {money(memberPrice(i))}</span>}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="stack home-products" data-reveal>
          <div className="section-head">
            <h2>In the case</h2>
            <button className="link-btn" onClick={() => go('singles')}>See all singles</button>
          </div>
          {singles.length === 0 ? (
            <div className="empty">
              <b>The case is being restocked.</b>
              <span>Selling cards? Bring them in for a cash or store credit offer.</span>
            </div>
          ) : (
            <div className="card-grid">
              {singles.map((p: Product) => {
                const m = marketFor(s, p.id);
                return (
                  <button key={p.id} className={`single-card foil ${p.kind === 'graded' ? 'slab' : ''}`} onClick={() => openSingle(p.id)} {...fx}>
                    <span className="art">
                      <Art p={p} size={150} />
                    </span>
                    <Pill tone={p.kind === 'graded' ? 'gold' : undefined}>{gradeLabel(p.card) || 'Raw'}</Pill>
                    <span className="name">{p.card ? `${p.card.name} ${p.card.number}` : p.name}</span>
                    <span className="spread">
                      <Money c={p.shelfPriceCents} strong />
                      {m ? <span className="small muted">market {money(m)}</span> : null}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {upcoming.length > 0 && (
          <section className="stack home-upcoming">
            <h2>New and upcoming</h2>
            <div className="cols-2">
              {upcoming.map((i) => (
                <button key={i.productId} className="panel up-row" onClick={() => openSealed(i.productId)}>
                  <span className="thumb">
                    <Art p={s.products[i.productId]} size={52} />
                  </span>
                  <span className="grow">
                    <b>{i.name}</b>
                    <span className="small muted">Release {i.releaseDate ? fmtDate(i.releaseDate) : 'date soon'} · add to your want list</span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="stack home-events" data-reveal>
          <div className="section-head">
            <h2>Coming up</h2>
            <button className="link-btn" onClick={() => go('events')}>All events</button>
          </div>
          {events.length > 0 && (
            <div className="cols-2">
              {events.map((e) => (
                <EventCard key={e.id} s={s} e={e} onSeat={() => go('events')} />
              ))}
            </div>
          )}
          <div className="cols-2">
            {shows.map((sh) => (
              <div className="panel event" key={sh.id}>
                <Cal {...calFor(sh.date)} tone="live" />
                <div>
                  <b>{sh.name}</b>
                  <p className="small muted">Live on Whatnot {sh.account ?? STORE.whatnot[0]}</p>
                </div>
              </div>
            ))}
            {WEEKLY.slice(0, events.length ? 0 : shows.length ? 2 : 4).map((w) => (
              <div className="panel event" key={w.name}>
                <Cal band="Weekly" big={w.day.slice(0, 3)} small={w.time} tone="weekly" />
                <div>
                  <b>{w.name}</b>
                  <p className="small muted">{w.time} in the shop</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section data-reveal className="lounge-hero home-lounge">
          <span className="eyebrow">The Lounge</span>
          <h2>Membership for regulars</h2>
          <p>{[...perkLine, 'Store credit for trade-ins'].map((x) => x.replace(/^./, (c) => c.toUpperCase())).join(' · ')}</p>
          {!s.membership.confirmedByShop && <p className="small muted">Demo perks. The shop sets the real ones.</p>}
          <button className="btn primary big" onClick={() => go('lounge')}>See membership</button>
        </section>

        <section data-reveal className="visit" id="visit">
          <div className="panel stack" style={{ gap: 8 }}>
            <h2>Visit us</h2>
            <p>
              <b>{STORE.name}</b>
              <br />
              <span className={STORE.address ? undefined : 'placeholder'}>{addressLine()}</span>
              <br />
              <span className={STORE.phone ? undefined : 'placeholder'}>{STORE.phone ?? PHONE_TEXT}</span>
            </p>
            <p className="small muted">Order online. We text you when it's ready at the counter.</p>
            <TrackPickup s={s} />
          </div>
          <div className="panel">
            <h3>Hours</h3>
            <table className="hours">
              <tbody>
                {hoursRows().map((r) => (
                  <tr key={r.day} className={r.today ? 'today' : undefined}>
                    <th scope="row">{r.day}</th>
                    <td>{r.hours}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!STORE.hoursConfirmed && <p className="small muted">Hours from the shop's Instagram, to be confirmed.</p>}
          </div>
        </section>
      </main>
      <SiteFooter go={go} />
    </>
  );
}

/** Look up a pickup by its order number, the way a customer would at the door. */
export function TrackPickup({ s }: { s: LedgerState }) {
  const [q, setQ] = useState('');
  const t = q.trim().toUpperCase().replace(/^#/, '');
  const hit = t.length >= 3 ? Object.values(s.orders).find((o) => o.channel === 'web' && o.number.toUpperCase().replace(/^#/, '') === t) : undefined;
  return (
    <div className="stack" style={{ gap: 6 }}>
      <label className="field">
        Check a pickup
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Order number" autoComplete="off" inputMode="text" />
      </label>
      {t.length >= 3 &&
        (hit ? (
          <div className="spread small" aria-live="polite">
            <span>
              <b className="num">{hit.number}</b> · {hit.lines.reduce((n, l) => n + l.qty, 0)} item{hit.lines.reduce((n, l) => n + l.qty, 0) === 1 ? '' : 's'} · {fmtTime(hit.createdAt)}
            </span>
            {orderLabel(hit)}
          </div>
        ) : (
          <span className="small muted" aria-live="polite">No website order with that number. Check the text we sent, or ask at the counter.</span>
        ))}
    </div>
  );
}
