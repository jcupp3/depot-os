// Ledger fixes found while reviewing Codex's PRs #21, #33 and #44.
import { describe, expect, it } from 'vitest';
import { booksOf, importBankLines } from './books';
import { planDiscountCents } from './membership';
import { sampleLedger } from './sample';
import { shopMonthRange } from './shopTime';
import { taxReport } from './tax';
import { LedgerError } from './types';

const at = '2026-12-04T15:00:00.000Z';

describe('bank import', () => {
  // The demo's sample bank lines, loaded the way the Books screen's sample button does.
  const withSample = () => importBankLines(sampleLedger(), { lines: [{ date: '2026-11-03', description: 'NORTH MERCHANT DEP', amountCents: 12537 }, { date: '2026-11-04', description: 'ONLINE PMT LANDLORD', amountCents: -180000 }], file: 'sample', sample: true, at }).state;

  it('refuses a file with no lines instead of wiping the sample bank (PR 21)', () => {
    const s = withSample();
    expect(booksOf(s).bank).toHaveLength(2);
    expect(() => importBankLines(s, { lines: [], file: 'empty.csv', at })).toThrow(LedgerError);
    expect(() => importBankLines(s, { lines: [], file: 'empty.csv', at })).toThrow(/no lines/);
    expect(booksOf(s).bank).toHaveLength(2);
    expect(booksOf(s).sample).toBe(true);
  });
  it('still lets a real file replace the sample lines', () => {
    const s = importBankLines(withSample(), { lines: [{ date: '2026-12-01', description: 'NORTH MERCHANT DEP', amountCents: 9900 }], file: 'bank.csv', at }).state;
    expect(booksOf(s).bank.map((l) => l.amountCents)).toEqual([9900]);
    expect(booksOf(s).sample).toBe(false);
  });
});

describe('member discount rounding (PR 44)', () => {
  it('7.25% of $30.00 is 218 cents, not 217', () => {
    const s = sampleLedger();
    const sealed = Object.values(s.products).find((p) => p.kind === 'sealed' && !p.ticketFor && p.category === 'Pokémon')!;
    const plan = { ...Object.values(s.membership.plans)[0], sealedPct: 7.25 };
    expect(planDiscountCents(s, plan, sealed.id, 3000)).toBe(218);
    expect(planDiscountCents(s, { ...plan, sealedPct: 10 }, sealed.id, 1999)).toBe(200);
    expect(planDiscountCents(s, { ...plan, sealedPct: 10 }, sealed.id, 1995)).toBe(200);
  });
  it('matches exact half-up rounding for every price up to $100 at common rates', () => {
    const s = sampleLedger();
    const sealed = Object.values(s.products).find((p) => p.kind === 'sealed' && !p.ticketFor && p.category === 'Pokémon')!;
    const plan = Object.values(s.membership.plans)[0];
    for (const pct of [5, 7.25, 10, 12.5, 15]) {
      const bps = Math.round(pct * 100);
      for (let c = 1; c <= 10_000; c++) {
        // Exact half-up on integers: floor((c * bps * 2 + 10000) / 20000).
        const exact = Math.floor((c * bps * 2 + 10_000) / 20_000);
        if (planDiscountCents(s, { ...plan, sealedPct: pct }, sealed.id, c) !== exact) throw new Error(`${pct}% of ${c}`);
      }
    }
  });
});

describe('shop month range (PR 33)', () => {
  it('runs from midnight on the 1st in Pittsburgh, across daylight saving and the year end', () => {
    expect(shopMonthRange('2026-12-04')).toEqual({ month: '2026-12', from: '2026-12-01T05:00:00.000Z', to: '2027-01-01T05:00:00.000Z' });
    expect(shopMonthRange('2026-12-04', 1)).toEqual({ month: '2026-11', from: '2026-11-01T04:00:00.000Z', to: '2026-12-01T05:00:00.000Z' });
    expect(shopMonthRange('2026-03-15')).toEqual({ month: '2026-03', from: '2026-03-01T05:00:00.000Z', to: '2026-04-01T04:00:00.000Z' });
    expect(shopMonthRange('2026-01-10', 1).month).toBe('2025-12');
    expect(shopMonthRange('2026-02-10', 14).month).toBe('2024-12');
  });
  it('takes the shop day of a timestamp: 11 pm on Nov 30 in Pittsburgh is still November', () => {
    expect(shopMonthRange('2026-12-01T04:00:00.000Z').month).toBe('2026-11');
  });
  it('feeds taxReport directly', () => {
    const r = shopMonthRange(at);
    expect(() => taxReport(sampleLedger(), r.from, r.to)).not.toThrow();
  });
});
