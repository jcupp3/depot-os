import { describe, expect, it } from 'vitest';
import { addProduct, createOrder, emptyLedger, orderTotal, receiveBatch, recordPayment, recordReturn, returnTotal, taxOn } from './ledger';
import { saveTax, taxPreview, taxReport } from './tax';
import { payWithCredit, addCustomer, adjustCredit, customerStats } from './customers';
import { daySheet } from './staff';
import type { LedgerState } from './types';

const at = '2026-11-20T15:00:00.000Z';
const later = '2026-11-21T15:00:00.000Z';

function shop(tax = true): { s: LedgerState; pid: string } {
  let s = emptyLedger();
  const p = addProduct(s, { sku: 'ETB', name: 'Elite Trainer Box', kind: 'sealed', shelfPriceCents: 5999, at });
  s = receiveBatch(p.state, { productId: p.productId, qty: 10, unitCostCents: 4000, at }).state;
  if (tax) s = saveTax(s, { setUp: true }, at);
  return { s, pid: p.productId };
}

const pay = (s: LedgerState, id: string, processor: 'north' | 'cash' | 'whatnot' = 'north') =>
  recordPayment(s, id, { processor, transactionId: processor === 'north' ? `t_${id}` : undefined, amountCents: orderTotal(s.orders[id]), tipCents: 0, at });

describe('sales tax', () => {
  it('adds nothing until the shop sets it up', () => {
    const { s, pid } = shop(false);
    const o = createOrder(s, { channel: 'counter', at, lines: [{ productId: pid, qty: 1 }] });
    expect(o.state.orders[o.orderId].taxCents).toBeUndefined();
    expect(orderTotal(o.state.orders[o.orderId])).toBe(5999);
  });

  it('adds 7% at the counter, rounded to the cent, and the payment must cover it', () => {
    const { s, pid } = shop();
    const o = createOrder(s, { channel: 'counter', at, lines: [{ productId: pid, qty: 1 }] });
    const ord = o.state.orders[o.orderId];
    expect(ord.taxBps).toBe(700);
    expect(ord.taxCents).toBe(420); // 59.99 × 7% = 4.1993
    expect(orderTotal(ord)).toBe(6419);
    expect(() => recordPayment(o.state, o.orderId, { processor: 'north', transactionId: 'x', amountCents: 5999, tipCents: 0, at })).toThrow(/doesn't match/);
    expect(taxOn(5000, 700)).toBe(350);
    expect(taxOn(7, 700)).toBe(0);
  });

  it('taxes shipping when set, skips Whatnot, and follows the website switch', () => {
    let { s, pid } = shop();
    const web = createOrder(s, { channel: 'web', at, fulfillment: 'ship', shippingChargedCents: 1000, lines: [{ productId: pid, qty: 1 }] });
    expect(web.state.orders[web.orderId].taxCents).toBe(taxOn(6999, 700));
    const wn = createOrder(s, { channel: 'whatnot', at, lines: [{ productId: pid, qty: 1 }] });
    expect(wn.state.orders[wn.orderId].taxCents).toBeUndefined();
    s = saveTax(s, { webOrders: false, onShipping: false }, at);
    const web2 = createOrder(s, { channel: 'web', at, lines: [{ productId: pid, qty: 1 }] });
    expect(web2.state.orders[web2.orderId].taxCents).toBeUndefined();
    expect(taxPreview(s, { channel: 'counter', subtotalCents: 5999, shippingCents: 1000 }).taxCents).toBe(420);
    expect(taxPreview(s, { channel: 'web', subtotalCents: 5999 }).taxCents).toBe(0);
  });

  it('needs a reason for a no-tax sale and lists it on the report', () => {
    const { s, pid } = shop();
    expect(() => createOrder(s, { channel: 'counter', at, taxExempt: ' ', lines: [{ productId: pid, qty: 1 }] })).toThrow(/certificate/);
    const o = createOrder(s, { channel: 'counter', at, taxExempt: 'Resale certificate on file', lines: [{ productId: pid, qty: 2 }] });
    const paid = pay(o.state, o.orderId);
    expect(paid.orders[o.orderId].taxCents).toBeUndefined();
    const r = taxReport(paid, '2026-11-01', '2026-12-01');
    expect(r.exemptCents).toBe(11998);
    expect(r.exempt[0].reason).toMatch(/Resale/);
    expect(r.taxCents).toBe(0);
  });

  it('gives the tax back on a return and splits the month into state and county', () => {
    const { s, pid } = shop();
    const o = createOrder(s, { channel: 'counter', at, lines: [{ productId: pid, qty: 2 }] });
    let x = pay(o.state, o.orderId);
    expect(x.orders[o.orderId].taxCents).toBe(840);
    const r = recordReturn(x, { orderId: o.orderId, at: later, lines: [{ productId: pid, qty: 1 }] });
    x = r.state;
    const ret = x.returns[r.returnId];
    expect(ret.lines[0].taxRefundCents).toBe(420);
    expect(returnTotal(ret)).toBe(6419);
    const rep = taxReport(x, '2026-11-01', '2026-12-01');
    expect(rep.taxCents).toBe(420);
    expect(rep.taxBackCents).toBe(420);
    expect(rep.taxableCents).toBe(5999);
    expect(rep.byPart.map((p) => p.name)).toEqual(['Pennsylvania', 'Allegheny County']);
    expect(rep.byPart.reduce((n, p) => n + p.cents, 0)).toBe(420);
    expect(rep.byPart[0].cents).toBe(360);
  });

  it('counts tax in the drawer, not in points', () => {
    const { s, pid } = shop();
    const c = addCustomer(s, { name: 'Pat', member: false, at });
    let x = adjustCredit(c.state, c.customerId, 10000, at, 'trade');
    const o = createOrder(x, { channel: 'counter', at, memberId: c.customerId, lines: [{ productId: pid, qty: 1 }] });
    x = payWithCredit(o.state, o.orderId, c.customerId, at);
    expect(x.customers[c.customerId].creditCents).toBe(10000 - 6419);
    expect(customerStats(x, c.customerId).points).toBe(59);
    const cash = createOrder(x, { channel: 'counter', at, lines: [{ productId: pid, qty: 1 }] });
    x = pay(cash.state, cash.orderId, 'cash');
    const d = daySheet(x, at.slice(0, 10));
    expect(d.taxCents).toBe(840);
    expect(d.cashInCents).toBe(6419);
  });

  it('refuses a bad rate', () => {
    const { s } = shop();
    expect(() => saveTax(s, { parts: [] }, at)).toThrow(/at least one/);
    expect(() => saveTax(s, { parts: [{ name: 'Oops', bps: 5000 }] }, at)).toThrow(/between/);
  });
});
