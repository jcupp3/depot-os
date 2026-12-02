import { describe, expect, it } from 'vitest';
import { addCustomer } from './customers';
import { addProduct, createOrder, emptyLedger, receiveBatch, recordReturn, stockOf } from './ledger';
import { salesSummary, inventoryValue } from './reports';
import {
  cancelLayaway, consignItem, consignedOnShelf, consignorBalance, findGiftCard, giftCardSummary, issueGiftCard, layawayStatus, makeCode,
  payConsignor, payLayaway, payOrder, returnToConsignor, startLayaway, validCode, voidGiftCard,
} from './storeMoney';
import type { LedgerState } from './types';

const AT = '2026-11-24T15:00:00.000Z';
const LATER = '2026-11-25T15:00:00.000Z';

function shop() {
  let s = emptyLedger();
  const a = addProduct(s, { sku: 'ETB', name: 'Elite Trainer Box', kind: 'sealed', shelfPriceCents: 5999, at: AT });
  s = receiveBatch(a.state, { productId: a.productId, qty: 5, unitCostCents: 4000, at: AT }).state;
  const c = addCustomer(s, { name: 'Marcus T.', at: AT });
  s = c.state;
  return { s, pid: a.productId, cid: c.customerId };
}
const sale = (s: LedgerState, pid: string, qty = 1) => createOrder(s, { channel: 'counter', at: AT, lines: [{ productId: pid, qty }] });

describe('gift cards', () => {
  it('makes codes with a check digit that catches a typo', () => {
    for (let i = 1; i < 40; i++) expect(validCode(makeCode(i))).toBe(true);
    const c = makeCode(5);
    const bad = c.slice(0, -1) + ((Number(c.slice(-1)) + 1) % 10);
    expect(validCode(bad)).toBe(false);
  });

  it('sells a card as money held, and spends it with the rest on North', () => {
    const { s: s0, pid } = shop();
    const g = issueGiftCard(s0, { amountCents: 2500, soldVia: 'cash', at: AT });
    expect(giftCardSummary(g.state)).toMatchObject({ cards: 1, owedCents: 2500 });
    const o = sale(g.state, pid);
    const paid = payOrder(o.state, { orderId: o.orderId, gift: { code: g.code.toLowerCase().replace(/-/g, ' '), cents: 2500 }, rest: { processor: 'test', transactionId: 't1', feeCents: 100 }, at: AT });
    expect(paid.orders[o.orderId].status).toBe('paid');
    expect(paid.orders[o.orderId].payment).toMatchObject({ amountCents: 3499, tenders: [{ kind: 'gift', cents: 2500 }] });
    expect(findGiftCard(paid, g.code)!.balanceCents).toBe(0);
    expect(salesSummary(paid, '2026-11-24', '2026-11-26').total.salesCents).toBe(5999);
  });

  it('refuses more than the balance, a voided card, or a short payment, and changes nothing', () => {
    const { s: s0, pid } = shop();
    const g = issueGiftCard(s0, { amountCents: 1000, soldVia: 'north', at: AT });
    const o = sale(g.state, pid);
    expect(() => payOrder(o.state, { orderId: o.orderId, gift: { code: g.code, cents: 2000 }, rest: { processor: 'cash' }, at: AT })).toThrow(/only has/);
    expect(() => payOrder(o.state, { orderId: o.orderId, gift: { code: g.code, cents: 1000 }, at: AT })).toThrow(/still due/);
    const v = voidGiftCard(o.state, g.code, AT, 'reported lost');
    expect(() => payOrder(v, { orderId: o.orderId, gift: { code: g.code, cents: 500 }, rest: { processor: 'cash' }, at: AT })).toThrow(/voided/);
    expect(() => issueGiftCard(s0, { amountCents: 60000, soldVia: 'cash', at: AT })).toThrow(/top out/);
  });

  it('splits one sale across gift card, store credit and cash', () => {
    const { s: s0, pid, cid } = shop();
    let s = issueGiftCard(s0, { amountCents: 2000, soldVia: 'cash', at: AT }).state;
    const code = Object.values(s.giftCards)[0].code;
    s = { ...s, customers: { ...s.customers, [cid]: { ...s.customers[cid], creditCents: 1500 } } };
    const o = sale(s, pid);
    const paid = payOrder(o.state, { orderId: o.orderId, gift: { code, cents: 2000 }, credit: { customerId: cid, cents: 1500 }, rest: { processor: 'cash' }, at: AT });
    expect(paid.orders[o.orderId].payment).toMatchObject({ processor: 'cash', amountCents: 2499 });
    expect(paid.customers[cid].creditCents).toBe(0);
  });
});

describe('layaway', () => {
  it('holds items, takes payments, and pays the order on the last one', () => {
    const { s: s0, pid, cid } = shop();
    expect(() => startLayaway(s0, { customerId: cid, lines: [{ productId: pid, qty: 2 }], deposit: { at: AT, cents: 1000, processor: 'cash' }, at: AT })).toThrow(/at least/);
    const l = startLayaway(s0, { customerId: cid, lines: [{ productId: pid, qty: 2 }], deposit: { at: AT, cents: 3000, processor: 'cash' }, at: AT });
    expect(stockOf(l.state, pid).available).toBe(3);
    expect(layawayStatus(l.state, l.layawayId, AT)).toMatchObject({ total: 11998, paid: 3000, left: 8998, overdue: false });
    let s = payLayaway(l.state, l.layawayId, { at: AT, cents: 4000, processor: 'north', transactionId: 'n1' });
    expect(() => payLayaway(s, l.layawayId, { at: AT, cents: 9000, processor: 'cash' })).toThrow(/Only/);
    s = payLayaway(s, l.layawayId, { at: LATER, cents: 4998, processor: 'cash' });
    const lw = s.layaways[l.layawayId];
    expect(lw.status).toBe('completed');
    const o = s.orders[lw.orderId];
    expect(o.status).toBe('paid');
    expect(o.payment).toMatchObject({ amountCents: 4998, tenders: [{ kind: 'layaway', cents: 7000 }] });
    expect(o.fulfillmentStatus).toBe('preparing');
  });

  it('a cancel puts items back and returns payments less the fee, as store credit', () => {
    const { s: s0, pid, cid } = shop();
    const l = startLayaway(s0, { customerId: cid, lines: [{ productId: pid, qty: 2 }], deposit: { at: AT, cents: 3000, processor: 'cash' }, at: AT });
    const s = cancelLayaway(l.state, l.layawayId, 'credit', LATER);
    expect(stockOf(s, pid).available).toBe(5);
    expect(s.customers[cid].creditCents).toBe(2500);
    expect(s.layaways[l.layawayId].refund).toEqual({ cents: 2500, to: 'credit', feeCents: 500 });
  });
});

describe('consignment', () => {
  it('sells for the owner: their share is the cost, it is owed, and it can be paid out', () => {
    const { s: s0, cid } = shop();
    const c = consignItem(s0, { consignorId: cid, sku: 'CON-1', name: 'Charizard PSA 9', kind: 'graded', shelfPriceCents: 20000, floorCents: 18000, qty: 1, at: AT });
    expect(inventoryValue(c.state, AT).units).toBe(5);
    expect(consignedOnShelf(c.state, AT)).toHaveLength(1);
    const o = sale(c.state, c.productId);
    const paid = payOrder(o.state, { orderId: o.orderId, rest: { processor: 'cash' }, at: AT });
    expect(consignorBalance(paid, cid)).toMatchObject({ soldCents: 20000, owedCents: 16000, dueCents: 16000 });
    const sum = salesSummary(paid, '2026-11-24', '2026-11-26');
    expect(sum.total.cogsCents).toBe(16000);
    expect(sum.total.grossProfitCents).toBe(4000);
    const out = payConsignor(paid, cid, 16000, 'credit', LATER);
    expect(out.customers[cid].creditCents).toBe(16000);
    expect(consignorBalance(out, cid).dueCents).toBe(0);
    expect(() => payConsignor(out, cid, 1, 'cash', LATER)).toThrow(/due/);
  });

  it('a return takes back what the owner was owed', () => {
    const { s: s0, cid } = shop();
    const c = consignItem(s0, { consignorId: cid, sku: 'CON-1', name: 'Slab', kind: 'graded', shelfPriceCents: 10000, qty: 1, payoutPct: 75, at: AT });
    const o = sale(c.state, c.productId);
    const paid = payOrder(o.state, { orderId: o.orderId, rest: { processor: 'cash' }, at: AT });
    const r = recordReturn(paid, { orderId: o.orderId, at: LATER, lines: [{ productId: c.productId, qty: 1 }] });
    expect(consignorBalance(r.state, cid).dueCents).toBe(0);
    const sum = salesSummary(r.state, '2026-11-24', '2026-11-26');
    expect(sum.total.cogsCents).toBe(0);
    expect(sum.total.salesCents).toBe(0);
  });

  it('unsold items go back to the owner', () => {
    const { s: s0, cid } = shop();
    const c = consignItem(s0, { consignorId: cid, sku: 'CON-2', name: 'Binder card', kind: 'raw', shelfPriceCents: 500, qty: 3, at: AT });
    const s = returnToConsignor(c.state, c.productId, LATER);
    expect(stockOf(s, c.productId).available).toBe(0);
    expect(s.products[c.productId].active).toBe(false);
  });
});
