// Client commands to ledger commands. Most map one to one. Two take a card payment first, through the payments
// adapter, so the card result never comes from the browser (ADR-0007):
//   order.pay with rest on North: charge what is due, then record it (a mismatch voids the charge).
//   lounge.join: start the join, charge the dues, then finish it, or cancel it on a decline.
import { z } from 'zod';
import { clientCommandInputs, MANAGER_COMMANDS, PUBLIC_COMMANDS, isClientCommand, type ClientCommandInput, type ClientCommandName } from '../src/contract';
import { orderTotal, restDue, type Command, type LedgerState } from '../src/ledger';
import type { Executed, LedgerStore, Replay } from './ledgerStore';
import type { PaymentsAdapter } from './payments/adapter';

export class ApiFailure extends Error {
  constructor(
    public code: 'invalid' | 'not_found' | 'unauthorized' | 'forbidden' | 'payment_declined' | 'unavailable' | 'conflict',
    public status: 400 | 401 | 402 | 403 | 404 | 409 | 503,
    message: string,
    public issues?: { path: string; message: string }[],
  ) {
    super(message);
    this.name = 'ApiFailure';
  }
}

export interface Actor {
  staffId: string;
  role: 'owner' | 'manager' | 'clerk';
}

export interface CommandDeps {
  store: LedgerStore;
  payments: PaymentsAdapter;
  clock: () => Date;
}

export function parseInput<K extends ClientCommandName>(name: K, raw: unknown): ClientCommandInput<K> {
  const r = (clientCommandInputs[name] as z.ZodType).safeParse(raw);
  if (!r.success) {
    throw new ApiFailure('invalid', 400, `That ${name} request isn't valid`, r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
  }
  return r.data as ClientCommandInput<K>;
}

/** Who may run what: shoppers only the public commands, managers and owners the money commands. */
export function authorize(name: ClientCommandName, actor: Actor | null) {
  if (PUBLIC_COMMANDS.includes(name)) return;
  if (!actor) throw new ApiFailure('unauthorized', 401, 'Sign in with your staff PIN first');
  if (MANAGER_COMMANDS.includes(name) && actor.role === 'clerk') throw new ApiFailure('forbidden', 403, 'A manager or the owner does that');
}

export async function handleCommand(deps: CommandDeps, rawName: string, rawInput: unknown, key: string, actor: Actor | null): Promise<Executed> {
  if (!isClientCommand(rawName)) throw new ApiFailure('not_found', 404, `No command called ${rawName}`);
  const name = rawName;
  authorize(name, actor);
  const input = parseInput(name, rawInput);
  const at = () => deps.clock().toISOString();
  const ctx = () => ({ at: at(), by: PUBLIC_COMMANDS.includes(name) ? undefined : actor?.staffId });
  const run = (cmd: Command, k = key) => deps.store.execute(cmd, ctx(), k);

  if (name === 'order.pay') return payOrder(deps, input as ClientCommandInput<'order.pay'>, key, run, actor?.staffId);
  if (name === 'lounge.join') return joinLounge(deps, input as ClientCommandInput<'lounge.join'>, key, run);
  if (name === 'order.create') {
    const o = input as ClientCommandInput<'order.create'>;
    // The ledger checks these too; the server answers 403 before any work.
    if ((o.override || o.taxExempt !== undefined) && actor?.role === 'clerk') throw new ApiFailure('forbidden', 403, o.override ? 'A manager or the owner sells a box held for a show' : 'A manager or the owner rings up a sale with no tax');
  }
  // Every other client command has the same name and input as its ledger command (locked by conformance.test.ts).
  return run({ name, input } as Command);
}

type Run = (cmd: Command, key?: string) => Promise<Executed>;

async function payOrder(deps: CommandDeps, input: ClientCommandInput<'order.pay'>, key: string, run: Run, by: string | undefined): Promise<Executed> {
  // A retry with the same key gets the stored answer before anything is charged, even after a restart.
  const before = await deps.store.lookup({ name: 'order.pay' }, { by }, key);
  if (before) {
    if ((before.input as { orderId?: string } | null)?.orderId !== input.orderId) throw new ApiFailure('conflict', 409, 'That idempotency key was already used for another order');
    return strip(before);
  }
  const { state } = await deps.store.read();
  const order = state.orders[input.orderId];
  if (!order) throw new ApiFailure('not_found', 404, 'No such order');
  // A paid or cancelled order takes no more money: refuse before any card, gift card or credit is touched.
  if (order.status !== 'awaiting_payment') throw new ApiFailure('conflict', 409, order.status === 'paid' ? `Order ${order.number} is already paid` : `Order ${order.number} is ${order.status}`);
  if (input.rest?.processor !== 'north') return run({ name: 'order.pay', input: { ...input, rest: input.rest && { processor: 'cash' } } });
  const due = restDue(state, input);
  if (due <= 0) return run({ name: 'order.pay', input: { ...input, rest: undefined } });
  const charged = await deps.payments.charge({ amountCents: due, reference: order.number, idempotencyKey: key, channel: order.channel === 'web' ? 'web' : 'counter' });
  if (charged.status === 'declined') throw new ApiFailure('payment_declined', 402, charged.reason);
  try {
    return await run({
      name: 'order.pay',
      input: { ...input, rest: { processor: 'north', transactionId: charged.transactionId, feeCents: charged.feeCents }, expectRestCents: charged.amountCents },
    });
  } catch (e) {
    await deps.payments.void(charged.transactionId).catch((ve: unknown) => console.error(`Could not void ${charged.transactionId}:`, ve));
    throw e;
  }
}

const strip = (r: Replay): Executed => ({ version: r.version, result: r.result, replayed: true });

async function joinLounge(deps: CommandDeps, input: ClientCommandInput<'lounge.join'>, key: string, run: Run): Promise<Executed> {
  const started = await run({ name: 'lounge.startJoin', input }, `${key}:start`);
  const orderId = String(started.result.orderId);
  const customerId = String(started.result.customerId);
  // Already finished with this key: answer with the finish, not the start.
  const finished = await deps.store.lookup({ name: 'lounge.finishJoin' }, { by: undefined }, `${key}:finish`);
  if (finished) return { ...strip(finished), result: { orderId, customerId } };
  const { state }: { state: LedgerState } = await deps.store.read();
  const order = state.orders[orderId];
  if (!order) throw new ApiFailure('conflict', 409, 'The join order is missing');
  if (order.status !== 'awaiting_payment') throw new ApiFailure('conflict', 409, `That join is ${order.status === 'paid' ? 'already paid' : order.status}`);
  const charged = await deps.payments.charge({ amountCents: orderTotal(order), reference: order.number, idempotencyKey: key, channel: 'web' });
  if (charged.status === 'declined') {
    await run({ name: 'lounge.cancelJoin', input: { orderId } }, `${key}:cancel`);
    throw new ApiFailure('payment_declined', 402, charged.reason);
  }
  try {
    const done = await run(
      { name: 'lounge.finishJoin', input: { orderId, customerId, amountCents: charged.amountCents, feeCents: charged.feeCents ?? 0, transactionId: charged.transactionId } },
      `${key}:finish`,
    );
    return { ...done, result: { orderId, customerId } };
  } catch (e) {
    await deps.payments.void(charged.transactionId).catch((ve: unknown) => console.error(`Could not void ${charged.transactionId}:`, ve));
    throw e;
  }
}
