import { describe, expect, it } from 'vitest';
import { isStale, quoteFromTcgdex, scryfallQuote, searchLinks, tcgdexQuote, withEntered, withQuote } from './pricing';

const fake = (routes: Record<string, unknown>) => async (url: string) => {
  const k = Object.keys(routes).find((r) => url.includes(r));
  return k ? { ok: true, status: 200, json: async () => routes[k] } : { ok: false, status: 404, json: async () => null };
};
const detail = (id: string, set: string, total: number, price: number) => ({
  id,
  localId: '199',
  name: 'Charizard ex',
  set: { name: set, cardCount: { official: total } },
  pricing: { tcgplayer: { updated: '2026-11-24T10:00:00Z', holofoil: { marketPrice: price } } },
});

describe('free prices', () => {
  it('TCGdex: matches name and number, prefers the same set, reads TCGplayer market', async () => {
    const f = fake({
      '/cards?name=': [
        { id: 'sv03.5-199', localId: '199', name: 'Charizard ex' },
        { id: 'other-199', localId: '199', name: 'Charizard ex' },
        { id: 'sv03.5-006', localId: '006', name: 'Charizard ex' },
      ],
      '/cards/sv03.5-199': detail('sv03.5-199', '151', 165, 172.5),
      '/cards/other-199': detail('other-199', 'Something Else', 200, 20),
    });
    const q = await tcgdexQuote({ game: 'Pokémon', name: 'Charizard ex', set: '151', number: '199/165' }, f);
    expect(q?.rawCents).toBe(17250);
    expect(q?.source).toBe('TCGplayer market via TCGdex');
    expect(q?.matched).toContain('151');
  });

  it('TCGdex: with no number, only trusts the same set', async () => {
    const f = fake({ '/cards?name=': [{ id: 'x-1', localId: '1', name: 'Pikachu' }], '/cards/x-1': detail('x-1', 'Other', 10, 1) });
    expect(await tcgdexQuote({ game: 'Pokémon', name: 'Pikachu', set: '151', number: '' }, f)).toBeNull();
  });

  it('a card with no TCGplayer price has no quote', () => {
    expect(quoteFromTcgdex({ id: 'x', localId: '1', name: 'x', pricing: {} })).toBeNull();
  });

  it('Scryfall: reads the USD price of the matching printing', async () => {
    const f = fake({
      '/cards/search': { data: [{ name: 'Sheoldred, the Apocalypse', set_name: 'Dominaria United', collector_number: '107', prices: { usd: '78.40', usd_foil: '95.00' } }] },
    });
    const q = await scryfallQuote({ game: 'Magic', name: 'Sheoldred, the Apocalypse', set: 'Dominaria United', number: '107' }, f);
    expect(q?.rawCents).toBe(7840);
  });

  it('a refresh keeps saved PSA prices and sold listings', () => {
    const at = '2026-11-24T12:00:00Z';
    let c = withEntered(undefined, { kind: 'psa10', cents: 50000 }, at);
    c = withEntered(c, { kind: 'sale', sale: { at, priceCents: 48000, venue: 'eBay sold', grade: 'PSA 10' } }, at);
    const r = withQuote(c, { rawCents: 17000, source: 'TCGplayer market via TCGdex', matched: 'x', asOf: at });
    expect(r.psa10Cents).toBe(50000);
    expect(r.sales).toHaveLength(1);
    expect(r.rawCents).toBe(17000);
    expect(isStale(r, Date.parse(at) + 1000)).toBe(false);
    expect(isStale(r, Date.parse(at) + 2 * 86400000)).toBe(true);
  });

  it('builds exact-card searches', () => {
    const links = searchLinks({ game: 'Pokémon', name: 'Umbreon ex', set: 'Prismatic Evolutions', number: '161/131', condition: 'NM' });
    const ebay = links.find((l) => l.label === 'eBay sold, PSA 10')!;
    expect(ebay.href).toContain('LH_Sold=1');
    expect(decodeURIComponent(ebay.href)).toContain('Umbreon ex 161/131 Prismatic Evolutions PSA 10');
    expect(links.some((l) => l.label === 'TCGplayer')).toBe(true);
  });
});
