import { describe, expect, test } from 'vitest';
import { renderToString } from 'react-dom/server';
import { sampleLedger } from './sample';
import { findDeals, type Listing } from './dealFinder';
import { sampleListings } from './dealSample';
import { callAction } from './assist';
import { DealFinder } from '../office/DealFinder';

const at = new Date().toISOString();
const base = (over: Partial<Listing>): Listing => ({ id: 'x', title: 't', source: 'sample', kind: 'buy_now', priceCents: 1000, shippingCents: 0, fetchedAt: at, card: { name: 'Nobody Card' }, ...over });

describe('deal finder', () => {
  const s = sampleLedger();
  const rows = findDeals(s, sampleListings(s, at), at);
  test('sample listings show each kind of result and tie in the slab list', () => {
    const v = new Set(rows.map((r) => r.verdict));
    for (const k of ['deal', 'fair', 'over', 'unknown']) expect(v.has(k as never)).toBe(true);
    const um = rows.find((r) => r.listing.card.name === 'Umbreon ex' && r.listing.card.grader)!;
    expect(um.buyers.map((b) => b.name)).toContain('Marcus T.');
    expect(rows.every((r) => r.flags.includes('Sample listing'))).toBe(true);
  });
  test('no number is made up: unknown cards and BGS slabs get no market price', () => {
    expect(findDeals(s, [base({})], at)[0].verdict).toBe('unknown');
    const bgs = rows.find((r) => r.listing.card.grader === 'BGS')!;
    expect(bgs.marketCents).toBeUndefined();
  });
  test('stale and ended listings are flagged, and stale deals sort after fresh ones', () => {
    const stale = rows.find((r) => r.stale)!;
    expect(stale.flags.join(' ')).toContain('24 hours');
    const firstStale = rows.findIndex((r) => r.stale);
    const lastFreshDeal = rows.map((r, i) => (r.verdict === 'deal' && !r.stale ? i : -1)).reduce((a, b) => Math.max(a, b));
    expect(firstStale).toBeGreaterThan(lastFreshDeal);
    const ended = findDeals(s, [{ ...sampleListings(s, at)[0], endsAt: new Date(Date.parse(at) - 1000).toISOString() }], at)[0];
    expect(ended.verdict).toBe('unknown');
    expect(ended.flags).toContain('Listing has ended');
  });
  test('the threshold moves what counts as a deal', () => {
    const strict = findDeals(s, sampleListings(s, at), at, 0.5).filter((r) => r.verdict === 'deal').length;
    expect(strict).toBeLessThan(rows.filter((r) => r.verdict === 'deal').length);
  });
  test('assistants can read it and nothing changes', () => {
    const r = callAction(s, { name: 'find_deals', by: 'Dot', at });
    expect(r.state.products).toEqual(s.products);
    expect(r.state.orders).toEqual(s.orders);
  });
  test('the screen shows the listings, verdicts and the read-only note', () => {
    const html = renderToString(<DealFinder s={s} />).replace(/&#x27;/g, "'");
    for (const t of ['Deal finder', 'Sample listings', 'Nothing is bid on or bought', 'On the slab list', 'No market price']) expect(html).toContain(t);
  });
});
