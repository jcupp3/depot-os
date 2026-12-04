// Joining the lounge on the website: a new customer, the first period's dues as a web order paid on North,
// and the plan turned on once the payment goes through. Dues are a hidden line, never stock on the shelf.
import { addCustomer } from './customers';
import { addProduct, cancelOrder, createOrder, receiveBatch, recordPayment, setPaymentFee } from './ledger';
import { defaultPlan, enroll } from './membership';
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
