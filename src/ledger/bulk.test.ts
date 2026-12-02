import { describe, expect, it } from 'vitest';
import { allocate, createLot, exactBatches, lotOffer, parseScannerCsv, receiveLot, splitCost, tradeToLot, updateLot } from './bulk';
import { addCustomer } from './customers';
import { emptyLedger, stockOf } from './ledger';
import type { LedgerState, LotHit } from './types';

const AT = '2026-11-24T15:00:00.000Z';
const hit = (name: string, marketCents: number, qty = 1): LotHit => ({ name, game: 'Pokémon', set: 'Prismatic Evolutions', number: '1', condition: 'NM', qty, marketCents, marketSource: 'Staff' });
const costOf = (s: LedgerState, pid: string) => Object.values(s.batches).filter((b) => b.productId === pid).reduce((n, b) => n + b.unitCostCents * b.qtyReceived, 0);

function lotWith(payout: 'cash' | 'credit', hits: LotHit[], bulk: { tierId: string; count: number }[], paidCents?: number) {
  let s = emptyLedger();
  const c = addCustomer(s, { name: 'Jordan L.', at: AT });
  s = c.state;
  const l = createLot(s, { customerId: c.customerId, payout, at: AT });
  s = updateLot(l.state, l.lotId, { hits, bulk, paidCents });
  return { s, lotId: l.lotId, customerId: c.customerId };
}

describe('bulk buying', () => {
  it('allocate and exactBatches always add up to the cent', () => {
    for (const [t, w] of [[1001, [1, 1, 1]], [7, [5, 0, 2]], [0, [3, 4]], [99, [0, 0]]] as [number, number[]][]) expect(allocate(t, w).reduce((a, b) => a + b, 0)).toBe(t);
    for (const [t, q] of [[1000, 3], [5, 1800], [4321, 7]]) {
      const b = exactBatches(t, q);
      expect(b.reduce((n, x) => n + x.qty, 0)).toBe(q);
      expect(b.reduce((n, x) => n + x.qty * x.unitCostCents, 0)).toBe(t);
    }
  });

  it('offers hits at the cash or credit percent and bulk at its tier rate', () => {
    const s = emptyLedger();
    const l = { hits: [hit('Umbreon ex', 4200)], bulk: [{ tierId: 'pkm-common', count: 1800 }, { tierId: 'pkm-holo', count: 140 }] };
    const cash = lotOffer(s.buyRates, { ...l, payout: 'cash' });
    expect(cash.hits[0].offerCents).toBe(2520);
    expect(cash.bulk.map((b) => b.offerCents)).toEqual([1440, 280]);
    expect(lotOffer(s.buyRates, { ...l, payout: 'credit' }).hits[0].offerCents).toBe(2940);
    expect(lotOffer(s.buyRates, { hits: [hit('Pikachu', 150)], bulk: [], payout: 'cash' }).hits[0].belowLine).toBe(true);
  });

  it('the three cost methods each add up to the price paid', () => {
    const s = emptyLedger();
    const l = { hits: [hit('Umbreon ex', 4200), hit('Gardevoir ex', 650, 2)], bulk: [{ tierId: 'pkm-common', count: 1800 }], payout: 'cash' as const };
    for (const m of ['market_value', 'fixed_bulk', 'zero_bulk'] as const) {
      const r = splitCost(s.buyRates, l, 3500, m);
      expect([...r.hits, ...r.bulk].reduce((a, b) => a + b, 0)).toBe(3500);
    }
    expect(splitCost(s.buyRates, l, 3500, 'zero_bulk').bulk).toEqual([0]);
    expect(splitCost(s.buyRates, l, 3500, 'fixed_bulk').bulk).toEqual([1440]);
    expect(splitCost(s.buyRates, l, 1000, 'fixed_bulk').bulk).toEqual([1000]);
    expect(splitCost(s.buyRates, { ...l, bulk: [] }, 3500, 'zero_bulk').note).toMatch(/one kind/);
  });

  it('taking a lot in puts hits and bulk on the shelf with the exact cost, and pays credit to the seller', () => {
    const { s, lotId, customerId } = lotWith('credit', [hit('Umbreon ex', 4200), hit('Gardevoir ex', 650, 2)], [{ tierId: 'pkm-common', count: 1800 }], 3333);
    const out = receiveLot(s, lotId, AT);
    const l = out.buyLots[lotId];
    expect(l.status).toBe('received');
    expect(out.customers[customerId].creditCents).toBe(3333);
    const pids = [...l.hits.map((h) => h.productId!), ...l.bulk.map((b) => b.productId!)];
    expect(pids.reduce((n, p) => n + costOf(out, p), 0)).toBe(3333);
    expect(stockOf(out, l.hits[1].productId!).available).toBe(2);
    expect(stockOf(out, l.bulk[0].productId!).available).toBe(1800);
    expect(out.products[l.hits[0].productId!].shelfPriceCents).toBe(4200);
    expect(out.comps[l.hits[0].productId!].source).toContain('Entered by staff');
    expect(() => receiveLot(out, lotId, AT)).toThrow(/already received/);
  });

  it('a second lot reuses the same bulk bin', () => {
    const a = lotWith('cash', [], [{ tierId: 'pkm-common', count: 500 }]);
    let s = receiveLot(a.s, a.lotId, AT);
    const l2 = createLot(s, { seller: 'Walk-in', payout: 'cash', at: AT });
    s = receiveLot(updateLot(l2.state, l2.lotId, { bulk: [{ tierId: 'pkm-common', count: 300 }] }), l2.lotId, AT);
    const pid = s.buyLots[a.lotId].bulk[0].productId!;
    expect(s.buyLots[l2.lotId].bulk[0].productId).toBe(pid);
    expect(stockOf(s, pid).available).toBe(800);
  });

  it('credit needs a customer, and an empty lot cannot be taken in', () => {
    let s = emptyLedger();
    const l = createLot(s, { seller: 'Walk-in', payout: 'credit', at: AT });
    s = updateLot(l.state, l.lotId, { hits: [hit('Mew ex', 900)] });
    expect(() => receiveLot(s, l.lotId, AT)).toThrow(/customer/);
    const e = createLot(emptyLedger(), { payout: 'cash', at: AT });
    expect(() => receiveLot(e.state, e.lotId, AT)).toThrow(/hits or bulk/);
  });

  it('reads scanner CSVs with quotes, odd headers, and cards under the hit line', () => {
    const r = emptyLedger().buyRates;
    const csv = ['Product Name,Set Name,Card Number,Condition,Quantity,TCG Market Price', '"Charizard ex, Special Illustration",Obsidian Flames,223,Near Mint,1,$118.50', 'Pidgey,Obsidian Flames,162,NM,40,0.05', ',x,1,NM,1,3', 'Mew ex,151,151,Lightly Played,2,'].join('\n');
    const out = parseScannerCsv(csv, 'scan.csv', r);
    expect(out.hits).toHaveLength(1);
    expect(out.hits[0]).toMatchObject({ name: 'Charizard ex, Special Illustration', marketCents: 11850, condition: 'NM', marketSource: 'scan.csv' });
    expect(out.underLine).toBe(40);
    expect(out.skipped.map((x) => x.row)).toEqual([4, 5]);
    expect(() => parseScannerCsv('Set,Qty\nA,1', 'x', r)).toThrow(/card name/);
    expect(() => parseScannerCsv('Name,Qty\nA,1', 'x', r)).toThrow(/price/);
  });
});

describe('website request to counter buy', () => {
  it('opens a buy from a request, carries bulk, lists slabs, and closes the request when taken in', async () => {
    const { requestTrade, tradeTotals } = await import('./trades');
    let s = emptyLedger();
    const c = addCustomer(s, { name: 'Priya S.', at: AT });
    s = c.state;
    const r = requestTrade(s, {
      name: 'Priya S.',
      customerId: c.customerId,
      cards: [
        { card: { game: 'Pokémon', set: '151', number: '25', name: 'Pikachu', condition: 'NM' }, qty: 3 },
        { card: { game: 'Pokémon', set: '151', number: '6', name: 'Charizard', grader: 'PSA', grade: '9' }, qty: 1 },
      ],
      bulk: [{ tierId: 'pkm-common', count: 2400 }],
      at: AT,
    });
    expect(tradeTotals(r.state.trades[r.tradeId], r.state.buyRates)).toMatchObject({ bulkCards: 2400, cashCents: 1920, creditCents: 2880 });
    const o = tradeToLot(r.state, r.tradeId, AT);
    const l = o.state.buyLots[o.lotId];
    expect(l.payout).toBe('credit');
    expect(l.hits).toHaveLength(1);
    expect(l.bulk).toEqual([{ tierId: 'pkm-common', count: 2400 }]);
    expect(l.note).toContain('Charizard PSA 9');
    expect(o.state.trades[r.tradeId]).toMatchObject({ lotId: o.lotId, status: 'seen' });
    expect(tradeToLot(o.state, r.tradeId, AT).lotId).toBe(o.lotId);
    expect(() => receiveLot(o.state, o.lotId, AT)).toThrow(/market price for Pikachu/);
    const priced = updateLot(o.state, o.lotId, { hits: [{ ...l.hits[0], marketCents: 300 }] });
    const done = receiveLot(priced, o.lotId, AT);
    expect(done.trades[r.tradeId].status).toBe('bought');
  });
});
