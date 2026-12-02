import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { payouts, sampleLedger, type LedgerState } from '../ledger';
import { clientCommandInputs, isClientCommand } from './commands';
import * as S from './entities';
import { ChargeResult, Settlement } from './payments';

function everyValid(schema: z.ZodType, rows: unknown[], what: string) {
  expect(rows.length, `sample has some ${what}`).toBeGreaterThan(0);
  for (const row of rows) {
    const r = schema.safeParse(row);
    if (!r.success) throw new Error(`${what} ${JSON.stringify((row as { id?: string }).id)} fails: ${r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  }
}

describe('the sample shop fits the contract', () => {
  const s: LedgerState = sampleLedger();
  it('items, lots and stock', () => {
    everyValid(S.Item, Object.values(s.products), 'item');
    everyValid(S.Lot, Object.values(s.batches), 'lot');
    everyValid(S.LotStock, Object.values(s.stock), 'stock');
    everyValid(S.Comps, Object.values(s.comps), 'comps');
  });
  it('slabs and singles', () => {
    const slabs = Object.values(s.products).filter((p) => p.kind === 'graded');
    everyValid(S.Slab, slabs, 'slab');
    everyValid(S.Single, Object.values(s.products).filter((p) => p.kind === 'raw' && p.card?.condition), 'single');
  });
  it('sales, returns and money held', () => {
    everyValid(S.Sale, Object.values(s.orders), 'sale');
    everyValid(S.Return, Object.values(s.returns), 'return');
    everyValid(S.GiftCard, Object.values(s.giftCards), 'gift card');
    everyValid(S.Layaway, Object.values(s.layaways), 'layaway');
    everyValid(S.ConsignmentSale, s.consignment.sales, 'consigned sale');
  });
  it('trade-ins and buy lots', () => {
    everyValid(S.TradeIn, Object.values(s.trades), 'trade-in');
    everyValid(S.BuyLot, Object.values(s.buyLots), 'buy lot');
  });
  it('customers, plans, events, shows, day closes, log', () => {
    everyValid(S.Customer, Object.values(s.customers), 'customer');
    everyValid(S.MemberPlan, Object.values(s.membership.plans), 'plan');
    everyValid(S.StoreEvent, Object.values(s.events), 'event');
    everyValid(S.Show, Object.values(s.shows), 'show');
    everyValid(S.DayClose, s.staff.closes, 'day close');
    everyValid(S.LogEntry, s.log, 'log line');
  });
  it('payouts', () => {
    everyValid(S.Payout, payouts(s), 'payout');
  });
});

describe('the contract refuses bad input', () => {
  it('money must be whole cents', () => {
    expect(clientCommandInputs['day.close'].safeParse({ date: '2026-12-02', countedCashCents: 10.5 }).success).toBe(false);
    expect(clientCommandInputs['day.close'].safeParse({ date: '2026-12-02', countedCashCents: '1000' }).success).toBe(false);
    expect(clientCommandInputs['day.close'].safeParse({ date: '2026-12-02', countedCashCents: 1000 }).success).toBe(true);
  });
  it('a client cannot send a card result', () => {
    const r = clientCommandInputs['order.pay'].safeParse({ orderId: 'ord_1', rest: { processor: 'north', transactionId: 'fake', feeCents: 0 } });
    expect(r.success).toBe(false);
    expect(clientCommandInputs['order.pay'].safeParse({ orderId: 'ord_1', rest: { processor: 'test' } }).success).toBe(false);
  });
  it('a client cannot post a Whatnot sale or a clock time', () => {
    expect(clientCommandInputs['order.create'].safeParse({ channel: 'whatnot', lines: [{ productId: 'p', qty: 1 }] }).success).toBe(false);
    expect(clientCommandInputs['order.create'].safeParse({ channel: 'counter', lines: [{ productId: 'p', qty: 1 }], at: '2026-01-01T00:00:00Z' }).success).toBe(false);
  });
  it('a slab needs a grader and a grade', () => {
    const base = { id: 'p1', sku: 'S', name: 'Card', kind: 'graded', shelfPriceCents: 100, active: true };
    expect(S.Slab.safeParse({ ...base, card: { game: 'Pokémon', set: 'Base', number: '4', name: 'Charizard' } }).success).toBe(false);
    expect(S.Slab.safeParse({ ...base, card: { game: 'Pokémon', set: 'Base', number: '4', name: 'Charizard', grader: 'PSA', grade: '9' } }).success).toBe(true);
  });
  it('knows its command names', () => {
    expect(isClientCommand('order.create')).toBe(true);
    expect(isClientCommand('lounge.finishJoin')).toBe(false);
    expect(isClientCommand('toString')).toBe(false);
  });
  it('payments results are typed', () => {
    expect(ChargeResult.safeParse({ status: 'approved', transactionId: 't1', amountCents: 500, at: '2026-12-02T15:00:00.000Z' }).success).toBe(true);
    expect(ChargeResult.safeParse({ status: 'approved', transactionId: 't1', amountCents: 5.5, at: '2026-12-02T15:00:00.000Z' }).success).toBe(false);
    expect(Settlement.safeParse({ businessDate: '2026-12-02', batches: [] }).success).toBe(true);
  });
});
