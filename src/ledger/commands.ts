// The command catalog: every write the shop can make, as a named command with plain data.
// The browser (demo, local mode) and the server run the same runCommand, so a rule lives in one place.
// The caller supplies the clock and the actor; inputs never carry `at`. See docs/adr/0004 and 0006.
import { createLot, receiveLot, tradeToLot, updateLot, type LotPatch } from './bulk';
import { addProduct, cancelOrder, createOrder, createShow, receiveBatch, releaseShow, reserveForShow, orderTotal, setShelfPrice, type AddProductInput, type CreateOrderInput, type ReceiveInput } from './ledger';
import { cancelJoin, finishJoin, startJoin } from './joinOnline';
import { buyCard, type BuyCardInput } from './singles';
import { addStaff, can, closeDay, setFloat } from './staff';
import { payOrder, type PayInput } from './storeMoney';
import { requestTrade, type TradeInput } from './trades';
import { applyCalls, type ApplyInput } from './shared';
import { LedgerError, type LedgerState } from './types';

type NoAt<T> = Omit<T, 'at'>;

/** Every command and its input. Inputs are plain JSON. */
export interface CommandInputs {
  'product.add': NoAt<AddProductInput>;
  'product.setPrice': { productId: string; cents: number };
  'stock.receive': NoAt<ReceiveInput>;
  'order.create': NoAt<CreateOrderInput>;
  /** With expectRestCents, the command fails unless exactly that much is left for card or cash, so a charge taken first always matches. */
  'order.pay': NoAt<PayInput> & { expectRestCents?: number };
  'order.cancel': { orderId: string; reason?: string };
  'trade.request': NoAt<TradeInput>;
  'lot.create': { seller?: string; customerId?: string; payout: 'cash' | 'credit' };
  'lot.fromTrade': { tradeId: string };
  'lot.update': { lotId: string; patch: LotPatch };
  'lot.receive': { lotId: string };
  'card.buy': NoAt<BuyCardInput>;
  'show.create': { name: string; date: string; account?: string };
  'show.reserve': { showId: string; productId: string; qty: number };
  'show.release': { showId: string; confirmedSealed: Record<string, number> };
  'lounge.startJoin': { name: string; contact?: string };
  'lounge.finishJoin': { orderId: string; customerId: string; amountCents: number; feeCents: number; transactionId?: string };
  'lounge.cancelJoin': { orderId: string };
  'day.close': { date: string; countedCashCents: number; note?: string };
  'day.setFloat': { cents: number };
  /** Server and setup scripts only: never a client command. The real PIN is kept by the server, not here. */
  'staff.add': { name: string; role: 'owner' | 'manager' | 'clerk'; pin: string };
  /** The shared ledger (ADR-0010): steps a screen recorded, replayed here with the server's own checks. */
  'ledger.apply': ApplyInput;
}

export type CommandName = keyof CommandInputs;
export type Command = { [K in CommandName]: { name: K; input: CommandInputs[K] } }[CommandName];

/** Ids a command made, so the caller can open what it just created. */
export type CommandResult = Record<string, string | boolean>;

export interface CommandContext {
  /** The time the command happens, ISO 8601. The server's clock, or the browser's in demo mode. */
  at: string;
  /** Staff id of who is acting. Set by the server from the session; left out in demo mode, where the PIN sign-in decides. */
  by?: string;
}

export interface CommandOutcome {
  state: LedgerState;
  result: CommandResult;
}

export const COMMAND_NAMES = [
  'product.add', 'product.setPrice', 'stock.receive',
  'order.create', 'order.pay', 'order.cancel',
  'trade.request', 'lot.create', 'lot.fromTrade', 'lot.update', 'lot.receive', 'card.buy',
  'show.create', 'show.reserve', 'show.release',
  'lounge.startJoin', 'lounge.finishJoin', 'lounge.cancelJoin',
  'day.close', 'day.setFloat', 'staff.add', 'ledger.apply',
] as const satisfies readonly CommandName[];

/** What is left for card or cash on an order after the gift card and store credit in a payment. */
export function restDue(s: LedgerState, pay: Pick<PayInput, 'orderId' | 'gift' | 'credit'>): number {
  const o = s.orders[pay.orderId];
  if (!o) throw new LedgerError('not_found', 'No such order');
  return orderTotal(o) - (pay.gift?.cents ?? 0) - (pay.credit?.cents ?? 0);
}

function exec(s: LedgerState, cmd: Command, at: string): CommandOutcome {
  switch (cmd.name) {
    case 'product.add': {
      const r = addProduct(s, { ...cmd.input, at });
      return { state: r.state, result: { productId: r.productId } };
    }
    case 'product.setPrice':
      return { state: setShelfPrice(s, cmd.input.productId, cmd.input.cents, at), result: {} };
    case 'stock.receive': {
      const r = receiveBatch(s, { ...cmd.input, at });
      return { state: r.state, result: { batchId: r.batchId } };
    }
    case 'order.create': {
      // Selling a held box and selling with no tax are permissions of their own, not just of ringing up.
      if (cmd.input.override && !can(s, 'override_hold')) throw new LedgerError('bad_state', 'A manager or the owner sells a box held for a show');
      if (cmd.input.taxExempt !== undefined && !can(s, 'tax_exempt')) throw new LedgerError('bad_state', 'A manager or the owner rings up a sale with no tax');
      const r = createOrder(s, { ...cmd.input, at });
      return { state: r.state, result: { orderId: r.orderId, duplicate: r.duplicate } };
    }
    case 'order.pay': {
      const { expectRestCents, ...pay } = cmd.input;
      if (expectRestCents !== undefined && restDue(s, pay) !== expectRestCents) throw new LedgerError('bad_state', 'The amount due changed while paying. Check the sale and try again.');
      return { state: payOrder(s, { ...pay, at }), result: {} };
    }
    case 'order.cancel':
      return { state: cancelOrder(s, cmd.input.orderId, at, cmd.input.reason), result: {} };
    case 'trade.request': {
      const r = requestTrade(s, { ...cmd.input, at });
      return { state: r.state, result: { tradeId: r.tradeId } };
    }
    case 'lot.create': {
      const r = createLot(s, { ...cmd.input, at });
      return { state: r.state, result: { lotId: r.lotId } };
    }
    case 'lot.fromTrade': {
      const r = tradeToLot(s, cmd.input.tradeId, at);
      return { state: r.state, result: { lotId: r.lotId } };
    }
    case 'lot.update':
      return { state: updateLot(s, cmd.input.lotId, cmd.input.patch), result: {} };
    case 'lot.receive':
      return { state: receiveLot(s, cmd.input.lotId, at), result: {} };
    case 'card.buy': {
      const r = buyCard(s, { ...cmd.input, at });
      return { state: r.state, result: { productId: r.productId } };
    }
    case 'show.create': {
      const r = createShow(s, cmd.input.name, cmd.input.date, at, cmd.input.account);
      return { state: r.state, result: { showId: r.showId } };
    }
    case 'show.reserve':
      return { state: reserveForShow(s, cmd.input.showId, cmd.input.productId, cmd.input.qty, at), result: {} };
    case 'show.release':
      return { state: releaseShow(s, cmd.input.showId, at, cmd.input.confirmedSealed), result: {} };
    case 'lounge.startJoin': {
      const r = startJoin(s, { ...cmd.input, at });
      return { state: r.state, result: { customerId: r.customerId, orderId: r.orderId } };
    }
    case 'lounge.finishJoin':
      return { state: finishJoin(s, { ...cmd.input, at }), result: {} };
    case 'lounge.cancelJoin':
      return { state: cancelJoin(s, cmd.input.orderId, at), result: {} };
    case 'day.close':
      return { state: closeDay(s, { ...cmd.input, at }), result: {} };
    case 'day.setFloat':
      return { state: setFloat(s, cmd.input.cents, at), result: {} };
    case 'staff.add': {
      const r = addStaff(s, { ...cmd.input, at });
      return { state: r.state, result: { staffId: r.staffId } };
    }
    case 'ledger.apply':
      return { state: applyCalls(s, cmd.input), result: { steps: String(cmd.input.calls.length) } };
  }
}

/**
 * Run one command. Pure: returns a new state and leaves the old one untouched.
 * With ctx.by, that staff member is on shift for this command only, so the ledger's role checks apply to them.
 */
export function runCommand(state: LedgerState, cmd: Command, ctx: CommandContext): CommandOutcome {
  if (!(COMMAND_NAMES as readonly string[]).includes(cmd.name)) throw new LedgerError('invalid', `Unknown command ${String(cmd.name)}`);
  if (ctx.by === undefined) return exec(state, cmd, ctx.at);
  const staff = state.staff.members[ctx.by];
  if (!staff || !staff.active) throw new LedgerError('bad_state', 'That staff member is not on the staff list');
  const before = state.staff.onShift;
  const out = exec({ ...state, staff: { ...state.staff, onShift: ctx.by } }, cmd, ctx.at);
  const staffBook = { ...out.state.staff };
  if (before === undefined) delete staffBook.onShift;
  else staffBook.onShift = before;
  return { state: { ...out.state, staff: staffBook }, result: out.result };
}
