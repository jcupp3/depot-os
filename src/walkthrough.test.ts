import { expect, it } from 'vitest';
import { sampleLedger } from './ledger/sample';
import { createOrder, markReady, orderTotal, receiveBatch, recordPayment, reserveForShow, setPaymentFee, splitCase, stockOf } from './ledger/ledger';
import { bySku, memberPrice, testFee } from './ui';

it('the six-step walkthrough runs on the sample shop', () => {
  let s = sampleLedger();
  const at = new Date().toISOString();
  const kase = bySku(s, 'HK-UD-S1-CASE')!;
  const box = bySku(s, 'HK-UD-S1-HOB')!;
  const before = stockOf(s, box.id).available;
  s = receiveBatch(s, { productId: kase.id, qty: 1, unitCostCents: 178000, at, supplier: 'Distributor (sample)', reference: 'INV-SAMPLE-1124' }).state;
  s = splitCase(s, kase.id, 1, at);
  const show = Object.values(s.shows).find((x) => x.status === 'planned' && x.account === '@carddepot412')!;
  s = reserveForShow(s, show.id, box.id, 4, at);
  const avail = stockOf(s, box.id).available;
  expect(avail).toBe(before + 8);
  expect(() => createOrder(s, { channel: 'counter', at, lines: [{ productId: box.id, qty: avail + 1 }] })).toThrow();
  const r = createOrder(s, { channel: 'web', at, fulfillment: 'pickup', customerName: 'x', lines: [{ productId: box.id, qty: 1, discountCents: box.shelfPriceCents - memberPrice(box.shelfPriceCents) }] });
  const total = orderTotal(r.state.orders[r.orderId]);
  s = setPaymentFee(recordPayment(r.state, r.orderId, { processor: 'north', transactionId: 't', amountCents: total, tipCents: 0, at }), r.orderId, testFee(total), at);
  s = markReady(s, r.orderId, at);
  expect(s.orders[r.orderId].fulfillmentStatus).toBe('ready');
});
