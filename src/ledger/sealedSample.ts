// Made-up sealed sports listings, sold prices and release news for the demo. Prices are set off the
// sample shop's own shelf prices so the demo shows each kind of result. No real seller, listing,
// sale or link, and the release dates are not real dates.
import type { SealedListing, SealedSold } from './sealedDeals';
import type { Release } from './showDesk';
import type { LedgerState } from './types';

const hr = (at: string, h: number) => new Date(Date.parse(at) - h * 3_600_000).toISOString();
const shelf = (s: LedgerState, sku: string, fallback: number) => Object.values(s.products).find((p) => p.sku === sku)?.shelfPriceCents || fallback;
const r99 = (cents: number) => Math.round(cents / 100) * 100 - 1;

/** Recent sold prices, a few per box, around a set share of the sample shelf price. */
export function sampleSealedSold(s: LedgerState, at = new Date().toISOString()): SealedSold[] {
  const spread = [1.03, 0.98, 1.0, 0.96, 1.02];
  const venues = ['eBay sold', 'Whatnot', 'eBay sold', 'COMC', 'eBay sold'];
  const out: SealedSold[] = [];
  const add = (sku: string, fallback: number, k: number, n = 5) => {
    const base = shelf(s, sku, fallback) * k;
    for (let i = 0; i < n; i++) out.push({ sku, at: hr(at, 20 + i * 70), priceCents: Math.round((base * spread[i]) / 100) * 100, venue: venues[i], source: 'sample' });
  };
  add('FB-26-TCHR-HOB', 29999, 0.95);
  add('BB-25-TCHR-HOB', 27999, 0.91);
  add('HK-UD-S1-HOB', 18999, 0.94, 4);
  add('BK-PRZ-BLST', 4999, 0.92);
  add('HK-UD-S1-CASE', 219999, 0.93, 2);
  return out;
}

export function sampleSealedListings(s: LedgerState, at = new Date().toISOString()): SealedListing[] {
  const later = (h: number) => new Date(Date.parse(at) + h * 3_600_000).toISOString();
  const fb = shelf(s, 'FB-26-TCHR-HOB', 29999);
  const bb = shelf(s, 'BB-25-TCHR-HOB', 27999);
  const hk = shelf(s, 'HK-UD-S1-HOB', 18999);
  const bk = shelf(s, 'BK-PRZ-BLST', 4999);
  let n = 0;
  const id = () => `sld_${++n}`;
  return [
    {
      id: id(), source: 'sample', kind: 'buy_now', title: '2026 Topps Chrome Football Hobby Box factory sealed', fetchedAt: hr(at, 2),
      priceCents: r99(fb * 0.74), shippingCents: 1000, boxes: 1, sku: 'FB-26-TCHR-HOB', seller: { feedback: 3120, pct: 99.9 }, wrapPhotos: true,
    },
    {
      id: id(), source: 'sample', kind: 'buy_now', title: '2025 Topps Chrome Baseball Hobby Case (12 boxes) case fresh', fetchedAt: hr(at, 3),
      priceCents: r99(bb * 0.72 * 12), shippingCents: 3500, boxes: 12, sku: 'BB-25-TCHR-HOB', seller: { feedback: 1840, pct: 99.7 }, wrapPhotos: true,
    },
    {
      id: id(), source: 'sample', kind: 'auction', title: '2026 Topps Chrome Football Hobby Box sealed', fetchedAt: hr(at, 1), endsAt: later(6),
      priceCents: r99(fb * 0.56), shippingCents: 1000, boxes: 1, sku: 'FB-26-TCHR-HOB', seller: { feedback: 640, pct: 99.4 }, wrapPhotos: true,
    },
    {
      id: id(), source: 'sample', kind: 'buy_now', title: '2025-26 Upper Deck Series 1 Hockey Hobby Case 12 boxes', fetchedAt: hr(at, 4),
      priceCents: r99(hk * 0.83 * 12), shippingCents: 0, boxes: 12, sku: 'HK-UD-S1-CASE', seller: { feedback: 905, pct: 100 }, wrapPhotos: true,
    },
    {
      id: id(), source: 'sample', kind: 'buy_now', title: 'Panini Prizm Basketball Blaster lot of 10, no shrink', fetchedAt: hr(at, 2),
      priceCents: r99(bk * 0.58 * 10), shippingCents: 1500, boxes: 10, sku: 'BK-PRZ-BLST', seller: { feedback: 31, pct: 100 }, wrapPhotos: false,
    },
    {
      id: id(), source: 'sample', kind: 'buy_now', title: '2026 Topps Chrome Football Hobby Box', fetchedAt: hr(at, 5),
      priceCents: r99(fb * 0.9), shippingCents: 0, boxes: 1, sku: 'FB-26-TCHR-HOB', seller: { feedback: 210, pct: 96.8 }, wrapPhotos: true,
    },
    {
      id: id(), source: 'sample', kind: 'buy_now', title: '2025 Topps Chrome Baseball Hobby Box', fetchedAt: hr(at, 6),
      priceCents: r99(bb * 1.02), shippingCents: 1500, boxes: 1, sku: 'BB-25-TCHR-HOB', seller: { feedback: 5200, pct: 99.8 }, wrapPhotos: true,
    },
    {
      id: id(), source: 'sample', kind: 'buy_now', title: '2026 Bowman Baseball Hobby Box', fetchedAt: hr(at, 3),
      priceCents: 24999, shippingCents: 1200, boxes: 1, seller: { feedback: 760, pct: 99.5 }, wrapPhotos: true,
    },
    {
      id: id(), source: 'sample', kind: 'buy_now', title: '2025-26 Upper Deck Series 1 Hockey Hobby Box', fetchedAt: hr(at, 30),
      priceCents: r99(hk * 0.78), shippingCents: 900, boxes: 1, sku: 'HK-UD-S1-HOB', seller: { feedback: 1200, pct: 99.6 }, wrapPhotos: true,
    },
  ];
}

const inDays = (days: number, from: number) => new Date(from + days * 86_400_000).toISOString().slice(0, 10);
const ago = (hours: number, from: number) => new Date(from - hours * 3_600_000).toISOString();

/** Sports release news for the restock list. Made up for the demo; a real feed passes the same shape. */
export function sampleSportsReleases(from = Date.now()): Release[] {
  return [
    { title: '2025-26 Panini Prizm Basketball Hobby Box (sample)', date: inDays(18, from), fetchedAt: ago(5, from), kind: 'announcement' },
    { title: '2026 Topps Series 1 Baseball Hobby Box (sample)', date: inDays(41, from), fetchedAt: ago(8, from), kind: 'announcement' },
    { title: '2026 Bowman Baseball Hobby Box (sample)', date: inDays(27, from), fetchedAt: ago(10, from), kind: 'announcement' },
    { title: '2025-26 Upper Deck Series 2 Hockey Hobby Box (sample)', date: inDays(52, from), fetchedAt: ago(70, from), kind: 'announcement' },
    { title: '2026 Topps Chrome Football Jumbo Box (sample)', date: inDays(33, from), fetchedAt: ago(4, from), kind: 'announcement' },
  ];
}
