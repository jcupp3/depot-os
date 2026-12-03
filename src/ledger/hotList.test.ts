import { describe, expect, it } from 'vitest';
import { hotList } from './hotList';
import { addProduct, emptyLedger, receiveBatch } from './ledger';
import { sampleLedger } from './sample';
import { addSlabWant } from './slabBuyers';
import { addCustomer } from './customers';
import { CompSale, LedgerState } from './types';

const AT = '2026-12-03T17:00:00.000Z';
const daysAgo = (n: number) => new Date(Date.parse(AT) - n * 86_400_000).toISOString();
const sale = (n: number, priceCents: number, grade = 'Raw NM'): CompSale => ({ at: daysAgo(n), priceCents, venue: 'eBay sold', grade });

function raw(s: LedgerState, name: string, sales: CompSale[], comps: { rawCents?: number; psa10Cents?: number } = {}, qty = 1) {
  const r = addProduct(s, {
    sku: name,
    name,
    category: 'Pokémon singles',
    kind: 'raw',
    shelfPriceCents: 10000,
    card: { game: 'Pokémon', set: 'Test', number: '1', name, condition: 'NM' },
    at: daysAgo(90),
  });
  let next = r.state;
  if (qty) next = receiveBatch(next, { productId: r.productId, qty, unitCostCents: 5000, at: daysAgo(80), supplier: 'Test' }).state;
  next.comps[r.productId] = { ...comps, sales, source: 'Test prices', updatedAt: AT };
  return { s: next, id: r.productId };
}

describe('hot list', () => {
  it('lists a card whose recent sales moved 10% or more against the weeks before', () => {
    let s = emptyLedger();
    ({ s } = raw(s, 'Up Card', [sale(2, 13000), sale(5, 12600), sale(20, 10000), sale(30, 10400)]));
    ({ s } = raw(s, 'Flat Card', [sale(2, 10100), sale(5, 9900), sale(20, 10000), sale(30, 10000)]));
    ({ s } = raw(s, 'Down Card', [sale(1, 8000), sale(3, 8200), sale(25, 10000), sale(40, 10200)]));
    const h = hotList(s, AT);
    expect(h.rising.map((m) => m.name)).toEqual(['Up Card']);
    expect(h.rising[0].recentCents).toBe(12800);
    expect(h.rising[0].earlierCents).toBe(10200);
    expect(h.falling.map((m) => m.name)).toEqual(['Down Card']);
    expect(h.sources).toEqual(['Test prices']);
  });

  it('needs two sales on each side and ignores other grades and sales older than 60 days', () => {
    let s = emptyLedger();
    ({ s } = raw(s, 'Thin', [sale(2, 20000), sale(20, 10000), sale(30, 10000)]));
    ({ s } = raw(s, 'Old', [sale(2, 20000), sale(4, 20000), sale(70, 10000), sale(80, 10000)]));
    ({ s } = raw(s, 'Slab sales only moved', [
      sale(2, 10000),
      sale(4, 10000),
      sale(20, 10000),
      sale(30, 10000),
      sale(2, 90000, 'PSA 10'),
      sale(3, 90000, 'PSA 10'),
      sale(20, 50000, 'PSA 10'),
      sale(30, 50000, 'PSA 10'),
    ]));
    const h = hotList(s, AT);
    expect(h.rising).toEqual([]);
    expect(h.falling).toEqual([]);
  });

  it('flags raw near-mint cards in stock where a PSA 10 clears raw plus the fee by $75 or more', () => {
    let s = emptyLedger();
    ({ s } = raw(s, 'Big Gap', [], { rawCents: 10000, psa10Cents: 30000 }));
    ({ s } = raw(s, 'Small Gap', [], { rawCents: 10000, psa10Cents: 18000 }));
    ({ s } = raw(s, 'Sold Out', [], { rawCents: 10000, psa10Cents: 30000 }, 0));
    const h = hotList(s, AT);
    expect(h.grading.map((g) => g.name)).toEqual(['Big Gap']);
    expect(h.grading[0].upsideCents).toBe(30000 - 10000 - 2499);
  });

  it('groups customer asks by card and points to stock that would fill them', () => {
    let s = emptyLedger();
    const a = addCustomer(s, { name: 'A', contact: '412-555-0001', at: AT });
    const b = addCustomer(a.state, { name: 'B', contact: '412-555-0002', at: AT });
    s = b.state;
    s = addSlabWant(s, { customerId: a.customerId, card: 'Umbreon', minGrade: 9, maxCents: 150000, at: daysAgo(20) }).state;
    s = addSlabWant(s, { customerId: b.customerId, card: 'umbreon', minGrade: 9, maxCents: 200000, at: daysAgo(10) }).state;
    s.wants.push({ id: 'w1', at: daysAgo(5), contact: '412-555-0003', text: 'Gengar' });
    s.wants.push({ id: 'w2', at: daysAgo(4), contact: '412-555-0004', text: 'Mew', notifiedAt: daysAgo(1) });
    const h = hotList(s, AT);
    expect(h.asks.map((x) => [x.key, x.people, x.maxCents])).toEqual([
      ['umbreon', 2, 200000],
      ['gengar', 1, undefined],
    ]);
    expect(h.asks[0].inStock).toEqual([]);
  });

  it('marks the sample movers and still matches asks to stock in the demo', () => {
    const s = sampleLedger();
    const h = hotList(s);
    expect(h.rising.length).toBeGreaterThan(0);
    expect(h.rising.some((m) => m.name === 'Paul Skenes' && m.asked > 0)).toBe(true);
    expect(h.falling.map((m) => m.name)).toContain('Mew ex');
    expect(h.grading.map((g) => g.name)).toContain('Charizard ex');
    expect(h.sources).toEqual(['Sample prices (demo)']);
    expect(h.asks.find((x) => x.key === 'umbreon')?.inStock.length).toBe(1);
  });
});
