// Gift cards, split payments, layaway and consignment.
// Gift card and layaway money is held for the customer until it's spent; consigned items belong to their owner until sold.
import { addProduct, cancelOrder, createOrder, fmt, log, nextId, orderTotal, receiveBatch, recordCount, recordPayment } from './ledger';
import { adjustCredit } from './customers';
import type { CreateOrderInput } from './ledger';
import { GiftCard, Layaway, LedgerError, LedgerState, Payment, ShopPolicies, Tender } from './types';

const clone = <T>(v: T): T => structuredClone(v);
const int = (v: number, what: string, min = 0) => {
  if (!Number.isInteger(v) || v < min) throw new LedgerError('invalid', `${what} must be whole cents${min ? ' and more than zero' : ''}`);
};

export function savePolicies(state: LedgerState, patch: Partial<Omit<ShopPolicies, 'sample' | 'updatedAt'>>, at: string): LedgerState {
  for (const [k, v] of Object.entries(patch)) if (!Number.isFinite(v as number) || (v as number) < 0) throw new LedgerError('invalid', `${k} must be zero or more`);
  if ((patch.layawayDepositPct ?? 0) > 100 || (patch.consignPayoutPct ?? 0) > 100) throw new LedgerError('invalid', 'Percents must be 100 or less');
  const s = clone(state);
  Object.assign(s.policies, patch, { sample: false, updatedAt: at });
  log(s, at, 'Saved shop policies for gift cards, layaway and consignment');
  return s;
}

// ---------------------------------------------------------------- gift cards

const normCode = (c: string) => c.replace(/[\s-]/g, '').toUpperCase();

/** Codes look like DG-4821-7730. The check digit at the end catches a mistyped code at the counter. */
export function makeCode(seq: number): string {
  const body = String((seq * 7919 + 104729) % 100000000).padStart(8, '0').slice(0, 7);
  const check = body.split('').reduce((n, d, i) => n + Number(d) * (i % 2 ? 3 : 1), 0) % 10;
  const all = body + check;
  return `DG-${all.slice(0, 4)}-${all.slice(4)}`;
}

export function validCode(code: string): boolean {
  const d = normCode(code).replace(/^DG/, '');
  if (!/^\d{8}$/.test(d)) return false;
  return d.slice(0, 7).split('').reduce((n, x, i) => n + Number(x) * (i % 2 ? 3 : 1), 0) % 10 === Number(d[7]);
}

export function findGiftCard(s: LedgerState, code: string): GiftCard | undefined {
  const c = normCode(code);
  return Object.values(s.giftCards).find((g) => normCode(g.code) === c);
}

/** Sell a gift card. The money is held for the card's holder, not counted as a sale until it's spent. */
export function issueGiftCard(state: LedgerState, input: { amountCents: number; soldVia: GiftCard['soldVia']; customerId?: string; at: string }): { state: LedgerState; giftCardId: string; code: string } {
  int(input.amountCents, 'Gift card amount', 1);
  if (input.amountCents > state.policies.giftCardMaxCents) throw new LedgerError('invalid', `Gift cards top out at ${fmt(state.policies.giftCardMaxCents)}`);
  if (input.customerId && !state.customers[input.customerId]) throw new LedgerError('not_found', 'No such customer');
  const s = clone(state);
  const id = nextId(s, 'gft');
  const code = makeCode(s.seq);
  s.giftCards[id] = { id, code, issuedAt: input.at, initialCents: input.amountCents, balanceCents: input.amountCents, customerId: input.customerId, soldVia: input.soldVia, history: [{ at: input.at, cents: input.amountCents, ref: input.soldVia === 'promo' ? 'given as a promo' : `sold, paid by ${input.soldVia}` }], status: 'active' };
  log(s, input.at, `Gift card ${code} issued for ${fmt(input.amountCents)} (${input.soldVia})`);
  return { state: s, giftCardId: id, code };
}

export function voidGiftCard(state: LedgerState, code: string, at: string, reason: string): LedgerState {
  const g = findGiftCard(state, code);
  if (!g) throw new LedgerError('not_found', 'No gift card with that code');
  if (!reason.trim()) throw new LedgerError('invalid', 'Give a reason, it goes in the history');
  const s = clone(state);
  const x = s.giftCards[g.id];
  x.status = 'void';
  x.history.push({ at, cents: -x.balanceCents, ref: `voided: ${reason.trim()}` });
  x.balanceCents = 0;
  log(s, at, `Gift card ${x.code} voided: ${reason.trim()}`);
  return s;
}

function spendGift(s: LedgerState, code: string, cents: number, at: string, ref: string): LedgerState {
  const g = findGiftCard(s, code);
  if (!g) throw new LedgerError('not_found', validCode(code) ? 'No gift card with that code' : "That code doesn't check out. Look again at the card.");
  if (g.status !== 'active') throw new LedgerError('bad_state', `Gift card ${g.code} was voided`);
  if (g.balanceCents < cents) throw new LedgerError('bad_state', `Gift card ${g.code} only has ${fmt(g.balanceCents)} on it`);
  const out = clone(s);
  const x = out.giftCards[g.id];
  x.balanceCents -= cents;
  x.history.push({ at, cents: -cents, ref });
  return out;
}

export function giftCardSummary(s: LedgerState) {
  const live = Object.values(s.giftCards).filter((g) => g.status === 'active');
  return { cards: live.length, owedCents: live.reduce((n, g) => n + g.balanceCents, 0), sold: Object.keys(s.giftCards).length };
}

// ---------------------------------------------------------------- split payments

export interface PayInput {
  orderId: string;
  /** Gift card code and how much of it to use. */
  gift?: { code: string; cents: number };
  /** Store credit to use from this customer. */
  credit?: { customerId: string; cents: number };
  /** What's left goes on North or in cash. */
  rest?: { processor: 'north' | 'cash' | 'test'; transactionId?: string; feeCents?: number };
  at: string;
}

/** Pay one sale with any mix of gift card, store credit and North or cash. Either everything goes through, or nothing changes. */
export function payOrder(state: LedgerState, input: PayInput): LedgerState {
  const o = state.orders[input.orderId];
  if (!o) throw new LedgerError('not_found', 'No such order');
  // Before any gift card or credit is touched: a paid or cancelled order takes no more money.
  if (o.status !== 'awaiting_payment') throw new LedgerError('bad_state', o.status === 'paid' ? `Order ${o.number} is already paid` : `Order ${o.number} is ${o.status}`);
  const due = orderTotal(o);
  const tenders: Tender[] = [];
  let s = state;
  if (input.gift && input.gift.cents > 0) {
    int(input.gift.cents, 'Gift card amount', 1);
    s = spendGift(s, input.gift.code, input.gift.cents, input.at, `order ${o.number}`);
    tenders.push({ kind: 'gift', ref: findGiftCard(s, input.gift.code)!.code, cents: input.gift.cents });
  }
  if (input.credit && input.credit.cents > 0) {
    int(input.credit.cents, 'Store credit', 1);
    s = adjustCredit(s, input.credit.customerId, -input.credit.cents, input.at, `order ${o.number}`, 'spend');
    tenders.push({ kind: 'credit', ref: input.credit.customerId, cents: input.credit.cents });
  }
  const covered = tenders.reduce((n, t) => n + t.cents, 0);
  if (covered > due) throw new LedgerError('invalid', `That covers ${fmt(covered)}, more than the ${fmt(due)} due`);
  const left = due - covered;
  if (left > 0 && !input.rest) throw new LedgerError('invalid', `${fmt(left)} still due. Run a card or take cash for the rest.`);
  const only = tenders.length === 1 && left === 0 ? tenders[0].kind : undefined;
  const pay: Payment = left > 0
    ? { processor: input.rest!.processor, transactionId: input.rest!.transactionId, amountCents: left, tipCents: 0, feeCents: input.rest!.processor === 'cash' ? 0 : input.rest!.feeCents, at: input.at, tenders: tenders.length ? tenders : undefined }
    : { processor: only === 'credit' ? 'credit' : only === 'gift' ? 'gift' : 'credit', transactionId: `${tenders.map((t) => t.kind).join('+')}_${o.id}`, amountCents: 0, tipCents: 0, feeCents: 0, at: input.at, tenders };
  return recordPayment(s, o.id, pay);
}

// ---------------------------------------------------------------- layaway

const addDays = (iso: string, days: number) => new Date(Date.parse(iso) + days * 86_400_000).toISOString();

export function layawayPaid(l: Layaway) {
  return l.payments.reduce((n, p) => n + p.cents, 0);
}

export function layawayStatus(s: LedgerState, id: string, now: string) {
  const l = s.layaways[id];
  const o = s.orders[l.orderId];
  const total = orderTotal(o);
  const paid = layawayPaid(l);
  return { total, paid, left: total - paid, overdue: l.status === 'open' && now > l.dueBy, daysLeft: Math.ceil((Date.parse(l.dueBy) - Date.parse(now)) / 86_400_000) };
}

/** Hold items for a customer who pays over time. The first payment must meet the deposit. Items are held off the shelf until it's paid or cancelled. */
export function startLayaway(
  state: LedgerState,
  input: { customerId: string; lines: CreateOrderInput['lines']; deposit: Layaway['payments'][number]; at: string },
): { state: LedgerState; layawayId: string } {
  const c = state.customers[input.customerId];
  if (!c) throw new LedgerError('invalid', 'A layaway needs a customer on file');
  const pol = state.policies;
  const r = createOrder(state, { channel: 'counter', at: input.at, fulfillment: 'pickup', memberId: c.id, customerName: c.name, lines: input.lines });
  const total = orderTotal(r.state.orders[r.orderId]);
  if (total < pol.layawayMinCents) throw new LedgerError('invalid', `Layaway starts at ${fmt(pol.layawayMinCents)}. This is ${fmt(total)}.`);
  const need = Math.ceil((total * pol.layawayDepositPct) / 100);
  int(input.deposit.cents, 'Deposit', 1);
  if (input.deposit.cents < need) throw new LedgerError('invalid', `The deposit is at least ${fmt(need)} (${pol.layawayDepositPct}%)`);
  if (input.deposit.cents >= total) throw new LedgerError('invalid', "That's the whole price. Ring it up as a sale instead.");
  let s = input.deposit.processor === 'credit' ? adjustCredit(r.state, c.id, -input.deposit.cents, input.at, 'layaway deposit', 'layaway') : r.state;
  s = clone(s);
  const id = nextId(s, 'lay');
  const number = `LW-${1000 + Object.keys(s.layaways).length + 1}`;
  s.layaways[id] = { id, number, customerId: c.id, orderId: r.orderId, createdAt: input.at, dueBy: addDays(input.at, pol.layawayDays), payments: [{ ...input.deposit, at: input.at }], status: 'open' };
  s.orders[r.orderId].layawayId = id;
  s.orders[r.orderId].note = `Layaway ${number}`;
  log(s, input.at, `Layaway ${number} for ${c.name}: ${fmt(total)}, deposit ${fmt(input.deposit.cents)}`);
  return { state: s, layawayId: id };
}

/** Take a payment. The payment that finishes it pays the order and the items are ready for pickup. */
export function payLayaway(state: LedgerState, id: string, p: Layaway['payments'][number]): LedgerState {
  const l = state.layaways[id];
  if (!l) throw new LedgerError('not_found', 'No such layaway');
  if (l.status !== 'open') throw new LedgerError('bad_state', `${l.number} is ${l.status}`);
  int(p.cents, 'Payment', 1);
  const st = layawayStatus(state, id, p.at);
  if (p.cents > st.left) throw new LedgerError('invalid', `Only ${fmt(st.left)} is left on ${l.number}`);
  let s = p.processor === 'credit' ? adjustCredit(state, l.customerId, -p.cents, p.at, `layaway ${l.number}`, 'layaway') : state;
  s = clone(s);
  const x = s.layaways[id];
  x.payments.push({ ...p });
  if (p.cents === st.left) {
    const earlier = layawayPaid(x) - p.cents;
    s = recordPayment(s, x.orderId, { processor: p.processor === 'credit' ? 'credit' : p.processor, transactionId: p.transactionId ?? `layaway_${x.id}`, amountCents: p.cents, tipCents: 0, feeCents: p.processor === 'north' ? undefined : 0, at: p.at, tenders: [{ kind: 'layaway', ref: x.number, cents: earlier }] });
    s = clone(s);
    s.layaways[id].status = 'completed';
    s.layaways[id].closedAt = p.at;
    log(s, p.at, `Layaway ${x.number} paid off; ready for pickup`);
  } else log(s, p.at, `Layaway ${x.number}: ${fmt(p.cents)} paid, ${fmt(st.left - p.cents)} left`);
  return s;
}

/** Cancel: items go back on the shelf, payments go back less the cancel fee. Store credit by default. */
export function cancelLayaway(state: LedgerState, id: string, to: 'credit' | 'north' | 'cash', at: string): LedgerState {
  const l = state.layaways[id];
  if (!l) throw new LedgerError('not_found', 'No such layaway');
  if (l.status !== 'open') throw new LedgerError('bad_state', `${l.number} is ${l.status}`);
  const paid = layawayPaid(l);
  const fee = Math.min(paid, state.policies.layawayCancelFeeCents);
  let s = cancelOrder(state, l.orderId, at, `layaway ${l.number} cancelled`);
  if (to === 'credit' && paid - fee > 0) s = adjustCredit(s, l.customerId, paid - fee, at, `layaway ${l.number} cancelled`, 'layaway');
  s = clone(s);
  Object.assign(s.layaways[id], { status: 'cancelled', closedAt: at, refund: { cents: paid - fee, to, feeCents: fee } });
  delete s.orders[l.orderId].layawayId;
  log(s, at, `Layaway ${l.number} cancelled: ${fmt(paid - fee)} back by ${to}${fee ? `, ${fmt(fee)} fee kept` : ''}`);
  return s;
}

export function layawaySummary(s: LedgerState, now: string) {
  const open = Object.values(s.layaways).filter((l) => l.status === 'open');
  return {
    open: open.length,
    heldCents: open.reduce((n, l) => n + layawayPaid(l), 0),
    leftCents: open.reduce((n, l) => n + layawayStatus(s, l.id, now).left, 0),
    overdue: open.filter((l) => layawayStatus(s, l.id, now).overdue),
  };
}

// ---------------------------------------------------------------- consignment

/** Take a consigned card in. It goes on the shelf like any other, but it stays the consignor's until it sells. */
export function consignItem(
  state: LedgerState,
  input: { consignorId: string; sku: string; name: string; category?: string; kind: 'raw' | 'graded' | 'sealed'; card?: LedgerState['products'][string]['card']; shelfPriceCents: number; floorCents?: number; payoutPct?: number; qty: number; at: string },
): { state: LedgerState; productId: string } {
  const c = state.customers[input.consignorId];
  if (!c) throw new LedgerError('invalid', 'Consignment needs the owner on file as a customer');
  const pct = input.payoutPct ?? state.policies.consignPayoutPct;
  if (!(pct > 0 && pct <= 100)) throw new LedgerError('invalid', 'Payout percent must be between 1 and 100');
  if (input.floorCents != null && input.floorCents > input.shelfPriceCents) throw new LedgerError('invalid', "The owner's lowest price can't be above the shelf price");
  const r = addProduct(state, { sku: input.sku, name: input.name, category: input.category, kind: input.kind, card: input.card, shelfPriceCents: input.shelfPriceCents, description: `Consigned. Sold for its owner.`, at: input.at });
  let s = receiveBatch(r.state, { productId: r.productId, qty: input.qty, unitCostCents: 0, at: input.at, supplier: `Consigned by ${c.name}`, reference: 'consignment' }).state;
  s = clone(s);
  s.products[r.productId].consignment = { consignorId: c.id, payoutPct: pct, floorCents: input.floorCents, since: input.at };
  log(s, input.at, `Consigned from ${c.name}: ${input.qty} × ${input.name} at ${fmt(input.shelfPriceCents)}, ${pct}% to the owner`);
  return { state: s, productId: r.productId };
}

export function consignorBalance(s: LedgerState, consignorId: string) {
  const sales = s.consignment.sales.filter((x) => x.consignorId === consignorId);
  const owed = sales.reduce((n, x) => n + x.owedCents, 0);
  const paid = s.consignment.payouts.filter((p) => p.consignorId === consignorId).reduce((n, p) => n + p.cents, 0);
  return { soldCents: sales.reduce((n, x) => n + x.saleCents, 0), owedCents: owed, paidCents: paid, dueCents: owed - paid, sales };
}

export function payConsignor(state: LedgerState, consignorId: string, cents: number, to: 'cash' | 'credit', at: string): LedgerState {
  int(cents, 'Payout', 1);
  const b = consignorBalance(state, consignorId);
  if (cents > b.dueCents) throw new LedgerError('invalid', `Only ${fmt(b.dueCents)} is due`);
  let s = to === 'credit' ? adjustCredit(state, consignorId, cents, at, 'consignment payout', 'consign') : state;
  s = clone(s);
  s.consignment.payouts.push({ id: nextId(s, 'cpo'), consignorId, cents, to, at });
  log(s, at, `Paid ${s.customers[consignorId].name} ${fmt(cents)} for consigned sales (${to})`);
  return s;
}

/** Consigned items still on the shelf, with how long they've been there. Past the policy's days, they go back to the owner. */
export function consignedOnShelf(s: LedgerState, now: string) {
  return Object.values(s.products)
    .filter((p) => p.consignment && p.active)
    .map((p) => {
      const left = Object.values(s.batches).filter((b) => b.productId === p.id).reduce((n, b) => n + s.stock[b.id].available + Object.values(s.stock[b.id].held).reduce((a, x) => a + x, 0), 0);
      const days = Math.floor((Date.parse(now) - Date.parse(p.consignment!.since)) / 86_400_000);
      return { product: p, left, days, overdue: days > s.policies.consignDays };
    })
    .filter((x) => x.left > 0);
}

/** Can staff sell a consigned item at this price? The owner's lowest price stands unless they agree. */
export function belowFloor(s: LedgerState, productId: string, unitCents: number): boolean {
  const c = s.products[productId]?.consignment;
  return !!c?.floorCents && unitCents < c.floorCents;
}

/** Hand unsold consigned items back to their owner. Held items (in a sale right now) can't go back until that sale ends. */
export function returnToConsignor(state: LedgerState, productId: string, at: string): LedgerState {
  const p = state.products[productId];
  if (!p?.consignment) throw new LedgerError('invalid', 'That item is not consigned');
  const held = Object.values(state.batches).filter((b) => b.productId === productId).some((b) => Object.values(state.stock[b.id].held).some((x) => x > 0));
  if (held) throw new LedgerError('bad_state', `${p.name} is in a sale right now`);
  const s = recordCount(state, productId, 0, at, `returned to ${state.customers[p.consignment.consignorId]?.name ?? 'its owner'}`);
  const out = clone(s);
  out.products[productId].active = false;
  log(out, at, `${p.name} handed back to its consignor`);
  return out;
}
