// The shared ledger's server side (ADR-0010): replay the calls a screen recorded, with the server's own checks.
// Pure: the server runs this inside the 'ledger.apply' command, so the journal can replay it too.
import { decodeArgs, notePerm, stateOf, type RecordedCall } from './recorder';
import { WRITES } from './recorded';
import { can, guarded as checkPerm, PERM_LABEL, type Perm } from './staff';
import { LedgerError, type LedgerState } from './types';

export interface ApplyInput {
  /** The version the browser's copy was at. The server refuses the change if another device saved first. */
  baseVersion: number;
  calls: RecordedCall[];
  perms: Perm[];
}

/** Steps that never go through the shared ledger, with what to do instead. */
export const NOT_SHARED: Record<string, string> = {
  signIn: 'Sign in with your PIN on the sign-in screen.',
  signOut: 'Use Sign out at the top of the back office.',
  addStaff: 'The owner adds staff with a PIN on the server (cli add-staff).',
  addCrmSample: 'Sample data stays in the demo.',
  addDropSample: 'Sample data stays in the demo.',
  startJoin: 'Lounge sign-ups go through the Lounge page.',
  finishJoin: 'Lounge sign-ups go through the Lounge page.',
  cancelJoin: 'Lounge sign-ups go through the Lounge page.',
};

/** Who may make each change on the shared ledger. Anything not listed needs 'sell', which every staff role has. */
export const WRITE_PERMS: Record<string, Perm> = {
  setShelfPrice: 'reprice',
  recordReturn: 'refund',
  cancelEntry: 'refund',
  approveCampaign: 'send_marketing',
  cancelCampaign: 'send_marketing',
  setFlowOn: 'send_marketing',
  approveFlow: 'send_marketing',
  editFlow: 'send_marketing',
  saveMarketingPolicy: 'set_policies',
  saveProgram: 'set_policies',
  savePlan: 'set_policies',
  saveTax: 'set_policies',
  saveCrmSettings: 'set_policies',
  savePolicies: 'set_policies',
  setFloat: 'set_policies',
  createEvent: 'run_events',
  updateEvent: 'run_events',
  cancelEvent: 'run_events',
  payPrizes: 'run_events',
  voidGiftCard: 'void_gift',
  cancelLayaway: 'cancel_layaway',
  payConsignor: 'pay_consignor',
  saveRates: 'set_rates',
  saveTier: 'set_rates',
  mergeCustomers: 'adjust_credit',
  adjustCredit: 'adjust_credit',
  importBankLines: 'keep_books',
  applySettlementFees: 'keep_books',
  importWhatnot: 'close_day',
  importItems: 'keep_books',
  importCustomers: 'adjust_credit',
  importGiftCards: 'keep_books',
  setOpeningChecking: 'keep_books',
  tagBankLine: 'keep_books',
  untagBankLine: 'keep_books',
  addExpense: 'keep_books',
  removeExpense: 'keep_books',
  closeMonth: 'keep_books',
  reopenMonth: 'keep_books',
  closeDay: 'close_day',
  setRole: 'manage_staff',
  buyCard: 'buy_cards',
  createLot: 'buy_cards',
  updateLot: 'buy_cards',
  receiveLot: 'buy_cards',
  tradeToLot: 'buy_cards',
};

const MONEY_KEYS = new Set(['processor', 'soldVia', 'to', 'method', 'refundTo', 'rest']);

/** Card money (or the demo's pretend card) recorded by hand would put a payment in the books that North never took. */
function cardMoney(v: unknown, key?: string): boolean {
  if (typeof v === 'string') return (key === undefined || MONEY_KEYS.has(key)) && (v === 'north' || v === 'test');
  if (Array.isArray(v)) return v.some((x) => cardMoney(x, key));
  if (v && typeof v === 'object') return Object.entries(v).some(([k, x]) => cardMoney(x, k));
  return false;
}

/** Permissions that depend on what a step was asked to do, like selling a held box. */
function argPerm(c: RecordedCall): Perm | undefined {
  const a = (c.args[0] ?? {}) as { override?: unknown; taxExempt?: unknown };
  if (c.fn === 'createOrder' && a.override) return 'override_hold';
  if (c.fn === 'createOrder' && a.taxExempt !== undefined && a.taxExempt !== null) return 'tax_exempt';
  return undefined;
}

export function applyCalls(state: LedgerState, input: ApplyInput): LedgerState {
  if (input.calls.length === 0) throw new LedgerError('invalid', 'Nothing to save');
  const denied = (perm: Perm) => new LedgerError('bad_state', `You can't ${PERM_LABEL[perm].toLowerCase()}. Ask a manager to sign in.`);
  for (const p of input.perms) if (!can(state, p)) throw denied(p);
  let s = state;
  for (const c of input.calls) {
    const f = Object.hasOwn(WRITES, c.fn) ? WRITES[c.fn] : undefined;
    if (!f) throw new LedgerError('invalid', `${c.fn} is not a ledger step`);
    if (NOT_SHARED[c.fn]) throw new LedgerError('bad_state', NOT_SHARED[c.fn]);
    const perm = WRITE_PERMS[c.fn] ?? 'sell';
    if (!can(s, perm)) throw denied(perm);
    const extra = argPerm(c);
    if (extra && !can(s, extra)) throw denied(extra);
    if (cardMoney(c.args)) throw new LedgerError('bad_state', 'Card payments and card refunds go through North. Use Charge on North at the counter.');
    const next = stateOf(f(s, ...decodeArgs(c)));
    if (!next) throw new LedgerError('invalid', `${c.fn} did not return a ledger`);
    s = next;
  }
  return s;
}

/** guarded() for screens: the same check, also written down so the server checks it again on the shared ledger. */
export function guarded(perm: Perm, f: (s: LedgerState) => LedgerState): (s: LedgerState) => LedgerState {
  const g = checkPerm(perm, f);
  return (s) => {
    notePerm(s, perm);
    return g(s);
  };
}
