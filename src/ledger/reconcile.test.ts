import { describe, expect, it } from 'vitest';
import { addProduct, createOrder, emptyLedger, receiveBatch, recordReturn } from './ledger';
import { applySettlementFees, ledgerCardTxns, parseNorthSettlement, readNorthSettlement, reconcileDay, sampleNorthReport } from './reconcile';
import { shopDay, shopTimeToIso } from './shopTime';
import { addStaff, daySheet } from './staff';
import { issueGiftCard, payOrder } from './storeMoney';
import NORTH from './fixtures/north-settlement.SAMPLE.csv?raw';
import type { LedgerState } from './types';

const DAY = '2026-11-28';
const t = (h: number, m: number) => shopTimeToIso(2026, 11, 28, h, m)!;

/** A made-up day: three card sales (one at 8:30 pm), a gift card sold on a card, a cash sale and a card refund. */
function day(): LedgerState {
  let s = emptyLedger();
  s = addStaff(s, { name: 'Owner (sample)', role: 'owner', pin: '1111', at: t(9, 0) }).state;
  const box = addProduct(s, { sku: 'SMP-BOX', name: 'Sample box', shelfPriceCents: 14999, at: t(9, 0) });
  const pack = addProduct(box.state, { sku: 'SMP-PACK', name: 'Sample pack', shelfPriceCents: 3200, at: t(9, 0) });
  s = receiveBatch(pack.state, { productId: box.productId, qty: 5, unitCostCents: 9000, at: t(9, 0) }).state;
  s = receiveBatch(s, { productId: pack.productId, qty: 20, unitCostCents: 1800, at: t(9, 0) }).state;
  const sell = (productId: string, qty: number, at: string, rest: { processor: 'north' | 'cash'; transactionId?: string }) => {
    const o = createOrder(s, { channel: 'counter', lines: [{ productId, qty }], at });
    s = payOrder(o.state, { orderId: o.orderId, rest, at });
    return o.orderId;
  };
  sell(box.productId, 1, t(10, 15), { processor: 'north', transactionId: 'NTX-001' });
  const two = sell(pack.productId, 2, t(14, 40), { processor: 'north', transactionId: 'NTX-002' });
  s = issueGiftCard(s, { amountCents: 5000, soldVia: 'north', at: t(16, 0) }).state;
  s = recordReturn(s, { orderId: two, at: t(17, 0), lines: [{ productId: pack.productId, qty: 1 }], refundTransactionId: 'NTX-004' }).state;
  sell(pack.productId, 1, t(18, 0), { processor: 'cash' });
  sell(pack.productId, 1, t(20, 30), { processor: 'north', transactionId: 'NTX-003' });
  return s;
}

describe('shop days', () => {
  it('an evening sale belongs to that shop day, not the next UTC day', () => {
    expect(t(20, 30)).toBe('2026-11-29T01:30:00.000Z');
    expect(shopDay(t(20, 30))).toBe(DAY);
    expect(shopDay('2026-07-04T03:30:00.000Z')).toBe('2026-07-03');
  });
  it('the day close counts the 8:30 pm card sale on its own day', () => {
    const d = daySheet(day(), DAY);
    expect(d.northCount).toBe(4);
    expect(d.northCents).toBe(14999 + 6400 + 5000 + 3200);
    expect(daySheet(day(), '2026-11-29').northCount).toBe(0);
  });
});

describe('North settlement reconcile (BACKLOG 54)', () => {
  it('reads the sample report into one batch', () => {
    const { batches, problems } = parseNorthSettlement(NORTH);
    expect(problems).toEqual([]);
    expect(batches).toHaveLength(1);
    expect(batches[0]).toMatchObject({ batchId: 'B-20261128-01', businessDate: DAY, depositDate: '2026-11-30', count: 5, grossCents: 14999 + 6400 + 5000 - 3200 + 3200, feeCents: 405 + 176 + 140 + 93 });
    expect(batches[0].netCents).toBe(batches[0].grossCents - batches[0].feeCents);
    expect(batches[0].transactions.find((x) => x.transactionId === 'NTX-004')).toMatchObject({ kind: 'refund', amountCents: -3200 });
    expect(batches[0].transactions.find((x) => x.transactionId === 'NTX-003')!.at).toBe('2026-11-29T01:30:41.000Z');
  });

  it('the ledger and North balance to the penny on the sample day', () => {
    const r = reconcileDay(day(), DAY, readNorthSettlement(NORTH));
    expect(r.onlyInLedger).toEqual([]);
    expect(r.onlyInNorth).toEqual([]);
    expect(r.amountMismatches).toEqual([]);
    expect(r.differenceCents).toBe(0);
    expect(r.balanced).toBe(true);
    expect(r.ledger).toMatchObject({ count: 5, grossCents: 29599, refundsCents: -3200 });
    expect(r.north).toMatchObject({ count: 5, grossCents: 29599, refundsCents: -3200, feeCents: 814, netCents: 29599 - 3200 - 814 });
    // The gift card has no North id in the ledger yet, so it matches on amount.
    expect(r.matched.find((m) => m.ref.startsWith('Gift card'))).toMatchObject({ transactionId: 'NTX-G01', by: 'amount' });
    expect(r.summary).toBe('2026-11-28: balanced. 5 card transactions, $263.99, fees $8.14, deposit $255.85.');
  });

  it('names a transaction North has that Depot does not', () => {
    const extra = NORTH + 'B-20261128-01,2026-11-28,2026-11-30,NTX-999,Sale,$12.50,$0.43,19:00:00,\r\n';
    const r = reconcileDay(day(), DAY, readNorthSettlement(extra));
    expect(r.balanced).toBe(false);
    expect(r.differenceCents).toBe(1250);
    expect(r.onlyInNorth.map((x) => x.transactionId)).toEqual(['NTX-999']);
    expect(r.summary).toMatch(/off by \$12\.50 \(North higher\)\. 0 only in Depot, 1 only in North/);
  });

  it('names a sale Depot recorded that North never settled, and a different amount', () => {
    const missing = NORTH.split('\r\n').filter((l) => !l.includes('NTX-003')).join('\r\n').replace('$64.00', '$64.10');
    const r = reconcileDay(day(), DAY, readNorthSettlement(missing));
    expect(r.balanced).toBe(false);
    expect(r.onlyInLedger.map((x) => x.transactionId)).toEqual(['NTX-003']);
    expect(r.amountMismatches).toEqual([{ transactionId: 'NTX-002', ledgerCents: 6400, northCents: 6410, ref: expect.stringMatching(/^Sale D/) }]);
    expect(r.differenceCents).toBe(10 - 3200);
  });

  it('ignores cash, and other days', () => {
    const txns = ledgerCardTxns(day(), DAY);
    expect(txns.map((x) => x.transactionId ?? x.ref.split(' ')[0])).toEqual(['NTX-001', 'NTX-002', 'Gift', 'NTX-004', 'NTX-003']);
    expect(reconcileDay(day(), '2026-11-27', readNorthSettlement(NORTH)).ledger.count).toBe(0);
  });

  it("fills in each sale's card fee from North", () => {
    const { state, filled } = applySettlementFees(day(), readNorthSettlement(NORTH), t(22, 0));
    expect(filled).toBe(3);
    const fees = Object.values(state.orders).filter((o) => o.payment?.processor === 'north').map((o) => o.payment!.feeCents);
    expect(fees.sort()).toEqual([176, 405, 93].sort());
    expect(reconcileDay(state, DAY, readNorthSettlement(NORTH)).ledger.feesMissing).toBe(0);
  });

  it('refuses a report with bad rows instead of reconciling half of it', () => {
    const bad = NORTH.replace('$149.99', 'lots');
    expect(parseNorthSettlement(bad).problems).toEqual([{ row: 2, reason: 'Amount "lots" is not an amount' }]);
    expect(() => readNorthSettlement(bad)).toThrow(/1 bad row: row 2/);
    expect(parseNorthSettlement('Name,Price\nx,1\n').problems[0].reason).toMatch(/Missing columns/);
  });

  it('refuses an impossible business date', () => {
    const bad = NORTH.replace('B-20261128-01,2026-11-28,', 'B-20261128-01,2026-02-30,');
    expect(parseNorthSettlement(bad).problems).toContainEqual({ row: 2, reason: 'Business date "2026-02-30" is not a date' });
  });

  it('refuses a batch that claims two business days, so it can never balance under the wrong day', () => {
    const lines = NORTH.split('\r\n');
    lines[2] = lines[2].replace(',2026-11-28,', ',2026-11-29,');
    const mixed = lines.join('\r\n');
    expect(parseNorthSettlement(mixed).problems).toEqual([{ row: 3, reason: 'Batch B-20261128-01 is on 2026-11-28 and also on 2026-11-29' }]);
    expect(() => readNorthSettlement(mixed)).toThrow(/1 bad row: row 3/);
  });
});

describe('sample North report for the demo', () => {
  it('reads back clean and balances the day it was made from', () => {
    const s = day();
    const text = sampleNorthReport(s, [DAY]);
    const { batches, problems } = parseNorthSettlement(text);
    expect(problems).toEqual([]);
    const r = reconcileDay(s, DAY, batches);
    expect(r.balanced, r.summary).toBe(true);
    expect(r.north.count).toBe(ledgerCardTxns(s, DAY).length);
    expect(text.split('\n')[1]).toMatch(/^SAMPLE-20261128,2026-11-28,/);
  });
});
