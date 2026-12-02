// Storefront polish: the brand lockup, a fanned hand of the case's best cards, live counts that tick up,
// a strip of shop promises, icon tiles, event cards with a seat meter, a full footer and scroll reveals.
// Every number comes from the ledger. Motion is skipped for people who ask for reduced motion, and
// nothing is hidden until the browser shows it can animate, so the page reads fine with no script.
import { useEffect, useRef, type ReactNode } from 'react';
import { stockOf } from '../ledger/ledger';
import { seatsLeft } from '../ledger/events';
import { onFirstLook } from '../ledger/slabBuyers';
import { gradeLabel } from '../ledger/singles';
import type { LedgerState, Product, StoreEvent } from '../ledger/types';
import { Art, money } from '../ui';
import { prefersReducedMotion } from './BoxSpin';
import { STORE, addressLine, type ShopTab } from './storeInfo';

const canAnimate = () => typeof window !== 'undefined' && 'IntersectionObserver' in window && !prefersReducedMotion();

/** Sections marked data-reveal fade up as they scroll into view. Added only in a browser that can animate. */
export function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root || !canAnimate()) return;
    const els = [...root.querySelectorAll<HTMLElement>('[data-reveal]')];
    const vh = window.innerHeight || 800;
    const io = new IntersectionObserver(
      (list) => {
        for (const x of list)
          if (x.isIntersecting) {
            x.target.classList.add('in');
            io.unobserve(x.target);
          }
      },
      { rootMargin: '0px 0px -8% 0px' },
    );
    for (const el of els) {
      if (el.classList.contains('in') || el.getBoundingClientRect().top < vh) continue; // already shown or on screen: leave it be
      el.classList.add('reveal');
      io.observe(el);
    }
    return () => io.disconnect();
  }, []);
  return ref;
}

/** A number that counts up once it's on screen. Shows the real number with no script or reduced motion. */
export function CountUp({ n, ms = 900 }: { n: number; ms?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !canAnimate() || n <= 0) return;
    let raf = 0;
    const io = new IntersectionObserver((list) => {
      if (!list.some((x) => x.isIntersecting)) return;
      io.disconnect();
      const t0 = performance.now();
      const tick = (t: number) => {
        const k = Math.min(1, (t - t0) / ms);
        el.textContent = String(Math.round(n * (1 - Math.pow(1 - k, 3))));
        if (k < 1) raf = requestAnimationFrame(tick);
      };
      el.textContent = '0';
      raf = requestAnimationFrame(tick);
    });
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [n, ms]);
  return (
    <span ref={ref} className="num">
      {n}
    </span>
  );
}

/** The case's three priciest cards on hand, for the hero's fanned hand. Slabs on first look stay out. */
export function heroHand(s: LedgerState, at = new Date().toISOString()): Product[] {
  return Object.values(s.products)
    .filter((p) => p.kind !== 'sealed' && p.active && stockOf(s, p.id).available > 0 && !onFirstLook(s, p.id, at))
    .sort((a, b) => b.shelfPriceCents - a.shelfPriceCents)
    .slice(0, 3);
}

export function BrandLockup({ sub = true }: { sub?: boolean } = {}) {
  return (
    <span className="lockup" aria-label={STORE.name}>
      <span className="lockup-word" aria-hidden="true">
        CARD DEPOT
      </span>
      <span className="lockup-tag" aria-hidden="true">
        412
      </span>
      {sub && <span className="lockup-sub">Pittsburgh's card shop</span>}
    </span>
  );
}

export function HeroHand({ s, onOpen }: { s: LedgerState; onOpen: (pid: string) => void }) {
  const hand = heroHand(s);
  if (hand.length === 0) return null;
  // Middle card is the priciest.
  const order = hand.length === 3 ? [hand[1], hand[0], hand[2]] : hand;
  return (
    <div className="hand" role="list" aria-label="Top of the case">
      {order.map((p, i) => (
        <button key={p.id} role="listitem" className={`hand-card h${i} ${order.length === 3 && i === 1 ? 'lead' : ''}`} onClick={() => onOpen(p.id)}>
          <span className="hand-art">
            <Art p={p} size={120} />
          </span>
          <span className="hand-meta">
            <b>{gradeLabel(p.card) || 'Raw'}</b>
            <span className="num">{money(p.shelfPriceCents)}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

/** Live counts from the ledger. Zero counts drop out. */
export function storeCounts(s: LedgerState, at = new Date().toISOString()) {
  const live = Object.values(s.products).filter((p) => p.active && !p.ticketFor && stockOf(s, p.id).available > 0);
  const soon = new Date(Date.parse(at) + 14 * 86_400_000).toISOString();
  return {
    slabs: live.filter((p) => p.kind === 'graded' && !onFirstLook(s, p.id, at)).length,
    singles: live.filter((p) => p.kind !== 'sealed' && p.kind !== 'graded').length,
    sealed: live.filter((p) => p.kind === 'sealed' && p.category !== 'Supplies').length,
    events: Object.values(s.events ?? {}).filter((e) => e.status === 'planned' && e.startsAt >= at && e.startsAt <= soon).length,
  };
}

export function StatStrip({ s }: { s: LedgerState }) {
  const c = storeCounts(s);
  const cells: [number, string][] = [
    [c.sealed, 'sealed items on the shelf'],
    [c.slabs, 'graded slabs in the case'],
    [c.singles, 'raw singles priced'],
    [c.events, 'events in the next two weeks'],
  ];
  const shown = cells.filter(([n]) => n > 0);
  if (shown.length === 0) return null;
  return (
    <dl className="stat-strip">
      {shown.map(([n, label]) => (
        <div key={label}>
          <dt>
            <CountUp n={n} />
          </dt>
          <dd>{label}</dd>
        </div>
      ))}
    </dl>
  );
}

export function PromiseTicker({ memberPct }: { memberPct: number }) {
  const items = [
    'Live shelf counts',
    'Pay online, pick up at the counter',
    'Cash or store credit for your cards',
    'Table nights and prereleases',
    ...(memberPct > 0 ? [`Lounge members save ${memberPct}% on sealed`] : []),
    'Live on Whatnot',
  ];
  const row = (hidden: boolean) => (
    <ul aria-hidden={hidden || undefined}>
      {items.map((t) => (
        <li key={t}>{t}</li>
      ))}
    </ul>
  );
  return (
    <div className="ticker" aria-label="Shop promises">
      <div className="ticker-track">
        {row(false)}
        {row(true)}
      </div>
    </div>
  );
}

const ICONS: Record<string, ReactNode> = {
  sealed: <path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8" />,
  singles: (
    <>
      <rect x="6" y="3" width="12" height="18" rx="2" />
      <path d="M9 8h6M9 12h6M9 16h3" />
    </>
  ),
  sell: (
    <>
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <circle cx="12" cy="12" r="2.6" />
    </>
  ),
  events: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
  drops: <path d="M12 3v3M12 18v3M3 12h3M18 12h3M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z" />,
  lounge: <path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z" />,
};

export function ShopTiles({ go, memberPct }: { go: (t: ShopTab) => void; memberPct: number }) {
  const tiles: [ShopTab, string, string][] = [
    ['sealed', 'Sealed', 'Boxes, bundles, ETBs and wax'],
    ['singles', 'Singles & slabs', 'The exact card, with market price'],
    ['drops', 'Drops', 'Release dates and restocks near you'],
    ['sell', 'Sell to us', 'Cash or store credit for your cards'],
    ['events', 'Shows & events', 'Whatnot streams and table nights'],
    ['lounge', 'The Lounge', memberPct ? `${memberPct}% off sealed for members` : 'Member perks and lounge'],
  ];
  return (
    <nav className="home-tiles" aria-label="Shop by">
      {tiles.map(([k, title, sub]) => (
        <button key={k} className={`tile-${k}`} onClick={() => go(k)}>
          <svg className="tile-icon" viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
            {ICONS[k]}
          </svg>
          <b>{title}</b>
          <span>{sub}</span>
        </button>
      ))}
    </nav>
  );
}

const dayParts = (iso: string) => {
  // A bare date (YYYY-MM-DD) is a calendar day, so read it as written, not shifted to local time.
  const dateOnly = iso.length === 10;
  const d = new Date(dateOnly ? `${iso}T12:00:00Z` : iso);
  const tz = dateOnly ? { timeZone: 'UTC' } : {};
  return {
    dow: d.toLocaleDateString('en-US', { weekday: 'short', ...tz }),
    day: d.toLocaleDateString('en-US', { day: 'numeric', ...tz }),
    mon: d.toLocaleDateString('en-US', { month: 'short', ...tz }),
    time: d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', ...tz }),
  };
};

/** The one date badge the shop uses everywhere: a coloured band, a big line and a small line. */
export function Cal({ band, big, small, tone }: { band: string; big: string; small?: string; tone?: 'live' | 'weekly' }) {
  return (
    <span className={`cal${tone ? ` cal-${tone}` : ''}`} aria-hidden="true">
      <span className="cal-mon">{band}</span>
      <span className="cal-day">{big}</span>
      {small && <span className="cal-dow">{small}</span>}
    </span>
  );
}

export const calFor = (iso: string) => {
  const d = dayParts(iso);
  return { band: d.mon, big: d.day, small: d.dow };
};

/** Upcoming table events, soonest first. */
export function upcomingEvents(s: LedgerState, at = new Date().toISOString(), n = 2): StoreEvent[] {
  return Object.values(s.events ?? {})
    .filter((e) => e.status === 'planned' && e.startsAt >= at)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .slice(0, n);
}

export function EventCard({ s, e, onSeat }: { s: LedgerState; e: StoreEvent; onSeat: () => void }) {
  const left = seatsLeft(s, e);
  const taken = Math.max(0, e.seats - left);
  const d = dayParts(e.startsAt);
  const pct = e.seats ? Math.round((taken / e.seats) * 100) : 0;
  return (
    <div className="panel event-card">
      <Cal {...calFor(e.startsAt)} />
      <div className="grow stack" style={{ gap: 6 }}>
        <span className="eyebrow">{e.game}</span>
        <b className="event-name">{e.name}</b>
        <span className="small muted">
          {d.dow} {d.mon} {d.day}, {d.time} · {e.feeCents ? money(e.feeCents) : 'Free'}
          {e.memberFeeCents !== undefined && e.memberFeeCents < e.feeCents ? `, members ${money(e.memberFeeCents)}` : ''}
        </span>
        <div className="seat-meter" role="img" aria-label={`${left} of ${e.seats} seats left`}>
          <span style={{ width: `${pct}%` }} className={left <= Math.ceil(e.seats * 0.2) ? 'hot' : undefined} />
        </div>
        <div className="spread small">
          <span className={left === 0 ? 'bad-text' : left <= Math.ceil(e.seats * 0.2) ? 'warn-text' : 'muted'}>{left === 0 ? 'Full, waitlist open' : `${left} seats left`}</span>
          <button className="btn small" onClick={onSeat}>
            {left === 0 ? 'Join the waitlist' : 'Save a seat'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function SiteFooter({ go }: { go?: (t: ShopTab) => void }) {
  const links: [ShopTab, string][] = [
    ['sealed', 'Sealed'],
    ['singles', 'Singles & slabs'],
    ['drops', 'Drops'],
    ['sell', 'Sell to us'],
    ['events', 'Events'],
    ['lounge', 'The Lounge'],
  ];
  return (
    <footer className="site-foot">
      <div className="wrap foot-grid">
        <div className="stack" style={{ gap: 6 }}>
          <BrandLockup />
          <span>Sealed, singles, slabs and events. Stock counts are live.</span>
        </div>
        {go && (
          <nav className="stack" style={{ gap: 4 }} aria-label="Shop">
            <b>Shop</b>
            {links.map(([k, label]) => (
              <button key={k} className="foot-link" onClick={() => go(k)}>
                {label}
              </button>
            ))}
          </nav>
        )}
        <div className="stack" style={{ gap: 4 }}>
          <b>Visit</b>
          <span>{STORE.name}</span>
          <span>{addressLine()}</span>
          <span>Pickup at the counter</span>
        </div>
        <div className="stack" style={{ gap: 4 }}>
          <b>Follow</b>
          <span>Instagram @{STORE.instagram}</span>
          <span>Whatnot {STORE.whatnot.join(' and ')}</span>
        </div>
      </div>
      <div className="wrap foot-base small">Card payments run on North.</div>
    </footer>
  );
}
