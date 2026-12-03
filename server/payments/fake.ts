// A stand-in processor for tests, local development and the demo. Deterministic, no network, no money.
// Amounts ending in 13 cents are declined, so tests can walk the decline path on purpose.
import { randomUUID } from 'node:crypto';
import { ChargeRequest, RefundRequest, type ChargeResultT, type RefundResultT, type SettlementT } from '../../src/contract';
import type { PaymentsAdapter } from './adapter';

/** North's published card-present rate is not known yet; this is a made-up 2.6% + 10¢ for tests only. */
export const FAKE_FEE = (cents: number) => Math.round(cents * 0.026) + 10;

interface FakeTxn {
  transactionId: string;
  amountCents: number;
  feeCents: number;
  at: string;
  reference: string;
  voided?: boolean;
  refunds: { refundId: string; amountCents: number; at: string }[];
}

export class FakePayments implements PaymentsAdapter {
  readonly provider = 'fake' as const;
  private byKey = new Map<string, FakeTxn>();
  private byId = new Map<string, FakeTxn>();
  private refundKeys = new Map<string, RefundResultT>();

  constructor(private clock: () => Date = () => new Date()) {}

  async charge(input: unknown): Promise<ChargeResultT> {
    const req = ChargeRequest.parse(input);
    const seen = this.byKey.get(req.idempotencyKey);
    if (seen?.voided) return { status: 'declined', reason: 'That payment was voided. Start a new payment.' };
    if (seen) return { status: 'approved', transactionId: seen.transactionId, amountCents: seen.amountCents, feeCents: seen.feeCents, at: seen.at };
    if (req.amountCents % 100 === 13) return { status: 'declined', reason: 'Card declined (test amount ending in 13 cents)' };
    const t: FakeTxn = {
      // Unique across restarts, so a new adapter never hands out an id another order already holds.
      transactionId: `fake_${randomUUID()}`,
      amountCents: req.amountCents,
      feeCents: FAKE_FEE(req.amountCents),
      at: this.clock().toISOString(),
      reference: req.reference,
      refunds: [],
    };
    this.byKey.set(req.idempotencyKey, t);
    this.byId.set(t.transactionId, t);
    return { status: 'approved', transactionId: t.transactionId, amountCents: t.amountCents, feeCents: t.feeCents, at: t.at };
  }

  async refund(input: unknown): Promise<RefundResultT> {
    const req = RefundRequest.parse(input);
    const seen = this.refundKeys.get(req.idempotencyKey);
    if (seen) return seen;
    const t = this.byId.get(req.transactionId);
    let out: RefundResultT;
    if (!t || t.voided) out = { status: 'failed', reason: 'No such payment' };
    else {
      const left = t.amountCents - t.refunds.reduce((n, r) => n + r.amountCents, 0);
      if (req.amountCents > left) out = { status: 'failed', reason: 'More than is left on the payment' };
      else {
        const r = { refundId: `${t.transactionId}_r${t.refunds.length + 1}`, amountCents: req.amountCents, at: this.clock().toISOString() };
        t.refunds.push(r);
        out = { status: 'refunded', ...r };
      }
    }
    this.refundKeys.set(req.idempotencyKey, out);
    return out;
  }

  async void(transactionId: string): Promise<void> {
    const t = this.byId.get(transactionId);
    if (t) t.voided = true;
  }

  /** Every approved, unvoided payment and refund on that UTC day, as one batch. */
  async getSettlement(businessDate: string): Promise<SettlementT> {
    const txns: SettlementT['batches'][number]['transactions'] = [];
    for (const t of this.byId.values()) {
      if (t.voided) continue;
      if (t.at.slice(0, 10) === businessDate) txns.push({ transactionId: t.transactionId, kind: 'sale', amountCents: t.amountCents, feeCents: t.feeCents, at: t.at, reference: t.reference });
      for (const r of t.refunds) if (r.at.slice(0, 10) === businessDate) txns.push({ transactionId: r.refundId, kind: 'refund', amountCents: -r.amountCents, feeCents: 0, at: r.at, reference: t.reference });
    }
    if (txns.length === 0) return { businessDate, batches: [] };
    const gross = txns.reduce((n, t) => n + t.amountCents, 0);
    const fees = txns.reduce((n, t) => n + t.feeCents, 0);
    return {
      businessDate,
      batches: [{ batchId: `fake_batch_${businessDate}`, businessDate, count: txns.length, grossCents: gross, feeCents: fees, netCents: gross - fees, transactions: txns }],
    };
  }
}
