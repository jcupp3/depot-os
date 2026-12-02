import { describe, expect, it } from 'vitest';
import { createOrder, findBySkuOrUpc, stockOf } from './ledger';
import { sampleLedger } from './sample';
import { buyCard, buyOffer, gradingUpside, marketFor, priceGaps } from './singles';
import { addCustomer, adjustCredit, checkIn, customerStats, payWithCredit, setMember } from './customers';

const at = '2026-11-24T18:00:00.000Z';

describe('singles and comps', () => {
  it('scales raw market price for condition and uses the grade for slabs', () => {
    const s = sampleLedger();
    const mew = findBySkuOrUpc(s, 'RAW-151-205')!; // LP, raw NM market 90.00
    expect(marketFor(s, mew.id)).toBe(7650);
    const slab = findBySkuOrUpc(s, 'SLB-PSA9-SKENES')!;
    expect(marketFor(s, slab.id)).toBe(23000);
  });

  it('finds a slab by its cert number', () => {
    const s = sampleLedger();
    expect(findBySkuOrUpc(s, '10000161')?.sku).toBe('SLB-PSA10-PRE-161');
  });

  it('flags singles priced well off market', () => {
    const s = sampleLedger();
    const gaps = priceGaps(s).map((g) => s.products[g.productId].sku);
    expect(gaps).toContain('RAW-SSP-238');
    expect(gaps).not.toContain('RAW-151-199');
  });

  it('spots raw cards worth grading', () => {
    const s = sampleLedger();
    expect(gradingUpside(s, findBySkuOrUpc(s, 'RAW-PRE-161')!.id)).toBeGreaterThan(50000);
    expect(gradingUpside(s, findBySkuOrUpc(s, 'RAW-151-205')!.id)).toBeUndefined(); // LP
  });

  it('buys a card for store credit with exact cost', () => {
    let s = sampleLedger();
    const c = addCustomer(s, { name: 'Seller', at });
    s = c.state;
    const offer = buyOffer(10000);
    expect(offer).toEqual({ cashCents: 6000, creditCents: 7500 });
    const r = buyCard(s, {
      card: { game: 'Pokémon', set: '151', number: '025/165', name: 'Pikachu', condition: 'NM' },
      kind: 'raw',
      category: 'Pokémon singles',
      shelfPriceCents: 9999,
      paidCents: offer.creditCents,
      pay: 'credit',
      customerId: c.customerId,
      at,
    });
    s = r.state;
    expect(stockOf(s, r.productId).available).toBe(1);
    expect(Object.values(s.batches).find((b) => b.productId === r.productId)?.unitCostCents).toBe(7500);
    expect(s.customers[c.customerId].creditCents).toBe(7500);
  });
});

describe('customers and the lounge', () => {
  it('checks members in once a day and refuses non-members', () => {
    let s = sampleLedger();
    const c = addCustomer(s, { name: 'New person', at });
    s = c.state;
    expect(() => checkIn(s, c.customerId, at)).toThrow(/isn't a lounge member/);
    s = setMember(s, c.customerId, true, at);
    s = checkIn(s, c.customerId, at);
    expect(() => checkIn(s, c.customerId, at)).toThrow(/already checked in/);
  });

  it('pays an order with store credit and refuses more than the balance', () => {
    let s = sampleLedger();
    const c = addCustomer(s, { name: 'Credit person', member: true, at });
    s = adjustCredit(c.state, c.customerId, 2000, at, 'trade-in');
    const tin = findBySkuOrUpc(s, 'PKM-ME-TIN')!;
    const o = createOrder(s, { channel: 'counter', at, memberId: c.customerId, lines: [{ productId: tin.id, qty: 1 }] });
    s = payWithCredit(o.state, o.orderId, c.customerId, at);
    expect(s.orders[o.orderId].status).toBe('paid');
    expect(s.customers[c.customerId].creditCents).toBe(2000 - tin.shelfPriceCents - Math.round(tin.shelfPriceCents * 0.07));
    expect(customerStats(s, c.customerId).orders).toBe(1);
    const box = findBySkuOrUpc(s, 'PKM-ME01-BB')!;
    const o2 = createOrder(s, { channel: 'counter', at, memberId: c.customerId, lines: [{ productId: box.id, qty: 1 }] });
    expect(() => payWithCredit(o2.state, o2.orderId, c.customerId, at)).toThrow(/only has/);
  });
});
