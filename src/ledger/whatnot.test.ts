import { describe, expect, it } from 'vitest';
import { parseCents, readCsv } from './csv';
import SAMPLE from './fixtures/whatnot-orders.SAMPLE.csv?raw';
import { addProduct, createShow, emptyLedger, receiveBatch, releaseShow, reserveForShow, stockOf } from './ledger';
import { showSettlement } from './reports';
import type { LedgerState } from './types';
import { shopTimeToIso } from './shopTime';
import { importWhatnot, previewWhatnot, whatnotDate } from './whatnot';

const at = '2026-11-28T15:00:00.000Z';

function shop() {
  let s: LedgerState = emptyLedger();
  const box = addProduct(s, { sku: 'SMP-BOX', name: 'Booster Box, Sample Set', shelfPriceCents: 14999, at });
  const pack = addProduct(box.state, { sku: 'SMP-PACK', name: 'Sample Booster Pack', shelfPriceCents: 3200, at });
  s = receiveBatch(pack.state, { productId: box.productId, qty: 3, unitCostCents: 9000, at }).state;
  s = receiveBatch(s, { productId: pack.productId, qty: 10, unitCostCents: 1800, at }).state;
  const show = createShow(s, 'Friday break (sample)', '2026-11-28', at);
  s = reserveForShow(show.state, show.showId, box.productId, 2, at);
  s = reserveForShow(s, show.showId, pack.productId, 6, at);
  return { s, showId: show.showId, box: box.productId, pack: pack.productId };
}

describe('CSV and money reading', () => {
  it('reads quoted commas, quotes, line breaks, CRLF and a BOM', () => {
    expect(readCsv('﻿a,b\r\n"x, y","say ""hi"""\n"two\nlines",3\n\n')).toEqual([
      ['a', 'b'],
      ['x, y', 'say "hi"'],
      ['two\nlines', '3'],
    ]);
  });
  it('turns money text into exact cents', () => {
    expect(parseCents('$1,234.56')).toBe(123456);
    expect(parseCents('0.1')).toBe(10);
    expect(parseCents('12')).toBe(1200);
    expect(parseCents('(4.50)')).toBe(-450);
    expect(parseCents('-$4.50')).toBe(-450);
    expect(parseCents('19.99 USD')).toBe(1999);
    // 0.1 + 0.2 style float error can't happen: no floats are involved.
    expect(parseCents('1.005')).toBeNull();
    expect(parseCents('abc')).toBeNull();
    expect(parseCents('')).toBeNull();
  });
  it('reads Whatnot dates as shop time, across daylight saving', () => {
    expect(whatnotDate('2026-11-28 20:05')).toBe('2026-11-29T01:05:00.000Z');
    expect(whatnotDate('11/28/2026 8:31 PM')).toBe('2026-11-29T01:31:00.000Z');
    expect(whatnotDate('2026-07-04 12:00')).toBe('2026-07-04T16:00:00.000Z');
    expect(whatnotDate('2026-11-28T20:05:00-05:00')).toBe('2026-11-29T01:05:00.000Z');
    expect(whatnotDate('13/40/2026')).toBeNull();
    expect(shopTimeToIso(2026, 3, 8, 3, 30)).toBe('2026-03-08T07:30:00.000Z');
  });
  it('refuses times that never happened, and takes the earlier of a repeated hour', () => {
    expect(whatnotDate('2026-02-30 12:00')).toBeNull();
    expect(whatnotDate('2/29/2026')).toBeNull();
    expect(whatnotDate('2028-02-29 12:00')).toBe('2028-02-29T17:00:00.000Z');
    // Clocks spring forward at 2 am on Mar 8, 2026: 2:30 am does not exist in Pittsburgh.
    expect(whatnotDate('2026-03-08 02:30')).toBeNull();
    expect(shopTimeToIso(2026, 3, 8, 1, 59)).toBe('2026-03-08T06:59:00.000Z');
    // Clocks fall back at 2 am on Nov 1, 2026: 1:30 am happens twice. Daylight time (the first) is taken.
    expect(whatnotDate('2026-11-01 01:30')).toBe('2026-11-01T05:30:00.000Z');
    expect(whatnotDate('2026-11-01 02:30')).toBe('2026-11-01T07:30:00.000Z');
  });
});

describe('Whatnot import', () => {
  it('previews the sample file with totals, skips the cancelled order, and lists no problems', () => {
    const { s, showId } = shop();
    const p = previewWhatnot(s, showId, SAMPLE, 'whatnot-orders.SAMPLE.csv');
    expect(p.problems).toEqual([]);
    expect(p.skipped).toEqual([{ row: 6, reason: 'Order WN-1004 is cancelled' }]);
    expect(p.totals).toEqual({ orders: 3, units: 7, salesCents: 44599, feesCents: 4997, shippingPaidCents: 1850, labelCents: 1990, payoutCents: 39462 });
    expect(p.sales.find((x) => x.orderId === 'WN-1002')!.lines).toHaveLength(2);
    expect(p.warnings).toEqual([]);
  });

  it('importing the sample settles the show (BACKLOG 30)', () => {
    const { s, showId, box, pack } = shop();
    const p = previewWhatnot(s, showId, SAMPLE, 'whatnot-orders.SAMPLE.csv');
    const { state, imported } = importWhatnot(s, p);
    expect(imported).toBe(3);
    // One pack held for the show didn't sell; staff confirm it is still sealed.
    const ended = releaseShow(state, showId, '2026-11-29T03:00:00.000Z', { [pack]: 1 });
    const st = showSettlement(ended, showId);
    expect(st.status).toBe('ended');
    expect(st.orders).toBe(3);
    expect(st.rows.find((r) => r.productId === box)).toMatchObject({ reserved: 2, sold: 2, stillReserved: 0 });
    expect(st.rows.find((r) => r.productId === pack)).toMatchObject({ reserved: 6, sold: 5, stillReserved: 0 });
    expect(st.salesCents).toBe(p.totals.salesCents);
    expect(st.feesCents).toBe(p.totals.feesCents);
    expect(st.sellerShippingCents).toBe(p.totals.labelCents - p.totals.shippingPaidCents);
    expect(st.cogsCents).toBe(2 * 9000 + 5 * 1800);
    // What Depot kept after cost equals Whatnot's payout less the cost of the goods.
    expect(st.keptCents).toBe(p.totals.payoutCents - st.cogsCents);
    expect(stockOf(ended, box).available).toBe(1);
    expect(stockOf(ended, pack).available).toBe(5);
  });

  it('a line total that does not divide evenly still adds up to the cent', () => {
    const { s, showId, pack } = shop();
    const { state } = importWhatnot(s, previewWhatnot(s, showId, SAMPLE, 'f.csv'));
    const o = Object.values(state.orders).find((x) => x.externalId === 'whatnot:WN-1002')!;
    const l = o.lines.find((x) => x.productId === pack)!;
    expect(l.unitPriceCents * l.qty - l.discountCents).toBe(10000);
    expect(o.status).toBe('paid');
    expect(o.payment).toMatchObject({ processor: 'whatnot' });
    expect(o.taxCents ?? 0).toBe(0);
  });

  it('importing the same file twice does nothing the second time', () => {
    const { s, showId } = shop();
    const once = importWhatnot(s, previewWhatnot(s, showId, SAMPLE, 'f.csv')).state;
    const again = previewWhatnot(once, showId, SAMPLE, 'f.csv');
    expect(again.sales).toEqual([]);
    expect(again.repeats).toEqual(['WN-1001', 'WN-1002', 'WN-1003']);
    const twice = importWhatnot(once, again);
    expect(twice.imported).toBe(0);
    expect(twice.state).toEqual(once);
  });

  it('lists bad rows by row number and refuses to import until they are fixed', () => {
    const { s, showId } = shop();
    const bad = SAMPLE.replace('SMP-BOX,1,$142.00', 'NOPE-1,1,$142.00').replace('$64.00', 'sixty');
    const p = previewWhatnot(s, showId, bad, 'bad.csv');
    expect(p.problems).toEqual([
      { row: 2, reason: 'No Depot item with SKU "NOPE-1"' },
      { row: 5, reason: 'Sold price "sixty" is not an amount' },
    ]);
    expect(() => importWhatnot(s, p)).toThrow(/Fix the 2 problems/);
  });

  it('a blank sold price is a problem, not a $0 sale, and nothing imports', () => {
    const { s, showId, box } = shop();
    const blank = SAMPLE.replace('$142.00', '');
    const p = previewWhatnot(s, showId, blank, 'blank.csv');
    expect(p.problems).toEqual([{ row: 2, reason: 'Sold price is blank' }]);
    expect(() => importWhatnot(s, p)).toThrow();
    expect(stockOf(s, box).reserved).toBe(2);
    // An explicit zero is a real price (a giveaway) and is read as one.
    expect(previewWhatnot(s, showId, SAMPLE.replace('$142.00', '$0.00'), 'zero.csv').problems).toEqual([]);
  });

  it('matches by name only when a row has no SKU', () => {
    const { s, showId } = shop();
    const noSku = SAMPLE.replace('Sample Booster Pack,SMP-PACK,2,$64.00', 'Sample Booster Pack,,2,$64.00');
    expect(previewWhatnot(s, showId, noSku, 'f.csv').problems).toEqual([]);
    const unknown = SAMPLE.replace('Sample Booster Pack,SMP-PACK,2,$64.00', 'Mystery Pack,,2,$64.00');
    expect(previewWhatnot(s, showId, unknown, 'f.csv').problems).toEqual([{ row: 5, reason: 'No Depot item named "Mystery Pack" (the row has no SKU)' }]);
  });

  it('names a file that is not a Whatnot export', () => {
    const { s, showId } = shop();
    const p = previewWhatnot(s, showId, 'Name,Price\nCharizard,10.00\n', 'scanner.csv');
    expect(p.problems[0].reason).toMatch(/Missing columns: orderId, date/);
  });

  it('warns when more sold than was held, and blocks a sale with no stock at all', () => {
    const { s, showId } = shop();
    const more = SAMPLE.replace('SMP-PACK,2,$64.00', 'SMP-PACK,4,$128.00');
    const p = previewWhatnot(s, showId, more, 'f.csv');
    expect(p.problems).toEqual([]);
    expect(p.warnings[0]).toMatch(/Sample Booster Pack: 7 sold, 6 held for the show; 1 come off the shelf/);
    const tooMany = SAMPLE.replace('SMP-PACK,2,$64.00', 'SMP-PACK,20,$640.00');
    const q = previewWhatnot(s, showId, tooMany, 'f.csv');
    expect(q.problems[0].reason).toMatch(/Order WN-1003: Only \d+ of Sample Booster Pack can be sold/);
  });
});
