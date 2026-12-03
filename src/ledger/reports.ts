// Owner reports: what's on hand, what money is tied up, and what each channel kept.

import { batchesFor, orderSubtotal, stockOf } from './ledger';
import { shopDay } from './shopTime';
import { onFirstLook } from './slabBuyers';
import { Channel, LedgerState } from './types';

export const CHANNELS: Channel[] = ['counter', 'web', 'whatnot'];

export interface InventoryValue {
  units: number;
  costCents: number;
  retailCents: number;
  aging: { label: string; costCents: number; units: number }[];
}

const AGE_BUCKETS = [
  { label: '0–30 days', max: 30 },
  { label: '31–60 days', max: 60 },
  { label: '61–90 days', max: 90 },
  { label: '90+ days', max: Infinity },
];

function daysBetween(a: string, b: string): number {
  return Math.floor((Date.parse(b) - Date.parse(a)) / 86_400_000);
}

/** Units the shop still owns (available, held, reserved, inspect), valued at batch cost. */
export function inventoryValue(s: LedgerState, now: string): InventoryValue {
  const aging = AGE_BUCKETS.map((b) => ({ label: b.label, costCents: 0, units: 0 }));
  let units = 0;
  let cost = 0;
  let retail = 0;
  for (const b of Object.values(s.batches)) {
    const st = s.stock[b.id];
    const n =
      st.available +
      st.inspect +
      Object.values(st.held).reduce((a, x) => a + x, 0) +
      Object.values(st.reserved).reduce((a, x) => a + x, 0);
    if (n === 0) continue;
    if (s.products[b.productId]?.consignment) continue; // consigned stock belongs to its owner
    if (s.products[b.productId]?.ticketFor) continue; // event seats aren't stock on the shelf
    units += n;
    cost += n * b.unitCostCents;
    retail += n * (s.products[b.productId]?.shelfPriceCents ?? 0);
    const age = daysBetween(b.receivedAt, now);
    const i = AGE_BUCKETS.findIndex((x) => age <= x.max);
    aging[i].costCents += n * b.unitCostCents;
    aging[i].units += n;
  }
  return { units, costCents: cost, retailCents: retail, aging };
}

export interface ChannelSummary {
  channel: Channel;
  orders: number;
  units: number;
  salesCents: number; // after discounts and refunds, before tax, excl. shipping
  cogsCents: number;
  grossProfitCents: number;
  feesCents: number; // card processing + marketplace commission, net of fee refunds
  shippingNetCents: number; // shipping charged minus postage paid
  keptCents: number; // gross profit - fees + shipping net
}

export interface ProductSummary {
  productId: string;
  name: string;
  units: number;
  salesCents: number;
  cogsCents: number;
  grossProfitCents: number;
}

export interface SalesSummary {
  channels: ChannelSummary[];
  total: ChannelSummary & { marginPct: number };
  products: ProductSummary[];
  feesUnknown: number; // paid orders whose fee hasn't come in yet
}

/** Sales between from (inclusive) and to (exclusive). Returns count on their own date. */
export function salesSummary(s: LedgerState, from: string, to: string): SalesSummary {
  const inRange = (t?: string) => !!t && t >= from && t < to;
  const byCh = new Map<Channel, ChannelSummary>(
    CHANNELS.map((c) => [
      c,
      { channel: c, orders: 0, units: 0, salesCents: 0, cogsCents: 0, grossProfitCents: 0, feesCents: 0, shippingNetCents: 0, keptCents: 0 },
    ]),
  );
  const byProd = new Map<string, ProductSummary>();
  const prod = (id: string) => {
    let p = byProd.get(id);
    if (!p) {
      p = { productId: id, name: s.products[id]?.name ?? id, units: 0, salesCents: 0, cogsCents: 0, grossProfitCents: 0 };
      byProd.set(id, p);
    }
    return p;
  };
  let feesUnknown = 0;

  // What a consigned sale owes its owner is that sale's cost of goods.
  const owed = new Map<string, number>();
  for (const x of s.consignment.sales) if (!x.reversal) owed.set(`${x.orderId}|${x.productId}`, (owed.get(`${x.orderId}|${x.productId}`) ?? 0) + x.owedCents);
  const owedBack = new Map<string, number>();
  for (const x of s.consignment.sales) if (x.reversal) owedBack.set(`${x.orderId}|${x.productId}`, (owedBack.get(`${x.orderId}|${x.productId}`) ?? 0) - x.owedCents);
  for (const o of Object.values(s.orders)) {
    if (o.status !== 'paid' || !inRange(o.paidAt)) continue;
    const c = byCh.get(o.channel)!;
    c.orders += 1;
    for (const l of o.lines) {
      const sales = l.unitPriceCents * l.qty - l.discountCents;
      const cogs = l.allocations.reduce((n, a) => n + a.qty * a.unitCostCents, 0) + (owed.get(`${o.id}|${l.productId}`) ?? 0);
      c.units += l.qty;
      c.salesCents += sales;
      c.cogsCents += cogs;
      const p = prod(l.productId);
      p.units += l.qty;
      p.salesCents += sales;
      p.cogsCents += cogs;
    }
    const fee = (o.payment?.feeCents ?? 0) + o.channelFeeCents;
    if (o.payment && o.payment.feeCents === undefined && o.payment.processor === 'north') feesUnknown += 1;
    c.feesCents += fee;
    c.shippingNetCents += o.shippingChargedCents - o.shippingCostCents;
  }

  for (const r of Object.values(s.returns)) {
    if (!inRange(r.at)) continue;
    const o = s.orders[r.orderId];
    if (!o) continue;
    const c = byCh.get(o.channel)!;
    for (const l of r.lines) {
      const back = owedBack.get(`${o.id}|${l.productId}`) ?? 0;
      owedBack.delete(`${o.id}|${l.productId}`);
      const cogs = l.allocations.reduce((n, a) => n + a.qty * a.unitCostCents, 0) + back;
      c.units -= l.qty;
      c.salesCents -= l.refundCents;
      c.cogsCents -= cogs;
      const p = prod(l.productId);
      p.units -= l.qty;
      p.salesCents -= l.refundCents;
      p.cogsCents -= cogs;
    }
    c.feesCents -= r.feeRefundCents;
  }

  const channels = [...byCh.values()].map((c) => {
    c.grossProfitCents = c.salesCents - c.cogsCents;
    c.keptCents = c.grossProfitCents - c.feesCents + c.shippingNetCents;
    return c;
  });
  const total = channels.reduce<ChannelSummary & { marginPct: number }>(
    (t, c) => ({
      ...t,
      orders: t.orders + c.orders,
      units: t.units + c.units,
      salesCents: t.salesCents + c.salesCents,
      cogsCents: t.cogsCents + c.cogsCents,
      grossProfitCents: t.grossProfitCents + c.grossProfitCents,
      feesCents: t.feesCents + c.feesCents,
      shippingNetCents: t.shippingNetCents + c.shippingNetCents,
      keptCents: t.keptCents + c.keptCents,
    }),
    { channel: 'counter' as Channel, orders: 0, units: 0, salesCents: 0, cogsCents: 0, grossProfitCents: 0, feesCents: 0, shippingNetCents: 0, keptCents: 0, marginPct: 0 },
  );
  total.marginPct = total.salesCents > 0 ? Math.round((total.grossProfitCents / total.salesCents) * 1000) / 10 : 0;
  const products = [...byProd.values()]
    .map((p) => ({ ...p, grossProfitCents: p.salesCents - p.cogsCents }))
    .sort((a, b) => b.grossProfitCents - a.grossProfitCents);
  return { channels, total, products, feesUnknown };
}

/** The public shop view: name, price and availability, never cost. */
export interface ShopItem {
  productId: string;
  name: string;
  category?: string;
  description?: string;
  priceCents: number;
  availability: 'in_stock' | 'low' | 'sold_out' | 'upcoming' | 'paused';
  available: number;
  format: 'case' | 'box' | 'single';
  contains?: { name: string; qty: number };
  releaseDate?: string;
}

/** What the website may show. When web sync is paused, nothing is sellable. */
export function shopCatalog(s: LedgerState, now = new Date().toISOString()): ShopItem[] {
  const paused = s.channelHealth.web.status === 'paused';
  return Object.values(s.products)
    .filter((p) => p.active && !p.ticketFor && !onFirstLook(s, p.id, now))
    .map((p) => {
      const a = stockOf(s, p.id).available;
      const upcoming = !!p.releaseDate && p.releaseDate > shopDay(now);
      const availability: ShopItem['availability'] = paused
        ? 'paused'
        : upcoming && a === 0
          ? 'upcoming'
          : a === 0
            ? 'sold_out'
            : a <= 3
              ? 'low'
              : 'in_stock';
      return {
        productId: p.id,
        name: p.name,
        category: p.category,
        description: p.description,
        priceCents: p.shelfPriceCents,
        available: paused ? 0 : a,
        availability,
        format: (p.contains ? 'case' : p.kind === 'sealed' ? 'box' : 'single') as ShopItem['format'],
        contains: p.contains ? { name: s.products[p.contains.productId]?.name ?? '', qty: p.contains.qty } : undefined,
        releaseDate: p.releaseDate,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export interface ShowSettlement {
  showId: string;
  name: string;
  status: 'planned' | 'ended';
  rows: {
    productId: string;
    name: string;
    reserved: number;
    sold: number;
    returned: number;
    stillReserved: number;
  }[];
  orders: number;
  toPack: number;
  salesCents: number;
  cogsCents: number;
  feesCents: number;
  refundsCents: number;
  sellerShippingCents: number;
  /** Product margin after cost, fees, refunds and seller-paid postage. Not the bank payout. */
  keptCents: number;
}

export function showSettlement(s: LedgerState, showId: string): ShowSettlement {
  const show = s.shows[showId];
  const rows = new Map<string, ShowSettlement['rows'][number]>();
  const row = (pid: string) => {
    let r = rows.get(pid);
    if (!r) {
      r = { productId: pid, name: s.products[pid]?.name ?? pid, reserved: show.reservations[pid] ?? 0, sold: 0, returned: 0, stillReserved: 0 };
      rows.set(pid, r);
    }
    return r;
  };
  for (const pid of Object.keys(show.reservations)) row(pid);
  for (const st of Object.entries(s.stock)) {
    const n = st[1].reserved[showId] ?? 0;
    if (n) row(s.batches[st[0]].productId).stillReserved += n;
  }
  let orders = 0, toPack = 0, sales = 0, cogs = 0, fees = 0, refunds = 0, ship = 0;
  const showOrders = Object.values(s.orders).filter((o) => o.showId === showId && o.status === 'paid');
  for (const o of showOrders) {
    orders += 1;
    if (o.fulfillmentStatus === 'to_pack') toPack += 1;
    fees += o.channelFeeCents + (o.payment?.feeCents ?? 0);
    ship += o.shippingCostCents - o.shippingChargedCents;
    for (const l of o.lines) {
      row(l.productId).sold += l.qty;
      sales += l.unitPriceCents * l.qty - l.discountCents;
      cogs += l.allocations.reduce((n, a) => n + a.qty * a.unitCostCents, 0);
    }
  }
  for (const r of Object.values(s.returns)) {
    if (!showOrders.some((o) => o.id === r.orderId)) continue;
    fees -= r.feeRefundCents;
    for (const l of r.lines) {
      row(l.productId).returned += l.qty;
      refunds += l.refundCents;
      cogs -= l.allocations.reduce((n, a) => n + a.qty * a.unitCostCents, 0);
    }
  }
  return {
    showId,
    name: show.name,
    status: show.status,
    rows: [...rows.values()],
    orders,
    toPack,
    salesCents: sales,
    cogsCents: cogs,
    feesCents: fees,
    refundsCents: refunds,
    sellerShippingCents: ship,
    keptCents: sales - refunds - cogs - fees - ship,
  };
}

export interface StockRow {
  productId: string;
  sku: string;
  name: string;
  priceCents: number;
  available: number;
  held: number;
  reserved: number;
  inspect: number;
  damaged: number;
  costOnHandCents: number;
  avgCostCents: number;
  oldestDays: number | null;
}

export function stockTable(s: LedgerState, now: string): StockRow[] {
  return Object.values(s.products)
    .filter((p) => !p.ticketFor)
    .map((p) => {
      const st = stockOf(s, p.id);
      let units = 0;
      let cost = 0;
      let oldest: number | null = null;
      for (const b of batchesFor(s, p.id)) {
        const x = s.stock[b.id];
        const n = x.available + x.inspect + Object.values(x.held).reduce((a, v) => a + v, 0) + Object.values(x.reserved).reduce((a, v) => a + v, 0);
        if (n === 0) continue;
        units += n;
        cost += n * b.unitCostCents;
        const age = daysBetween(b.receivedAt, now);
        if (oldest === null || age > oldest) oldest = age;
      }
      return {
        productId: p.id,
        sku: p.sku,
        name: p.name,
        priceCents: p.shelfPriceCents,
        ...st,
        costOnHandCents: cost,
        avgCostCents: units ? Math.round(cost / units) : 0,
        oldestDays: oldest,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export { orderSubtotal };
