import { describe, expect, it } from 'vitest';
import { addProduct, emptyLedger, orderTotal, receiveBatch, recordPayment, stockOf } from './ledger';
import { addCustomer } from './customers';
import {
  cancelEntry,
  cancelEvent,
  createEvent,
  dropPlayer,
  entryStatus,
  eventMoney,
  finishEvent,
  linkCustomer,
  nextRound,
  payPrizes,
  players,
  prizeLines,
  promoteWaitlist,
  recordResult,
  registerEntry,
  seatsLeft,
  setCheckedIn,
  standings,
  startEvent,
  suggestedRounds,
} from './events';
import { shopCatalog } from './reports';
import type { LedgerState } from './types';

const at = '2026-11-20T15:00:00.000Z';

function setup(seats = 8) {
  let s = emptyLedger();
  s.policies.tax.setUp = true;
  const kit = addProduct(s, { sku: 'KIT', name: 'Prerelease kit', kind: 'sealed', shelfPriceCents: 4999, at });
  s = receiveBatch(kit.state, { productId: kit.productId, qty: 20, unitCostCents: 2200, at }).state;
  const e = createEvent(s, { name: 'Prerelease', game: 'Pokémon', format: 'swiss', startsAt: '2026-12-01T17:00:00.000Z', seats, feeCents: 3500, memberFeeCents: 3000, kit: { productId: kit.productId, qty: 1 }, taxEntry: true, prizes: { poolCents: 10000, splitPct: [50, 30, 20], perPlayerCents: 0 }, at });
  return { s: e.state, eventId: e.eventId, kitId: kit.productId };
}

/** Sign up n people as customers, pay on North, check them in. */
function fill(s: LedgerState, eventId: string, n: number, checkIn = true) {
  for (let i = 0; i < n; i++) {
    const c = addCustomer(s, { name: `Player ${String.fromCharCode(65 + i)}`, at });
    const r = registerEntry(c.state, { eventId, name: '', customerId: c.customerId, channel: 'counter', at });
    s = r.state;
    if (r.orderId) s = recordPayment(s, r.orderId, { processor: 'north', transactionId: `t${i}`, amountCents: orderTotal(s.orders[r.orderId]), tipCents: 0, at });
    if (checkIn && r.orderId) s = setCheckedIn(s, eventId, r.entryId, true, at);
  }
  return s;
}

const play = (s: LedgerState, id: string) => {
  // Lower table side always wins, so standings are predictable.
  const e = s.events[id];
  const r = e.rounds[e.rounds.length - 1];
  for (const p of r.pairings) if (p.b && !p.result) s = recordResult(s, id, r.n, p.table, 'a', at);
  return s;
};

describe('store events', () => {
  it('sells seats as stock, hides them from the shop, and taxes the entry', () => {
    const { s, eventId } = setup(2);
    const e = s.events[eventId];
    expect(seatsLeft(s, e)).toBe(2);
    expect(shopCatalog(s).some((i) => i.productId === e.ticketProductId)).toBe(false);
    const r = registerEntry(s, { eventId, name: 'Walk-in Sam', channel: 'counter', at });
    expect(r.state.orders[r.orderId!].taxCents).toBe(245);
    expect(seatsLeft(r.state, r.state.events[eventId])).toBe(1);
    expect(entryStatus(r.state, r.state.events[eventId].entries[0])).toBe('pending');
  });

  it('charges members their price and puts people on a waitlist when full', () => {
    let { s, eventId } = setup(2);
    const m = addCustomer(s, { name: 'Member Mo', member: true, at });
    s = m.state;
    const r = registerEntry(s, { eventId, name: '', customerId: m.customerId, channel: 'web', at });
    expect(r.state.orders[r.orderId!].lines[0].unitPriceCents - r.state.orders[r.orderId!].lines[0].discountCents).toBe(3000);
    expect(() => registerEntry(r.state, { eventId, name: '', customerId: m.customerId, channel: 'web', at })).toThrow(/already/);
    s = fill(r.state, eventId, 1);
    const w = registerEntry(s, { eventId, name: 'Late Lou', channel: 'web', at });
    expect(w.orderId).toBeUndefined();
    expect(entryStatus(w.state, w.state.events[eventId].entries[2])).toBe('waitlist');
    expect(() => promoteWaitlist(w.state, eventId, w.entryId, 'counter', at)).toThrow(/No seat/);
    // Mo's card is declined: the seat opens and Lou moves up.
    s = cancelEntry(w.state, eventId, w.state.events[eventId].entries[0].id, at);
    expect(seatsLeft(s, s.events[eventId])).toBe(1);
    const p = promoteWaitlist(s, eventId, w.entryId, 'counter', at);
    expect(entryStatus(p.state, p.state.events[eventId].entries[2])).toBe('pending');
  });

  it('refunds a paid seat with its tax and puts it back on sale', () => {
    let { s, eventId } = setup(4);
    s = fill(s, eventId, 1, false);
    const en = s.events[eventId].entries[0];
    s = cancelEntry(s, eventId, en.id, at);
    expect(seatsLeft(s, s.events[eventId])).toBe(4);
    const ret = Object.values(s.returns)[0];
    expect(ret.lines[0].taxRefundCents).toBe(245);
    expect(eventMoney(s, s.events[eventId]).entriesCents).toBe(0);
  });

  it('runs Swiss rounds with a bye, no rematches, and standings', () => {
    let { s, eventId, kitId } = setup(8);
    s = fill(s, eventId, 5);
    expect(() => nextRound(s, eventId, at)).toThrow();
    s = startEvent(s, eventId, at);
    const e = s.events[eventId];
    expect(e.roundsPlanned).toBe(suggestedRounds(5));
    expect(e.roundsPlanned).toBe(3);
    expect(stockOf(s, kitId).available).toBe(15);
    expect(e.kitsUsed).toEqual({ qty: 5, costCents: 11000 });
    const r1 = e.rounds[0].pairings;
    expect(r1.length).toBe(3);
    expect(r1.filter((p) => !p.b).length).toBe(1);
    expect(() => nextRound(s, eventId, at)).toThrow(/every result/);
    s = play(s, eventId);
    s = nextRound(s, eventId, at);
    s = play(s, eventId);
    s = nextRound(s, eventId, at);
    s = play(s, eventId);
    expect(() => nextRound(s, eventId, at)).toThrow(/last round/);
    const ev = s.events[eventId];
    // Nobody got two byes, and nobody played the same person twice.
    const byes = ev.rounds.flatMap((r) => r.pairings.filter((p) => !p.b).map((p) => p.a));
    expect(new Set(byes).size).toBe(byes.length);
    const seen = new Set<string>();
    for (const r of ev.rounds) for (const p of r.pairings) if (p.b) {
      const k = [p.a, p.b].sort().join('|');
      expect(seen.has(k)).toBe(false);
      seen.add(k);
    }
    const st = standings(s, ev);
    expect(st).toHaveLength(5);
    expect(st[0].points).toBeGreaterThanOrEqual(st[1].points);
    expect(st.reduce((n, x) => n + x.wins, 0)).toBe(3 * 3);
  });

  it('drops a player, finishes, and pays prizes to store credit once', () => {
    let { s, eventId } = setup(8);
    s = fill(s, eventId, 4);
    const guest = registerEntry(s, { eventId, name: 'Guest Gus', channel: 'counter', at });
    s = recordPayment(guest.state, guest.orderId!, { processor: 'cash', amountCents: orderTotal(guest.state.orders[guest.orderId!]), tipCents: 0, at });
    s = setCheckedIn(s, eventId, guest.entryId, true, at);
    s = startEvent(s, eventId, at);
    s = play(s, eventId);
    s = dropPlayer(s, eventId, s.events[eventId].entries[0].id, at);
    s = nextRound(s, eventId, at);
    expect(s.events[eventId].rounds[1].pairings.some((p) => p.a === s.events[eventId].entries[0].id || p.b === s.events[eventId].entries[0].id)).toBe(false);
    s = play(s, eventId);
    s = nextRound(s, eventId, at);
    s = play(s, eventId);
    expect(() => payPrizes(s, eventId, at)).toThrow(/Finish/);
    s = finishEvent(s, eventId, at);
    const lines = prizeLines(s, s.events[eventId]);
    expect(lines.map((l) => l.cents)).toEqual([5000, 3000, 2000]);
    const gusPlace = lines.find((l) => l.entryId === guest.entryId);
    if (gusPlace) {
      expect(() => payPrizes(s, eventId, at)).toThrow(/Link Guest Gus/);
      const c = addCustomer(s, { name: 'Gus', at });
      s = linkCustomer(c.state, eventId, guest.entryId, c.customerId, at);
    }
    const before = Object.values(s.customers).reduce((n, c) => n + c.creditCents, 0);
    s = payPrizes(s, eventId, at);
    expect(Object.values(s.customers).reduce((n, c) => n + c.creditCents, 0) - before).toBe(10000);
    expect(() => payPrizes(s, eventId, at)).toThrow(/already/);
    const m = eventMoney(s, s.events[eventId]);
    expect(m.entriesCents).toBe(5 * 3500);
    expect(m.kitCostCents).toBe(5 * 2200);
    expect(m.keptCents).toBe(17500 - 11000 - 10000);
    expect(players(s, s.events[eventId])).toHaveLength(5);
  });

  it('cancels an event and refunds every seat', () => {
    let { s, eventId } = setup(6);
    s = fill(s, eventId, 3, false);
    s = cancelEvent(s, eventId, at);
    expect(s.events[eventId].status).toBe('cancelled');
    expect(Object.values(s.returns)).toHaveLength(3);
    expect(seatsLeft(s, s.events[eventId])).toBe(0);
  });

  it('keeps entry tax off when the event says so, and free seats are paid at once', () => {
    let s = emptyLedger();
    s.policies.tax.setUp = true;
    const e = createEvent(s, { name: 'League night', game: 'One Piece', format: 'casual', startsAt: at, seats: 10, feeCents: 500, taxEntry: false, at });
    const r = registerEntry(e.state, { eventId: e.eventId, name: 'Ana', channel: 'counter', at });
    expect(r.state.orders[r.orderId!].taxCents).toBeUndefined();
    const free = createEvent(r.state, { name: 'Learn to play', game: 'Pokémon', format: 'casual', startsAt: at, seats: 10, feeCents: 0, at });
    const f = registerEntry(free.state, { eventId: free.eventId, name: 'Kid', channel: 'web', at });
    expect(entryStatus(f.state, f.state.events[free.eventId].entries[0])).toBe('paid');
    expect(f.state.orders[f.orderId!].fulfillmentStatus).toBe('done');
    expect(() => createEvent(s, { name: 'Bad', game: 'x', format: 'swiss', startsAt: at, seats: 1, feeCents: 0, at })).toThrow(/Seats/);
  });
});
