// Trade-in requests: a customer lists cards on the website, gets a rough offer from prices on file, then brings them in.
import { log, nextId } from './ledger';
import { CONDITIONS, buyOffer } from './singles';
import { BulkTier, BuyRates, CardInfo, LedgerError, LedgerState, TradeCard, TradeRequest } from './types';

/** What a bulk count is worth at a tier's rate. */
export const bulkTierOffer = (t: BulkTier, count: number, payout: 'cash' | 'credit') => {
  const rate = payout === 'cash' ? t.cashCents : t.creditCents;
  return t.unit === 'per_1000' ? Math.round((count * rate) / 1000) : count * rate;
};

const clone = <T>(v: T): T => structuredClone(v);
const norm = (x?: string) => (x ?? '').trim().toLowerCase();

/** Market price for a card from any matching card already priced in the system. Undefined when there's nothing on file. */
export function marketOnFile(s: LedgerState, card: CardInfo): number | undefined {
  const name = norm(card.name);
  if (name.length < 3) return undefined;
  for (const [pid, c] of Object.entries(s.comps)) {
    const pc = s.products[pid]?.card;
    if (!pc || norm(pc.name) !== name) continue;
    if (card.number && norm(pc.number) !== norm(card.number)) continue;
    if (card.grader) {
      const v = card.grade === '10' ? c.psa10Cents : card.grade === '9' ? c.psa9Cents : undefined;
      if (v) return v;
      continue;
    }
    if (c.rawCents) {
      const f = CONDITIONS.find((x) => x[0] === (card.condition ?? 'NM'))?.[2] ?? 1;
      return Math.round(c.rawCents * f);
    }
  }
  return undefined;
}

export function estimate(s: LedgerState, card: CardInfo): TradeCard['estimate'] {
  const m = marketOnFile(s, card);
  if (!m) return undefined;
  return { marketCents: m, ...buyOffer(m, s.buyRates.hitCashPct, s.buyRates.hitCreditPct) };
}

export interface TradeInput {
  name: string;
  contact?: string;
  customerId?: string;
  cards: { card: CardInfo; qty: number }[];
  /** Rough bulk counts, per bulk tier. */
  bulk?: { tierId: string; count: number }[];
  /** The spreadsheet the list came from. */
  file?: string;
  at: string;
}

export function requestTrade(state: LedgerState, input: TradeInput): { state: LedgerState; tradeId: string } {
  if (!input.name.trim()) throw new LedgerError('invalid', 'Add a name so the shop knows who is coming in');
  const cards = input.cards.filter((c) => c.card.name.trim());
  const bulk = (input.bulk ?? []).filter((b) => b.count > 0);
  if (cards.length === 0 && bulk.length === 0) throw new LedgerError('invalid', 'Add at least one card or a bulk count');
  for (const b of bulk) {
    if (!state.buyRates.tiers[b.tierId]) throw new LedgerError('not_found', 'No such bulk tier');
    if (!Number.isInteger(b.count) || b.count < 0) throw new LedgerError('invalid', 'Bulk counts must be whole numbers');
  }
  for (const c of cards) if (!Number.isInteger(c.qty) || c.qty < 1) throw new LedgerError('invalid', 'Quantity must be 1 or more');
  if (input.customerId && !state.customers[input.customerId]) throw new LedgerError('not_found', 'No such customer');
  const s = clone(state);
  const id = nextId(s, 'trd');
  const n = Object.keys(s.trades).length + 1;
  const req: TradeRequest = {
    id,
    number: `TR-${String(1000 + n)}`,
    at: input.at,
    name: input.name.trim(),
    contact: input.contact?.trim() || undefined,
    customerId: input.customerId,
    cards: cards.map((c) => ({ card: { ...c.card, name: c.card.name.trim(), set: c.card.set.trim(), number: c.card.number.trim() }, qty: c.qty, estimate: estimate(state, c.card) })),
    status: 'new',
    bulk: bulk.length ? bulk : undefined,
    file: input.file?.trim().slice(0, 120) || undefined,
  };
  s.trades[id] = req;
  const bulkN = bulk.reduce((n, b) => n + b.count, 0);
  log(s, input.at, `Trade-in request ${req.number} from ${req.name}: ${cards.length} card${cards.length === 1 ? '' : 's'}${bulkN ? ` and about ${bulkN} bulk` : ''}${req.file ? ` (from ${req.file})` : ''}`);
  return { state: s, tradeId: id };
}

export function setTradeStatus(state: LedgerState, id: string, status: TradeRequest['status'], at: string): LedgerState {
  const s = clone(state);
  const t = s.trades[id];
  if (!t) throw new LedgerError('not_found', 'No such trade-in request');
  t.status = status;
  t.closedAt = status === 'bought' || status === 'declined' ? at : undefined;
  log(s, at, `Trade-in ${t.number} marked ${status}`);
  return s;
}

/** Totals for a request's cards that have an estimate. */
export function tradeTotals(t: TradeRequest, r?: BuyRates) {
  let cash = 0;
  let credit = 0;
  let priced = 0;
  for (const c of t.cards) {
    if (!c.estimate) continue;
    cash += c.estimate.cashCents * c.qty;
    credit += c.estimate.creditCents * c.qty;
    priced += c.qty;
  }
  const total = t.cards.reduce((n, c) => n + c.qty, 0);
  let bulkCards = 0;
  for (const b of t.bulk ?? []) {
    const tier = r?.tiers[b.tierId];
    bulkCards += b.count;
    if (!tier) continue;
    cash += bulkTierOffer(tier, b.count, 'cash');
    credit += bulkTierOffer(tier, b.count, 'credit');
  }
  return { cashCents: cash, creditCents: credit, priced, total, bulkCards };
}

export const openTrades = (s: LedgerState) =>
  Object.values(s.trades)
    .filter((t) => t.status === 'new' || t.status === 'seen')
    .sort((a, b) => b.at.localeCompare(a.at));
