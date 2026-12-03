import { describe, expect, it } from 'vitest';
import { periodOf } from './askDepot';
import { addCustomer, checkIn, checkedInToday } from './customers';
import { emptyLedger } from './ledger';
import { memberStatus, renew } from './membership';

// 8 pm Eastern on Dec 2 is 01:00 UTC on Dec 3. Every rule below has to file it under Dec 2.
const EVENING = '2026-12-03T01:00:00.000Z';
const NEXT_MORNING = '2026-12-03T15:00:00.000Z';

describe('shop days everywhere', () => {
  it('counts an 8 pm Lounge visit on its own day and lets the member back in the next morning', () => {
    const r = addCustomer(emptyLedger(), { name: 'Evening Regular', member: true, at: '2026-11-01T15:00:00.000Z' });
    let s = checkIn(r.state, r.customerId, EVENING);
    expect(() => checkIn(s, r.customerId, '2026-12-03T02:30:00.000Z')).toThrow('already checked in today');
    expect(checkedInToday(s, '2026-12-02T18:00:00.000Z').map((c) => c.name)).toEqual(['Evening Regular']);
    expect(checkedInToday(s, NEXT_MORNING)).toEqual([]);
    s = checkIn(s, r.customerId, NEXT_MORNING);
    expect(s.customers[r.customerId].visits).toHaveLength(2);
  });

  it("Ask Depot's today runs midnight to midnight in Pittsburgh", () => {
    const p = periodOf('sales today', EVENING);
    expect(p.from).toBe('2026-12-02T05:00:00.000Z');
    expect(p.to).toBe('2026-12-03T05:00:00.000Z');
    const y = periodOf('yesterday', EVENING);
    expect(y.from).toBe('2026-12-01T05:00:00.000Z');
  });

  it('keeps midnight right across the change back to standard time', () => {
    const p = periodOf('this week', '2026-11-02T15:00:00.000Z');
    expect(p.from).toBe('2026-10-27T04:00:00.000Z');
    expect(p.to).toBe('2026-11-03T05:00:00.000Z');
  });

  it('renews from the shop day, so a renewal at 8 pm on the due date is not counted as late', () => {
    let s = emptyLedger();
    const r = addCustomer(s, { name: 'Due Today', member: true, at: '2026-11-02T15:00:00.000Z' });
    s = r.state;
    const plan = Object.values(s.membership.plans).find((x) => x.active)!;
    s.customers[r.customerId] = { ...s.customers[r.customerId], planId: plan.id, renewsOn: '2026-12-02' };
    expect(memberStatus(s, s.customers[r.customerId], EVENING)).toBe('due');
    if (plan.billing === 'monthly') expect(renew(s, r.customerId, EVENING).customers[r.customerId].renewsOn).toBe('2027-01-02');
  });
});
