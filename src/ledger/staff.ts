// Staff on the till: who's signed in, what each role may do, and the end-of-day close.
// Demo only: PINs are checked in the browser here. The real build checks them on the server and never stores a PIN in the page.
import { fmt, log, nextId } from './ledger';
import { shopDay } from './shopTime';
import { DayClose, LedgerError, LedgerState, Role, StaffMember } from './types';

const clone = <T>(v: T): T => structuredClone(v);

/** Not real security, just enough for the demo to tell PINs apart without keeping them as typed. */
export function hashPin(pin: string): string {
  let h = 2166136261;
  for (const ch of `depot:${pin}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h.toString(16);
}

export type Perm =
  | 'sell'
  | 'buy_cards'
  | 'reprice'
  | 'override_hold'
  | 'tax_exempt'
  | 'refund'
  | 'adjust_credit'
  | 'void_gift'
  | 'cancel_layaway'
  | 'pay_consignor'
  | 'set_rates'
  | 'set_policies'
  | 'close_day'
  | 'run_events'
  | 'send_marketing'
  | 'keep_books'
  | 'manage_staff';

export const PERM_LABEL: Record<Perm, string> = {
  sell: 'Ring up sales',
  buy_cards: 'Buy cards and collections',
  reprice: 'Change shelf prices',
  override_hold: 'Sell a box held for a show',
  tax_exempt: 'Ring up a sale with no tax (certificate)',
  refund: 'Refunds and returns',
  adjust_credit: 'Add or take off store credit by hand',
  void_gift: 'Void a gift card',
  cancel_layaway: 'Cancel a layaway',
  pay_consignor: 'Pay out consignors',
  set_rates: 'Set buy rates',
  set_policies: 'Set shop policies and membership',
  close_day: 'Close out the day',
  run_events: 'Set up, cancel and pay prizes for events',
  send_marketing: 'Approve customer texts and emails',
  keep_books: 'Sort bank lines and close the books',
  manage_staff: 'Add staff and change roles',
};

/** Sample split of who may do what. The owner changes it to fit the shop. */
export const ROLE_PERMS: Record<Role, Perm[]> = {
  clerk: ['sell', 'buy_cards'],
  manager: ['sell', 'buy_cards', 'reprice', 'override_hold', 'tax_exempt', 'refund', 'adjust_credit', 'void_gift', 'cancel_layaway', 'pay_consignor', 'close_day', 'run_events', 'send_marketing'],
  owner: Object.keys(PERM_LABEL) as Perm[],
};
export const ROLE_LABEL: Record<Role, string> = { owner: 'Owner', manager: 'Manager', clerk: 'Counter staff' };

export const onShift = (s: LedgerState): StaffMember | undefined => (s.staff.onShift ? s.staff.members[s.staff.onShift] : undefined);

/** With no staff set up yet, the demo lets everything through, the way a brand-new install would. */
export function can(s: LedgerState, perm: Perm): boolean {
  if (Object.keys(s.staff.members).length === 0) return true;
  const m = onShift(s);
  return !!m && ROLE_PERMS[m.role].includes(perm);
}

export function addStaff(state: LedgerState, input: { name: string; role: Role; pin: string; at: string }): { state: LedgerState; staffId: string } {
  if (Object.keys(state.staff.members).length > 0 && !can(state, 'manage_staff')) throw new LedgerError('bad_state', 'Only the owner can add staff');
  if (!input.name.trim()) throw new LedgerError('invalid', 'Add a name');
  if (!/^\d{4}$/.test(input.pin)) throw new LedgerError('invalid', 'The PIN is 4 digits');
  if (Object.values(state.staff.members).some((m) => m.active && m.pinHash === hashPin(input.pin))) throw new LedgerError('invalid', 'Someone already uses that PIN. Pick another.');
  const s = clone(state);
  const id = nextId(s, 'stf');
  const first = Object.keys(s.staff.members).length === 0;
  s.staff.members[id] = { id, name: input.name.trim(), role: first ? 'owner' : input.role, pinHash: hashPin(input.pin), active: true };
  if (first) s.staff.onShift = id;
  log(s, input.at, `Added ${input.name.trim()} as ${ROLE_LABEL[first ? 'owner' : input.role].toLowerCase()}`);
  return { state: s, staffId: id };
}

export function setRole(state: LedgerState, id: string, role: Role, active: boolean, at: string): LedgerState {
  if (!can(state, 'manage_staff')) throw new LedgerError('bad_state', 'Only the owner can change roles');
  const s = clone(state);
  const m = s.staff.members[id];
  if (!m) throw new LedgerError('not_found', 'No such staff member');
  const owners = Object.values(s.staff.members).filter((x) => x.active && x.role === 'owner' && x.id !== id);
  if ((role !== 'owner' || !active) && m.role === 'owner' && owners.length === 0) throw new LedgerError('bad_state', 'The shop needs at least one owner');
  m.role = role;
  m.active = active;
  if (!active && s.staff.onShift === id) delete s.staff.onShift;
  log(s, at, `${m.name} is now ${active ? ROLE_LABEL[role].toLowerCase() : 'off the staff list'}`);
  return s;
}

export function signIn(state: LedgerState, pin: string, at: string): LedgerState {
  const m = Object.values(state.staff.members).find((x) => x.active && x.pinHash === hashPin(pin));
  if (!m) throw new LedgerError('invalid', 'That PIN is not on the staff list');
  const s = clone(state);
  s.staff.onShift = m.id;
  log(s, at, `${m.name} signed in at the counter`);
  return s;
}

export function signOut(state: LedgerState, at: string): LedgerState {
  const m = onShift(state);
  if (!m) return state;
  const s = clone(state);
  log(s, at, `${m.name} signed out`);
  delete s.staff.onShift;
  return s;
}

// ---------------------------------------------------------------- end of day

/** True when the timestamp falls on that shop day (America/New_York), not that UTC day. */
const onDay = (iso: string | undefined, date: string) => !!iso && shopDay(iso) === date;

/** Everything that moved cash or ran on North on one day, so the drawer can be counted against it. */
export function daySheet(s: LedgerState, date: string) {
  const cashIn: { what: string; cents: number }[] = [];
  const cashOut: { what: string; cents: number }[] = [];
  let northCents = 0;
  let northCount = 0;
  let northFeesKnown = 0;
  let northFeesMissing = 0;
  let salesCents = 0;
  let taxCents = 0;
  let orders = 0;
  for (const o of Object.values(s.orders)) {
    if (o.status !== 'paid' || !onDay(o.paidAt, date) || !o.payment) continue;
    if (o.channel !== 'whatnot') {
      orders += 1;
      salesCents += o.lines.reduce((n, l) => n + l.unitPriceCents * l.qty - l.discountCents, 0);
      taxCents += o.taxCents ?? 0;
    }
    const p = o.payment;
    if (p.processor === 'cash' && p.amountCents) cashIn.push({ what: `Sale ${o.number}`, cents: p.amountCents });
    if (p.processor === 'north' || p.processor === 'test') {
      northCents += p.amountCents;
      northCount += 1;
      if (p.feeCents === undefined) northFeesMissing += 1;
      else northFeesKnown += p.feeCents;
    }
  }
  for (const l of Object.values(s.layaways))
    for (const p of l.payments) {
      if (!onDay(p.at, date)) continue;
      // The payment that finishes a layaway is already on its order.
      if (l.status === 'completed' && p === l.payments[l.payments.length - 1]) continue;
      if (p.processor === 'cash') cashIn.push({ what: `Layaway ${l.number}`, cents: p.cents });
      if (p.processor === 'north') {
        northCents += p.cents;
        northCount += 1;
      }
    }
  for (const l of Object.values(s.layaways)) if (l.status === 'cancelled' && onDay(l.closedAt, date) && l.refund?.to === 'cash' && l.refund.cents) cashOut.push({ what: `Layaway ${l.number} refund`, cents: l.refund.cents });
  for (const g of Object.values(s.giftCards)) if (onDay(g.issuedAt, date)) {
    if (g.soldVia === 'cash') cashIn.push({ what: `Gift card ${g.code}`, cents: g.initialCents });
    if (g.soldVia === 'north') {
      northCents += g.initialCents;
      northCount += 1;
    }
  }
  for (const l of Object.values(s.buyLots)) if (l.status === 'received' && l.payout === 'cash' && onDay(l.receivedAt, date)) cashOut.push({ what: `Buy ${l.number}`, cents: l.paidCents ?? 0 });
  for (const b of Object.values(s.batches)) if (b.reference === 'cash' && b.supplier?.startsWith('Bought from') && onDay(b.receivedAt, date)) cashOut.push({ what: `Card bought: ${s.products[b.productId]?.name ?? 'card'}`, cents: b.unitCostCents * b.qtyReceived });
  for (const p of s.consignment.payouts) if (p.to === 'cash' && onDay(p.at, date)) cashOut.push({ what: `Consignor payout: ${s.customers[p.consignorId]?.name ?? ''}`, cents: p.cents });
  const sum = (xs: { cents: number }[]) => xs.reduce((n, x) => n + x.cents, 0);
  const expected = s.staff.floatCents + sum(cashIn) - sum(cashOut);
  return { date, floatCents: s.staff.floatCents, cashIn, cashOut, cashInCents: sum(cashIn), cashOutCents: sum(cashOut), expectedCashCents: expected, northCents, northCount, northFeesKnown, northFeesMissing, salesCents, taxCents, orders, closed: s.staff.closes.find((c) => c.date === date) };
}

export function closeDay(state: LedgerState, input: { date: string; countedCashCents: number; note?: string; at: string }): LedgerState {
  if (!can(state, 'close_day')) throw new LedgerError('bad_state', 'A manager or the owner closes out the day');
  if (!Number.isInteger(input.countedCashCents) || input.countedCashCents < 0) throw new LedgerError('invalid', 'Count the drawer in whole cents');
  if (state.staff.closes.some((c) => c.date === input.date)) throw new LedgerError('bad_state', `${input.date} is already closed`);
  const d = daySheet(state, input.date);
  const over = input.countedCashCents - d.expectedCashCents;
  if (over !== 0 && !input.note?.trim()) throw new LedgerError('invalid', `The drawer is ${over > 0 ? 'over' : 'short'} ${fmt(Math.abs(over))}. Add a note saying why.`);
  const s = clone(state);
  const c: DayClose = {
    id: nextId(s, 'cls'),
    date: input.date,
    at: input.at,
    by: onShift(s)?.name ?? 'Staff',
    floatCents: d.floatCents,
    expectedCashCents: d.expectedCashCents,
    countedCashCents: input.countedCashCents,
    overShortCents: over,
    northCents: d.northCents,
    northCount: d.northCount,
    note: input.note?.trim() || undefined,
  };
  s.staff.closes.unshift(c);
  log(s, input.at, `Closed ${input.date}: drawer ${fmt(input.countedCashCents)}, expected ${fmt(d.expectedCashCents)}${over ? ` (${over > 0 ? 'over' : 'short'} ${fmt(Math.abs(over))})` : ', even'}; North ${d.northCount} for ${fmt(d.northCents)}`);
  return s;
}

export function setFloat(state: LedgerState, cents: number, at: string): LedgerState {
  if (!can(state, 'set_policies')) throw new LedgerError('bad_state', 'Only the owner sets the drawer float');
  if (!Number.isInteger(cents) || cents < 0) throw new LedgerError('invalid', 'The float is whole cents');
  const s = clone(state);
  s.staff.floatCents = cents;
  log(s, at, `Drawer float set to ${fmt(cents)}`);
  return s;
}

/** Wrap a change so it only runs for staff whose role allows it. */
export function guarded(perm: Perm, f: (s: LedgerState) => LedgerState): (s: LedgerState) => LedgerState {
  return (s) => {
    if (!can(s, perm)) {
      const m = onShift(s);
      throw new LedgerError('bad_state', m ? `${m.name} can't ${PERM_LABEL[perm].toLowerCase()}. Ask a manager to sign in.` : `Sign in at the counter first.`);
    }
    return f(s);
  };
}
