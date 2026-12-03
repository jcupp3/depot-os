// The domain model as runtime schemas. Each one is locked to its interface in src/ledger/types.ts
// by conformance.test.ts, so the two can't drift. Words and rules: docs/domain.md.
import { z } from 'zod';
import { Bps, Cents, Id, IsoDate, IsoDateTime, IsoDay, NonNegCents, NonNegInt, Pct, PosInt } from './primitives';

// ------------------------------------------------------------ shared enums

export const Channel = z.enum(['counter', 'web', 'whatnot']);
export const ProductKind = z.enum(['sealed', 'raw', 'graded']);
export const Condition = z.enum(['NM', 'LP', 'MP', 'HP', 'DMG']);
export const Grader = z.enum(['PSA', 'BGS', 'CGC', 'SGC']);
export const Role = z.enum(['owner', 'manager', 'clerk']);
export const Billing = z.enum(['monthly', 'yearly', 'one_time']);
export const MsgChannel = z.enum(['text', 'email']);

// ------------------------------------------------------------ item, single, slab

export const CardInfo = z.object({
  game: z.string(),
  set: z.string(),
  number: z.string(),
  name: z.string(),
  condition: Condition.optional(),
  grader: Grader.optional(),
  grade: z.string().optional(),
  cert: z.string().optional(),
});

/** Item: one row per thing on the price list (not per copy). */
export const Item = z.object({
  id: Id,
  sku: z.string().min(1),
  upc: z.string().optional(),
  name: z.string().min(1),
  category: z.string().optional(),
  kind: ProductKind,
  shelfPriceCents: NonNegCents,
  active: z.boolean(),
  contains: z.object({ productId: Id, qty: PosInt }).optional(),
  releaseDate: IsoDay.optional(),
  description: z.string().optional(),
  card: CardInfo.optional(),
  consignment: z.object({ consignorId: Id, payoutPct: Pct, floorCents: NonNegCents.optional(), since: IsoDay }).optional(),
  ticketFor: z.string().optional(),
  noTax: z.boolean().optional(),
});

/** Single: a raw card with its condition. */
export const Single = Item.extend({
  kind: z.literal('raw'),
  card: CardInfo.extend({ condition: Condition }),
});

/** Slab: a graded card with grader and grade. Cert is required once it's listed for sale. */
export const Slab = Item.extend({
  kind: z.literal('graded'),
  card: CardInfo.extend({ grader: Grader, grade: z.string().min(1) }),
});

export const CompSale = z.object({ at: IsoDay, priceCents: NonNegCents, venue: z.string(), grade: z.string() });
export const Comps = z.object({
  rawCents: NonNegCents.optional(),
  psa9Cents: NonNegCents.optional(),
  psa10Cents: NonNegCents.optional(),
  sales: z.array(CompSale),
  source: z.string(),
  updatedAt: IsoDay,
});

// ------------------------------------------------------------ lot

/** Lot: units of one item that came in together at one cost. */
export const Lot = z.object({
  id: Id,
  productId: Id,
  receivedAt: IsoDateTime,
  qtyReceived: PosInt,
  unitCostCents: NonNegCents,
  supplier: z.string().optional(),
  reference: z.string().optional(),
  sourceBatchId: Id.optional(),
});

/** Where each unit of a lot sits. Every unit is in exactly one place. */
export const LotStock = z.object({
  available: NonNegInt,
  held: z.record(z.string(), NonNegInt),
  reserved: z.record(z.string(), NonNegInt),
  inspect: NonNegInt,
  damaged: NonNegInt,
});

// ------------------------------------------------------------ sale

export const Allocation = z.object({
  batchId: Id,
  qty: PosInt,
  unitCostCents: NonNegCents,
  from: z.enum(['available', 'reserved']),
  showId: Id.optional(),
});

export const SaleLine = z.object({
  productId: Id,
  qty: PosInt,
  unitPriceCents: NonNegCents,
  discountCents: NonNegCents,
  allocations: z.array(Allocation),
});

export const Tender = z.object({ kind: z.enum(['gift', 'credit', 'layaway']), ref: z.string(), cents: NonNegCents });

export const Payment = z.object({
  processor: z.enum(['north', 'whatnot', 'cash', 'test', 'credit', 'gift', 'layaway']),
  tenders: z.array(Tender).optional(),
  transactionId: z.string().optional(),
  amountCents: NonNegCents,
  tipCents: NonNegCents,
  feeCents: NonNegCents.optional(),
  at: IsoDateTime,
});

/** Sale: an order on one channel, its lines, payment and fulfillment. */
export const Sale = z.object({
  id: Id,
  number: z.string(),
  channel: Channel,
  status: z.enum(['awaiting_payment', 'paid', 'cancelled']),
  createdAt: IsoDateTime,
  paidAt: IsoDateTime.optional(),
  externalId: z.string().optional(),
  showId: Id.optional(),
  memberId: Id.optional(),
  customerName: z.string().optional(),
  fulfillment: z.enum(['in_store', 'pickup', 'ship']),
  fulfillmentStatus: z.enum(['done', 'preparing', 'ready', 'picked_up', 'to_pack', 'shipped']).optional(),
  readyAt: IsoDateTime.optional(),
  lines: z.array(SaleLine),
  shippingChargedCents: NonNegCents,
  shippingCostCents: NonNegCents,
  payment: Payment.optional(),
  channelFeeCents: NonNegCents,
  override: z.object({ reason: z.string() }).optional(),
  note: z.string().optional(),
  layawayId: Id.optional(),
  taxCents: NonNegCents.optional(),
  taxBps: Bps.optional(),
  taxExempt: z.string().optional(),
});

export const ReturnLine = z.object({
  productId: Id,
  qty: PosInt,
  refundCents: NonNegCents,
  taxRefundCents: NonNegCents.optional(),
  allocations: z.array(Allocation),
});

export const Return = z.object({
  id: Id,
  orderId: Id,
  at: IsoDateTime,
  externalId: z.string().optional(),
  lines: z.array(ReturnLine),
  refundTransactionId: z.string().optional(),
  feeRefundCents: NonNegCents,
  reason: z.string().optional(),
});

// ------------------------------------------------------------ trade-in and buy lot

export const TradeCard = z.object({
  card: CardInfo,
  qty: PosInt,
  estimate: z.object({ cashCents: NonNegCents, creditCents: NonNegCents, marketCents: NonNegCents }).optional(),
});

/** Trade-in: a customer's list of cards to sell to the shop, sent before they come in. */
export const TradeIn = z.object({
  id: Id,
  number: z.string(),
  at: IsoDateTime,
  name: z.string(),
  contact: z.string().optional(),
  customerId: Id.optional(),
  cards: z.array(TradeCard),
  status: z.enum(['new', 'seen', 'bought', 'declined']),
  closedAt: IsoDateTime.optional(),
  bulk: z.array(z.object({ tierId: Id, count: NonNegInt })).optional(),
  lotId: Id.optional(),
  file: z.string().optional(),
});

export const CostMethod = z.enum(['market_value', 'fixed_bulk', 'zero_bulk']);

export const LotHit = z.object({
  name: z.string(),
  game: z.string(),
  set: z.string(),
  number: z.string(),
  condition: Condition,
  qty: PosInt,
  marketCents: NonNegCents,
  marketSource: z.string(),
  productId: Id.optional(),
  costCents: NonNegCents.optional(),
});

export const LotBulk = z.object({ tierId: Id, count: NonNegInt, productId: Id.optional(), costCents: NonNegCents.optional() });

/** Buy lot: a collection or bulk bought over the counter, cost split across what came in. */
export const BuyLot = z.object({
  id: Id,
  number: z.string(),
  createdAt: IsoDateTime,
  seller: z.string(),
  customerId: Id.optional(),
  payout: z.enum(['cash', 'credit']),
  hits: z.array(LotHit),
  bulk: z.array(LotBulk),
  paidCents: NonNegCents.optional(),
  status: z.enum(['draft', 'received']),
  receivedAt: IsoDateTime.optional(),
  costMethod: CostMethod.optional(),
  note: z.string().optional(),
});

// ------------------------------------------------------------ customer and member

export const Consent = z.object({ on: z.boolean(), at: IsoDateTime, how: z.string() });

export const Customer = z.object({
  id: Id,
  name: z.string(),
  contact: z.string().optional(),
  member: z.boolean(),
  memberSince: IsoDay.optional(),
  visits: z.array(IsoDay),
  creditCents: Cents,
  note: z.string().optional(),
  planId: Id.optional(),
  renewsOn: IsoDate.optional(),
  pointsRedeemed: NonNegInt.optional(),
  phone: z.string().optional(),
  email: z.string().optional(),
  consent: z.object({ text: Consent.optional(), email: Consent.optional() }).optional(),
  createdAt: IsoDateTime.optional(),
  consentLog: z.array(z.object({ at: IsoDateTime, channel: z.enum(['text', 'email']), on: z.boolean(), how: z.string() })).optional(),
  notes: z.array(z.object({ id: Id, at: IsoDateTime, by: z.string().optional(), text: z.string(), pinned: z.boolean().optional() })).optional(),
  tags: z.array(z.string()).optional(),
  source: z.enum(['walk_in', 'instagram', 'whatnot', 'event', 'website', 'referral', 'other']).optional(),
  referredBy: Id.optional(),
  birthday: z.string().regex(/^\d{2}-\d{2}$/).optional(),
  whatnot: z.string().optional(),
  instagram: z.string().optional(),
  emailBouncedAt: IsoDateTime.optional(),
});

/** A Lounge plan. Null means the shop hasn't set it yet. */
export const MemberPlan = z.object({
  id: Id,
  name: z.string(),
  priceCents: NonNegCents.nullable(),
  billing: Billing.nullable(),
  sealedPct: Pct.nullable(),
  singlesPct: Pct.nullable(),
  pointsPerDollar: z.number().min(0).nullable(),
  earlyAccessHours: NonNegInt.nullable(),
  loungeAccess: z.boolean().nullable(),
  memberEvents: z.boolean().nullable(),
  perks: z.array(z.string()),
  active: z.boolean(),
  sampleFields: z.array(z.enum(['id', 'name', 'priceCents', 'billing', 'sealedPct', 'singlesPct', 'pointsPerDollar', 'earlyAccessHours', 'loungeAccess', 'memberEvents', 'perks', 'active', 'sampleFields'])),
});

/** Member: a customer on a Lounge plan. A view over Customer, not a separate record. */
export const Member = z.object({
  customerId: Id,
  name: z.string(),
  planId: Id.optional(),
  since: IsoDay.optional(),
  renewsOn: IsoDate.optional(),
});

// ------------------------------------------------------------ event

export const EventEntry = z.object({
  id: Id,
  name: z.string(),
  customerId: Id.optional(),
  orderId: Id.optional(),
  at: IsoDateTime,
  waitlist: z.boolean().optional(),
  checkedIn: z.boolean().optional(),
  dropped: z.boolean().optional(),
  cancelled: z.boolean().optional(),
});

export const Pairing = z.object({ table: PosInt, a: Id, b: Id.optional(), result: z.enum(['a', 'b', 'draw']).optional() });
export const EventRound = z.object({ n: PosInt, pairings: z.array(Pairing) });

export const StoreEvent = z.object({
  id: Id,
  number: z.string(),
  name: z.string(),
  game: z.string(),
  format: z.enum(['swiss', 'casual']),
  startsAt: IsoDateTime,
  seats: NonNegInt,
  feeCents: NonNegCents,
  memberFeeCents: NonNegCents.optional(),
  ticketProductId: Id,
  kit: z.object({ productId: Id, qty: PosInt }).optional(),
  taxEntry: z.boolean(),
  status: z.enum(['planned', 'running', 'done', 'cancelled']),
  entries: z.array(EventEntry),
  rounds: z.array(EventRound),
  roundsPlanned: PosInt.optional(),
  prizes: z.object({ poolCents: NonNegCents, splitPct: z.array(Pct), perPlayerCents: NonNegCents }),
  prizesPaid: z.object({ at: IsoDateTime, lines: z.array(z.object({ entryId: Id, customerId: Id, cents: NonNegCents, place: PosInt.optional() })) }).optional(),
  kitsUsed: z.object({ qty: NonNegInt, costCents: NonNegCents }).optional(),
  createdAt: IsoDateTime,
  note: z.string().optional(),
});

// ------------------------------------------------------------ Whatnot show

/** Show: a Whatnot live stream with stock held for it. */
export const Show = z.object({
  id: Id,
  name: z.string(),
  date: IsoDay,
  status: z.enum(['planned', 'ended']),
  reservations: z.record(z.string(), NonNegInt),
  endedAt: IsoDateTime.optional(),
  account: z.string().optional(),
});

// ------------------------------------------------------------ payout

/** Payout: money paid out (cash from the drawer) or owed (store credit). Derived by payouts() in the ledger. */
export const Payout = z.object({
  id: z.string(),
  kind: z.enum(['consignor', 'buy_lot', 'card_buy', 'event_prize']),
  to: z.enum(['cash', 'credit']),
  cents: NonNegCents,
  at: IsoDateTime,
  partyId: Id.optional(),
  party: z.string(),
  ref: z.string(),
});

// ------------------------------------------------------------ money held, staff, day close, log

export const GiftCard = z.object({
  id: Id,
  code: z.string(),
  issuedAt: IsoDateTime,
  initialCents: NonNegCents,
  balanceCents: NonNegCents,
  customerId: Id.optional(),
  soldVia: z.enum(['north', 'cash', 'promo', 'carried']),
  history: z.array(z.object({ at: IsoDateTime, cents: Cents, ref: z.string() })),
  status: z.enum(['active', 'void']),
});

export const Layaway = z.object({
  id: Id,
  number: z.string(),
  customerId: Id,
  orderId: Id,
  createdAt: IsoDateTime,
  dueBy: IsoDateTime,
  payments: z.array(z.object({ at: IsoDateTime, cents: NonNegCents, processor: z.enum(['north', 'cash', 'credit']), transactionId: z.string().optional() })),
  status: z.enum(['open', 'completed', 'cancelled']),
  closedAt: IsoDateTime.optional(),
  refund: z.object({ cents: NonNegCents, to: z.enum(['credit', 'north', 'cash']), feeCents: NonNegCents }).optional(),
});

export const ConsignmentSale = z.object({
  id: Id,
  consignorId: Id,
  orderId: Id,
  productId: Id,
  qty: z.number().int(),
  saleCents: Cents,
  owedCents: Cents,
  at: IsoDateTime,
  reversal: z.boolean().optional(),
});

/** A staff member as the API shows them. The PIN hash never leaves the server. */
export const StaffPublic = z.object({ id: Id, name: z.string(), role: Role, active: z.boolean() });

export const DayClose = z.object({
  id: Id,
  date: IsoDate,
  at: IsoDateTime,
  by: z.string(),
  floatCents: NonNegCents,
  expectedCashCents: Cents,
  countedCashCents: NonNegCents,
  overShortCents: Cents,
  northCents: Cents,
  northCount: NonNegInt,
  note: z.string().optional(),
});

export const LogEntry = z.object({ at: IsoDateTime, text: z.string(), by: z.string().optional() });

export type CardInfoT = z.infer<typeof CardInfo>;
export type ItemT = z.infer<typeof Item>;
export type SlabT = z.infer<typeof Slab>;
export type LotT = z.infer<typeof Lot>;
export type SaleT = z.infer<typeof Sale>;
export type TradeInT = z.infer<typeof TradeIn>;
export type PayoutT = z.infer<typeof Payout>;
