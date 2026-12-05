// The Depot OS ledger: pure functions that take a state and return a new one.
// Nothing here talks to a network. Payment processors (North) and channels
// (Whatnot) feed results in through recordPayment / external ids.

import { shopDay } from './shopTime';
import { startingProgram } from './membershipDefaults';
import { sampleBuyRates } from './bulkDefaults';
import {
  Allocation,
  Channel as ChannelT,
  Fulfillment,
  Batch,
  BatchStock,
  Channel,
  LedgerError,
  LedgerState,
  Order,
  OrderLine,
  Payment,
  Product,
  ProductKind,
  CardInfo,
  Return,
  ReturnLine,
} from './types';

const DEFAULT_FULFILLMENT: Record<ChannelT, Fulfillment> = { counter: 'in_store', web: 'pickup', whatnot: 'ship' };

export function emptyLedger(): LedgerState {
  return {
    version: 1,
    seq: 0,
    products: {},
    batches: {},
    stock: {},
    shows: {},
    orders: {},
    returns: {},
    adjustments: [],
    seenExternalIds: {},
    channelHealth: { counter: { status: 'ok' }, web: { status: 'ok' }, whatnot: { status: 'ok' } },
    wants: [],
    marketing: { campaigns: {}, policy: defaultMarketing(), optOuts: [] },
    slabBuyers: { wants: {}, firstLooks: {}, hours: 24 },
    log: [],
    comps: {},
    customers: {},
    trades: {},
    grading: {},
    assist: { proposals: {}, audit: [], outbox: [] },
    membership: startingProgram(),
    buyRates: sampleBuyRates(),
    buyLots: {},
    giftCards: {},
    layaways: {},
    consignment: { sales: [], payouts: [] },
    policies: samplePolicies(),
    staff: { members: {}, closes: [], floatCents: 15000 },
    events: {},
    drops: { stores: {}, reports: {}, notes: {}, incoming: {}, watches: {}, flagLimit: 3, officialFeed: null },
  };
}

/** Sample policies for gift cards, layaway and consignment, in the range card shops commonly post. Not Card Depot 412's. */
export function samplePolicies(): LedgerState['policies'] {
  return { sample: true, layawayDepositPct: 20, layawayDays: 60, layawayMinCents: 5000, layawayCancelFeeCents: 500, consignPayoutPct: 80, consignDays: 90, giftCardMaxCents: 50000, tax: defaultTax() };
}

/**
 * Pennsylvania's 6% plus Allegheny County's 1%, as the PA Department of Revenue
 * lists them. Off until the shop confirms the rate with its accountant.
 */
export function defaultMarketing(): LedgerState['marketing']['policy'] {
  return {
    capDays: 7,
    sendFrom: 9,
    sendUntil: 20,
    textFooter: 'Reply STOP to stop texts.',
    emailFooter: "You're getting this because you signed up at {shop}. Reply UNSUBSCRIBE or use the unsubscribe link to stop. Shop address to be confirmed.",
  };
}

export function defaultTax(): LedgerState['policies']['tax'] {
  return { setUp: false, parts: [{ name: 'Pennsylvania', bps: 600 }, { name: 'Allegheny County', bps: 100 }], onShipping: true, webOrders: true };
}

export function taxRateBps(s: LedgerState): number {
  const t = s.policies?.tax;
  if (!t?.setUp) return 0;
  return t.parts.reduce((n, p) => n + p.bps, 0);
}

/** Tax on an amount at a rate in basis points, rounded to the cent (half up). */
export function taxOn(cents: number, bps: number): number {
  if (cents <= 0 || bps <= 0) return 0;
  return Math.floor((cents * bps + 5000) / 10000);
}

import { clone } from './clone';

export function nextId(s: LedgerState, prefix: string): string {
  s.seq += 1;
  return `${prefix}_${s.seq.toString(36).padStart(4, '0')}`;
}

export function log(s: LedgerState, at: string, text: string) {
  const who = s.staff?.onShift ? s.staff.members[s.staff.onShift]?.name : undefined;
  s.log.unshift(who ? { at, text, by: who } : { at, text });
  if (s.log.length > 500) s.log.length = 500;
}

function requireInt(n: number, what: string, min = 0) {
  if (!Number.isInteger(n) || n < min) {
    throw new LedgerError('invalid', `${what} must be a whole number of at least ${min}`);
  }
}

function product(s: LedgerState, id: string): Product {
  const p = s.products[id];
  if (!p) throw new LedgerError('not_found', `No product ${id}`);
  return p;
}

function emptyStock(): BatchStock {
  return { available: 0, held: {}, reserved: {}, inspect: 0, damaged: 0 };
}

/** Batches of a product, oldest first. */
export function batchesFor(s: LedgerState, productId: string): Batch[] {
  return Object.values(s.batches)
    .filter((b) => b.productId === productId)
    .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt) || a.id.localeCompare(b.id));
}

export function findBySkuOrUpc(s: LedgerState, code: string): Product | undefined {
  const c = code.trim().toLowerCase();
  if (!c) return undefined;
  return Object.values(s.products).find(
    (p) => p.sku.toLowerCase() === c || (p.upc && p.upc.toLowerCase() === c) || (p.card?.cert && p.card.cert.toLowerCase() === c),
  );
}

// ---------------------------------------------------------------- catalog

export interface AddProductInput {
  sku: string;
  upc?: string;
  name: string;
  category?: string;
  kind?: ProductKind;
  shelfPriceCents: number;
  contains?: { productId: string; qty: number };
  releaseDate?: string;
  description?: string;
  card?: CardInfo;
  at: string;
}

export function addProduct(state: LedgerState, input: AddProductInput): { state: LedgerState; productId: string } {
  const sku = input.sku.trim();
  if (!sku || !input.name.trim()) throw new LedgerError('invalid', 'A product needs a SKU and a name');
  requireInt(input.shelfPriceCents, 'Shelf price');
  if (findBySkuOrUpc(state, sku) || (input.upc && findBySkuOrUpc(state, input.upc))) {
    throw new LedgerError('invalid', `SKU or barcode ${sku} is already in use`);
  }
  const s = clone(state);
  const id = nextId(s, 'prd');
  s.products[id] = {
    id,
    sku,
    upc: input.upc?.trim() || undefined,
    name: input.name.trim(),
    category: input.category?.trim() || undefined,
    kind: input.kind ?? 'sealed',
    shelfPriceCents: input.shelfPriceCents,
    active: true,
    contains: input.contains,
    releaseDate: input.releaseDate,
    description: input.description,
    card: input.card,
  };
  if (input.contains) {
    product(s, input.contains.productId);
    requireInt(input.contains.qty, 'Units per case', 2);
  }
  log(s, input.at, `Added ${s.products[id].name}`);
  return { state: s, productId: id };
}

export function setShelfPrice(state: LedgerState, productId: string, cents: number, at: string): LedgerState {
  requireInt(cents, 'Shelf price');
  const s = clone(state);
  const p = product(s, productId);
  const old = p.shelfPriceCents;
  p.shelfPriceCents = cents;
  log(s, at, `Price of ${p.name} changed from ${fmt(old)} to ${fmt(cents)}`);
  return s;
}

// ---------------------------------------------------------------- receiving

export interface ReceiveInput {
  productId: string;
  qty: number;
  unitCostCents: number;
  at: string;
  supplier?: string;
  reference?: string;
}

export function receiveBatch(state: LedgerState, input: ReceiveInput): { state: LedgerState; batchId: string } {
  requireInt(input.qty, 'Quantity', 1);
  requireInt(input.unitCostCents, 'Unit cost');
  const s = clone(state);
  const p = product(s, input.productId);
  const id = nextId(s, 'bat');
  s.batches[id] = {
    id,
    productId: p.id,
    receivedAt: input.at,
    qtyReceived: input.qty,
    unitCostCents: input.unitCostCents,
    supplier: input.supplier?.trim() || undefined,
    reference: input.reference?.trim() || undefined,
  };
  s.stock[id] = { ...emptyStock(), available: input.qty };
  log(s, input.at, `Received ${input.qty} × ${p.name} at ${fmt(input.unitCostCents)} each`);
  return { state: s, batchId: id };
}

// ---------------------------------------------------------------- shows (Whatnot reserve)

export function createShow(state: LedgerState, name: string, date: string, at: string, account?: string): { state: LedgerState; showId: string } {
  if (!name.trim()) throw new LedgerError('invalid', 'A show needs a name');
  const s = clone(state);
  const id = nextId(s, 'shw');
  s.shows[id] = { id, name: name.trim(), date, status: 'planned', reservations: {}, account: account?.trim() || undefined };
  log(s, at, `Planned show ${name.trim()}`);
  return { state: s, showId: id };
}

export function reserveForShow(state: LedgerState, showId: string, productId: string, qty: number, at: string): LedgerState {
  requireInt(qty, 'Quantity', 1);
  const s = clone(state);
  const show = s.shows[showId];
  if (!show) throw new LedgerError('not_found', `No show ${showId}`);
  if (show.status !== 'planned') throw new LedgerError('bad_state', `${show.name} has ended`);
  const p = product(s, productId);
  const avail = stockOf(s, productId).available;
  if (qty > avail) throw new LedgerError('oversell', `Only ${avail} of ${p.name} available to reserve`);
  let left = qty;
  for (const b of batchesFor(s, productId)) {
    if (left === 0) break;
    const st = s.stock[b.id];
    const take = Math.min(st.available, left);
    if (take === 0) continue;
    st.available -= take;
    st.reserved[showId] = (st.reserved[showId] ?? 0) + take;
    left -= take;
  }
  show.reservations[productId] = (show.reservations[productId] ?? 0) + qty;
  log(s, at, `Reserved ${qty} × ${p.name} for ${show.name}`);
  return s;
}

/**
 * End a show. Unsold units go back on sale only where staff confirmed them
 * still sealed (count per product); the rest wait in Inspect.
 */
export function releaseShow(
  state: LedgerState,
  showId: string,
  at: string,
  confirmedSealed: Record<string, number>,
): LedgerState {
  const s = clone(state);
  const show = s.shows[showId];
  if (!show) throw new LedgerError('not_found', `No show ${showId}`);
  if (show.status === 'ended') throw new LedgerError('bad_state', `${show.name} has already ended`);
  const left: Record<string, number> = { ...confirmedSealed };
  let released = 0;
  let toInspect = 0;
  for (const b of Object.values(s.batches).sort((a, c) => a.receivedAt.localeCompare(c.receivedAt))) {
    const st = s.stock[b.id];
    const n = st.reserved[showId] ?? 0;
    if (n === 0) continue;
    const ok = Math.min(n, Math.max(0, left[b.productId] ?? 0));
    left[b.productId] = (left[b.productId] ?? 0) - ok;
    st.available += ok;
    st.inspect += n - ok;
    if (n - ok > 0) s.adjustments.push({ id: nextId(s, 'adj'), at, batchId: b.id, qty: n - ok, kind: 'show_to_inspect' });
    released += ok;
    toInspect += n - ok;
    delete st.reserved[showId];
  }
  show.status = 'ended';
  show.endedAt = at;
  log(s, at, `${show.name} ended: ${released} unsold back on sale` + (toInspect ? `, ${toInspect} to Inspect` : ''));
  return s;
}

// ---------------------------------------------------------------- orders

export interface OrderLineInput {
  productId: string;
  qty: number;
  unitPriceCents?: number; // defaults to the shelf price
  discountCents?: number;
}

export interface CreateOrderInput {
  channel: Channel;
  at: string;
  lines: OrderLineInput[];
  externalId?: string;
  showId?: string;
  memberId?: string;
  customerName?: string;
  fulfillment?: Fulfillment;
  shippingChargedCents?: number;
  shippingCostCents?: number;
  channelFeeCents?: number;
  /** Allow selling stock reserved for a show; must give a reason. */
  override?: { reason: string };
  note?: string;
  /** No sales tax, with the reason (a resale or exemption certificate). */
  taxExempt?: string;
}

export interface CreateOrderResult {
  state: LedgerState;
  orderId: string;
  duplicate: boolean;
}

/**
 * The sales tax on a sale, worked out the one way every sale and every preview uses: no tax on Whatnot (Whatnot
 * collects it), none on web orders until the shop turns that on, none on items marked noTax, shipping taxed only
 * when the policy says so and something on the sale is taxed. A sale with a stated exemption gets no tax.
 */
export function orderTax(
  s: LedgerState,
  input: { channel: ChannelT; taxExempt?: string; shippingChargedCents: number; lines: { productId: string; qty: number; unitPriceCents: number; discountCents: number }[] },
): { taxBps?: number; taxCents?: number; taxExempt?: string } {
  const bps = taxRateBps(s);
  const skipWeb = input.channel === 'web' && !s.policies.tax.webOrders;
  if (input.channel === 'whatnot' || bps <= 0 || skipWeb) return {};
  if (input.taxExempt) return { taxExempt: input.taxExempt.trim() };
  const taxedLines = input.lines.filter((l) => !s.products[l.productId]?.noTax).reduce((n, l) => n + l.unitPriceCents * l.qty - l.discountCents, 0);
  const taxable = taxedLines + (s.policies.tax.onShipping && taxedLines > 0 ? input.shippingChargedCents : 0);
  return taxable > 0 ? { taxBps: bps, taxCents: taxOn(taxable, bps) } : {};
}

/**
 * Create an order and hold its units. Counter and web orders then wait for a
 * payment result from North. Units are taken oldest batch first.
 */
export function createOrder(state: LedgerState, input: CreateOrderInput): CreateOrderResult {
  if (input.externalId && state.seenExternalIds[input.externalId]) {
    return { state, orderId: state.seenExternalIds[input.externalId], duplicate: true };
  }
  if (input.lines.length === 0) throw new LedgerError('invalid', 'An order needs at least one item');
  const health = state.channelHealth[input.channel];
  if (health?.status === 'paused') {
    throw new LedgerError('bad_state', `${input.channel} sales are paused: ${health.reason ?? 'sync problem'}`);
  }
  if (input.override && !input.override.reason.trim()) {
    throw new LedgerError('invalid', 'An override needs a reason');
  }
  if (input.taxExempt !== undefined && !input.taxExempt.trim()) {
    throw new LedgerError('invalid', 'A sale with no tax needs the certificate or reason');
  }
  const s = clone(state);
  if (input.showId && !s.shows[input.showId]) throw new LedgerError('not_found', `No show ${input.showId}`);

  const id = nextId(s, 'ord');
  const number = `D${(1000 + s.seq).toString()}`;
  const lines: OrderLine[] = [];

  // Merge repeated products so availability is checked on the total.
  const merged = new Map<string, OrderLineInput>();
  for (const l of input.lines) {
    requireInt(l.qty, 'Quantity', 1);
    const prev = merged.get(l.productId);
    if (prev) {
      prev.qty += l.qty;
      prev.discountCents = (prev.discountCents ?? 0) + (l.discountCents ?? 0);
    } else merged.set(l.productId, { ...l });
  }

  for (const l of merged.values()) {
    const p = product(s, l.productId);
    const unitPrice = l.unitPriceCents ?? p.shelfPriceCents;
    const discount = l.discountCents ?? 0;
    requireInt(unitPrice, 'Price');
    requireInt(discount, 'Discount');
    if (discount > unitPrice * l.qty) throw new LedgerError('invalid', `Discount on ${p.name} is more than its price`);

    const allocations = takeUnits(s, p, l.qty, id, input.showId, input.override);
    lines.push({ productId: p.id, qty: l.qty, unitPriceCents: unitPrice, discountCents: discount, allocations });
  }

  const order: Order = {
    id,
    number,
    channel: input.channel,
    status: 'awaiting_payment',
    createdAt: input.at,
    externalId: input.externalId,
    showId: input.showId,
    memberId: input.memberId,
    customerName: input.customerName,
    fulfillment: input.fulfillment ?? DEFAULT_FULFILLMENT[input.channel],
    lines,
    shippingChargedCents: input.shippingChargedCents ?? 0,
    shippingCostCents: input.shippingCostCents ?? 0,
    channelFeeCents: input.channelFeeCents ?? 0,
    override: input.override,
    note: input.note,
  };
  Object.assign(order, orderTax(s, { channel: input.channel, taxExempt: input.taxExempt, shippingChargedCents: order.shippingChargedCents, lines: order.lines }));
  s.orders[id] = order;
  if (input.externalId) s.seenExternalIds[input.externalId] = id;
  log(
    s,
    input.at,
    `Order ${number} (${input.channel}) opened for ${fmt(orderTotal(order))}` +
      (input.override ? `, override: ${input.override.reason}` : ''),
  );
  return { state: s, orderId: id, duplicate: false };
}

function takeUnits(
  s: LedgerState,
  p: Product,
  qty: number,
  orderId: string,
  showId: string | undefined,
  override: { reason: string } | undefined,
): Allocation[] {
  const batches = batchesFor(s, p.id);
  const fromShow = showId ? batches.reduce((n, b) => n + (s.stock[b.id].reserved[showId] ?? 0), 0) : 0;
  const available = batches.reduce((n, b) => n + s.stock[b.id].available, 0);
  const otherReserved = batches.reduce(
    (n, b) =>
      n +
      Object.entries(s.stock[b.id].reserved)
        .filter(([k]) => k !== showId)
        .reduce((m, [, v]) => m + v, 0),
    0,
  );
  const canSell = fromShow + available + (override ? otherReserved : 0);
  if (qty > canSell) {
    const hint = !override && otherReserved > 0 ? ` (${otherReserved} more are reserved for a show)` : '';
    throw new LedgerError('oversell', `Only ${fromShow + available} of ${p.name} can be sold${hint}`);
  }

  const allocations: Allocation[] = [];
  let left = qty;
  const pull = (b: Batch, from: 'available' | 'reserved', key?: string) => {
    if (left === 0) return;
    const st = s.stock[b.id];
    const have = from === 'available' ? st.available : st.reserved[key!] ?? 0;
    const take = Math.min(have, left);
    if (take === 0) return;
    if (from === 'available') st.available -= take;
    else {
      st.reserved[key!] -= take;
      if (st.reserved[key!] === 0) delete st.reserved[key!];
    }
    st.held[orderId] = (st.held[orderId] ?? 0) + take;
    allocations.push({ batchId: b.id, qty: take, unitCostCents: b.unitCostCents, from, showId: key });
    left -= take;
  };
  // A show's own sales come from its reserve first.
  if (showId) for (const b of batches) pull(b, 'reserved', showId);
  for (const b of batches) pull(b, 'available');
  if (override) {
    for (const b of batches) {
      for (const key of Object.keys(s.stock[b.id].reserved)) {
        if (key !== showId) pull(b, 'reserved', key);
      }
    }
  }
  return allocations;
}

/** North (or another processor) approved the payment: the held units are sold. */
export function recordPayment(state: LedgerState, orderId: string, payment: Payment): LedgerState {
  const s = clone(state);
  const o = s.orders[orderId];
  if (!o) throw new LedgerError('not_found', `No order ${orderId}`);
  if (o.status === 'paid') {
    if (payment.transactionId && o.payment?.transactionId === payment.transactionId) return state; // repeat
    throw new LedgerError('bad_state', `Order ${o.number} is already paid`);
  }
  if (o.status === 'cancelled') throw new LedgerError('bad_state', `Order ${o.number} was cancelled`);
  requireInt(payment.amountCents, 'Payment amount');
  requireInt(payment.tipCents, 'Tip');
  for (const t of payment.tenders ?? []) requireInt(t.cents, 'Tender', 1);
  const due = orderTotal(o);
  const covered = payment.amountCents + (payment.tenders ?? []).reduce((n, t) => n + t.cents, 0) - payment.tipCents;
  if (covered !== due) {
    throw new LedgerError('invalid', `Payment of ${fmt(covered)} doesn't match order ${o.number} total ${fmt(due)}`);
  }
  for (const st of Object.values(s.stock)) delete st.held[orderId];
  o.status = 'paid';
  o.paidAt = payment.at;
  o.fulfillmentStatus = o.fulfillment === 'in_store' ? 'done' : o.fulfillment === 'pickup' ? 'preparing' : 'to_pack';
  // Event seats are handed over at the door, not pulled from a shelf.
  if (o.lines.every((l) => s.products[l.productId]?.ticketFor)) o.fulfillmentStatus = 'done';
  o.payment = { ...payment };
  delete o.layawayId;
  // Consigned items: the consignor's share is owed at the moment of sale.
  for (const l of o.lines) {
    const c = s.products[l.productId]?.consignment;
    if (!c) continue;
    const sale = l.unitPriceCents * l.qty - l.discountCents;
    s.consignment.sales.push({ id: nextId(s, 'csl'), consignorId: c.consignorId, orderId: o.id, productId: l.productId, qty: l.qty, saleCents: sale, owedCents: Math.round((sale * c.payoutPct) / 100), at: payment.at });
  }
  log(s, payment.at, `Order ${o.number} paid ${fmt(payment.amountCents)} via ${payment.processor}${payment.tenders?.length ? ` plus ${payment.tenders.map((t) => `${fmt(t.cents)} ${t.kind}`).join(', ')}` : ''}`);
  return s;
}

/** A decline, a walk-away or a staff cancel: held units go back where they came from. */
export function cancelOrder(state: LedgerState, orderId: string, at: string, reason = 'cancelled'): LedgerState {
  const s = clone(state);
  const o = s.orders[orderId];
  if (!o) throw new LedgerError('not_found', `No order ${orderId}`);
  if (o.status !== 'awaiting_payment') throw new LedgerError('bad_state', `Order ${o.number} can't be cancelled now`);
  for (const line of o.lines) {
    for (const a of line.allocations) {
      const st = s.stock[a.batchId];
      st.held[orderId] = (st.held[orderId] ?? 0) - a.qty;
      if (st.held[orderId] <= 0) delete st.held[orderId];
      if (a.from === 'reserved' && a.showId && s.shows[a.showId]?.status === 'planned') {
        st.reserved[a.showId] = (st.reserved[a.showId] ?? 0) + a.qty;
      } else st.available += a.qty;
    }
  }
  o.status = 'cancelled';
  log(s, at, `Order ${o.number} ${reason}; units back on sale`);
  return s;
}

/** Record the processing fee once it is known (from North reporting or a deposit match). */
export function setPaymentFee(state: LedgerState, orderId: string, feeCents: number, at: string): LedgerState {
  requireInt(feeCents, 'Fee');
  const s = clone(state);
  const o = s.orders[orderId];
  if (!o?.payment) throw new LedgerError('bad_state', 'That order has no payment yet');
  o.payment.feeCents = feeCents;
  log(s, at, `Fee for order ${o.number} set to ${fmt(feeCents)}`);
  return s;
}

// ---------------------------------------------------------------- returns

export interface ReturnInput {
  orderId: string;
  at: string;
  lines: { productId: string; qty: number; refundCents?: number }[];
  externalId?: string;
  refundTransactionId?: string;
  feeRefundCents?: number;
  reason?: string;
}

/** Units sold on this order and not yet returned, by product. */
export function returnableQty(s: LedgerState, orderId: string): Record<string, number> {
  const o = s.orders[orderId];
  const out: Record<string, number> = {};
  if (!o || o.status !== 'paid') return out;
  for (const l of o.lines) out[l.productId] = (out[l.productId] ?? 0) + l.qty;
  for (const r of Object.values(s.returns)) {
    if (r.orderId !== orderId) continue;
    for (const l of r.lines) out[l.productId] -= l.qty;
  }
  return out;
}

/**
 * Take units back. They come back at the cost of the batch they left, newest
 * allocation first, and wait in Inspect until staff check them.
 */
export function recordReturn(state: LedgerState, input: ReturnInput): { state: LedgerState; returnId: string; duplicate: boolean } {
  if (input.externalId && state.seenExternalIds[input.externalId]) {
    return { state, returnId: state.seenExternalIds[input.externalId], duplicate: true };
  }
  const s = clone(state);
  const o = s.orders[input.orderId];
  if (!o) throw new LedgerError('not_found', `No order ${input.orderId}`);
  if (o.status !== 'paid') throw new LedgerError('bad_state', `Order ${o.number} isn't paid, so cancel it instead`);
  const left = returnableQty(s, o.id);
  const id = nextId(s, 'ret');
  const lines: ReturnLine[] = [];

  // Units already returned from each allocation of this order.
  const used = new Map<string, number>();
  for (const r of Object.values(s.returns)) {
    if (r.orderId !== o.id) continue;
    for (const l of r.lines) for (const a of l.allocations) used.set(`${l.productId}|${a.batchId}`, (used.get(`${l.productId}|${a.batchId}`) ?? 0) + a.qty);
  }

  for (const rl of input.lines) {
    requireInt(rl.qty, 'Quantity', 1);
    const p = product(s, rl.productId);
    if ((left[p.id] ?? 0) < rl.qty) {
      throw new LedgerError('already_returned', `Only ${left[p.id] ?? 0} of ${p.name} on order ${o.number} can still be returned`);
    }
    left[p.id] -= rl.qty;
    const line = o.lines.find((l) => l.productId === p.id)!;
    const netPerUnit = Math.round((line.unitPriceCents * line.qty - line.discountCents) / line.qty);
    const refund = rl.refundCents ?? netPerUnit * rl.qty;
    requireInt(refund, 'Refund');

    const allocations: Allocation[] = [];
    let need = rl.qty;
    for (const a of [...line.allocations].reverse()) {
      if (need === 0) break;
      const key = `${p.id}|${a.batchId}`;
      const free = a.qty - (used.get(key) ?? 0);
      const take = Math.min(free, need);
      if (take <= 0) continue;
      used.set(key, (used.get(key) ?? 0) + take);
      s.stock[a.batchId].inspect += take;
      allocations.push({ ...a, qty: take });
      need -= take;
    }
    // The tax on what comes back goes back too, at the rate the order paid.
    const taxBack = o.taxCents && o.taxBps && !p.noTax ? taxOn(refund, o.taxBps) : 0;
    lines.push(taxBack ? { productId: p.id, qty: rl.qty, refundCents: refund, taxRefundCents: taxBack, allocations } : { productId: p.id, qty: rl.qty, refundCents: refund, allocations });
    // A consigned item coming back: the consignor is no longer owed for it.
    const sold = s.consignment.sales.filter((x) => x.orderId === o.id && x.productId === p.id);
    if (sold.length) {
      const owedEach = sold.reduce((n, x) => n + x.owedCents, 0) / Math.max(1, sold.reduce((n, x) => n + x.qty, 0));
      s.consignment.sales.push({ id: nextId(s, 'csl'), consignorId: sold[0].consignorId, orderId: o.id, productId: p.id, qty: -rl.qty, saleCents: -refund, owedCents: -Math.round(owedEach * rl.qty), at: input.at, reversal: true });
    }
  }

  const ret: Return = {
    id,
    orderId: o.id,
    at: input.at,
    externalId: input.externalId,
    lines,
    refundTransactionId: input.refundTransactionId,
    feeRefundCents: input.feeRefundCents ?? 0,
    reason: input.reason,
  };
  s.returns[id] = ret;
  if (input.externalId) s.seenExternalIds[input.externalId] = id;
  const units = lines.reduce((n, l) => n + l.qty, 0);
  log(s, input.at, `Return on order ${o.number}: ${units} unit(s) to Inspect, refund ${fmt(returnTotal(ret))}`);
  return { state: s, returnId: id, duplicate: false };
}

/**
 * Same day (before North settles the batch) a return is a void; after that it
 * is a refund by transaction id. Depot OS only needs to know which to ask for.
 */
export function refundMethod(order: Order, now: string): 'void' | 'refund' {
  if (!order.paidAt) return 'refund';
  return shopDay(order.paidAt) === shopDay(now) ? 'void' : 'refund';
}

export function resolveInspect(state: LedgerState, batchId: string, qty: number, to: 'available' | 'damaged', at: string): LedgerState {
  requireInt(qty, 'Quantity', 1);
  const s = clone(state);
  const st = s.stock[batchId];
  if (!st) throw new LedgerError('not_found', `No batch ${batchId}`);
  if (st.inspect < qty) throw new LedgerError('invalid', `Only ${st.inspect} unit(s) waiting for inspection`);
  st.inspect -= qty;
  st[to] += qty;
  s.adjustments.push({ id: nextId(s, 'adj'), at, batchId, qty, kind: to === 'available' ? 'inspect_to_available' : 'inspect_to_damaged' });
  const p = s.products[s.batches[batchId].productId];
  log(s, at, `${qty} × ${p.name} checked: ${to === 'available' ? 'back on sale' : 'marked damaged'}`);
  return s;
}

/** A shelf count. Missing units come off the oldest batch; found units go to the newest. */
export function recordCount(state: LedgerState, productId: string, countedAvailable: number, at: string, note?: string): LedgerState {
  requireInt(countedAvailable, 'Count');
  const s = clone(state);
  const p = product(s, productId);
  const batches = batchesFor(s, productId);
  const current = batches.reduce((n, b) => n + s.stock[b.id].available, 0);
  let diff = countedAvailable - current;
  if (diff === 0) {
    log(s, at, `Counted ${p.name}: ${countedAvailable}, matches`);
    return s;
  }
  if (batches.length === 0) throw new LedgerError('invalid', `${p.name} has no batches; receive it first`);
  if (diff > 0) {
    const b = batches[batches.length - 1];
    s.stock[b.id].available += diff;
    s.adjustments.push({ id: nextId(s, 'adj'), at, batchId: b.id, qty: diff, kind: 'count_found', note });
  } else {
    let missing = -diff;
    for (const b of batches) {
      const st = s.stock[b.id];
      const take = Math.min(st.available, missing);
      if (take === 0) continue;
      st.available -= take;
      missing -= take;
      s.adjustments.push({ id: nextId(s, 'adj'), at, batchId: b.id, qty: take, kind: 'count_missing', note });
    }
  }
  log(s, at, `Counted ${p.name}: ${countedAvailable} on shelf, ${diff > 0 ? '+' : ''}${diff} vs the ledger`);
  return s;
}

// ---------------------------------------------------------------- cases

/**
 * Split cases into the boxes they hold. Cost carries over exactly: a $600 case
 * of 6 becomes 6 boxes at $100. When it doesn't divide evenly, a few boxes
 * carry one extra cent so the total never changes. Split cases stop counting
 * as sellable.
 */
export function splitCase(state: LedgerState, caseProductId: string, cases: number, at: string): LedgerState {
  requireInt(cases, 'Cases', 1);
  const s = clone(state);
  const c = product(s, caseProductId);
  if (!c.contains) throw new LedgerError('invalid', `${c.name} isn't set up as a case`);
  const box = product(s, c.contains.productId);
  const per = c.contains.qty;
  const avail = stockOf(s, c.id).available;
  if (cases > avail) throw new LedgerError('oversell', `Only ${avail} sealed ${c.name} available to split`);
  let left = cases;
  for (const b of batchesFor(s, c.id)) {
    if (left === 0) break;
    const st = s.stock[b.id];
    const take = Math.min(st.available, left);
    if (take === 0) continue;
    st.available -= take;
    left -= take;
    s.adjustments.push({ id: nextId(s, 'adj'), at, batchId: b.id, qty: take, kind: 'split_out', note: `Split into ${take * per} × ${box.name}` });
    const units = take * per;
    const total = take * b.unitCostCents;
    const base = Math.floor(total / units);
    const extra = total - base * units; // this many units carry one more cent
    const parts: [number, number][] = extra > 0 ? [[units - extra, base], [extra, base + 1]] : [[units, base]];
    for (const [qty, cost] of parts) {
      const id = nextId(s, 'bat');
      s.batches[id] = { id, productId: box.id, receivedAt: b.receivedAt, qtyReceived: qty, unitCostCents: cost, supplier: b.supplier, reference: b.reference, sourceBatchId: b.id };
      s.stock[id] = { ...emptyStock(), available: qty };
    }
  }
  log(s, at, `Split ${cases} × ${c.name} into ${cases * per} × ${box.name}, cost carried over`);
  return s;
}

// ---------------------------------------------------------------- pickup and shipping

export function markReady(state: LedgerState, orderId: string, at: string): LedgerState {
  const s = clone(state);
  const o = s.orders[orderId];
  if (!o || o.fulfillment !== 'pickup' || o.fulfillmentStatus !== 'preparing') {
    throw new LedgerError('bad_state', 'That order isn\'t a pickup waiting to be pulled');
  }
  o.fulfillmentStatus = 'ready';
  o.readyAt = at;
  log(s, at, `Order ${o.number} ready for pickup; customer told it's ready`);
  return s;
}

export function markPickedUp(state: LedgerState, orderId: string, at: string): LedgerState {
  const s = clone(state);
  const o = s.orders[orderId];
  if (!o || o.fulfillmentStatus !== 'ready') throw new LedgerError('bad_state', 'That order isn\'t ready for pickup');
  o.fulfillmentStatus = 'picked_up';
  log(s, at, `Order ${o.number} picked up`);
  return s;
}

export function markShipped(state: LedgerState, orderId: string, at: string, postageCents?: number): LedgerState {
  const s = clone(state);
  const o = s.orders[orderId];
  if (!o || o.fulfillmentStatus !== 'to_pack') throw new LedgerError('bad_state', 'That order isn\'t waiting to be packed');
  if (postageCents !== undefined) {
    requireInt(postageCents, 'Postage');
    o.shippingCostCents = postageCents;
  }
  o.fulfillmentStatus = 'shipped';
  log(s, at, `Order ${o.number} shipped`);
  return s;
}

// ---------------------------------------------------------------- sync health and want lists

/** A channel that stops syncing gets paused so it can't promise stock we can't see. */
export function setChannelHealth(state: LedgerState, channel: ChannelT, status: 'ok' | 'paused', at: string, reason?: string): LedgerState {
  if (channel === 'counter') throw new LedgerError('invalid', 'The counter is the source of truth and is never paused');
  const s = clone(state);
  s.channelHealth[channel] = status === 'ok' ? { status } : { status, reason: reason ?? 'sync stopped', since: at };
  log(s, at, status === 'ok' ? `${channel} sync back; listings live` : `${channel} paused: ${reason ?? 'sync stopped'}`);
  return s;
}

export function addWant(state: LedgerState, input: { contact: string; productId?: string; text?: string; at: string }): LedgerState {
  if (!input.contact.trim()) throw new LedgerError('invalid', 'A want list entry needs a way to reach the collector');
  if (!input.productId && !input.text?.trim()) throw new LedgerError('invalid', 'Say what they want');
  const s = clone(state);
  if (input.productId) product(s, input.productId);
  s.wants.push({ id: nextId(s, 'wnt'), at: input.at, contact: input.contact.trim(), productId: input.productId, text: input.text?.trim() || undefined });
  return s;
}

// ---------------------------------------------------------------- helpers

export function stockOf(s: LedgerState, productId: string) {
  const out = { available: 0, held: 0, reserved: 0, inspect: 0, damaged: 0 };
  for (const b of batchesFor(s, productId)) {
    const st = s.stock[b.id];
    out.available += st.available;
    out.held += Object.values(st.held).reduce((a, n) => a + n, 0);
    out.reserved += Object.values(st.reserved).reduce((a, n) => a + n, 0);
    out.inspect += st.inspect;
    out.damaged += st.damaged;
  }
  return out;
}

export function orderSubtotal(o: Order): number {
  return o.lines.reduce((n, l) => n + l.unitPriceCents * l.qty - l.discountCents, 0);
}

export function orderTotal(o: Order): number {
  return orderSubtotal(o) + o.shippingChargedCents + (o.taxCents ?? 0);
}

/** What the customer gets back on a return, tax included. */
export function returnTotal(r: Return): number {
  return r.lines.reduce((n, l) => n + l.refundCents + (l.taxRefundCents ?? 0), 0);
}

export function fmt(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}$${(abs / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
