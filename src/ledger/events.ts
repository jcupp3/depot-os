// Store events: prereleases, leagues and tournaments.
// Seats are stock on a ticket item, so the counter and the website can't oversell them.
// Swiss pairings and standings follow the usual store play rules: 3 points a win, 1 a draw,
// byes count as wins, ties broken by opponents' match win rate (floored at 33%).
// Sanctioned events still get reported in the game's own tournament software.
import { addProduct, batchesFor, cancelOrder, createOrder, fmt, log, nextId, receiveBatch, recordCount, recordPayment, recordReturn, resolveInspect, stockOf } from './ledger';
import { shopDay } from './shopTime';
import { adjustCredit } from './customers';
import { memberStatus } from './membership';
import { EventEntry, EventRound, LedgerError, LedgerState, Pairing, StoreEvent } from './types';

const clone = <T>(v: T): T => structuredClone(v);

const ev = (s: LedgerState, id: string): StoreEvent => {
  const e = s.events?.[id];
  if (!e) throw new LedgerError('not_found', `No event ${id}`);
  return e;
};

export interface EventInput {
  name: string;
  game: string;
  format: 'swiss' | 'casual';
  startsAt: string;
  seats: number;
  feeCents: number;
  memberFeeCents?: number;
  kit?: { productId: string; qty: number };
  taxEntry?: boolean;
  prizes?: StoreEvent['prizes'];
  note?: string;
  at: string;
}

const DEFAULT_PRIZES: StoreEvent['prizes'] = { poolCents: 0, splitPct: [40, 30, 20, 10], perPlayerCents: 0 };

/** Set up an event and its seats. */
export function createEvent(state: LedgerState, input: EventInput): { state: LedgerState; eventId: string } {
  if (!input.name.trim()) throw new LedgerError('invalid', 'The event needs a name');
  if (!Number.isInteger(input.seats) || input.seats < 2 || input.seats > 512) throw new LedgerError('invalid', 'Seats should be between 2 and 512');
  if (!Number.isInteger(input.feeCents) || input.feeCents < 0) throw new LedgerError('invalid', 'Entry fee should be $0 or more');
  if (input.memberFeeCents !== undefined && (input.memberFeeCents < 0 || input.memberFeeCents > input.feeCents)) throw new LedgerError('invalid', "The member price can't be more than the entry fee");
  if (input.kit) {
    if (!state.products[input.kit.productId]) throw new LedgerError('not_found', 'Pick the kit from stock');
    if (!Number.isInteger(input.kit.qty) || input.kit.qty < 1) throw new LedgerError('invalid', 'Kits per player should be 1 or more');
  }
  checkPrizes(input.prizes ?? DEFAULT_PRIZES);
  let s = clone(state);
  s.events ??= {};
  const id = nextId(s, 'evt');
  const number = `E${1000 + Object.keys(s.events).length + 1}`;
  const prod = addProduct(s, { sku: `EVT-${number}`, name: `Entry: ${input.name.trim()}`, category: 'Event entry', kind: 'sealed', shelfPriceCents: input.feeCents, description: `${input.game} · ${shopDay(input.startsAt)}`, at: input.at });
  s = prod.state;
  s.products[prod.productId].ticketFor = id;
  if (input.taxEntry === false) s.products[prod.productId].noTax = true;
  s = receiveBatch(s, { productId: prod.productId, qty: input.seats, unitCostCents: 0, at: input.at, supplier: 'Event seats' }).state;
  s.events[id] = {
    id,
    number,
    name: input.name.trim(),
    game: input.game.trim() || 'Other',
    format: input.format,
    startsAt: input.startsAt,
    seats: input.seats,
    feeCents: input.feeCents,
    memberFeeCents: input.memberFeeCents,
    ticketProductId: prod.productId,
    kit: input.kit,
    taxEntry: input.taxEntry !== false,
    status: 'planned',
    entries: [],
    rounds: [],
    prizes: input.prizes ?? DEFAULT_PRIZES,
    createdAt: input.at,
    note: input.note,
  };
  log(s, input.at, `Event ${number} set up: ${input.name}, ${input.seats} seats at ${fmt(input.feeCents)}`);
  return { state: s, eventId: id };
}

function checkPrizes(p: StoreEvent['prizes']) {
  if (!Number.isInteger(p.poolCents) || p.poolCents < 0 || !Number.isInteger(p.perPlayerCents) || p.perPlayerCents < 0) throw new LedgerError('invalid', 'Prizes should be $0 or more');
  if (p.splitPct.some((x) => x < 0) || p.splitPct.reduce((n, x) => n + x, 0) > 100) throw new LedgerError('invalid', 'The prize split adds up to more than 100%');
}

/** Change seats, the prize plan or the note before it starts. */
export function updateEvent(state: LedgerState, id: string, patch: { seats?: number; prizes?: StoreEvent['prizes']; note?: string; roundsPlanned?: number }, at: string): LedgerState {
  let s = clone(state);
  const e = ev(s, id);
  if (e.status === 'done' || e.status === 'cancelled') throw new LedgerError('bad_state', `${e.name} is over`);
  if (patch.prizes) {
    if (e.prizesPaid) throw new LedgerError('bad_state', 'Prizes are already paid');
    checkPrizes(patch.prizes);
    e.prizes = patch.prizes;
  }
  if (patch.roundsPlanned !== undefined) {
    if (!Number.isInteger(patch.roundsPlanned) || patch.roundsPlanned < 1 || patch.roundsPlanned > 15) throw new LedgerError('invalid', 'Rounds should be between 1 and 15');
    if (patch.roundsPlanned < e.rounds.length) throw new LedgerError('invalid', `${e.rounds.length} rounds have already been played`);
    e.roundsPlanned = patch.roundsPlanned;
  }
  if (patch.note !== undefined) e.note = patch.note;
  if (patch.seats !== undefined && patch.seats !== e.seats) {
    if (e.status !== 'planned') throw new LedgerError('bad_state', 'Seats are set once the event starts');
    const taken = e.seats - stockOf(s, e.ticketProductId).available;
    if (patch.seats < taken) throw new LedgerError('invalid', `${taken} seats are already taken`);
    if (patch.seats > 512) throw new LedgerError('invalid', 'Seats should be 512 or fewer');
    if (patch.seats > e.seats) s = receiveBatch(s, { productId: e.ticketProductId, qty: patch.seats - e.seats, unitCostCents: 0, at, supplier: 'Event seats' }).state;
    else s = recordCount(s, e.ticketProductId, patch.seats - taken, at, 'Seats changed');
    s.events[id].seats = patch.seats;
  }
  log(s, at, `Event ${s.events[id].number} updated`);
  return s;
}

export type EntryStatus = 'paid' | 'pending' | 'waitlist' | 'cancelled';

export function entryStatus(s: LedgerState, e: EventEntry): EntryStatus {
  if (e.cancelled) return 'cancelled';
  if (e.waitlist || !e.orderId) return 'waitlist';
  const o = s.orders[e.orderId];
  if (!o || o.status === 'cancelled') return 'cancelled';
  return o.status === 'paid' ? 'paid' : 'pending';
}

export function seatsLeft(s: LedgerState, e: StoreEvent): number {
  return stockOf(s, e.ticketProductId).available;
}

/** People with a paid seat, in sign-up order. */
export function players(s: LedgerState, e: StoreEvent): EventEntry[] {
  return e.entries.filter((x) => entryStatus(s, x) === 'paid');
}

export function feeFor(s: LedgerState, e: StoreEvent, customerId: string | undefined, today: string): number {
  if (e.memberFeeCents === undefined || !customerId) return e.feeCents;
  const st = memberStatus(s, s.customers[customerId], today);
  return st === 'active' || st === 'due' ? e.memberFeeCents : e.feeCents;
}

export interface EntryInput {
  eventId: string;
  name: string;
  customerId?: string;
  channel: 'counter' | 'web';
  at: string;
}

/**
 * Hold a seat with an order that waits for payment, or put them on the
 * waitlist when it's full. A $0 seat is paid straight away.
 */
export function registerEntry(state: LedgerState, input: EntryInput): { state: LedgerState; entryId: string; orderId?: string } {
  const name = (input.customerId ? state.customers[input.customerId]?.name : undefined) ?? input.name.trim();
  if (!name) throw new LedgerError('invalid', 'Who is the seat for?');
  const e0 = ev(state, input.eventId);
  if (e0.status !== 'planned' && e0.status !== 'running') throw new LedgerError('bad_state', `${e0.name} is over`);
  if (input.customerId && e0.entries.some((x) => x.customerId === input.customerId && entryStatus(state, x) !== 'cancelled')) {
    throw new LedgerError('invalid', `${name} already has a seat or a waitlist spot`);
  }
  let s = clone(state);
  const entryId = nextId(s, 'ent');
  if (seatsLeft(s, e0) === 0) {
    s.events[e0.id].entries.push({ id: entryId, name, customerId: input.customerId, at: input.at, waitlist: true });
    log(s, input.at, `${name} is on the waitlist for ${e0.name}`);
    return { state: s, entryId };
  }
  const r = seatOrder(s, e0, name, input.customerId, input.channel, input.at);
  s = r.state;
  s.events[e0.id].entries.push({ id: entryId, name, customerId: input.customerId, orderId: r.orderId, at: input.at });
  return { state: s, entryId, orderId: r.orderId };
}

function seatOrder(s: LedgerState, e: StoreEvent, name: string, customerId: string | undefined, channel: 'counter' | 'web', at: string) {
  const fee = feeFor(s, e, customerId, at);
  const r = createOrder(s, {
    channel,
    at,
    fulfillment: channel === 'web' ? 'pickup' : 'in_store',
    customerName: name,
    memberId: customerId,
    note: `Seat at ${e.name}`,
    lines: [{ productId: e.ticketProductId, qty: 1, discountCents: e.feeCents - fee }],
  });
  let st = r.state;
  if (fee === 0) st = recordPayment(st, r.orderId, { processor: 'cash', amountCents: 0, tipCents: 0, at });
  return { state: st, orderId: r.orderId };
}

/** Give a waitlisted person the open seat. Their order then waits for payment. */
export function promoteWaitlist(state: LedgerState, eventId: string, entryId: string, channel: 'counter' | 'web', at: string): { state: LedgerState; orderId: string } {
  const e0 = ev(state, eventId);
  const en = e0.entries.find((x) => x.id === entryId);
  if (!en || entryStatus(state, en) !== 'waitlist') throw new LedgerError('bad_state', "That person isn't on the waitlist");
  if (seatsLeft(state, e0) === 0) throw new LedgerError('bad_state', 'No seat is open yet');
  const r = seatOrder(clone(state), e0, en.name, en.customerId, channel, at);
  const s = r.state;
  const mine = s.events[eventId].entries.find((x) => x.id === entryId)!;
  mine.waitlist = false;
  mine.orderId = r.orderId;
  log(s, at, `${en.name} moved off the waitlist for ${e0.name}`);
  return { state: s, orderId: r.orderId };
}

/** Give up a seat: a paid seat is refunded and goes back on sale; a waitlist spot is just removed. */
export function cancelEntry(state: LedgerState, eventId: string, entryId: string, at: string): LedgerState {
  const e0 = ev(state, eventId);
  const en = e0.entries.find((x) => x.id === entryId);
  if (!en) throw new LedgerError('not_found', 'No such entry');
  if (e0.rounds.length > 0 && entryStatus(state, en) === 'paid') throw new LedgerError('bad_state', 'The event has started. Drop the player instead.');
  const st = entryStatus(state, en);
  let s = state;
  if (st === 'paid' && en.orderId) {
    const r = recordReturn(s, { orderId: en.orderId, at, lines: [{ productId: e0.ticketProductId, qty: 1 }], refundTransactionId: s.orders[en.orderId].payment?.processor === 'north' ? `test_refund_${en.orderId}` : undefined, reason: 'seat given up' });
    s = r.state;
    const back = s.returns[r.returnId].lines[0].allocations;
    for (const a of back) s = resolveInspect(s, a.batchId, a.qty, 'available', at);
  } else if (st === 'pending' && en.orderId) {
    s = cancelOrder(s, en.orderId, at, 'seat released');
  } else s = clone(s);
  s.events[eventId].entries.find((x) => x.id === entryId)!.cancelled = true;
  log(s, at, `${en.name} gave up their ${st === 'waitlist' ? 'waitlist spot' : 'seat'} at ${e0.name}`);
  return s;
}

export function setCheckedIn(state: LedgerState, eventId: string, entryId: string, on: boolean, at: string): LedgerState {
  const e0 = ev(state, eventId);
  const en = e0.entries.find((x) => x.id === entryId);
  if (!en || entryStatus(state, en) !== 'paid') throw new LedgerError('bad_state', 'Only people with a paid seat check in');
  if (!on && e0.rounds.length > 0) throw new LedgerError('bad_state', 'The event has started. Drop the player instead.');
  const s = clone(state);
  s.events[eventId].entries.find((x) => x.id === entryId)!.checkedIn = on;
  log(s, at, `${en.name} ${on ? 'checked in' : 'not checked in'} at ${e0.name}`);
  return s;
}

/** Link a walk-in to a customer, so prizes can go to their store credit. */
export function linkCustomer(state: LedgerState, eventId: string, entryId: string, customerId: string, at: string): LedgerState {
  if (!state.customers[customerId]) throw new LedgerError('not_found', 'No such customer');
  const s = clone(state);
  const en = ev(s, eventId).entries.find((x) => x.id === entryId);
  if (!en) throw new LedgerError('not_found', 'No such entry');
  en.customerId = customerId;
  log(s, at, `${en.name} linked to customer ${s.customers[customerId].name}`);
  return s;
}

// ---------------------------------------------------------------- playing

const active = (s: LedgerState, e: StoreEvent) => players(s, e).filter((x) => x.checkedIn && !x.dropped);

export function suggestedRounds(n: number): number {
  return n < 2 ? 0 : Math.max(1, Math.ceil(Math.log2(n)));
}

/** Start: take the kits out of stock, settle the rounds, pair round one. */
export function startEvent(state: LedgerState, eventId: string, at: string): LedgerState {
  const e0 = ev(state, eventId);
  if (e0.status !== 'planned') throw new LedgerError('bad_state', `${e0.name} has already started`);
  const here = active(state, e0);
  if (here.length < 2) throw new LedgerError('invalid', 'Check in at least 2 players first');
  const s = clone(state);
  const e = s.events[eventId];
  if (e.kit) {
    const need = here.length * e.kit.qty;
    const have = stockOf(s, e.kit.productId).available;
    if (have < need) throw new LedgerError('oversell', `Only ${have} of ${s.products[e.kit.productId].name} on hand for ${need} kits`);
    let left = need;
    let cost = 0;
    for (const b of batchesFor(s, e.kit.productId)) {
      const take = Math.min(left, s.stock[b.id].available);
      if (!take) continue;
      s.stock[b.id].available -= take;
      cost += take * b.unitCostCents;
      left -= take;
      s.adjustments.push({ id: nextId(s, 'adj'), at, batchId: b.id, qty: take, kind: 'event_kit', note: e.name });
      if (!left) break;
    }
    e.kitsUsed = { qty: need, costCents: cost };
  }
  e.status = 'running';
  e.roundsPlanned ??= e.format === 'swiss' ? suggestedRounds(here.length) : 0;
  if (e.format === 'swiss') e.rounds.push(pairRound(s, e, 1));
  log(s, at, `${e.name} started with ${here.length} players${e.kit ? `, ${e.kitsUsed!.qty} kits used (${fmt(e.kitsUsed!.costCents)} at cost)` : ''}`);
  return s;
}

/** A small seeded shuffle so round one is random but the same every time for the same event. */
function seeded(seed: string) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return () => {
    h ^= h << 13;
    h >>>= 0;
    h ^= h >>> 17;
    h ^= h << 5;
    h >>>= 0;
    return h / 4294967296;
  };
}

function opponents(e: StoreEvent, id: string): string[] {
  const out: string[] = [];
  for (const r of e.rounds) for (const p of r.pairings) {
    if (p.a === id && p.b) out.push(p.b);
    if (p.b === id) out.push(p.a);
  }
  return out;
}

const hadBye = (e: StoreEvent, id: string) => e.rounds.some((r) => r.pairings.some((p) => p.a === id && !p.b));

/** Swiss: pair players on the same points, never the same two twice if it can be helped, a bye to the lowest player who hasn't had one. */
function pairRound(s: LedgerState, e: StoreEvent, n: number): EventRound {
  const ids = active(s, e).map((x) => x.id);
  let order: string[];
  if (n === 1) {
    const rnd = seeded(`${e.id}:${e.entries.length}`);
    order = [...ids];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
  } else {
    const rank = new Map(standings(s, e).map((r, i) => [r.entryId, i]));
    order = [...ids].sort((a, b) => (rank.get(a) ?? 99) - (rank.get(b) ?? 99));
  }
  const pairings: Pairing[] = [];
  let bye: string | undefined;
  if (order.length % 2 === 1) {
    bye = [...order].reverse().find((id) => !hadBye(e, id)) ?? order[order.length - 1];
    order = order.filter((id) => id !== bye);
  }
  const played = new Map(order.map((id) => [id, new Set(opponents(e, id))]));
  // Try for no rematches; fall back to top-down if the field is too small to avoid them.
  const solve = (left: string[]): [string, string][] | null => {
    if (left.length === 0) return [];
    const [first, ...rest] = left;
    for (let i = 0; i < rest.length; i++) {
      if (played.get(first)!.has(rest[i])) continue;
      const r = solve([...rest.slice(0, i), ...rest.slice(i + 1)]);
      if (r) return [[first, rest[i]], ...r];
    }
    return null;
  };
  const pairs = (order.length <= 64 ? solve(order) : null) ?? order.reduce<[string, string][]>((acc, id, i) => (i % 2 === 0 ? [...acc, [id, order[i + 1]]] : acc), []);
  pairs.forEach(([a, b], i) => pairings.push({ table: i + 1, a, b }));
  if (bye) pairings.push({ table: pairings.length + 1, a: bye, result: 'a' });
  return { n, pairings };
}

export function recordResult(state: LedgerState, eventId: string, round: number, table: number, result: 'a' | 'b' | 'draw' | undefined, at: string): LedgerState {
  const e0 = ev(state, eventId);
  if (e0.status !== 'running') throw new LedgerError('bad_state', `${e0.name} isn't running`);
  const r = e0.rounds.find((x) => x.n === round);
  if (!r) throw new LedgerError('not_found', `No round ${round}`);
  if (round !== e0.rounds.length) throw new LedgerError('bad_state', 'Only the current round can change');
  const p = r.pairings.find((x) => x.table === table);
  if (!p) throw new LedgerError('not_found', `No table ${table}`);
  if (!p.b) throw new LedgerError('bad_state', 'A bye is already a win');
  const s = clone(state);
  const mine = s.events[eventId].rounds.find((x) => x.n === round)!.pairings.find((x) => x.table === table)!;
  mine.result = result;
  const name = (id?: string) => e0.entries.find((x) => x.id === id)?.name ?? '';
  log(s, at, `${e0.name} round ${round}, table ${table}: ${result === 'draw' ? 'draw' : result ? `${name(result === 'a' ? p.a : p.b)} won` : 'result cleared'}`);
  return s;
}

export function roundDone(e: StoreEvent): boolean {
  const r = e.rounds[e.rounds.length - 1];
  return !!r && r.pairings.every((p) => p.result);
}

export function nextRound(state: LedgerState, eventId: string, at: string): LedgerState {
  const e0 = ev(state, eventId);
  if (e0.status !== 'running' || e0.format !== 'swiss') throw new LedgerError('bad_state', `${e0.name} has no rounds to pair`);
  if (!roundDone(e0)) throw new LedgerError('invalid', 'Enter every result for this round first');
  if (e0.rounds.length >= (e0.roundsPlanned ?? 0)) throw new LedgerError('bad_state', 'That was the last round. Finish the event.');
  if (active(state, e0).length < 2) throw new LedgerError('invalid', 'Fewer than 2 players are left');
  const s = clone(state);
  const e = s.events[eventId];
  e.rounds.push(pairRound(s, e, e.rounds.length + 1));
  log(s, at, `${e.name} round ${e.rounds.length} paired`);
  return s;
}

export function dropPlayer(state: LedgerState, eventId: string, entryId: string, at: string): LedgerState {
  const e0 = ev(state, eventId);
  const en = e0.entries.find((x) => x.id === entryId);
  if (!en || entryStatus(state, en) !== 'paid') throw new LedgerError('not_found', 'No such player');
  const s = clone(state);
  s.events[eventId].entries.find((x) => x.id === entryId)!.dropped = true;
  log(s, at, `${en.name} dropped from ${e0.name}`);
  return s;
}

export interface Standing {
  entryId: string;
  name: string;
  customerId?: string;
  wins: number;
  losses: number;
  draws: number;
  points: number;
  /** Opponents' match win rate, 0 to 1. */
  omw: number;
  dropped: boolean;
}

const FLOOR = 1 / 3;

/** Standings from finished tables: points, then opponents' win rate, then name. */
export function standings(s: LedgerState, e: StoreEvent): Standing[] {
  const ps = players(s, e).filter((x) => x.checkedIn);
  const rec = new Map(ps.map((p) => [p.id, { w: 0, l: 0, d: 0, rounds: 0, opps: [] as string[] }]));
  for (const r of e.rounds)
    for (const p of r.pairings) {
      if (!p.result) continue;
      const a = rec.get(p.a);
      const b = p.b ? rec.get(p.b) : undefined;
      if (a) a.rounds += 1;
      if (b) b.rounds += 1;
      if (!p.b) {
        if (a) a.w += 1;
        continue;
      }
      a?.opps.push(p.b);
      b?.opps.push(p.a);
      if (p.result === 'draw') {
        if (a) a.d += 1;
        if (b) b.d += 1;
      } else if (p.result === 'a') {
        if (a) a.w += 1;
        if (b) b.l += 1;
      } else {
        if (b) b.w += 1;
        if (a) a.l += 1;
      }
    }
  const mwp = (id: string) => {
    const x = rec.get(id);
    if (!x || x.rounds === 0) return FLOOR;
    return Math.max(FLOOR, (x.w * 3 + x.d) / (x.rounds * 3));
  };
  return ps
    .map((p) => {
      const x = rec.get(p.id)!;
      const omw = x.opps.length ? x.opps.reduce((n, o) => n + mwp(o), 0) / x.opps.length : 0;
      return { entryId: p.id, name: p.name, customerId: p.customerId, wins: x.w, losses: x.l, draws: x.d, points: x.w * 3 + x.d, omw, dropped: !!p.dropped };
    })
    .sort((a, b) => b.points - a.points || b.omw - a.omw || a.name.localeCompare(b.name));
}

export function finishEvent(state: LedgerState, eventId: string, at: string): LedgerState {
  const e0 = ev(state, eventId);
  if (e0.status !== 'running') throw new LedgerError('bad_state', `${e0.name} isn't running`);
  if (e0.format === 'swiss' && !roundDone(e0)) throw new LedgerError('invalid', 'Enter every result for this round first');
  const s = clone(state);
  s.events[eventId].status = 'done';
  log(s, at, `${e0.name} finished`);
  return s;
}

/** Cancel an event that hasn't started: every paid seat is refunded. */
export function cancelEvent(state: LedgerState, eventId: string, at: string): LedgerState {
  const e0 = ev(state, eventId);
  if (e0.status !== 'planned') throw new LedgerError('bad_state', 'Only an event that hasn’t started can be cancelled');
  let s = state;
  for (const en of e0.entries) if (entryStatus(s, en) !== 'cancelled') s = cancelEntry(s, eventId, en.id, at);
  s = clone(s);
  s.events[eventId].status = 'cancelled';
  s = recordCount(s, e0.ticketProductId, 0, at, 'Event cancelled');
  s.products[e0.ticketProductId].active = false;
  log(s, at, `${e0.name} cancelled; every seat refunded`);
  return s;
}

export interface PrizeLine {
  entryId: string;
  name: string;
  customerId?: string;
  place?: number;
  cents: number;
}

/** Who gets what. The pool goes by place; everyone who played gets the per-player amount. */
export function prizeLines(s: LedgerState, e: StoreEvent): PrizeLine[] {
  const st = e.format === 'swiss' ? standings(s, e) : players(s, e).filter((x) => x.checkedIn).map((p) => ({ entryId: p.id, name: p.name, customerId: p.customerId }));
  const lines = st.map((x, i) => {
    const place = e.format === 'swiss' ? i + 1 : undefined;
    const share = place && e.prizes.splitPct[i] ? Math.floor((e.prizes.poolCents * e.prizes.splitPct[i]) / 100) : 0;
    return { entryId: x.entryId, name: x.name, customerId: x.customerId, place, cents: share + e.prizes.perPlayerCents };
  });
  return lines.filter((l) => l.cents > 0);
}

/** Put the prizes on each winner's store credit. Every winner must be a customer first. */
export function payPrizes(state: LedgerState, eventId: string, at: string): LedgerState {
  const e0 = ev(state, eventId);
  if (e0.status !== 'done') throw new LedgerError('bad_state', 'Finish the event first');
  if (e0.prizesPaid) throw new LedgerError('bad_state', 'Prizes are already paid');
  const lines = prizeLines(state, e0);
  if (lines.length === 0) throw new LedgerError('invalid', 'This event has no store credit prizes');
  const guest = lines.find((l) => !l.customerId);
  if (guest) throw new LedgerError('invalid', `Link ${guest.name} to a customer first, so the credit has a home`);
  let s = state;
  for (const l of lines) s = adjustCredit(s, l.customerId!, l.cents, at, `${e0.name} prize${l.place ? `, place ${l.place}` : ''}`, 'prize');
  s = clone(s);
  s.events[eventId].prizesPaid = { at, lines: lines.map((l) => ({ entryId: l.entryId, customerId: l.customerId!, cents: l.cents, place: l.place })) };
  log(s, at, `${e0.name} prizes paid: ${fmt(lines.reduce((n, l) => n + l.cents, 0))} in store credit to ${lines.length} players`);
  return s;
}

export interface EventMoney {
  entriesCents: number;
  kitCostCents: number;
  prizeCents: number;
  keptCents: number;
  seatsSold: number;
}

/** What the event brought in, before tax: entries less refunds, less kits at cost and prize credit. */
export function eventMoney(s: LedgerState, e: StoreEvent): EventMoney {
  let entries = 0;
  let sold = 0;
  for (const en of e.entries) {
    if (!en.orderId) continue;
    const o = s.orders[en.orderId];
    if (o?.status !== 'paid') continue;
    for (const l of o.lines) if (l.productId === e.ticketProductId) entries += l.unitPriceCents * l.qty - l.discountCents;
    sold += 1;
  }
  for (const r of Object.values(s.returns)) {
    if (!e.entries.some((en) => en.orderId === r.orderId)) continue;
    for (const l of r.lines) if (l.productId === e.ticketProductId) {
      entries -= l.refundCents;
      sold -= l.qty;
    }
  }
  const prize = e.prizesPaid ? e.prizesPaid.lines.reduce((n, l) => n + l.cents, 0) : prizeLines(s, e).reduce((n, l) => n + l.cents, 0);
  const kit = e.kitsUsed?.costCents ?? 0;
  return { entriesCents: entries, kitCostCents: kit, prizeCents: prize, keptCents: entries - kit - prize, seatsSold: sold };
}

/** Events still to come, soonest first: for the website and the daily list. */
export function upcomingEvents(s: LedgerState, at: string): StoreEvent[] {
  return Object.values(s.events ?? {})
    .filter((e) => (e.status === 'planned' && shopDay(e.startsAt) >= shopDay(at)) || e.status === 'running')
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}
