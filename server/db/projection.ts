// Read tables from the ledger snapshot (ADR-0006). projectRows is pure; writeProjection replaces the rows
// in the same transaction as the snapshot, so the tables are never out of step with it.
import { orderTotal, payouts, type LedgerState } from '../../src/ledger';
import type { Queryable, Row } from './pool';

const day = (s?: string) => (s ? s.slice(0, 10) : null);
const sum = <T>(xs: T[], f: (x: T) => number) => xs.reduce((n, x) => n + f(x), 0);

/** Tables in the order they are filled (children after parents). */
export const READ_TABLES = ['items', 'lots', 'sales', 'sale_lines', 'payments', 'trade_ins', 'customers', 'members', 'events', 'shows', 'payouts', 'day_closes'] as const;
export type ReadTable = (typeof READ_TABLES)[number];

export function projectRows(s: LedgerState): Record<ReadTable, Row[]> {
  const orders = Object.values(s.orders);
  return {
    items: Object.values(s.products).map((p) => ({
      id: p.id, sku: p.sku, upc: p.upc ?? null, name: p.name, kind: p.kind, category: p.category ?? null,
      shelf_price_cents: p.shelfPriceCents, active: p.active,
      game: p.card?.game ?? null, card_set: p.card?.set ?? null, card_number: p.card?.number ?? null,
      condition: p.card?.condition ?? null, grader: p.card?.grader ?? null, grade: p.card?.grade ?? null, cert: p.card?.cert ?? null,
      consignor_id: p.consignment?.consignorId ?? null, ticket_for: p.ticketFor ?? null, no_tax: !!p.noTax,
    })),
    lots: Object.values(s.batches).map((b) => {
      const st = s.stock[b.id] ?? { available: 0, held: {}, reserved: {}, inspect: 0, damaged: 0 };
      return {
        id: b.id, item_id: b.productId, received_at: b.receivedAt, qty_received: b.qtyReceived, unit_cost_cents: b.unitCostCents,
        supplier: b.supplier ?? null, reference: b.reference ?? null, source_lot_id: b.sourceBatchId ?? null,
        available: st.available, held: sum(Object.values(st.held), (n) => n), reserved: sum(Object.values(st.reserved), (n) => n),
        inspect: st.inspect, damaged: st.damaged,
      };
    }),
    sales: orders.map((o) => ({
      id: o.id, number: o.number, channel: o.channel, status: o.status, created_at: o.createdAt, paid_at: o.paidAt ?? null,
      external_id: o.externalId ?? null, show_id: o.showId ?? null, member_id: o.memberId ?? null,
      fulfillment: o.fulfillment, fulfillment_status: o.fulfillmentStatus ?? null,
      subtotal_cents: sum(o.lines, (l) => l.unitPriceCents * l.qty), discount_cents: sum(o.lines, (l) => l.discountCents),
      tax_cents: o.taxCents ?? 0, shipping_charged_cents: o.shippingChargedCents, total_cents: orderTotal(o),
      cost_cents: sum(o.lines, (l) => sum(l.allocations, (a) => a.qty * a.unitCostCents)),
      channel_fee_cents: o.channelFeeCents, tax_bps: o.taxBps ?? null,
    })),
    sale_lines: orders.flatMap((o) => o.lines.map((l, i) => ({
      sale_id: o.id, line_no: i + 1, item_id: l.productId, qty: l.qty, unit_price_cents: l.unitPriceCents,
      discount_cents: l.discountCents, cost_cents: sum(l.allocations, (a) => a.qty * a.unitCostCents),
    }))),
    payments: orders.filter((o) => o.payment).map((o) => {
      const p = o.payment!;
      return {
        sale_id: o.id, processor: p.processor, transaction_id: p.transactionId ?? null, amount_cents: p.amountCents, tip_cents: p.tipCents,
        fee_cents: p.feeCents ?? null, tender_cents: sum(p.tenders ?? [], (t) => t.cents), at: p.at,
      };
    }),
    trade_ins: Object.values(s.trades).map((t) => ({
      id: t.id, number: t.number, at: t.at, customer_id: t.customerId ?? null, status: t.status,
      card_count: sum(t.cards, (c) => c.qty),
      estimate_cash_cents: sum(t.cards, (c) => (c.estimate?.cashCents ?? 0) * c.qty),
      estimate_credit_cents: sum(t.cards, (c) => (c.estimate?.creditCents ?? 0) * c.qty),
      lot_id: t.lotId ?? null, file: t.file ?? null,
    })),
    customers: Object.values(s.customers).map((c) => ({
      id: c.id, name: c.name, member: c.member, plan_id: c.planId ?? null, renews_on: c.renewsOn ?? null, credit_cents: c.creditCents,
      text_consent: !!c.consent?.text?.on, email_consent: !!c.consent?.email?.on,
    })),
    members: Object.values(s.customers).filter((c) => c.member).map((c) => ({
      customer_id: c.id, plan_id: c.planId ?? null, since: day(c.memberSince), renews_on: c.renewsOn ?? null,
    })),
    events: Object.values(s.events).map((e) => ({
      id: e.id, number: e.number, name: e.name, game: e.game, format: e.format, starts_at: e.startsAt, seats: e.seats, fee_cents: e.feeCents,
      status: e.status, entries: e.entries.filter((x) => !x.waitlist && !x.cancelled).length, checked_in: e.entries.filter((x) => x.checkedIn).length,
    })),
    shows: Object.values(s.shows).map((sh) => ({
      id: sh.id, name: sh.name, date: day(sh.date), status: sh.status, account: sh.account ?? null,
      // Units still set aside right now, not the running total the settle report uses.
      reserved_units: sum(Object.values(s.stock), (st) => st.reserved[sh.id] ?? 0), ended_at: sh.endedAt ?? null,
    })),
    payouts: payouts(s).map((p) => ({ id: p.id, kind: p.kind, paid_to: p.to, cents: p.cents, at: p.at, party_id: p.partyId ?? null, ref: p.ref })),
    day_closes: s.staff.closes.map((c) => ({
      id: c.id, date: c.date, at: c.at, by_name: c.by, float_cents: c.floatCents, expected_cash_cents: c.expectedCashCents,
      counted_cash_cents: c.countedCashCents, over_short_cents: c.overShortCents, north_cents: c.northCents, north_count: c.northCount,
    })),
  };
}

/**
 * Replace every read table with rows from the snapshot. At this shop's size (thousands of rows) a full refresh
 * per write is a few milliseconds; refreshing only touched rows is a later optimisation (ADR-0006).
 */
export async function writeProjection(q: Queryable, rows: Record<ReadTable, Row[]>): Promise<void> {
  await q.query(`TRUNCATE ${[...READ_TABLES].reverse().join(', ')}`);
  for (const t of READ_TABLES) {
    if (rows[t].length === 0) continue;
    // Table names come from the fixed list above, never from input.
    await q.query(`INSERT INTO ${t} SELECT * FROM jsonb_populate_recordset(NULL::${t}, $1::jsonb)`, [JSON.stringify(rows[t])]);
  }
}
