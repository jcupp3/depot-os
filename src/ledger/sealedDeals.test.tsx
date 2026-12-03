import { describe, expect, test } from 'vitest';
import { renderToString } from 'react-dom/server';
import { sampleLedger } from './sample';
import { addProduct, receiveBatch } from './ledger';
import { addIncoming } from './dropDesk';
import { boxCost, boxSpeed, findSealedDeals, lineOf, sealedOffer, sportsPreorders, sportsSpeedBoard, type SealedListing, type SealedSold } from './sealedDeals';
import { sampleSealedListings, sampleSealedSold, sampleSportsReleases } from './sealedSample';
import { callAction } from './assist';
import { DealFinder } from '../office/DealFinder';
import { Restock, SealedDeals, WalkIn } from '../office/SealedDeals';
import type { LedgerState } from './types';

const at = new Date().toISOString();
const ago = (h: number) => new Date(Date.parse(at) - h * 3_600_000).toISOString();
const idOf = (s: LedgerState, sku: string) => Object.values(s.products).find((p) => p.sku === sku)!.id;
const base = (over: Partial<SealedListing>): SealedListing => ({ id: 'x', title: 'Box', source: 'ebay', kind: 'buy_now', priceCents: 20000, shippingCents: 0, fetchedAt: at, boxes: 1, sku: 'FB-26-TCHR-HOB', seller: { feedback: 5000, pct: 100 }, wrapPhotos: true, ...over });
const html = (el: React.ReactElement) => renderToString(el).replace(/&#x27;/g, "'").replace(/&quot;/g, '"');

describe('sealed sports deal finder', () => {
  const s = sampleLedger();
  const sold = sampleSealedSold(s, at);
  const rows = findSealedDeals(s, sampleSealedListings(s, at), sold, at);

  test('sample listings show each kind of result, all marked sample', () => {
    const v = new Set(rows.map((r) => r.verdict));
    for (const k of ['deal', 'fair', 'over', 'unknown']) expect(v.has(k as never)).toBe(true);
    expect(rows.every((r) => r.flags.includes('Sample listing'))).toBe(true);
    expect(rows.some((r) => r.risk === 'high')).toBe(true);
    expect(rows.some((r) => r.overstock)).toBe(true);
  });

  test('a case is priced per box with shipping, and profit uses the lower of shelf and recent sales', () => {
    const r = findSealedDeals(s, [base({ priceCents: 240000, shippingCents: 3600, boxes: 12, sku: 'BB-25-TCHR-HOB' })], sold, at)[0];
    expect(r.perBoxCents).toBe(Math.round(243600 / 12));
    expect(r.sellFrom).toBe('sold');
    expect(r.sellCents).toBeLessThan(s.products[idOf(s, 'BB-25-TCHR-HOB')].shelfPriceCents);
    expect(r.profitPerBoxCents).toBe(r.sellCents! - r.perBoxCents);
    expect(r.totalProfitCents).toBe(r.profitPerBoxCents! * 12);
  });

  test('a case SKU counts as its boxes', () => {
    const r = findSealedDeals(s, [base({ sku: 'HK-UD-S1-CASE', boxes: 12, priceCents: 180000 })], sold, at)[0];
    expect(r.box?.sku).toBe('HK-UD-S1-HOB');
    expect(r.perBoxCents).toBe(15000);
  });

  test('cost comes only from records: invoice, received stock, an open order, or nothing', () => {
    expect(boxCost(s, idOf(s, 'FB-26-TCHR-HOB'))?.from).toBe('received');
    const inv = receiveBatch(s, { productId: idOf(s, 'FB-26-TCHR-HOB'), qty: 2, unitCostCents: 22800, at: ago(1), supplier: 'Southern Hobby', reference: 'INV-5521' }).state;
    const c = boxCost(inv, idOf(inv, 'FB-26-TCHR-HOB'))!;
    expect(c).toMatchObject({ cents: 22800, from: 'invoice' });
    expect(c.detail).toContain('INV-5521');
    const added = addProduct(s, { sku: 'BB-26-BOW-HOB', name: '2026 Bowman Baseball Hobby Box', category: 'Baseball', kind: 'sealed', shelfPriceCents: 29999, at: ago(2) });
    expect(boxCost(added.state, added.productId)).toBeUndefined();
    const ordered = addIncoming(added.state, { productId: added.productId, qty: 6, unitCostCents: 21000, eta: at.slice(0, 10), supplier: 'Distributor', at: ago(1) }).state;
    expect(boxCost(ordered, added.productId)).toMatchObject({ cents: 21000, from: 'on_order' });
    const r = findSealedDeals(added.state, [base({ sku: 'BB-26-BOW-HOB' })], [], at)[0];
    expect(r.cost).toBeUndefined();
    expect(r.verdict).not.toBe('unknown');
  });

  test('a case batch gives the per-box cost', () => {
    const r = receiveBatch(s, { productId: idOf(s, 'HK-UD-S1-CASE'), qty: 1, unitCostCents: 168000, at: ago(1), reference: 'INV-9' }).state;
    expect(boxCost(r, idOf(r, 'HK-UD-S1-HOB'))).toMatchObject({ cents: 14000, from: 'invoice' });
  });

  test('resealed risk: wording, a price far under recent sales, new sellers and no wrap photo', () => {
    const words = findSealedDeals(s, [base({ title: 'Hobby box resealed' })], sold, at)[0];
    expect(words.risk).toBe('high');
    const cheap = findSealedDeals(s, [base({ priceCents: 12000 })], sold, at)[0];
    expect(cheap.risk).toBe('high');
    expect(cheap.riskWhy.join(' ')).toMatch(/under recent sales/);
    const newbie = findSealedDeals(s, [base({ seller: { feedback: 10, pct: 100 }, wrapPhotos: false })], sold, at)[0];
    expect(newbie.risk).toBe('high');
    const clean = findSealedDeals(s, [base({ priceCents: 23000 })], sold, at)[0];
    expect(clean.risk).toBe('low');
  });

  test('high-risk and overstocked deals sort after clean ones', () => {
    const firstRisky = rows.findIndex((r) => r.risk === 'high');
    const lastClean = rows.map((r, i) => (r.verdict === 'deal' && r.risk !== 'high' && !r.overstock && !r.stale ? i : -1)).reduce((a, b) => Math.max(a, b));
    expect(lastClean).toBeGreaterThanOrEqual(0);
    expect(firstRisky).toBeGreaterThan(lastClean);
  });

  test('no number is made up: an item not in the catalog gets no price, and one not on the shelf is marked estimated', () => {
    const r = findSealedDeals(s, [base({ sku: undefined, title: '2026 Bowman Baseball Hobby Box' })], sold, at)[0];
    expect(r.verdict).toBe('unknown');
    expect(r.profitPerBoxCents).toBeUndefined();
    const off = structuredClone(s);
    off.products[idOf(off, 'FB-26-TCHR-HOB')].active = false;
    const est = findSealedDeals(off, [base({})], sold, at)[0];
    expect(est.estimated).toBe(true);
    expect(est.sellFrom).toBe('sold');
    const none = findSealedDeals(off, [base({})], [], at)[0];
    expect(none.verdict).toBe('unknown');
  });

  test('sell speed and overstock come from the shop’s own paid orders', () => {
    const fb = boxSpeed(s, idOf(s, 'FB-26-TCHR-HOB'), at);
    expect(fb.sold).toBe(1);
    expect(fb.incoming).toBe(4);
    expect(boxSpeed(s, idOf(s, 'HK-UD-S1-HOB'), at).status).toBe('no_sales');
    expect(boxSpeed(s, idOf(s, 'BK-PRZ-BLST'), at).status).toBe('over');
    const board = sportsSpeedBoard(s, at);
    expect(board[0].speed.perWeek).toBeGreaterThanOrEqual(board[board.length - 1].speed.perWeek);
    expect(board.every((r) => r.box.category !== 'Marvel')).toBe(true);
  });

  test('a fast seller that is running low gets a reorder count', () => {
    const fast = structuredClone(s);
    const id = idOf(fast, 'BK-PRZ-BLST');
    for (const b of Object.values(fast.batches).filter((x) => x.productId === id)) fast.stock[b.id].available = 0;
    const row = sportsSpeedBoard(fast, at).find((r) => r.box.id === id)!;
    expect(row.speed.status).toBe('low');
    expect(row.reorder).toBeGreaterThan(0);
  });

  test('preorders match the closest line the shop has sold', () => {
    expect(lineOf('2026 Bowman Chrome Baseball Hobby Box')).toEqual({ brand: 'bowman', line: 'bowman chrome', sport: 'baseball' });
    expect(lineOf('2025-26 Upper Deck Series 2 Hockey Hobby Box (sample)').line).toBe('upper deck series');
    const pre = sportsPreorders(s, sampleSportsReleases(Date.parse(at)), at);
    const prizm = pre.find((r) => r.title.includes('Prizm'))!;
    expect(prizm.match).toBe('line');
    expect(prizm.history[0].name).toContain('Prizm');
    expect(prizm.suggest).toBeGreaterThan(0);
    const bowman = pre.find((r) => r.title.includes('Bowman'))!;
    expect(bowman.history).toHaveLength(0);
    expect(bowman.suggest).toBe(0);
    expect(pre.every((r) => !/pok[eé]mon/i.test(r.title))).toBe(true);
  });

  test('walk-in offer: lower when overstocked, capped at distributor cost, none without a price', () => {
    const fb = sealedOffer(s, idOf(s, 'FB-26-TCHR-HOB'), 2, sold, at);
    expect(fb.boxes).toBe(2);
    expect(fb.cashTotalCents).toBe(fb.cashCents! * 2);
    expect(fb.cashCents!).toBeLessThanOrEqual(fb.cost!.cents);
    const hk = sealedOffer(s, idOf(s, 'HK-UD-S1-CASE'), 1, sold, at);
    expect(hk.boxes).toBe(12);
    expect(hk.notes.join(' ')).toMatch(/Lowered 10 points/);
    const rich: SealedSold[] = [0, 1, 2].map((i) => ({ sku: 'FB-26-TCHR-HOB', at: ago(5 + i), priceCents: 60000, venue: 'eBay sold', source: 'sample' }));
    const off = structuredClone(s);
    off.products[idOf(off, 'FB-26-TCHR-HOB')].shelfPriceCents = 60000;
    const capped = sealedOffer(off, idOf(off, 'FB-26-TCHR-HOB'), 1, rich, at);
    expect(capped.cashCents).toBe(23500);
    expect(capped.notes.join(' ')).toMatch(/capped at your distributor cost/);
    const added = addProduct(s, { sku: 'X', name: 'Mystery Football Box', category: 'Football', kind: 'sealed', shelfPriceCents: 0, at });
    expect(sealedOffer(added.state, added.productId, 1, [], at).cashCents).toBeUndefined();
  });

  test('assistants can read it and nothing changes', () => {
    const r = callAction(s, { name: 'find_sealed_deals', by: 'Dot', at });
    expect(r.state.products).toEqual(s.products);
    expect(r.state.orders).toEqual(s.orders);
    expect(r.state.batches).toEqual(s.batches);
  });

  test('the screens show deals, risk, restock and the walk-in offer', () => {
    const deals = html(<DealFinder s={s} start="sealed" />);
    for (const t of ['Singles and slabs', 'Sealed sports deals', 'Sample listings', 'Resealed risk high', 'Your cost', 'a box landed', 'Nothing is bid on or bought']) expect(deals).toContain(t);
    expect(html(<DealFinder s={s} />)).toContain('Sealed sports');
    expect(html(<SealedDeals s={s} />)).toContain('Box and case deals');
    const restock = html(<Restock s={s} at={at} />);
    for (const t of ["What's selling", 'Overstocked', 'Upcoming releases', 'to preorder', 'Prizm']) expect(restock).toContain(t);
    const walk = html(<WalkIn s={s} at={at} />);
    for (const t of ['Cash offer', 'Store credit offer', 'Check before you pay', 'Sample buy rates']) expect(walk).toContain(t);
  });
});
