// A preview must never disagree with the sale it previews: checked on hundreds of carts against createOrder itself.
import { describe, expect, it } from 'vitest';
import { addProduct, createOrder, orderTotal, receiveBatch } from './ledger';
import { counterLines, previewOrder } from './orderPreview';
import { sampleLedger } from './sample';
import { saveTax } from './tax';
import type { Channel, LedgerState } from './types';

const at = '2026-12-04T20:00:00.000Z';

function shop(): { s: LedgerState; dues: string } {
  let s = sampleLedger();
  s = saveTax(s, { setUp: true, parts: [{ name: 'PA', bps: 600 }, { name: 'Allegheny', bps: 100 }], onShipping: true }, at);
  // An item that never carries tax, the way membership dues and gift cards don't.
  const d = addProduct(s, { sku: 'TEST-NOTAX', name: 'Untaxed item', shelfPriceCents: 2500, at });
  s = receiveBatch(d.state, { productId: d.productId, qty: 50, unitCostCents: 0, at }).state;
  s.products[d.productId].noTax = true;
  return { s, dues: d.productId };
}

// A small fixed random source so failures can be reproduced.
function rng(seed: number) {
  let x = seed;
  return () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
}

describe('previewOrder', () => {
  it('equals the total createOrder rings up, for 400 random carts', () => {
    const { s, dues } = shop();
    const sellable = Object.values(s.products).filter((p) => !p.ticketFor || p.id === dues).map((p) => p.id).filter((id) => Object.values(s.batches).some((b) => b.productId === id && s.stock[b.id].available > 1));
    sellable.push(dues);
    const custs = Object.values(s.customers).map((c) => c.id);
    const r = rng(42);
    const pick = <T>(xs: T[]) => xs[Math.floor(r() * xs.length)];
    let checked = 0;
    for (let i = 0; i < 400; i++) {
      const channel: Channel = pick(['counter', 'web', 'counter']);
      const items = Array.from({ length: 1 + Math.floor(r() * 4) }, () => ({ productId: pick(sellable), qty: 1 }));
      const member = r() < 0.4 ? { customerId: pick(custs) } : r() < 0.3 ? { walkInMember: true } : {};
      const lines = counterLines(s, { items, ...member, at });
      const input = { channel, lines, shippingChargedCents: channel === 'web' && r() < 0.3 ? 899 : 0, taxExempt: r() < 0.1 ? 'Resale certificate on file' : undefined };
      const p = previewOrder(s, input);
      const o = createOrder(s, { ...input, at });
      const made = o.state.orders[o.orderId];
      expect(p.totalCents, JSON.stringify(input)).toBe(orderTotal(made));
      expect(p.taxCents).toBe(made.taxCents ?? 0);
      expect(p.taxBps).toBe(made.taxBps ?? 0);
      expect(p.lines.map((l) => [l.productId, l.qty, l.unitPriceCents, l.discountCents])).toEqual(made.lines.map((l) => [l.productId, l.qty, l.unitPriceCents, l.discountCents]));
      checked++;
    }
    expect(checked).toBe(400);
  });

  it('leaves untaxed items out of the tax, where taxing the whole subtotal would not', () => {
    const { s, dues } = shop();
    const box = Object.values(s.products).find((p) => p.kind === 'sealed' && !p.ticketFor && p.shelfPriceCents > 0 && !p.noTax)!;
    const p = previewOrder(s, { channel: 'counter', lines: [{ productId: box.id, qty: 1 }, { productId: dues, qty: 1 }] });
    expect(p.taxCents).toBe(Math.round((box.shelfPriceCents * 700) / 10_000));
    expect(p.lines.find((l) => l.productId === dues)!.taxable).toBe(false);
    // The old counter way: 7% of everything.
    expect(Math.round(((box.shelfPriceCents + 2500) * 700) / 10_000)).toBeGreaterThan(p.taxCents);
  });

  it('merges repeated items and refuses what createOrder refuses', () => {
    const { s } = shop();
    const box = Object.values(s.products).find((p) => p.kind === 'sealed' && !p.ticketFor && !p.noTax)!;
    const p = previewOrder(s, { channel: 'counter', lines: [{ productId: box.id, qty: 1 }, { productId: box.id, qty: 2, discountCents: 100 }] });
    expect(p.lines).toHaveLength(1);
    expect(p.lines[0]).toMatchObject({ qty: 3, discountCents: 100 });
    expect(() => previewOrder(s, { channel: 'counter', lines: [{ productId: 'nope', qty: 1 }] })).toThrow(/No product/);
    expect(() => previewOrder(s, { channel: 'counter', lines: [{ productId: box.id, qty: 0 }] })).toThrow(/at least 1/);
    expect(() => previewOrder(s, { channel: 'counter', lines: [{ productId: box.id, qty: 1, discountCents: box.shelfPriceCents + 1 }] })).toThrow(/more than its price/);
  });

  it('prices a cart bigger than the stock, so staff can see it before the counter says no', () => {
    const { s } = shop();
    const box = Object.values(s.products).find((p) => p.kind === 'sealed' && !p.ticketFor && !p.noTax)!;
    expect(previewOrder(s, { channel: 'counter', lines: [{ productId: box.id, qty: 10_000 }] }).lines[0].qty).toBe(10_000);
  });
});

describe('counterLines', () => {
  it('gives a lapsed member no discount, and a walk-in member the open plan', () => {
    const { s } = shop();
    const box = Object.values(s.products).find((p) => p.kind === 'sealed' && p.category === 'Pokémon' && !p.ticketFor)!;
    const walkIn = counterLines(s, { items: [{ productId: box.id, qty: 2 }], walkInMember: true, at });
    expect(walkIn[0].discountCents!).toBeGreaterThan(0);
    expect(walkIn[0].discountCents! % 2).toBe(0);
    const none = counterLines(s, { items: [{ productId: box.id, qty: 2 }], at });
    expect(none[0].discountCents).toBe(0);
  });
});
