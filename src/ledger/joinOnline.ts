// Joining the lounge on the website: a new customer, the first period's dues as a web order paid on North,
// and the plan turned on once the payment goes through. Dues are a hidden line, never stock on the shelf.
import { addCustomer } from './customers';
import { addProduct, cancelOrder, createOrder, receiveBatch, recordPayment, setPaymentFee } from './ledger';
import { defaultPlan, enroll, renew } from './membership';
import { payOrder } from './storeMoney';
import { LedgerError, LedgerState } from './types';
import { clone } from './clone';

const DUES_SEATS = 100_000;

/** Make the dues line for a plan, once. It is marked like an event seat so lists and stock counts skip it. */
function duesProduct(state: LedgerState, planId: string, at: string): { state: LedgerState; productId: string } {
  const p = state.membership.plans[planId];
  const sku = `DUES-${planId}`;
  const found = Object.values(state.products).find((x) => x.sku === sku);
  if (found) {
    if (found.shelfPriceCents === p.priceCents) return { state, productId: found.id };
    const s = clone(state);
    s.products[found.id].shelfPriceCents = p.priceCents!;
    return { state: s, productId: found.id };
  }
  const r = addProduct(state, { sku, name: `${p.name} dues`, category: 'Membership', kind: 'sealed', shelfPriceCents: p.priceCents!, description: 'Membership dues', at });
  let s = r.state;
  s.products[r.productId].ticketFor = `dues:${planId}`;
  s.products[r.productId].noTax = true;
  s = receiveBatch(s, { productId: r.productId, qty: DUES_SEATS, unitCostCents: 0, at, supplier: 'Membership dues' }).state;
  return { state: s, productId: r.productId };
}

/** Start an online join. Returns the dues order waiting for North. */
export function startJoin(state: LedgerState, input: { name: string; contact?: string; at: string }): { state: LedgerState; customerId: string; orderId: string } {
  const plan = defaultPlan(state);
  if (!plan) throw new LedgerError('bad_state', 'The shop has no plan open to join');
  if (plan.priceCents == null || plan.billing == null) throw new LedgerError('bad_state', "Online joining opens once the shop sets the plan's price and billing");
  if (!input.name.trim()) throw new LedgerError('invalid', 'Add your name to join');
  const d = duesProduct(state, plan.id, input.at);
  const c = addCustomer(d.state, { name: input.name.trim(), contact: input.contact?.trim() || undefined, at: input.at });
  const o = createOrder(c.state, { channel: 'web', at: input.at, memberId: c.customerId, customerName: input.name.trim(), lines: [{ productId: d.productId, qty: 1 }], note: `Joins ${plan.name}` });
  return { state: o.state, customerId: c.customerId, orderId: o.orderId };
}

/** North approved the dues: record the payment and turn the membership on. */
export function finishJoin(state: LedgerState, input: { orderId: string; customerId: string; amountCents: number; feeCents: number; at: string; transactionId?: string }): LedgerState {
  const plan = defaultPlan(state);
  if (!plan) throw new LedgerError('bad_state', 'The shop has no plan open to join');
  let s = recordPayment(state, input.orderId, { processor: 'north', transactionId: input.transactionId ?? `test_${input.orderId}`, amountCents: input.amountCents, tipCents: 0, at: input.at });
  s = setPaymentFee(s, input.orderId, input.feeCents, input.at);
  s = clone(s);
  s.customers[input.customerId].member = true;
  return enroll(s, input.customerId, plan.id, input.at);
}

/** North declined: the order is cancelled and the customer stays on file as a guest. */
export function cancelJoin(state: LedgerState, orderId: string, at: string): LedgerState {
  return cancelOrder(state, orderId, at, 'card declined');
}

/**
 * Renew a membership and ring up the dues in one step (BACKLOG 61): a paid order for the plan's dues on its hidden
 * dues line, then the new renewal date. Paid on North, in cash, or from store credit. Either all of it happens or
 * nothing does, so a renewal can't move the date without the money reaching sales, the day close and the books.
 */
export function renewWithDues(
  state: LedgerState,
  input: {
    customerId: string;
    at: string;
    /** How the dues were paid. North and cash go through the card terminal or drawer; credit comes off the account. */
    pay: { processor: 'north' | 'cash' | 'test'; transactionId?: string; feeCents?: number } | { credit: true };
    channel?: 'counter' | 'web';
  },
): { state: LedgerState; orderId: string } {
  const c = state.customers[input.customerId];
  if (!c) throw new LedgerError('not_found', 'No such customer');
  if (!c.member || !c.planId) throw new LedgerError('bad_state', `${c.name} isn't on a plan`);
  const plan = state.membership.plans[c.planId];
  if (!plan) throw new LedgerError('not_found', 'No such plan');
  if (plan.priceCents == null || plan.billing == null) throw new LedgerError('bad_state', "Renewals ring up once the shop sets the plan's price and billing");
  if (plan.billing === 'one_time') throw new LedgerError('bad_state', `${plan.name} doesn't renew`);
  const d = duesProduct(state, plan.id, input.at);
  const o = createOrder(d.state, {
    channel: input.channel ?? 'counter',
    at: input.at,
    fulfillment: input.channel === 'web' ? 'pickup' : 'in_store',
    memberId: c.id,
    customerName: c.name,
    lines: [{ productId: d.productId, qty: 1 }],
    note: `Renews ${plan.name}`,
  });
  const due = plan.priceCents;
  let s = 'credit' in input.pay
    ? payOrder(o.state, { orderId: o.orderId, credit: { customerId: c.id, cents: due }, at: input.at })
    : payOrder(o.state, { orderId: o.orderId, rest: input.pay, at: input.at });
  s = renew(s, c.id, input.at);
  return { state: s, orderId: o.orderId };
}
