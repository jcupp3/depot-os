// Made-up listings for the demo deal finder. Prices are set off the sample shop's own comps so the
// demo shows each kind of result. No real seller, listing or link.
import type { Listing } from './dealFinder';
import type { LedgerState } from './types';

export function sampleListings(s: LedgerState, at = new Date().toISOString()): Listing[] {
  const hr = (h: number) => new Date(Date.parse(at) - h * 3_600_000).toISOString();
  const later = (h: number) => new Date(Date.parse(at) + h * 3_600_000).toISOString();
  const comp = (name: string, grade?: '9' | '10') => {
    const p = Object.values(s.products).find((x) => x.card?.name === name && s.comps?.[x.id]);
    const c = p ? s.comps[p.id] : undefined;
    return (grade === '10' ? c?.psa10Cents : grade === '9' ? c?.psa9Cents : c?.rawCents) ?? 0;
  };
  const at$ = (cents: number, k: number, fallback: number) => (cents ? Math.round((cents * k) / 100) * 100 - 1 : fallback);
  let n = 0;
  const id = () => `smp_${++n}`;
  return [
    {
      id: id(), source: 'sample', kind: 'buy_now', title: 'PSA 10 Umbreon ex 161/131 Prismatic Evolutions', fetchedAt: hr(2),
      priceCents: at$(comp('Umbreon ex', '10'), 0.72, 139999), shippingCents: 1500, seller: { feedback: 2140, pct: 99.8 },
      card: { name: 'Umbreon ex', set: 'Prismatic Evolutions', number: '161/131', grader: 'PSA', grade: '10' },
    },
    {
      id: id(), source: 'sample', kind: 'buy_now', title: 'Charizard ex 199/165 SIR 151 PSA 10 GEM MINT', fetchedAt: hr(1),
      priceCents: at$(comp('Charizard ex', '10'), 0.74, 32999), shippingCents: 1200, seller: { feedback: 860, pct: 100 },
      card: { name: 'Charizard ex', set: '151', number: '199/165', grader: 'PSA', grade: '10' },
    },
    {
      id: id(), source: 'sample', kind: 'auction', title: '2024 Topps Chrome Paul Skenes RC PSA 9', fetchedAt: hr(3), endsAt: later(20),
      priceCents: at$(comp('Paul Skenes', '9'), 0.6, 6500), shippingCents: 500, seller: { feedback: 310, pct: 99.1 },
      card: { name: 'Paul Skenes', set: '2024 Topps Chrome', grader: 'PSA', grade: '9' },
    },
    {
      id: id(), source: 'sample', kind: 'buy_now', title: "Team Rocket's Mewtwo ex 231/182 NM raw", fetchedAt: hr(4),
      priceCents: at$(comp("Team Rocket's Mewtwo ex"), 0.92, 9999), shippingCents: 400, seller: { feedback: 95, pct: 98.9 },
      card: { name: "Team Rocket's Mewtwo ex", set: 'Destined Rivals', number: '231/182' },
    },
    {
      id: id(), source: 'sample', kind: 'buy_now', title: 'Umbreon ex 161/131 raw pack fresh', fetchedAt: hr(2),
      priceCents: at$(comp('Umbreon ex'), 1.18, 129999), shippingCents: 500, seller: { feedback: 12, pct: 100 },
      card: { name: 'Umbreon ex', set: 'Prismatic Evolutions', number: '161/131' },
    },
    {
      id: id(), source: 'sample', kind: 'buy_now', title: 'Charizard ex 199/165 BGS 9.5', fetchedAt: hr(5),
      priceCents: 27500, shippingCents: 1200, seller: { feedback: 4400, pct: 99.6 },
      card: { name: 'Charizard ex', set: '151', number: '199/165', grader: 'BGS', grade: '9.5' },
    },
    {
      id: id(), source: 'sample', kind: 'buy_now', title: 'PSA 10 Charizard ex 199/165 (read yesterday)', fetchedAt: hr(30),
      priceCents: at$(comp('Charizard ex', '10'), 0.7, 30999), shippingCents: 1500, seller: { feedback: 40, pct: 96.5 },
      card: { name: 'Charizard ex', set: '151', number: '199/165', grader: 'PSA', grade: '10' },
    },
  ];
}
