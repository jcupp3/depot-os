import { describe, expect, it } from 'vitest';
import { addProduct, createOrder, emptyLedger, receiveBatch, recordPayment, recordReturn } from './ledger';
import { receiptFor, receiptText, type ReceiptShop } from './receipt';
import { issueGiftCard, payOrder } from './storeMoney';

const AT = '2026-11-24T15:00:00.000Z';
const SHOP: ReceiptShop = {
  name: 'Card Depot 412',
  address: 'Address coming soon',
  phone: 'Phone coming soon',
  footer: 'Instagram @carddepot412',
};

function shop() {
  let s = emptyLedger();
  const a = addProduct(s, {
    sku: 'ETB',
    name: 'Elite Trainer Box',
    kind: 'sealed',
    shelfPriceCents: 5999,
    at: AT,
  });
  s = receiveBatch(a.state, {
    productId: a.productId,
    qty: 5,
    unitCostCents: 4000,
    at: AT,
  }).state;
  const b = addProduct(s, {
    sku: 'SLV',
    name: 'Card sleeves, 100 pack',
    kind: 'sealed',
    shelfPriceCents: 1000,
    at: AT,
  });
  s = receiveBatch(b.state, {
    productId: b.productId,
    qty: 20,
    unitCostCents: 300,
    at: AT,
  }).state;
  return { s, etb: a.productId, slv: b.productId };
}

describe('receipts', () => {
  it('lists what was bought, the discount, tax and every way it was paid, adding up to the total', () => {
    const { s: s0, etb, slv } = shop();
    const g = issueGiftCard(s0, { amountCents: 2000, soldVia: 'cash', at: AT });
    const o = createOrder(g.state, {
      channel: 'counter',
      at: AT,
      customerName: 'Marcus T.',
      lines: [
        { productId: etb, qty: 1, discountCents: 600 },
        { productId: slv, qty: 2 },
      ],
    });
    const s = payOrder(o.state, {
      orderId: o.orderId,
      gift: { code: g.code, cents: 2000 },
      rest: { processor: 'north', transactionId: 'txn_00012345' },
      at: AT,
    });
    const r = receiptFor(s, o.orderId, SHOP);
    expect(r.warning).toBeUndefined();
    expect(r.lines).toEqual([
      {
        name: 'Elite Trainer Box',
        qty: 1,
        unitCents: 5999,
        discountCents: 600,
        totalCents: 5399,
      },
      {
        name: 'Card sleeves, 100 pack',
        qty: 2,
        unitCents: 1000,
        discountCents: 0,
        totalCents: 2000,
      },
    ]);
    expect(r.subtotalCents - r.discountCents + r.shippingCents + r.tax.cents).toBe(r.totalCents);
    expect(r.paid.reduce((n, p) => n + p.cents, 0)).toBe(r.totalCents);
    expect(r.paid[0].label).toBe(`Gift card ending ${g.code.slice(-4)}`);
    expect(r.paid[1].label).toBe('Card, North ref 012345');
    const text = receiptText(r);
    for (const line of text.split('\n')) expect(line.length).toBeLessThanOrEqual(40);
    expect(text).toContain('Order ');
    expect(text).toContain('2 x Card sleeves, 100 pack');
    expect(text).toContain('Customer: Marcus T.');
    expect(text).toMatch(/Total\s+\$/);
  });

  it('marks an unpaid order and a test sale so nobody takes it for a paid receipt', () => {
    const { s: s0, etb } = shop();
    const o = createOrder(s0, {
      channel: 'counter',
      at: AT,
      lines: [{ productId: etb, qty: 1 }],
    });
    expect(receiptFor(o.state, o.orderId, SHOP).warning).toMatch(/Not paid/);
    const t = recordPayment(o.state, o.orderId, {
      processor: 'test',
      amountCents: 5999 + (o.state.orders[o.orderId].taxCents ?? 0),
      tipCents: 0,
      at: AT,
    });
    expect(receiptText(receiptFor(t, o.orderId, SHOP)).split('\n')[0]).toBe('Test sale. No card was charged.');
  });

  it('shows returns made since the sale', () => {
    const { s: s0, slv } = shop();
    const o = createOrder(s0, {
      channel: 'counter',
      at: AT,
      lines: [{ productId: slv, qty: 3 }],
    });
    const paid = recordPayment(o.state, o.orderId, {
      processor: 'cash',
      amountCents: 3000,
      tipCents: 0,
      at: AT,
    });
    const back = recordReturn(paid, {
      orderId: o.orderId,
      at: '2026-11-25T15:00:00.000Z',
      lines: [{ productId: slv, qty: 1, refundCents: 1000 }],
      reason: 'changed mind',
    }).state;
    const r = receiptFor(back, o.orderId, SHOP);
    expect(r.returns).toEqual([{ at: '2026-11-25T15:00:00.000Z', cents: 1000, items: 1 }]);
    expect(receiptText(r)).toContain('Returned 1 item');
  });

  it('refuses an order that does not exist', () => {
    expect(() => receiptFor(emptyLedger(), 'nope', SHOP)).toThrow(/No such order/);
  });
});
