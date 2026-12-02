import { describe, expect, it } from 'vitest';
import { addProduct, createOrder, emptyLedger, receiveBatch, setShelfPrice } from './ledger';
import { addStaff, can, closeDay, daySheet, guarded, hashPin, setRole, signIn, signOut } from './staff';
import { issueGiftCard, payOrder } from './storeMoney';
import { createLot, receiveLot, updateLot } from './bulk';
import { sampleLedger } from './sample';

const AT = '2026-11-24T15:00:00.000Z';
const DAY = '2026-11-24';

function crew() {
  let s = addStaff(emptyLedger(), { name: 'Owner', role: 'clerk', pin: '1111', at: AT }).state;
  s = addStaff(s, { name: 'Sam', role: 'manager', pin: '2222', at: AT }).state;
  s = addStaff(s, { name: 'Riley', role: 'clerk', pin: '3333', at: AT }).state;
  return s;
}

describe('staff and roles', () => {
  it('the first person is the owner and signed in; PINs are not kept as typed', () => {
    const s = crew();
    const owner = Object.values(s.staff.members).find((m) => m.name === 'Owner')!;
    expect(owner.role).toBe('owner');
    expect(s.staff.onShift).toBe(owner.id);
    expect(JSON.stringify(s.staff)).not.toContain('"1111"');
    expect(owner.pinHash).toBe(hashPin('1111'));
    expect(() => addStaff(s, { name: 'Dup', role: 'clerk', pin: '2222', at: AT })).toThrow(/already uses/);
  });

  it('counter staff cannot reprice; a manager can; the history says who did it', () => {
    let s = crew();
    const a = addProduct(s, { sku: 'X', name: 'Booster', kind: 'sealed', shelfPriceCents: 500, at: AT });
    s = signIn(a.state, '3333', AT);
    expect(can(s, 'reprice')).toBe(false);
    expect(() => guarded('reprice', (x) => setShelfPrice(x, a.productId, 600, AT))(s)).toThrow(/Riley can't change shelf prices/);
    s = signIn(s, '2222', AT);
    s = guarded('reprice', (x) => setShelfPrice(x, a.productId, 600, AT))(s);
    expect(s.log[0].by).toBe('Sam');
    expect(() => signIn(s, '9999', AT)).toThrow(/not on the staff list/);
    expect(can(signOut(s, AT), 'sell')).toBe(false);
  });

  it('only the owner changes roles, and the shop always keeps an owner', () => {
    let s = crew();
    const owner = Object.values(s.staff.members).find((m) => m.name === 'Owner')!;
    expect(() => setRole(s, owner.id, 'clerk', true, AT)).toThrow(/at least one owner/);
    const riley = Object.values(s.staff.members).find((m) => m.name === 'Riley')!;
    s = setRole(s, riley.id, 'manager', true, AT);
    expect(s.staff.members[riley.id].role).toBe('manager');
    s = signIn(s, '2222', AT);
    expect(() => setRole(s, riley.id, 'clerk', true, AT)).toThrow(/Only the owner/);
  });
});

describe('end of day close', () => {
  it('counts the drawer against float, cash sales, gift cards and cash buys', () => {
    let s = crew();
    const a = addProduct(s, { sku: 'ETB', name: 'ETB', kind: 'sealed', shelfPriceCents: 6000, at: AT });
    s = receiveBatch(a.state, { productId: a.productId, qty: 3, unitCostCents: 4000, at: AT }).state;
    const o1 = createOrder(s, { channel: 'counter', at: AT, lines: [{ productId: a.productId, qty: 1 }] });
    s = payOrder(o1.state, { orderId: o1.orderId, rest: { processor: 'cash' }, at: AT });
    const o2 = createOrder(s, { channel: 'counter', at: AT, lines: [{ productId: a.productId, qty: 1 }] });
    s = payOrder(o2.state, { orderId: o2.orderId, rest: { processor: 'test', transactionId: 't', feeCents: 180 }, at: AT });
    s = issueGiftCard(s, { amountCents: 2500, soldVia: 'cash', at: AT }).state;
    const l = createLot(s, { seller: 'Walk-in', payout: 'cash', at: AT });
    s = receiveLot(updateLot(l.state, l.lotId, { bulk: [{ tierId: 'pkm-common', count: 1000 }] }), l.lotId, AT);
    const d = daySheet(s, DAY);
    expect(d).toMatchObject({ floatCents: 15000, cashInCents: 8500, cashOutCents: 800, expectedCashCents: 22700, northCents: 6000, northCount: 1, salesCents: 12000, orders: 2 });
    expect(() => closeDay(s, { date: DAY, countedCashCents: 22000, at: AT })).toThrow(/short \$7\.00/);
    const c = closeDay(s, { date: DAY, countedCashCents: 22000, note: 'gave change wrong', at: AT });
    expect(c.staff.closes[0]).toMatchObject({ overShortCents: -700, by: 'Owner' });
    expect(() => closeDay(c, { date: DAY, countedCashCents: 22700, at: AT })).toThrow(/already closed/);
    expect(() => closeDay(signIn(s, '3333', AT), { date: DAY, countedCashCents: 22700, at: AT })).toThrow(/manager or the owner/);
  });

  it('the sample has staff signed in and yesterday closed even', () => {
    const s = sampleLedger();
    expect(s.staff.members[s.staff.onShift!].role).toBe('owner');
    expect(s.staff.closes[0].overShortCents).toBe(0);
  });
});
