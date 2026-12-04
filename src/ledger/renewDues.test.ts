// BACKLOG 61: a Lounge renewal rings up its dues, so they reach sales, the day close and the books.
import { describe, expect, it } from 'vitest';
import { buildBooks, profitAndLoss } from './books';
import { renewWithDues } from './joinOnline';
import { orderTotal } from './ledger';
import { sampleLedger } from './sample';
import { shopDay } from './shopTime';
import { daySheet } from './staff';
import type { LedgerState } from './types';

const at = '2026-12-04T18:00:00.000Z';
const day = shopDay(at);

function memberOf(s: LedgerState) {
  const c = Object.values(s.customers).find((x) => x.member && x.planId && s.membership.plans[x.planId]?.priceCents && s.membership.plans[x.planId]?.billing === 'monthly')!;
  return { c, price: s.membership.plans[c.planId!].priceCents! };
}

describe('renewWithDues', () => {
  it('a renewal paid on North shows in the day close and the books', () => {
    const s0 = sampleLedger();
    const { c, price } = memberOf(s0);
    const sheet0 = daySheet(s0, day);
    const pnl0 = profitAndLoss(buildBooks(s0), day, day);
    const r = renewWithDues(s0, { customerId: c.id, at, pay: { processor: 'north', transactionId: 'NTX-DUES-1', feeCents: 75 } });
    const o = r.state.orders[r.orderId];
    expect(o).toMatchObject({ status: 'paid', memberId: c.id, channel: 'counter' });
    expect(orderTotal(o)).toBe(price);
    expect(o.taxCents ?? 0).toBe(0);
    expect(o.payment).toMatchObject({ processor: 'north', transactionId: 'NTX-DUES-1', amountCents: price, feeCents: 75 });
    const sheet = daySheet(r.state, day);
    expect(sheet.northCents - sheet0.northCents).toBe(price);
    expect(sheet.northCount - sheet0.northCount).toBe(1);
    expect(sheet.salesCents - sheet0.salesCents).toBe(price);
    const pnl = profitAndLoss(buildBooks(r.state), day, day);
    expect(pnl.incomeCents - pnl0.incomeCents).toBe(price);
  });

  it('moves the renewal date one period on from the old one', () => {
    const s0 = sampleLedger();
    const { c } = memberOf(s0);
    const r = renewWithDues(s0, { customerId: c.id, at, pay: { processor: 'cash' } });
    expect(r.state.customers[c.id].renewsOn! > (c.renewsOn ?? day)).toBe(true);
    expect(r.state.log.some((l) => l.text.startsWith(`Renewed ${c.name}`))).toBe(true);
  });

  it('cash dues go in the drawer; store credit dues come off the account and never touch North', () => {
    const s0 = sampleLedger();
    const { c, price } = memberOf(s0);
    const cash = renewWithDues(s0, { customerId: c.id, at, pay: { processor: 'cash' } });
    expect(daySheet(cash.state, day).expectedCashCents - daySheet(s0, day).expectedCashCents).toBe(price);
    const s1 = structuredClone(s0);
    s1.customers[c.id].creditCents = price + 500;
    const credit = renewWithDues(s1, { customerId: c.id, at, pay: { credit: true } });
    expect(credit.state.customers[c.id].creditCents).toBe(500);
    expect(daySheet(credit.state, day).northCents).toBe(daySheet(s1, day).northCents);
  });

  it('changes nothing when it can\'t finish: not enough credit, not a member, no price set', () => {
    const s0 = sampleLedger();
    const { c } = memberOf(s0);
    const before = JSON.stringify(s0);
    const broke = structuredClone(s0);
    broke.customers[c.id].creditCents = 0;
    expect(() => renewWithDues(broke, { customerId: c.id, at, pay: { credit: true } })).toThrow();
    const guest = Object.values(s0.customers).find((x) => !x.member)!;
    expect(() => renewWithDues(s0, { customerId: guest.id, at, pay: { processor: 'cash' } })).toThrow(/isn't on a plan/);
    const noPrice = structuredClone(s0);
    noPrice.membership.plans[c.planId!].priceCents = null;
    expect(() => renewWithDues(noPrice, { customerId: c.id, at, pay: { processor: 'cash' } })).toThrow(/price and billing/);
    expect(JSON.stringify(s0)).toBe(before);
  });

  it('uses one hidden dues line per plan, never stock on the shelf', () => {
    const s0 = sampleLedger();
    const { c } = memberOf(s0);
    const a = renewWithDues(s0, { customerId: c.id, at, pay: { processor: 'cash' } });
    const b = renewWithDues(a.state, { customerId: c.id, at: '2026-12-04T19:00:00.000Z', pay: { processor: 'cash' } });
    const dues = Object.values(b.state.products).filter((p) => p.sku === `DUES-${c.planId}`);
    expect(dues).toHaveLength(1);
    expect(dues[0].ticketFor).toBe(`dues:${c.planId}`);
    expect(dues[0].noTax).toBe(true);
  });
});
