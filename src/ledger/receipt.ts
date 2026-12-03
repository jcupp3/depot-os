// The customer's receipt for an order: what they bought, the tax, how they paid, and anything returned since.
// One shape for the printed slip, the screen and (once an email service is connected) the emailed copy.
import { fmt, orderSubtotal, orderTotal, returnTotal } from './ledger';
import { LedgerError, type LedgerState, type Payment, type Tender } from './types';

export interface ReceiptShop {
  name: string;
  /** Street address, or the "coming soon" line until the shop confirms it. */
  address: string;
  phone: string;
  /** A line at the bottom, such as where to find the shop online. */
  footer?: string;
}

export interface Receipt {
  shop: ReceiptShop;
  number: string;
  at: string;
  customer?: string;
  lines: {
    name: string;
    qty: number;
    unitCents: number;
    discountCents: number;
    totalCents: number;
  }[];
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  tax: { label: string; cents: number };
  totalCents: number;
  paid: { label: string; cents: number }[];
  tipCents: number;
  returns: { at: string; cents: number; items: number }[];
  /** Not paid yet, cancelled, or a test charge: printed at the top so nobody mistakes it for a paid receipt. */
  warning?: string;
}

const last = (s: string | undefined, n: number) => (s ? s.slice(-n) : '');

function payLabel(p: Payment): string {
  switch (p.processor) {
    case 'north':
      return p.transactionId && !p.transactionId.startsWith('test_') ? `Card, North ref ${last(p.transactionId, 6)}` : 'Card, North';
    case 'test':
      return 'Test card (not charged)';
    case 'cash':
      return 'Cash';
    case 'whatnot':
      return 'Paid on Whatnot';
    case 'credit':
      return 'Store credit';
    case 'gift':
      return 'Gift card';
    case 'layaway':
      return 'Layaway payments';
  }
}

function tenderLabel(t: Tender): string {
  if (t.kind === 'gift') return `Gift card ending ${last(t.ref, 4)}`;
  if (t.kind === 'credit') return 'Store credit';
  return 'Layaway payments';
}

export function receiptFor(s: LedgerState, orderId: string, shop: ReceiptShop): Receipt {
  const o = s.orders[orderId];
  if (!o) throw new LedgerError('not_found', 'No such order');
  const lines = o.lines.map((l) => ({
    name: s.products[l.productId]?.name ?? 'Item',
    qty: l.qty,
    unitCents: l.unitPriceCents,
    discountCents: l.discountCents,
    totalCents: l.unitPriceCents * l.qty - l.discountCents,
  }));
  const discountCents = o.lines.reduce((n, l) => n + l.discountCents, 0);
  const p = o.payment;
  const paid: Receipt['paid'] = [];
  if (p) {
    for (const t of p.tenders ?? []) paid.push({ label: tenderLabel(t), cents: t.cents });
    if (p.amountCents > 0 || paid.length === 0) paid.push({ label: payLabel(p), cents: p.amountCents });
  }
  const pct = o.taxBps ? `${(o.taxBps / 100).toFixed(o.taxBps % 100 ? 2 : 0)}%` : '';
  const returns = Object.values(s.returns)
    .filter((r) => r.orderId === o.id)
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((r) => ({
      at: r.at,
      cents: returnTotal(r),
      items: r.lines.reduce((n, l) => n + l.qty, 0),
    }));
  return {
    shop,
    number: o.number,
    at: o.paidAt ?? o.createdAt,
    customer: o.customerName,
    lines,
    subtotalCents: orderSubtotal(o) + discountCents,
    discountCents,
    shippingCents: o.shippingChargedCents,
    tax: {
      label: o.taxExempt ? `No sales tax (${o.taxExempt})` : `Sales tax${pct ? ` ${pct}` : ''}`,
      cents: o.taxCents ?? 0,
    },
    totalCents: orderTotal(o),
    paid,
    tipCents: p?.tipCents ?? 0,
    returns,
    warning:
      o.status === 'cancelled'
        ? 'Cancelled. Not a receipt.'
        : o.status !== 'paid'
          ? 'Not paid yet. Not a receipt.'
          : p?.processor === 'test' || p?.transactionId?.startsWith('test_')
            ? 'Test sale. No card was charged.'
            : undefined,
  };
}

const WIDTH = 40;
const pair = (left: string, right: string) => {
  const room = WIDTH - right.length - 1;
  const l = left.length > room ? `${left.slice(0, room - 1)}…` : left;
  return `${l}${' '.repeat(WIDTH - l.length - right.length)}${right}`;
};
const center = (t: string) => `${' '.repeat(Math.max(0, Math.floor((WIDTH - t.length) / 2)))}${t}`;
const rule = '-'.repeat(WIDTH);

/** A 40-column plain text receipt: fits an 80mm receipt printer, and reads the same as an email body. */
export function receiptText(r: Receipt, when: (iso: string) => string = (iso) => iso.slice(0, 16).replace('T', ' ')): string {
  const out: string[] = [];
  if (r.warning) out.push(r.warning, '');
  out.push(center(r.shop.name), center(r.shop.address), center(r.shop.phone), '', pair(`Order ${r.number}`, when(r.at)));
  if (r.customer) out.push(`Customer: ${r.customer}`);
  out.push(rule);
  for (const l of r.lines) {
    out.push(pair(l.qty > 1 ? `${l.qty} x ${l.name}` : l.name, fmt(l.unitCents * l.qty)));
    if (l.qty > 1) out.push(`  ${fmt(l.unitCents)} each`);
    if (l.discountCents) out.push(pair('  Discount', `-${fmt(l.discountCents)}`));
  }
  out.push(rule, pair('Subtotal', fmt(r.subtotalCents)));
  if (r.discountCents) out.push(pair('Discounts', `-${fmt(r.discountCents)}`));
  if (r.shippingCents) out.push(pair('Shipping', fmt(r.shippingCents)));
  out.push(pair(r.tax.label, fmt(r.tax.cents)), pair('Total', fmt(r.totalCents)));
  if (r.paid.length) out.push('');
  for (const p of r.paid) out.push(pair(p.label, fmt(p.cents)));
  if (r.tipCents) out.push(pair('  Includes tip', fmt(r.tipCents)));
  for (const x of r.returns) out.push(pair(`Returned ${x.items} item${x.items === 1 ? '' : 's'} ${when(x.at)}`, `-${fmt(x.cents)}`));
  out.push('', center('Thank you for shopping with us.'));
  if (r.shop.footer) out.push(center(r.shop.footer));
  return out.join('\n');
}
