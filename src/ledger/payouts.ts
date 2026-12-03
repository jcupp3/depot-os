// Payouts: money the shop paid or owes out, in one list. Derived from the ledger, never stored on its own.
// Cash payouts come out of the drawer (they count in the day close); credit payouts become store credit, which the shop owes.
import type { LedgerState } from './types';

export type PayoutKind = 'consignor' | 'buy_lot' | 'card_buy' | 'event_prize';

export interface Payout {
  /** Stable id, built from the source record. */
  id: string;
  kind: PayoutKind;
  to: 'cash' | 'credit';
  cents: number;
  at: string;
  /** The customer or consignor paid, when on file. */
  partyId?: string;
  /** Who was paid, in words. */
  party: string;
  /** What it was for: a buy number, an event, a consigned card. */
  ref: string;
}

/** Every payout in the ledger, newest first. */
export function payouts(s: LedgerState): Payout[] {
  const out: Payout[] = [];
  const name = (id?: string) => (id ? s.customers[id]?.name : undefined);
  for (const p of s.consignment.payouts)
    out.push({ id: `consign:${p.id}`, kind: 'consignor', to: p.to, cents: p.cents, at: p.at, partyId: p.consignorId, party: name(p.consignorId) ?? 'Consignor', ref: 'Consignment payout' });
  for (const l of Object.values(s.buyLots)) {
    if (l.status !== 'received' || !l.receivedAt) continue;
    out.push({ id: `lot:${l.id}`, kind: 'buy_lot', to: l.payout, cents: l.paidCents ?? 0, at: l.receivedAt, partyId: l.customerId, party: name(l.customerId) ?? l.seller, ref: `Buy ${l.number}` });
  }
  for (const b of Object.values(s.batches)) {
    if (!b.supplier?.startsWith('Bought from ') || (b.reference !== 'cash' && b.reference !== 'store credit')) continue;
    out.push({ id: `card:${b.id}`, kind: 'card_buy', to: b.reference === 'cash' ? 'cash' : 'credit', cents: b.unitCostCents * b.qtyReceived, at: b.receivedAt, party: b.supplier.slice('Bought from '.length), ref: s.products[b.productId]?.name ?? 'Card' });
  }
  for (const e of Object.values(s.events)) {
    if (!e.prizesPaid) continue;
    for (const l of e.prizesPaid.lines)
      out.push({ id: `prize:${e.id}:${l.entryId}`, kind: 'event_prize', to: 'credit', cents: l.cents, at: e.prizesPaid.at, partyId: l.customerId, party: name(l.customerId) ?? 'Player', ref: l.place ? `${e.name}, place ${l.place}` : e.name });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id));
}

/** Totals by where the money went. */
export function payoutTotals(list: Payout[]): { cashCents: number; creditCents: number } {
  let cashCents = 0;
  let creditCents = 0;
  for (const p of list) if (p.to === 'cash') cashCents += p.cents; else creditCents += p.cents;
  return { cashCents, creditCents };
}
