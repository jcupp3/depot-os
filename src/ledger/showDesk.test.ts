import { describe, expect, it } from 'vitest';
import { sampleLedger } from './sample';
import { addProduct, createShow, emptyLedger, receiveBatch, reserveForShow } from './ledger';
import { dropRadar, marketPulse, showDesk } from './showDesk';
import { sampleReleases } from './showDeskSample';

const at = new Date().toISOString();
describe('show desk', () => {
  it('only the shop’s own received stock can open preorders; a retail restock never does', () => {
    let s = emptyLedger();
    const a = addProduct(s, { sku: 'A', name: 'Box A', category: 'Pokémon', kind: 'sealed', shelfPriceCents: 1000, at });
    s = addProduct(a.state, { sku: 'B', name: 'Box B', category: 'Pokémon', kind: 'sealed', shelfPriceCents: 1000, at }).state;
    s = receiveBatch(s, { productId: a.productId, qty: 6, unitCostCents: 500, at }).state;
    const sig = dropRadar(
      [
        { title: 'A in', date: '2026-12-01', fetchedAt: at, kind: 'distributor', sku: 'A' },
        { title: 'B coming', date: '2026-12-02', fetchedAt: at, kind: 'distributor', sku: 'B' },
        { title: 'A at a big store', date: '2026-12-03', fetchedAt: at, kind: 'retail_restock', sku: 'A' },
        { title: 'Old news', date: '2026-12-04', fetchedAt: '2026-01-01T00:00:00Z', kind: 'distributor', sku: 'A' },
        { title: 'Unknown', date: '2026-12-05', fetchedAt: at, kind: 'distributor', sku: 'ZZZ' },
      ],
      s,
      at,
    );
    expect(sig.map((x) => x.holdPreorders)).toEqual([false, true, true, true, true]);
    expect(sig[2].depotStock).toBe(false);
    expect(sig[2].why).toMatch(/not Depot stock/);
    expect(sig[3].stale).toBe(true);
  });
  it('shows no market price where the shop has none', () => {
    const s = emptyLedger();
    const a = addProduct(s, { sku: 'A', name: 'Box A', category: 'Pokémon', kind: 'sealed', shelfPriceCents: 1000, at });
    const p = marketPulse([{ productId: a.productId }], a.state, at);
    expect(p[0].marketCents).toBeUndefined();
  });
  it('splits stock on the shelf from stock held for this show and other places', () => {
    let s = emptyLedger();
    const a = addProduct(s, { sku: 'A', name: 'Box A', category: 'Pokémon', kind: 'sealed', shelfPriceCents: 1000, at });
    s = receiveBatch(a.state, { productId: a.productId, qty: 10, unitCostCents: 500, at }).state;
    const one = createShow(s, 'One', '2026-12-01', at);
    const two = createShow(one.state, 'Two', '2026-12-02', at);
    s = reserveForShow(two.state, one.showId, a.productId, 4, at);
    s = reserveForShow(s, two.showId, a.productId, 2, at);
    const d = showDesk(s, one.showId, [], at);
    expect(d.rows[0]).toMatchObject({ available: 4, heldHere: 4, heldElsewhere: 2 });
    expect(d.empty).toBe(true);
  });
  it('the sample desk has one stale reading and the retail restock marked', () => {
    const s = sampleLedger();
    const show = Object.values(s.shows).find((x) => x.status === 'planned')!;
    const d = showDesk(s, show.id, sampleReleases(), at);
    expect(d.staleSignals).toBe(1);
    expect(d.signals.find((x) => x.title.includes('big-box'))!.depotStock).toBe(false);
    expect(d.heldUnits).toBeGreaterThan(0);
  });
});
