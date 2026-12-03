// The one seam between Depot OS and a card processor (ADR-0007). North only; Square is never a payment path.
import type { ChargeRequestT, ChargeResultT, RefundRequestT, RefundResultT, SettlementT } from '../../src/contract';

export interface PaymentsAdapter {
  readonly provider: 'fake' | 'north_sandbox';
  /** Take a card payment. The same idempotency key never charges twice. */
  charge(req: ChargeRequestT): Promise<ChargeResultT>;
  /** Give money back on a settled payment. */
  refund(req: RefundRequestT): Promise<RefundResultT>;
  /** Cancel an approved payment before it settles (used when recording it in the ledger fails). */
  void(transactionId: string): Promise<void>;
  /** What North deposited for a business day, with each transaction. */
  getSettlement(businessDate: string): Promise<SettlementT>;
}
