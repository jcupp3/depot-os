import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { sampleLedger } from '../ledger/sample';
import { emptyLedger } from '../ledger/ledger';
import { Home } from './Home';
import { EventCard, SiteFooter, heroHand, storeCounts, upcomingEvents } from './Polish';
import { onFirstLook } from '../ledger/slabBuyers';

const s = sampleLedger();
const noop = () => {};
describe('storefront polish', () => {
  it('home has the brand lockup, a hand of the top cards, live counts, the promise strip and icon tiles', () => {
    const html = renderToString(<Home s={s} go={noop} openSealed={noop} openSingle={noop} />);
    expect(html).toContain('role="group" aria-label="Top of the case"');
    const cardButtons = html.match(/<button\b[^>]*class="hand-card[^"]*"[^>]*>/g) ?? [];
    expect(cardButtons).toHaveLength(3);
    expect(cardButtons.every(tag => !tag.includes('role='))).toBe(true);
    for (const t of ['CARD DEPOT', 'lockup-tag', 'hand-card', 'stat-strip', 'ticker', 'tile-icon', 'data-reveal', 'foot-grid', 'Card payments run on North']) expect(html).toContain(t);
    expect(html).not.toContain('Square');
  });
  it('the hand never shows a slab on first look, and counts come from the shelf', () => {
    const at = new Date().toISOString();
    const hand = heroHand(s, at);
    expect(hand.length).toBe(3);
    expect(hand.some((p) => onFirstLook(s, p.id, at))).toBe(false);
    const c = storeCounts(s, at);
    expect(c.sealed).toBeGreaterThan(0);
    expect(c.slabs).toBeGreaterThan(0);
    expect(storeCounts(emptyLedger(), at)).toEqual({ slabs: 0, singles: 0, sealed: 0, events: 0 });
  });
  it('an empty shop drops the hand and the counts', () => {
    const html = renderToString(<Home s={emptyLedger()} go={noop} openSealed={noop} openSingle={noop} />);
    expect(html).not.toContain('hand-card');
    expect(html).not.toContain('stat-strip');
    expect(html).toContain('ticker');
  });
  it('home lists real events with a seat meter and a seat button', () => {
    const ev = upcomingEvents(s);
    expect(ev.length).toBeGreaterThan(0);
    const html = renderToString(<EventCard s={s} e={ev[0]} onSeat={noop} />);
    expect(html).toContain('seat-meter');
    expect(html).toMatch(/seats left|waitlist/);
    expect(renderToString(<Home s={s} go={noop} openSealed={noop} openSingle={noop} />)).toContain('Save a seat');
  });
  it('the footer has shop links and never the clinic address', () => {
    const html = renderToString(<SiteFooter go={noop} />);
    expect(html).toContain('Singles &amp; slabs');
    expect(html).toContain('carddepot412');
    expect(html).not.toContain('Wren');
  });
});
