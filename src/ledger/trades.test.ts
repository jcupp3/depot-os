import { describe, expect, it } from 'vitest';
import { sampleLedger } from './sample';
import { emptyLedger } from './ledger';
import { estimate, marketOnFile, openTrades, requestTrade, setTradeStatus, tradeTotals } from './trades';

const at = '2026-11-24T15:00:00.000Z';
describe('trade-in requests', () => {
  const s = sampleLedger();
  it('prices a card that is already on file, by condition', () => {
    const nm = marketOnFile(s, { game: 'Pokémon', set: '151', number: '199/165', name: 'Charizard ex', condition: 'NM' })!;
    const lp = marketOnFile(s, { game: 'Pokémon', set: '151', number: '199/165', name: 'charizard EX', condition: 'LP' })!;
    expect(nm).toBeGreaterThan(0);
    expect(lp).toBe(Math.round(nm * 0.85));
    const e = estimate(s, { game: 'Pokémon', set: '151', number: '199/165', name: 'Charizard ex', condition: 'NM' })!;
    expect(e.cashCents).toBeLessThan(e.creditCents);
  });
  it('leaves unknown cards for the counter to price', () => {
    expect(estimate(s, { game: 'Baseball', set: 'x', number: '1', name: 'Nobody Special' })).toBeUndefined();
  });
  it('records a request, totals it and closes it', () => {
    const r = requestTrade(s, {
      name: 'Test',
      cards: [
        { card: { game: 'Pokémon', set: '151', number: '199/165', name: 'Charizard ex', condition: 'NM' }, qty: 2 },
        { card: { game: 'Baseball', set: 'x', number: '1', name: 'Nobody Special' }, qty: 1 },
        { card: { game: 'Pokémon', set: '', number: '', name: '  ' }, qty: 1 },
      ],
      at,
    });
    const t = r.state.trades[r.tradeId];
    expect(t.cards).toHaveLength(2);
    expect(t.number).toMatch(/^TR-\d+$/);
    const tot = tradeTotals(t);
    expect(tot.priced).toBe(2);
    expect(tot.total).toBe(3);
    expect(tot.cashCents).toBe(t.cards[0].estimate!.cashCents * 2);
    const closed = setTradeStatus(r.state, r.tradeId, 'bought', at);
    expect(openTrades(closed).find((x) => x.id === r.tradeId)).toBeUndefined();
    expect(s.trades[r.tradeId]).toBeUndefined();
  });
  it('refuses a request with no name or no cards', () => {
    expect(() => requestTrade(emptyLedger(), { name: '', cards: [{ card: { game: 'P', set: '', number: '', name: 'x' }, qty: 1 }], at })).toThrow();
    expect(() => requestTrade(emptyLedger(), { name: 'A', cards: [], at })).toThrow();
  });
});
