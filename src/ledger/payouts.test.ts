import { describe, expect, it } from 'vitest';
import { runCommand } from './commands';
import { payouts, payoutTotals } from './payouts';
import { sampleLedger } from './sample';

const at = '2026-12-02T20:00:00.000Z';

describe('payouts', () => {
  it('lists a cash card buy and a credit card buy', () => {
    const s0 = sampleLedger();
    const custId = Object.keys(s0.customers)[0];
    const card = { game: 'Pokémon', set: 'Base', number: '4', name: 'Charizard', condition: 'LP' as const };
    let s = runCommand(s0, { name: 'card.buy', input: { card, kind: 'raw', category: 'Singles', shelfPriceCents: 5000, paidCents: 3000, pay: 'cash' } }, { at }).state;
    s = runCommand(s, { name: 'card.buy', input: { card, kind: 'raw', category: 'Singles', shelfPriceCents: 5000, paidCents: 3500, pay: 'credit', customerId: custId } }, { at }).state;
    const before = payoutTotals(payouts(s0));
    const after = payoutTotals(payouts(s));
    expect(after.cashCents - before.cashCents).toBe(3000);
    expect(after.creditCents - before.creditCents).toBe(3500);
    const mine = payouts(s).filter((p) => p.at === at);
    expect(mine.map((p) => p.kind)).toEqual(['card_buy', 'card_buy']);
  });

  it('is newest first and every id is unique', () => {
    const list = payouts(sampleLedger());
    expect(list.length).toBeGreaterThan(0);
    expect(new Set(list.map((p) => p.id)).size).toBe(list.length);
    for (let i = 1; i < list.length; i++) expect(list[i - 1].at >= list[i].at).toBe(true);
  });
});
