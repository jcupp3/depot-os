// The one typed door from the browser to the server (ADR-0004). UI code never calls fetch for the API itself.
// Every response is checked against the contract, so a server change that breaks the shape fails loudly here.
import { z } from 'zod';
import {
  ApiError,
  AuditResponse,
  BackupsResponse,
  CommandResponse,
  HeadResponse,
  HealthResponse,
  SessionResponse,
  StateResponse,
  type AuditResponseT,
  type BackupsResponseT,
  type ClientCommandInput,
  type ClientCommandName,
  type CommandResponseT,
  type HealthResponseT,
  type SessionResponseT,
} from '../contract';
import type { LedgerState } from '../ledger';

export class ApiClientError extends Error {
  constructor(
    public code: string,
    public status: number,
    message: string,
    public issues?: { path: string; message: string }[],
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

export interface ApiClientOptions {
  /** Defaults to the same site the page came from. */
  baseUrl?: string;
  fetch?: typeof fetch;
  /** Makes a fresh idempotency key per user action. */
  newKey?: () => string;
}

export interface ApiClient {
  health(): Promise<HealthResponseT>;
  session(): Promise<SessionResponseT>;
  signIn(pin: string): Promise<SessionResponseT>;
  signOut(): Promise<SessionResponseT>;
  state(): Promise<{ version: number; state: LedgerState }>;
  /** The ledger's version now, to tell whether another device saved something. */
  head(): Promise<number>;
  /** Who changed what, newest first. Pass the last page's `next` to read older changes. */
  audit(before?: number | null): Promise<AuditResponseT>;
  backups(): Promise<BackupsResponseT>;
  takeBackup(): Promise<BackupsResponseT>;
  /** Run a command. Pass the same key to retry safely after a dropped connection. */
  command<K extends ClientCommandName>(name: K, input: ClientCommandInput<K>, idempotencyKey?: string): Promise<CommandResponseT>;
}

const randomKey = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `k-${Date.now()}-${Math.random().toString(36).slice(2)}`);

export function createApiClient(opts: ApiClientOptions = {}): ApiClient {
  const base = opts.baseUrl ?? '';
  const doFetch = opts.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const newKey = opts.newKey ?? randomKey;

  async function call<T>(schema: z.ZodType<T>, path: string, init?: { method?: string; body?: unknown }): Promise<T> {
    let res: Response;
    try {
      res = await doFetch(`${base}${path}`, {
        method: init?.method ?? 'GET',
        credentials: 'same-origin',
        headers: init?.body === undefined ? undefined : { 'content-type': 'application/json' },
        body: init?.body === undefined ? undefined : JSON.stringify(init.body),
      });
    } catch {
      throw new ApiClientError('offline', 0, "Can't reach the server. Check the wifi and try again.");
    }
    const body: unknown = await res.json().catch(() => undefined);
    if (!res.ok) {
      const err = ApiError.safeParse(body);
      if (err.success) throw new ApiClientError(err.data.error.code, res.status, err.data.error.message, err.data.error.issues);
      throw new ApiClientError('internal', res.status, `The server answered ${res.status}`);
    }
    const ok = schema.safeParse(body);
    if (!ok.success) throw new ApiClientError('internal', res.status, `Unexpected answer from ${path}`);
    return ok.data;
  }

  return {
    health: () => call(HealthResponse, '/api/health'),
    session: () => call(SessionResponse, '/api/session'),
    signIn: (pin) => call(SessionResponse, '/api/session', { method: 'POST', body: { pin } }),
    signOut: () => call(SessionResponse, '/api/session', { method: 'DELETE' }),
    state: async () => {
      const r = await call(StateResponse, '/api/state');
      return { version: r.version, state: r.state as unknown as LedgerState };
    },
    head: async () => (await call(HeadResponse, '/api/head')).version,
    audit: (before) => call(AuditResponse, before == null ? '/api/audit' : `/api/audit?before=${before}`),
    backups: () => call(BackupsResponse, '/api/backups'),
    takeBackup: () => call(BackupsResponse, '/api/backups', { method: 'POST' }),
    command: (name, input, idempotencyKey) => call(CommandResponse, `/api/commands/${encodeURIComponent(name)}`, { method: 'POST', body: { idempotencyKey: idempotencyKey ?? newKey(), input } }),
  };
}
