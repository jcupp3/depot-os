// North, sandbox only (ADR-0007). The calls are not written yet: they wait on North's API docs and sandbox keys,
// which Jeff is getting (docs/mailbox/to-jeff.md). Until then every call fails plainly instead of guessing at an API.
import type { ChargeResultT, RefundResultT, SettlementT } from '../../src/contract';
import type { PaymentsAdapter } from './adapter';

export class NorthPayments implements PaymentsAdapter {
  readonly provider = 'north_sandbox' as const;

  constructor(env: Record<string, string | undefined> = process.env) {
    if (env.NORTH_ENV !== 'sandbox') throw new Error('North runs in its sandbox only (NORTH_ENV=sandbox). See docs/adr/0007-payments-adapter.md.');
  }

  private waiting(): never {
    throw new Error('North sandbox calls are not built yet: waiting on North API docs and sandbox keys (see docs/mailbox/to-jeff.md). Use PAYMENTS_PROVIDER=fake.');
  }

  async charge(): Promise<ChargeResultT> {
    return this.waiting();
  }

  async refund(): Promise<RefundResultT> {
    return this.waiting();
  }

  async void(): Promise<void> {
    return this.waiting();
  }

  async getSettlement(): Promise<SettlementT> {
    return this.waiting();
  }
}
