import { describe, expect, it } from 'vitest';
import {
  addProduct,
  cancelOrder,
  createOrder,
  createShow,
  emptyLedger,
  findBySkuOrUpc,
  receiveBatch,
  recordCount,
  recordPayment,
  recordReturn,
  refundMethod,
  releaseShow,
  reserveForShow,
  resolveInspect,
  returnableQty,
  setPaymentFee,
  stockOf,
} from './ledger';
import { inventoryValue, salesSummary, shopCatalog } from './reports';
import { LedgerError, LedgerState } from './types';

const T0 = '2026-11-01T15:00:00.000Z';
const T1 = '2026-11-10T15:00:00.000Z';
const T2 = '2026-11-20T15:00:00.000Z';
const T2b = '2026-11-20T18:00:00.000Z';
const T3 = '2026-11-21T15:00:00.000Z';

function setup() {
  let s: LedgerState = emptyLedger();
  const a = addProduct(s, { sku: 'MEW-BB', upc: '0820650853', name: '151 Booster Bundle', shelfPriceCents: 4999, at: T0 });
  s = a.state;
  const pid = a.productId;
  // Two batches at different costs: 4 @ $30, then 6 @ $34.
  const b1 = receiveBatch(s, { productId: pid, qty: 4, unitCostCents: 3000, at: T0 });
  s = b1.state;
  const b2 = receiveBatch(s, { productId: pid, qty: 6, unitCostCents: 3400, at: T1 });
  s = b2.state;
  return { s, pid, b1: b1.batchId, b2: b2.batchId };
}

function payNorth(s: LedgerState, orderId: string, at: string, tx = `ccs_${orderId}`) {
  const o = s.orders[orderId];
  const total = o.lines.reduce((n, l) => n + l.unitPriceCents * l.qty - l.discountCents, 0) + o.shippingChargedCents;
  return recordPayment(s, orderId, { processor: 'north', transactionId: tx, amountCents: total, tipCents: 0, at });
}

describe('receiving and lookup', () => {
  it('finds a product by SKU or scanned barcode', () => {
    const { s, pid } = setup();
    expect(findBySkuOrUpc(s, 'mew-bb')?.id).toBe(pid);
    expect(findBySkuOrUpc(s, '0820650853')?.id).toBe(pid);
  });

  it('rejects a duplicate SKU', () => {
    const { s } = setup();
    expect(() => addProduct(s, { sku: 'MEW-BB', name: 'Dup', shelfPriceCents: 1, at: T0 })).toThrow(LedgerError);
  });

  it('values stock at batch cost', () => {
    const { s } = setup();
    const v = inventoryValue(s, T2);
    expect(v.units).toBe(10);
    expect(v.costCents).toBe(4 * 3000 + 6 * 3400);
  });
});

describe('counter sale on North (test 1)', () => {
  it('holds units, then sells them from the oldest batch at that batch cost once paid', () => {
    const { s: s0, pid, b1, b2 } = setup();
    const o = createOrder(s0, { channel: 'counter', at: T2, lines: [{ productId: pid, qty: 5 }] });
    let s = o.state;
    expect(stockOf(s, pid)).toMatchObject({ available: 5, held: 5 });
    expect(s.orders[o.orderId].number).toMatch(/^D\d+/);

    s = payNorth(s, o.orderId, T2);
    expect(stockOf(s, pid)).toMatchObject({ available: 5, held: 0 });
    const allocs = s.orders[o.orderId].lines[0].allocations;
    expect(allocs).toEqual([
      expect.objectContaining({ batchId: b1, qty: 4, unitCostCents: 3000 }),
      expect.objectContaining({ batchId: b2, qty: 1, unitCostCents: 3400 }),
    ]);

    const sum = salesSummary(s, '2026-11-01', '2026-12-01');
    expect(sum.total.salesCents).toBe(5 * 4999);
    expect(sum.total.cogsCents).toBe(4 * 3000 + 3400);
    expect(sum.total.grossProfitCents).toBe(5 * 4999 - (4 * 3000 + 3400));
    expect(sum.feesUnknown).toBe(1);
  });

  it('rejects a payment that does not match the order total', () => {
    const { s: s0, pid } = setup();
    const o = createOrder(s0, { channel: 'counter', at: T2, lines: [{ productId: pid, qty: 1 }] });
    expect(() =>
      recordPayment(o.state, o.orderId, { processor: 'north', transactionId: 'x', amountCents: 100, tipCents: 0, at: T2 }),
    ).toThrow(/doesn't match/);
  });

  it('treats a repeated North result for the same transaction as a no-op', () => {
    const { s: s0, pid } = setup();
    const o = createOrder(s0, { channel: 'counter', at: T2, lines: [{ productId: pid, qty: 1 }] });
    const s1 = payNorth(o.state, o.orderId, T2, 'ccs_1');
    const s2 = payNorth(s1, o.orderId, T2, 'ccs_1');
    expect(s2).toBe(s1);
  });

  it('keeps a tip out of sales', () => {
    const { s: s0, pid } = setup();
    const o = createOrder(s0, { channel: 'counter', at: T2, lines: [{ productId: pid, qty: 1 }] });
    const s = recordPayment(o.state, o.orderId, { processor: 'north', transactionId: 't', amountCents: 4999 + 500, tipCents: 500, at: T2 });
    expect(salesSummary(s, '2026-11-01', '2026-12-01').total.salesCents).toBe(4999);
  });
});

describe('decline (test 2)', () => {
  it('puts held units back on sale', () => {
    const { s: s0, pid } = setup();
    const o = createOrder(s0, { channel: 'counter', at: T2, lines: [{ productId: pid, qty: 3 }] });
    const s = cancelOrder(o.state, o.orderId, T2, 'declined');
    expect(stockOf(s, pid)).toMatchObject({ available: 10, held: 0 });
    expect(s.orders[o.orderId].status).toBe('cancelled');
  });
});

describe('returns (tests 3 and 4)', () => {
  it('voids the same day and refunds after', () => {
    const { s: s0, pid } = setup();
    const o = createOrder(s0, { channel: 'counter', at: T2, lines: [{ productId: pid, qty: 1 }] });
    const s = payNorth(o.state, o.orderId, T2);
    expect(refundMethod(s.orders[o.orderId], T2b)).toBe('void');
    expect(refundMethod(s.orders[o.orderId], T3)).toBe('refund');
  });

  it('brings a partial return back to Inspect at the original batch cost', () => {
    const { s: s0, pid, b2 } = setup();
    const o = createOrder(s0, { channel: 'counter', at: T2, lines: [{ productId: pid, qty: 5 }] });
    let s = payNorth(o.state, o.orderId, T2);
    const r = recordReturn(s, { orderId: o.orderId, at: T3, lines: [{ productId: pid, qty: 1 }], refundTransactionId: 'rf_1' });
    s = r.state;
    // Newest allocation comes back first: the $34 unit from batch 2.
    expect(s.returns[r.returnId].lines[0].allocations).toEqual([expect.objectContaining({ batchId: b2, qty: 1, unitCostCents: 3400 })]);
    expect(stockOf(s, pid)).toMatchObject({ available: 5, inspect: 1 });
    expect(returnableQty(s, o.orderId)[pid]).toBe(4);

    const sum = salesSummary(s, '2026-11-01', '2026-12-01');
    expect(sum.total.salesCents).toBe(4 * 4999);
    expect(sum.total.cogsCents).toBe(4 * 3000);

    s = resolveInspect(s, b2, 1, 'available', T3);
    expect(stockOf(s, pid)).toMatchObject({ available: 6, inspect: 0 });
  });

  it('will not return more than was sold', () => {
    const { s: s0, pid } = setup();
    const o = createOrder(s0, { channel: 'counter', at: T2, lines: [{ productId: pid, qty: 1 }] });
    let s = payNorth(o.state, o.orderId, T2);
    s = recordReturn(s, { orderId: o.orderId, at: T3, lines: [{ productId: pid, qty: 1 }] }).state;
    expect(() => recordReturn(s, { orderId: o.orderId, at: T3, lines: [{ productId: pid, qty: 1 }] })).toThrow(/can still be returned/);
  });

  it('ignores a repeated return event', () => {
    const { s: s0, pid } = setup();
    const o = createOrder(s0, { channel: 'web', at: T2, lines: [{ productId: pid, qty: 2 }] });
    let s = payNorth(o.state, o.orderId, T2);
    s = recordReturn(s, { orderId: o.orderId, at: T3, externalId: 'ret-1', lines: [{ productId: pid, qty: 1 }] }).state;
    const again = recordReturn(s, { orderId: o.orderId, at: T3, externalId: 'ret-1', lines: [{ productId: pid, qty: 1 }] });
    expect(again.duplicate).toBe(true);
    expect(stockOf(again.state, pid).inspect).toBe(1);
  });
});

describe('overselling (test 7)', () => {
  it('refuses the second buyer of the last unit before any charge', () => {
    const { s: s0, pid } = setup();
    let s = createOrder(s0, { channel: 'counter', at: T2, lines: [{ productId: pid, qty: 9 }] }).state;
    const counter = createOrder(s, { channel: 'counter', at: T2, lines: [{ productId: pid, qty: 1 }] });
    s = counter.state;
    expect(() => createOrder(s, { channel: 'web', at: T2, lines: [{ productId: pid, qty: 1 }] })).toThrow(/Only 0/);
  });
});

describe('shows (Drop Desk reserve)', () => {
  it('keeps reserved units off the counter, sells them on the show, and releases leftovers', () => {
    const { s: s0, pid } = setup();
    const sh = createShow(s0, 'Thursday Whatnot', '2026-11-27', T2);
    let s = reserveForShow(sh.state, sh.showId, pid, 8, T2);
    expect(stockOf(s, pid)).toMatchObject({ available: 2, reserved: 8 });
    expect(shopCatalog(s)[0].available).toBe(2);

    expect(() => createOrder(s, { channel: 'counter', at: T2, lines: [{ productId: pid, qty: 3 }] })).toThrow(/reserved for a show/);
    // A logged manager override can take reserved stock.
    expect(() =>
      createOrder(s, { channel: 'counter', at: T2, lines: [{ productId: pid, qty: 3 }], override: { reason: 'Owner OK' } }),
    ).not.toThrow();

    const w = createOrder(s, { channel: 'whatnot', showId: sh.showId, externalId: 'wn-1', at: T2, lines: [{ productId: pid, qty: 5, unitPriceCents: 5500 }], channelFeeCents: 2750 });
    s = recordPayment(w.state, w.orderId, { processor: 'whatnot', amountCents: 5 * 5500, tipCents: 0, at: T2 });
    expect(stockOf(s, pid)).toMatchObject({ available: 2, reserved: 3 });

    // The same Whatnot order arriving twice changes nothing.
    expect(createOrder(s, { channel: 'whatnot', showId: sh.showId, externalId: 'wn-1', at: T2, lines: [{ productId: pid, qty: 5 }] }).duplicate).toBe(true);

    s = releaseShow(s, sh.showId, T3, { [pid]: 3 });
    expect(stockOf(s, pid)).toMatchObject({ available: 5, reserved: 0 });

    const sum = salesSummary(s, '2026-11-01', '2026-12-01');
    const wn = sum.channels.find((c) => c.channel === 'whatnot')!;
    expect(wn.feesCents).toBe(2750);
    expect(wn.keptCents).toBe(wn.grossProfitCents - 2750);
  });
});

describe('fees, shipping and counts', () => {
  it('takes card fees and postage off what the channel kept', () => {
    const { s: s0, pid } = setup();
    const o = createOrder(s0, { channel: 'web', at: T2, lines: [{ productId: pid, qty: 1 }], shippingChargedCents: 800, shippingCostCents: 950 });
    let s = payNorth(o.state, o.orderId, T2);
    s = setPaymentFee(s, o.orderId, 175, T2);
    const web = salesSummary(s, '2026-11-01', '2026-12-01').channels.find((c) => c.channel === 'web')!;
    expect(web.grossProfitCents).toBe(4999 - 3000);
    expect(web.keptCents).toBe(4999 - 3000 - 175 + (800 - 950));
  });

  it('records a shelf count against the oldest batch first', () => {
    const { s: s0, pid, b1 } = setup();
    const s = recordCount(s0, pid, 8, T2);
    expect(stockOf(s, pid).available).toBe(8);
    expect(s.stock[b1].available).toBe(2);
  });

  it('applies a member discount the same way on any channel', () => {
    const { s: s0, pid } = setup();
    const a = createOrder(s0, { channel: 'counter', at: T2, memberId: 'm1', lines: [{ productId: pid, qty: 1, discountCents: 500 }] });
    const b = createOrder(a.state, { channel: 'web', at: T2, memberId: 'm1', lines: [{ productId: pid, qty: 1, discountCents: 500 }] });
    let s = payNorth(b.state, a.orderId, T2);
    s = payNorth(s, b.orderId, T2);
    const sum = salesSummary(s, '2026-11-01', '2026-12-01');
    expect(sum.channels.find((c) => c.channel === 'counter')!.salesCents).toBe(4499);
    expect(sum.channels.find((c) => c.channel === 'web')!.salesCents).toBe(4499);
  });
});

import { addWant, markPickedUp, markReady, markShipped, setChannelHealth, splitCase } from './ledger';
import { showSettlement } from './reports';

describe('case split (Drop Desk receive)', () => {
  it('carries the exact case cost into the boxes and stops selling the case', () => {
    let s = emptyLedger();
    const box = addProduct(s, { sku: 'HOCKEY-HOB', name: 'Hockey Hobby Box', shelfPriceCents: 19999, at: T0 });
    s = box.state;
    const cs = addProduct(s, { sku: 'HOCKEY-CASE', name: 'Hockey Hobby Case (12)', shelfPriceCents: 219999, contains: { productId: box.productId, qty: 12 }, at: T0 });
    s = cs.state;
    s = receiveBatch(s, { productId: cs.productId, qty: 2, unitCostCents: 150001, at: T0 }).state; // $1,500.01 a case
    const before = inventoryValue(s, T1).costCents;
    s = splitCase(s, cs.productId, 1, T1);
    expect(stockOf(s, cs.productId).available).toBe(1);
    expect(stockOf(s, box.productId).available).toBe(12);
    expect(inventoryValue(s, T1).costCents).toBe(before);
    expect(() => splitCase(s, cs.productId, 2, T1)).toThrow(/Only 1/);
  });
});

describe('pickup without calling', () => {
  it('moves a paid web order from preparing to ready to picked up', () => {
    const { s: s0, pid } = setup();
    const o = createOrder(s0, { channel: 'web', at: T2, customerName: 'Sam', lines: [{ productId: pid, qty: 1 }] });
    let s = payNorth(o.state, o.orderId, T2);
    expect(s.orders[o.orderId].fulfillmentStatus).toBe('preparing');
    s = markReady(s, o.orderId, T2b);
    expect(s.orders[o.orderId].fulfillmentStatus).toBe('ready');
    s = markPickedUp(s, o.orderId, T3);
    expect(s.orders[o.orderId].fulfillmentStatus).toBe('picked_up');
  });
});

describe('must-pass back-end test', () => {
  it('last box at register and web at once, a replayed notification, and a return', () => {
    let { s, pid } = setup();
    s = createOrder(s, { channel: 'counter', at: T2, lines: [{ productId: pid, qty: 9 }] }).state;
    // Register and web reach for the last box at the same moment: the first one holds it.
    const reg = createOrder(s, { channel: 'counter', at: T2, lines: [{ productId: pid, qty: 1 }] });
    expect(() => createOrder(reg.state, { channel: 'web', at: T2, lines: [{ productId: pid, qty: 1 }] })).toThrow(LedgerError);
    s = payNorth(reg.state, reg.orderId, T2, 'ccs_last');
    // North's approval arrives a second time: nothing changes.
    expect(payNorth(s, reg.orderId, T2, 'ccs_last')).toBe(s);
    expect(stockOf(s, pid)).toMatchObject({ available: 0, held: 9 });
    // The box comes back damaged: it never goes straight back on sale.
    const r = recordReturn(s, { orderId: reg.orderId, at: T3, lines: [{ productId: pid, qty: 1 }] });
    s = r.state;
    expect(stockOf(s, pid)).toMatchObject({ available: 0, inspect: 1 });
    const batchId = s.returns[r.returnId].lines[0].allocations[0].batchId;
    s = resolveInspect(s, batchId, 1, 'damaged', T3);
    expect(stockOf(s, pid)).toMatchObject({ available: 0, inspect: 0, damaged: 1 });
  });

  it('pauses a channel that stopped syncing', () => {
    const { s: s0, pid } = setup();
    const s = setChannelHealth(s0, 'web', 'paused', T2, 'No stock update for 10 minutes');
    expect(shopCatalog(s)[0].availability).toBe('paused');
    expect(() => createOrder(s, { channel: 'web', at: T2, lines: [{ productId: pid, qty: 1 }] })).toThrow(/paused/);
    expect(() => createOrder(s, { channel: 'counter', at: T2, lines: [{ productId: pid, qty: 1 }] })).not.toThrow();
  });
});

describe('show settle', () => {
  it('reports sold, left and to pack, and sends unconfirmed leftovers to Inspect', () => {
    const { s: s0, pid } = setup();
    const sh = createShow(s0, 'Sunday Rips', '2026-11-23', T2);
    let s = reserveForShow(sh.state, sh.showId, pid, 6, T2);
    const w = createOrder(s, { channel: 'whatnot', showId: sh.showId, externalId: 'wn-9', at: T2, lines: [{ productId: pid, qty: 4, unitPriceCents: 5600 }], channelFeeCents: 2464, shippingCostCents: 1100 });
    s = recordPayment(w.state, w.orderId, { processor: 'whatnot', amountCents: 22400, tipCents: 0, at: T2 });
    let st = showSettlement(s, sh.showId);
    expect(st.rows[0]).toMatchObject({ reserved: 6, sold: 4, stillReserved: 2 });
    expect(st.toPack).toBe(1);
    expect(st.keptCents).toBe(22400 - (4 * 3000) - 2464 - 1100);
    s = markShipped(s, w.orderId, T3);
    s = releaseShow(s, sh.showId, T3, { [pid]: 1 });
    expect(stockOf(s, pid)).toMatchObject({ available: 5, inspect: 1, reserved: 0 });
    st = showSettlement(s, sh.showId);
    expect(st.toPack).toBe(0);
  });
});

describe('want lists', () => {
  it('saves a want for a release', () => {
    const { s: s0, pid } = setup();
    const s = addWant(s0, { contact: 'sam@example.com', productId: pid, at: T2 });
    expect(s.wants).toHaveLength(1);
  });
});
