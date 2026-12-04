// The payments adapter's inputs and outputs (docs/adr/0007-payments-adapter.md). Money in cents.
import { z } from 'zod';
import { Id, IsoDate, IsoDateTime, NonNegCents, NonNegInt, PosInt } from './primitives';

export const ChargeRequest = z.object({
  amountCents: PosInt,
  /** The order number, sent to North as the invoice reference. */
  reference: z.string().min(1),
  /** Same key, same charge: a retry never charges twice. */
  idempotencyKey: z.string().min(8),
  channel: z.enum(['counter', 'web']),
});

export const ChargeResult = z.discriminatedUnion('status', [
  z.object({ status: z.literal('approved'), transactionId: z.string().min(1), amountCents: PosInt, feeCents: NonNegCents.optional(), at: IsoDateTime }),
  z.object({ status: z.literal('declined'), reason: z.string() }),
]);

export const RefundRequest = z.object({ transactionId: z.string().min(1), amountCents: PosInt, idempotencyKey: z.string().min(8) });
export const RefundResult = z.discriminatedUnion('status', [
  z.object({ status: z.literal('refunded'), refundId: z.string().min(1), amountCents: PosInt, at: IsoDateTime }),
  z.object({ status: z.literal('failed'), reason: z.string() }),
]);

export const SettlementTxn = z.object({
  transactionId: z.string(),
  kind: z.enum(['sale', 'refund']),
  /** Positive for a sale, negative for a refund. */
  amountCents: z.number().int(),
  feeCents: z.number().int(),
  at: IsoDateTime,
  reference: z.string().optional(),
});

/** One deposit from North: the card sales of a business day, less fees. */
export const SettlementBatch = z.object({
  batchId: Id,
  businessDate: IsoDate,
  depositDate: IsoDate.optional(),
  count: NonNegInt,
  grossCents: z.number().int(),
  feeCents: z.number().int(),
  netCents: z.number().int(),
  transactions: z.array(SettlementTxn),
});

export const Settlement = z.object({ businessDate: IsoDate, batches: z.array(SettlementBatch) });

export type ChargeRequestT = z.infer<typeof ChargeRequest>;
export type ChargeResultT = z.infer<typeof ChargeResult>;
export type RefundRequestT = z.infer<typeof RefundRequest>;
export type RefundResultT = z.infer<typeof RefundResult>;
export type SettlementT = z.infer<typeof Settlement>;
