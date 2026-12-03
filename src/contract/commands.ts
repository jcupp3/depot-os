// Command inputs as the API accepts them. Inputs never carry `at` or the actor: the server adds both.
// Inputs that would carry a card result (transaction id, fee, amount approved) aren't accepted from a client:
// the server gets those from the payments adapter (docs/adr/0007-payments-adapter.md).
import { z } from 'zod';
import { CardInfo, Comps, Condition, ProductKind } from './entities';
import { Id, IsoDate, IsoDay, NonNegCents, NonNegInt, PosInt } from './primitives';

/** Staff permissions, as src/ledger/staff.ts names them (locked by conformance.test.ts). */
export const PERMS = ['sell', 'buy_cards', 'reprice', 'override_hold', 'tax_exempt', 'refund', 'adjust_credit', 'void_gift', 'cancel_layaway', 'pay_consignor', 'set_rates', 'set_policies', 'close_day', 'run_events', 'send_marketing', 'keep_books', 'manage_staff'] as const;

const LineInput = z.object({
  productId: Id,
  qty: PosInt,
  unitPriceCents: NonNegCents.optional(),
  discountCents: NonNegCents.optional(),
});

const HitInput = z.object({
  name: z.string().min(1),
  game: z.string(),
  set: z.string(),
  number: z.string(),
  condition: Condition,
  qty: PosInt,
  marketCents: NonNegCents,
  marketSource: z.string(),
});

/** What a client may send for each command. */
/** A slab needs its grader and grade; a raw single needs its condition. Same rules as the Slab and Single schemas. */
function cardRules(v: { kind?: string; card?: { grader?: string; grade?: string; condition?: string } }, ctx: z.RefinementCtx) {
  if (v.kind === 'graded') {
    if (!v.card?.grader) ctx.addIssue({ code: 'custom', path: ['card', 'grader'], message: 'A slab needs its grader' });
    if (!v.card?.grade?.trim()) ctx.addIssue({ code: 'custom', path: ['card', 'grade'], message: 'A slab needs its grade' });
  }
  if (v.kind === 'raw' && v.card && !v.card.condition) ctx.addIssue({ code: 'custom', path: ['card', 'condition'], message: 'A raw single needs its condition' });
}

export const clientCommandInputs = {
  'product.add': z.object({
    sku: z.string().min(1),
    upc: z.string().optional(),
    name: z.string().min(1),
    category: z.string().optional(),
    kind: ProductKind.optional(),
    shelfPriceCents: NonNegCents,
    contains: z.object({ productId: Id, qty: PosInt }).optional(),
    releaseDate: IsoDay.optional(),
    description: z.string().optional(),
    card: CardInfo.optional(),
  }).strict().superRefine(cardRules),
  'product.setPrice': z.object({ productId: Id, cents: NonNegCents }).strict(),
  'stock.receive': z.object({ productId: Id, qty: PosInt, unitCostCents: NonNegCents, supplier: z.string().optional(), reference: z.string().optional() }).strict(),
  'order.create': z.object({
    channel: z.enum(['counter', 'web']),
    lines: z.array(LineInput).min(1),
    memberId: Id.optional(),
    customerName: z.string().optional(),
    fulfillment: z.enum(['in_store', 'pickup', 'ship']).optional(),
    shippingChargedCents: NonNegCents.optional(),
    shippingCostCents: NonNegCents.optional(),
    override: z.object({ reason: z.string().min(1) }).optional(),
    note: z.string().optional(),
    taxExempt: z.string().optional(),
  }).strict(),
  'order.pay': z.object({
    orderId: Id,
    gift: z.object({ code: z.string().min(1), cents: NonNegCents }).optional(),
    credit: z.object({ customerId: Id, cents: NonNegCents }).optional(),
    /** The rest goes on North (the server charges it through the adapter) or in cash. */
    rest: z.object({ processor: z.enum(['north', 'cash']) }).strict().optional(),
  }).strict(),
  'order.cancel': z.object({ orderId: Id, reason: z.string().optional() }).strict(),
  'trade.request': z.object({
    name: z.string().min(1),
    contact: z.string().optional(),
    customerId: Id.optional(),
    cards: z.array(z.object({ card: CardInfo, qty: PosInt })),
    bulk: z.array(z.object({ tierId: Id, count: NonNegInt })).optional(),
    file: z.string().optional(),
  }).strict(),
  'lot.create': z.object({ seller: z.string().optional(), customerId: Id.optional(), payout: z.enum(['cash', 'credit']) }).strict(),
  'lot.fromTrade': z.object({ tradeId: Id }).strict(),
  'lot.update': z.object({
    lotId: Id,
    patch: z.object({
      hits: z.array(HitInput).optional(),
      bulk: z.array(z.object({ tierId: Id, count: NonNegInt })).optional(),
      paidCents: NonNegCents.optional(),
      payout: z.enum(['cash', 'credit']).optional(),
      seller: z.string().optional(),
      customerId: Id.optional(),
      note: z.string().optional(),
    }).strict(),
  }).strict(),
  'lot.receive': z.object({ lotId: Id }).strict(),
  'card.buy': z.object({
    card: CardInfo,
    kind: z.enum(['raw', 'graded']),
    category: z.string(),
    shelfPriceCents: NonNegCents,
    paidCents: NonNegCents,
    pay: z.enum(['cash', 'credit']),
    customerId: Id.optional(),
    comps: Comps.optional(),
  }).strict().superRefine(cardRules),
  'show.create': z.object({ name: z.string().min(1), date: IsoDate, account: z.string().optional() }).strict(),
  'show.reserve': z.object({ showId: Id, productId: Id, qty: PosInt }).strict(),
  'show.release': z.object({ showId: Id, confirmedSealed: z.record(z.string(), NonNegInt) }).strict(),
  'lounge.join': z.object({ name: z.string().min(1), contact: z.string().optional() }).strict(),
  'day.close': z.object({ date: IsoDate, countedCashCents: NonNegCents, note: z.string().optional() }).strict(),
  'day.setFloat': z.object({ cents: NonNegCents }).strict(),
  'ledger.apply': z.object({
    baseVersion: NonNegInt,
    calls: z.array(z.object({ fn: z.string().regex(/^[A-Za-z]{1,40}$/), args: z.array(z.unknown()).max(12), undef: z.array(NonNegInt).max(12).optional() }).strict()).min(1).max(40),
    perms: z.array(z.enum(PERMS)).max(20),
  }).strict(),
} as const;

export type ClientCommandName = keyof typeof clientCommandInputs;
export type ClientCommandInput<K extends ClientCommandName> = z.infer<(typeof clientCommandInputs)[K]>;
export type ClientCommand = { [K in ClientCommandName]: { name: K; input: ClientCommandInput<K> } }[ClientCommandName];
export const CLIENT_COMMAND_NAMES = Object.keys(clientCommandInputs) as ClientCommandName[];

/** Commands that change who is paid or how much, so only a signed-in manager or owner may run them. */
export const MANAGER_COMMANDS: readonly ClientCommandName[] = ['day.close', 'day.setFloat', 'product.setPrice'];
/** Commands a shopper on the public website may run without signing in. */
export const PUBLIC_COMMANDS: readonly ClientCommandName[] = ['trade.request', 'lounge.join'];

export function isClientCommand(name: string): name is ClientCommandName {
  return Object.hasOwn(clientCommandInputs, name);
}

