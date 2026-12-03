import { describe, expect, it } from 'vitest';
import { COMMAND_NAMES, runCommand, type Command } from './commands';
import { orderTotal, stockOf } from './ledger';
import { sampleLedger } from './sample';
import { LedgerError, type LedgerState } from './types';

const at = '2026-12-02T20:00:00.000Z';
const staffId = (s: LedgerState, role: 'owner' | 'manager' | 'clerk') => Object.values(s.staff.members).find((m) => m.role === role)!.id;
const sealed = (s: LedgerState) => Object.values(s.products).find((p) => p.kind === 'sealed' && !p.ticketFor && stockOf(s, p.id).available > 2)!;

describe('runCommand', () => {
  it('runs a sale end to end without touching the old state', () => {
    const s0 = sampleLedger();
    const before = JSON.stringify(s0);
    const p = sealed(s0);
    const created = runCommand(s0, { name: 'order.create', input: { channel: 'counter', lines: [{ productId: p.id, qty: 1 }] } }, { at });
    const orderId = created.result.orderId as string;
    expect(created.state.orders[orderId].status).toBe('awaiting_payment');
    const paid = runCommand(created.state, { name: 'order.pay', input: { orderId, rest: { processor: 'cash' } } }, { at });
    const o = paid.state.orders[orderId];
    expect(o.status).toBe('paid');
    expect(o.payment!.amountCents).toBe(orderTotal(o));
    expect(o.createdAt).toBe(at);
    expect(JSON.stringify(s0)).toBe(before);
  });

  it('acts as the staff member given, then restores who was on shift', () => {
    const s0 = sampleLedger();
    const clerk = staffId(s0, 'clerk');
    const p = sealed(s0);
    const shiftBefore = s0.staff.onShift;
    const r = runCommand(s0, { name: 'stock.receive', input: { productId: p.id, qty: 3, unitCostCents: 1000 } }, { at, by: clerk });
    expect(r.state.log[0].by).toBe(s0.staff.members[clerk].name);
    expect(r.state.staff.onShift).toBe(shiftBefore);
  });

  it('applies role rules to the acting staff member', () => {
    const s0 = sampleLedger();
    // A day the sample shop never closed: the sample closes recent days relative to now.
    const today = '2026-01-05';
    const close: Command = { name: 'day.close', input: { date: today, countedCashCents: 0, note: 'test' } };
    expect(() => runCommand(s0, close, { at, by: staffId(s0, 'clerk') })).toThrow(LedgerError);
    const ok = runCommand(s0, close, { at, by: staffId(s0, 'manager') });
    expect(ok.state.staff.closes.some((c) => c.date === today)).toBe(true);
  });

  it('refuses an unknown staff member or command', () => {
    const s0 = sampleLedger();
    expect(() => runCommand(s0, { name: 'day.setFloat', input: { cents: 100 } }, { at, by: 'stf_nobody' })).toThrow(/staff list/);
    expect(() => runCommand(s0, { name: 'nope', input: {} } as unknown as Command, { at })).toThrow(/Unknown command/);
  });

  it('holds stock for a show and releases it', () => {
    const s0 = sampleLedger();
    const p = sealed(s0);
    const avail = stockOf(s0, p.id).available;
    const show = runCommand(s0, { name: 'show.create', input: { name: 'Friday break', date: '2026-12-04' } }, { at });
    const showId = show.result.showId as string;
    const held = runCommand(show.state, { name: 'show.reserve', input: { showId, productId: p.id, qty: 2 } }, { at });
    expect(stockOf(held.state, p.id).available).toBe(avail - 2);
    const done = runCommand(held.state, { name: 'show.release', input: { showId, confirmedSealed: { [p.id]: 2 } } }, { at });
    expect(stockOf(done.state, p.id).available).toBe(avail);
    expect(done.state.shows[showId].status).toBe('ended');
  });

  it('takes a trade-in to a received buy lot', () => {
    const s0 = sampleLedger();
    const t = runCommand(s0, { name: 'trade.request', input: { name: 'Test Seller', cards: [{ card: { game: 'Pokémon', set: 'Base', number: '4', name: 'Charizard', condition: 'LP' }, qty: 1 }] } }, { at });
    const lot = runCommand(t.state, { name: 'lot.fromTrade', input: { tradeId: t.result.tradeId as string } }, { at });
    const lotId = lot.result.lotId as string;
    const priced = runCommand(lot.state, { name: 'lot.update', input: { lotId, patch: { hits: [{ name: 'Charizard', game: 'Pokémon', set: 'Base', number: '4', condition: 'LP', qty: 1, marketCents: 30000, marketSource: 'Staff' }], paidCents: 18000 } } }, { at });
    const got = runCommand(priced.state, { name: 'lot.receive', input: { lotId } }, { at, by: staffId(s0, 'owner') });
    expect(got.state.buyLots[lotId].status).toBe('received');
    expect(got.state.trades[t.result.tradeId as string].status).toBe('bought');
  });

  it('lists a slab bought over the counter', () => {
    const s0 = sampleLedger();
    const r = runCommand(s0, { name: 'card.buy', input: { card: { game: 'Pokémon', set: 'Base', number: '4', name: 'Charizard', grader: 'PSA', grade: '9', cert: '12345678' }, kind: 'graded', category: 'Slabs', shelfPriceCents: 120000, paidCents: 80000, pay: 'cash' } }, { at });
    const p = r.state.products[r.result.productId as string];
    expect(p.kind).toBe('graded');
    expect(stockOf(r.state, p.id).available).toBe(1);
  });

  it('joins the Lounge in two steps', () => {
    const s0 = sampleLedger();
    const j = runCommand(s0, { name: 'lounge.startJoin', input: { name: 'New Member' } }, { at });
    const { orderId, customerId } = j.result as { orderId: string; customerId: string };
    const due = orderTotal(j.state.orders[orderId]);
    const f = runCommand(j.state, { name: 'lounge.finishJoin', input: { orderId, customerId, amountCents: due, feeCents: 10 } }, { at });
    expect(f.state.customers[customerId].member).toBe(true);
  });

  it('refuses a payment when the amount due is not what was charged', () => {
    const s0 = sampleLedger();
    const p = sealed(s0);
    const c = runCommand(s0, { name: 'order.create', input: { channel: 'counter', lines: [{ productId: p.id, qty: 1 }] } }, { at });
    const orderId = c.result.orderId as string;
    const due = orderTotal(c.state.orders[orderId]);
    const pay = (expectRestCents: number): Command => ({ name: 'order.pay', input: { orderId, rest: { processor: 'north', transactionId: 't1', feeCents: 5 }, expectRestCents } });
    expect(() => runCommand(c.state, pay(due + 1), { at })).toThrow(/amount due changed/);
    const ok = runCommand(c.state, pay(due), { at });
    expect(ok.state.orders[orderId].payment).toMatchObject({ processor: 'north', transactionId: 't1', amountCents: due, feeCents: 5 });
  });

  it('lists every command once', () => {
    expect(new Set(COMMAND_NAMES).size).toBe(COMMAND_NAMES.length);
  });
});
