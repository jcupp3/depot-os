// Requests and responses of the HTTP API. The server checks every request against these; the API client
// (src/api) checks every response. OpenAPI is generated from them (server/openapi.ts).
import { z } from 'zod';
import { NonNegInt } from './primitives';

export const ApiErrorCode = z.enum(['invalid', 'not_found', 'oversell', 'already_returned', 'bad_state', 'unauthorized', 'forbidden', 'conflict', 'payment_declined', 'unavailable', 'internal']);

export const ApiError = z.object({
  error: z.object({ code: ApiErrorCode, message: z.string(), issues: z.array(z.object({ path: z.string(), message: z.string() })).optional() }),
});

export const HealthResponse = z.object({
  status: z.literal('ok'),
  version: z.string(),
  database: z.enum(['ok', 'down', 'not_configured']),
  migrations: z.enum(['current', 'pending', 'unknown']),
  payments: z.enum(['fake', 'north_sandbox']),
  time: z.string(),
});

export const CommandRequest = z.object({
  /** A fresh random key per user action. Sending the same key again returns the first answer and changes nothing. */
  idempotencyKey: z.string().min(8).max(100),
  input: z.unknown(),
});

export const CommandResponse = z.object({
  version: NonNegInt,
  result: z.record(z.string(), z.union([z.string(), z.boolean()])),
  /** True when this key was seen before and the stored answer was returned. */
  replayed: z.boolean(),
});

const Rec = z.record(z.string(), z.unknown());
const Obj = z.looseObject({});
/** The parts of the ledger every screen reads. A state missing one of them is refused, not shown half-empty. */
const LedgerShape = z.looseObject({
  version: z.literal(1),
  seq: NonNegInt,
  products: Rec, batches: Rec, stock: Rec, shows: Rec, orders: Rec, returns: Rec,
  adjustments: z.array(z.unknown()), seenExternalIds: Rec, channelHealth: Rec, wants: z.array(z.unknown()),
  marketing: Obj, slabBuyers: Obj, log: z.array(z.unknown()), comps: Rec, customers: Rec,
  trades: Rec, grading: Rec, assist: Obj, membership: Obj, buyRates: Obj, buyLots: Rec, giftCards: Rec,
  layaways: Rec, consignment: Obj, policies: Obj, staff: z.looseObject({ members: Rec }), events: Rec, drops: Obj,
});

export const StateResponse = z.object({
  version: NonNegInt,
  /** The ledger state, as src/ledger/types.ts describes it (PIN hashes removed). */
  state: LedgerShape,
});

export const HeadResponse = z.object({ version: NonNegInt });

export const SignInRequest = z.object({ pin: z.string().regex(/^\d{4,8}$/) });
export const SessionResponse = z.object({ staff: z.object({ id: z.string(), name: z.string(), role: z.enum(['owner', 'manager', 'clerk']) }).nullable() });

export type ApiErrorT = z.infer<typeof ApiError>;
export type HealthResponseT = z.infer<typeof HealthResponse>;
export type CommandResponseT = z.infer<typeof CommandResponse>;
export type HeadResponseT = z.infer<typeof HeadResponse>;
export type StateResponseT = z.infer<typeof StateResponse>;
export type SessionResponseT = z.infer<typeof SessionResponse>;
