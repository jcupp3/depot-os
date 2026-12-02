import { describe, expect, it } from 'vitest';
import { addProduct, createOrder, emptyLedger, receiveBatch, recordPayment } from './ledger';
import { addCustomer } from './customers';
import {
  earlyAccessList,
  endMembership,
  enroll,
  memberDiscountCents,
  memberStatus,
  missingSettings,
  nextRenewal,
  planPerks,
  pointsOf,
  redeemReward,
  renew,
  renewalsDue,
  saveProgram,
  savePlan,
  setRenewal,
} from './membership';
import { sampleLedger } from './sample';
import { callAction } from './assist';

const at = '2026-11-24T15:00:00.000Z';
const today = '2026-11-24';

function shop() {
  let s = emptyLedger();
  const box = addProduct(s, { sku: 'BOX', name: 'Booster box', kind: 'sealed', category: 'Pokémon', shelfPriceCents: 15000, at });
  s = receiveBatch(box.state, { productId: box.productId, qty: 5, unitCostCents: 10000, at }).state;
  const card = addProduct(s, { sku: 'RAW', name: 'A single', kind: 'raw', shelfPriceCents: 4000, card: { game: 'Pokémon', set: 'S', number: '1', name: 'A', condition: 'NM' }, at });
  s = receiveBatch(card.state, { productId: card.productId, qty: 2, unitCostCents: 2000, at }).state;
  const c = addCustomer(s, { name: 'Sam', at });
  return { s: c.state, box: box.productId, card: card.productId, cid: c.customerId };
}

describe('membership program', () => {
  it('starts with only what we know, and lists every blank as waiting on the shop', () => {
    const m = emptyLedger().membership;
    const p = m.plans['pln-lounge'];
    expect(m.name).toBeNull();
    expect(p.priceCents).toBeNull();
    expect(p.billing).toBeNull();
    expect(p.loungeAccess).toBe(true);
    expect(p.sampleFields).toEqual(['sealedPct', 'pointsPerDollar']);
    const missing = missingSettings(m);
    for (const x of ['Program name', 'How people join', 'Points reward', 'Lounge member: price', 'Lounge member: billing', 'Lounge member: off sealed (sample now)']) expect(missing).toContain(x);
    expect(m.sources.length).toBeGreaterThan(0);
  });

  it('a field staff set stops being a sample, and bad values are refused', () => {
    let s = emptyLedger();
    s = savePlan(s, { id: 'pln-lounge', name: 'Lounge member', sealedPct: 15 }, at).state;
    expect(s.membership.plans['pln-lounge'].sampleFields).toEqual(['pointsPerDollar']);
    expect(s.membership.plans['pln-lounge'].sealedPct).toBe(15);
    expect(() => savePlan(s, { id: 'pln-lounge', name: 'x', sealedPct: 120 }, at)).toThrow(/0 to 100/);
    expect(() => saveProgram(s, { rewardPoints: 0 }, at)).toThrow();
    const n = savePlan(s, { name: 'VIP', priceCents: 2500, billing: 'monthly' }, at);
    expect(n.state.membership.plans[n.planId].sealedPct).toBeNull();
  });

  it('renewal dates follow billing, including short months', () => {
    expect(nextRenewal('monthly', '2026-01-31')).toBe('2026-02-28');
    expect(nextRenewal('yearly', '2028-02-29')).toBe('2029-02-28');
    expect(nextRenewal('one_time', today)).toBeUndefined();
    expect(nextRenewal(null, today)).toBeUndefined();
  });

  it('enrolls, renews from the old date, and restarts from today once lapsed', () => {
    const { s: s0, cid } = shop();
    let s = savePlan(s0, { id: 'pln-lounge', name: 'Lounge member', billing: 'monthly', priceCents: 2000 }, at).state;
    s = enroll(s, cid, 'pln-lounge', at);
    expect(s.customers[cid].renewsOn).toBe('2026-12-24');
    s = renew(s, cid, at);
    expect(s.customers[cid].renewsOn).toBe('2027-01-24');
    s = setRenewal(s, cid, '2026-11-01', at);
    expect(memberStatus(s, s.customers[cid], today)).toBe('lapsed');
    s = renew(s, cid, at);
    expect(s.customers[cid].renewsOn).toBe('2026-12-24');
    expect(memberStatus(s, s.customers[cid], today)).toBe('active');
    expect(memberStatus(s, s.customers[cid], '2026-12-15')).toBe('due');
  });

  it("won't renew a plan whose billing the shop hasn't set", () => {
    const { s: s0, cid } = shop();
    const s = enroll(s0, cid, 'pln-lounge', at);
    expect(s.customers[cid].renewsOn).toBeUndefined();
    expect(() => renew(s, cid, at)).toThrow(/until the shop sets its billing/);
  });

  it('member pricing: sealed at the plan rate, nothing for unset rates, nothing once lapsed', () => {
    const { s: s0, box, card, cid } = shop();
    expect(memberDiscountCents(s0, cid, box, today)).toBe(0);
    let s = enroll(s0, cid, 'pln-lounge', at);
    expect(memberDiscountCents(s, cid, box, today)).toBe(1500);
    expect(memberDiscountCents(s, cid, card, today)).toBe(0);
    s = savePlan(s, { id: 'pln-lounge', name: 'Lounge member', singlesPct: 5 }, at).state;
    expect(memberDiscountCents(s, cid, card, today)).toBe(200);
    s = setRenewal(s, cid, '2026-11-01', at);
    expect(memberDiscountCents(s, cid, box, today)).toBe(0);
    s = endMembership(s, cid, at);
    expect(s.customers[cid].member).toBe(false);
  });

  it('points come from paid orders at the plan rate and turn into store credit once the shop sets a reward', () => {
    const { s: s0, box, cid } = shop();
    let s = enroll(s0, cid, 'pln-lounge', at);
    const off = memberDiscountCents(s, cid, box, today);
    const o = createOrder(s, { channel: 'counter', at, memberId: cid, lines: [{ productId: box, qty: 1, discountCents: off }] });
    s = recordPayment(o.state, o.orderId, { processor: 'test', amountCents: 13500, tipCents: 0, at });
    expect(pointsOf(s, cid).earned).toBe(135);
    expect(() => redeemReward(s, cid, at)).toThrow(/hasn’t set a points reward/);
    s = saveProgram(s, { rewardPoints: 100, rewardCents: 500 }, at);
    expect(pointsOf(s, cid).rewardsReady).toBe(1);
    s = redeemReward(s, cid, at);
    expect(s.customers[cid].creditCents).toBe(500);
    expect(pointsOf(s, cid).left).toBe(35);
    expect(() => redeemReward(s, cid, at)).toThrow(/Needs 100 points/);
  });

  it('early access lists only members whose plan has it set', () => {
    const { s: s0, cid } = shop();
    let s = enroll(s0, cid, 'pln-lounge', at);
    expect(earlyAccessList(s, today)).toHaveLength(0);
    s = savePlan(s, { id: 'pln-lounge', name: 'Lounge member', earlyAccessHours: 24 }, at).state;
    expect(earlyAccessList(s, today).map((x) => x.hours)).toEqual([24]);
    expect(planPerks(s.membership.plans['pln-lounge']).map((x) => x.text)).toContain('Drops 24 hours early');
  });

  it('the sample shop has a renewal due and one lapsed, and assistants can read it', () => {
    const s = sampleLedger();
    const now = new Date().toISOString();
    const due = renewalsDue(s, now.slice(0, 10));
    expect(due.map((x) => x.status).sort()).toEqual(['due', 'lapsed']);
    const r = callAction(s, { name: 'membership_status', by: 'Dot', at: now });
    expect(r.outcome).toBe('read');
    expect(r.text).toMatch(/still waiting on the shop/);
    expect((r.result as { missing: string[] }).missing).toContain('Program name');
  });
});
