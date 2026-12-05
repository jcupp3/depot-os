// What a sale will cost before it is rung up, worked out by the same rules that ring it up, so a screen never shows a
// total the order won't have. previewOrder prices; counterLines applies member pricing for the counter.
import { orderTax, type CreateOrderInput, type OrderLineInput } from './ledger';
import { LedgerError, type LedgerState } from './types';
import { defaultPlan, memberDiscountCents, planDiscountCents } from './membership';
import { shopDay } from './shopTime';

/** What a preview needs: everything createOrder takes except what only matters once it is rung up. */
export type CreateOrderInputLike = Omit<CreateOrderInput, 'at' | 'externalId' | 'override' | 'note' | 'fulfillment'>;

export interface PreviewLine {
  productId: string;
  name: string;
  qty: number;
  unitPriceCents: number;
  /** Total discount on this line. */
  discountCents: number;
  /** What the line costs: unit price times quantity, less its discount. */
  totalCents: number;
  /** False for items that never carry sales tax (dues, gift cards). */
  taxable: boolean;
}

export interface OrderPreview {
  lines: PreviewLine[];
  /** Before discounts. */
  grossCents: number;
  discountCents: number;
  /** After discounts, before shipping and tax: the same figure as orderSubtotal. */
  subtotalCents: number;
  shippingCents: number;
  taxBps: number;
  taxCents: number;
  taxExempt?: string;
  /** The same figure as orderTotal of the order createOrder would make. */
  totalCents: number;
}

const whole = (n: number, what: string, min = 0) => {
  if (!Number.isInteger(n) || n < min) throw new LedgerError('invalid', `${what} must be a whole number of at least ${min}`);
};

/**
 * Price a sale exactly as createOrder will: shelf price unless given, repeated items merged, discounts checked, tax by
 * orderTax. It does not hold or check stock, so it can price a cart while staff are still building it.
 */
export function previewOrder(s: LedgerState, input: CreateOrderInputLike): OrderPreview {
  const merged = new Map<string, OrderLineInput>();
  for (const l of input.lines) {
    whole(l.qty, 'Quantity', 1);
    const prev = merged.get(l.productId);
    if (prev) {
      prev.qty += l.qty;
      prev.discountCents = (prev.discountCents ?? 0) + (l.discountCents ?? 0);
    } else merged.set(l.productId, { ...l });
  }
  const lines: PreviewLine[] = [];
  for (const l of merged.values()) {
    const p = s.products[l.productId];
    if (!p) throw new LedgerError('not_found', `No product ${l.productId}`);
    const unitPriceCents = l.unitPriceCents ?? p.shelfPriceCents;
    const discountCents = l.discountCents ?? 0;
    whole(unitPriceCents, 'Price');
    whole(discountCents, 'Discount');
    if (discountCents > unitPriceCents * l.qty) throw new LedgerError('invalid', `Discount on ${p.name} is more than its price`);
    lines.push({ productId: p.id, name: p.name, qty: l.qty, unitPriceCents, discountCents, totalCents: unitPriceCents * l.qty - discountCents, taxable: !p.noTax });
  }
  const shippingCents = input.shippingChargedCents ?? 0;
  const tax = orderTax(s, { channel: input.channel, taxExempt: input.taxExempt, shippingChargedCents: shippingCents, lines });
  const grossCents = lines.reduce((n, l) => n + l.unitPriceCents * l.qty, 0);
  const discountCents = lines.reduce((n, l) => n + l.discountCents, 0);
  const subtotalCents = grossCents - discountCents;
  const taxCents = tax.taxCents ?? 0;
  return { lines, grossCents, discountCents, subtotalCents, shippingCents, taxBps: tax.taxBps ?? 0, taxCents, taxExempt: tax.taxExempt, totalCents: subtotalCents + shippingCents + taxCents };
}

/**
 * Counter lines with member pricing applied, the one way: a customer on file gets their own plan's discount unless
 * their membership has lapsed; a walk-in who shows a member card gets the shop's open plan. Pass the result to both
 * previewOrder and createOrder.
 */
export function counterLines(
  s: LedgerState,
  input: { items: { productId: string; qty: number }[]; customerId?: string; walkInMember?: boolean; at: string },
): OrderLineInput[] {
  const today = shopDay(input.at);
  const plan = input.walkInMember ? defaultPlan(s) : undefined;
  return input.items.map(({ productId, qty }) => {
    if (!s.products[productId]) throw new LedgerError('not_found', `No product ${productId}`);
    const off = input.customerId ? memberDiscountCents(s, input.customerId, productId, today) : input.walkInMember ? planDiscountCents(s, plan, productId) : 0;
    return { productId, qty, discountCents: off * qty };
  });
}
