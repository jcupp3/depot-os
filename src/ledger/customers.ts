// Customers, the membership lounge and store credit.
import { log, nextId, orderSubtotal, orderTotal, recordPayment } from './ledger';
import { shopDay } from './shopTime';
import { CreditKind, Customer, LedgerError, LedgerState } from './types';

const clone = <T>(v: T): T => structuredClone(v);

function customer(s: LedgerState, id: string): Customer {
  const c = s.customers[id];
  if (!c) throw new LedgerError('not_found', 'No such customer');
  return c;
}

export function addCustomer(state: LedgerState, input: { name: string; contact?: string; member?: boolean; at: string }): { state: LedgerState; customerId: string } {
  if (!input.name.trim()) throw new LedgerError('invalid', 'A customer needs a name');
  const s = clone(state);
  const id = nextId(s, 'cus');
  s.customers[id] = {
    id,
    name: input.name.trim(),
    contact: input.contact?.trim() || undefined,
    member: !!input.member,
    memberSince: input.member ? input.at : undefined,
    visits: [],
    creditCents: 0,
    createdAt: input.at,
  };
  log(s, input.at, `Added customer ${s.customers[id].name}${input.member ? ' as a lounge member' : ''}`);
  return { state: s, customerId: id };
}

export function setMember(state: LedgerState, id: string, on: boolean, at: string): LedgerState {
  const s = clone(state);
  const c = customer(s, id);
  c.member = on;
  if (on && !c.memberSince) c.memberSince = at;
  log(s, at, `${c.name} ${on ? 'joined' : 'left'} the lounge`);
  return s;
}

/** A lounge check-in. Members only; one per day. */
export function checkIn(state: LedgerState, id: string, at: string): LedgerState {
  const s = clone(state);
  const c = customer(s, id);
  if (!c.member) throw new LedgerError('bad_state', `${c.name} isn't a lounge member yet`);
  const day = shopDay(at);
  if (c.visits.some((v) => shopDay(v) === day)) throw new LedgerError('bad_state', `${c.name} already checked in today`);
  c.visits.unshift(at);
  log(s, at, `${c.name} checked in to the lounge`);
  return s;
}

export function adjustCredit(state: LedgerState, id: string, cents: number, at: string, reason: string, kind: CreditKind = 'manual'): LedgerState {
  if (!Number.isInteger(cents)) throw new LedgerError('invalid', 'Credit must be whole cents');
  const s = clone(state);
  const c = customer(s, id);
  if (c.creditCents + cents < 0) throw new LedgerError('bad_state', `${c.name} only has ${(c.creditCents / 100).toFixed(2)} in credit`);
  c.creditCents += cents;
  if (cents) (s.creditLog ??= []).push({ at, customerId: id, cents, reason, kind });
  log(s, at, `${cents >= 0 ? 'Added' : 'Used'} ${(Math.abs(cents) / 100).toFixed(2)} store credit for ${c.name}: ${reason}`);
  return s;
}

/** Pay a waiting order with the customer's store credit instead of a card. */
export function payWithCredit(state: LedgerState, orderId: string, customerId: string, at: string): LedgerState {
  const o = state.orders[orderId];
  if (!o) throw new LedgerError('not_found', 'No such order');
  const total = orderTotal(o);
  const s = adjustCredit(state, customerId, -total, at, `order ${o.number}`, 'spend');
  return recordPayment(s, orderId, { processor: 'credit', transactionId: `credit_${orderId}`, amountCents: total, tipCents: 0, feeCents: 0, at });
}

export interface CustomerStats {
  orders: number;
  spentCents: number;
  points: number;
  lastSeen?: string;
}

export function customerStats(s: LedgerState, id: string): CustomerStats {
  const mine = Object.values(s.orders).filter((o) => o.memberId === id && o.status === 'paid');
  // Points and spend are on what they bought, not the tax or shipping.
  const spent = mine.reduce((n, o) => n + orderSubtotal(o), 0);
  const c = s.customers[id];
  const dates = [...mine.map((o) => o.paidAt ?? o.createdAt), ...(c?.visits ?? [])].sort();
  return { orders: mine.length, spentCents: spent, points: Math.floor(spent / 100), lastSeen: dates[dates.length - 1] };
}

export function checkedInToday(s: LedgerState, at = new Date().toISOString()): Customer[] {
  const day = shopDay(at);
  return Object.values(s.customers).filter((c) => c.visits.some((v) => shopDay(v) === day));
}
