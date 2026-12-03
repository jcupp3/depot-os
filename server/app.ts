// The HTTP app, built from injected parts so tests call app.request() with no port and no network (ADR-0008).
import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { CommandRequest, SignInRequest, type AuditResponseT, type BackupsResponseT, type HealthResponseT, type SessionResponseT } from '../src/contract';
import { LedgerError, type LedgerState } from '../src/ledger';
import { FailureLimiter, SESSION_HOURS, type AuthStore } from './auth';
import { KEEP_BACKUPS, type BackupStore } from './backups';
import { ApiFailure, handleCommand, type Actor } from './commands';
import type { Config } from './config';
import { migrationState } from './db/migrate';
import type { Db } from './db/pool';
import { ConflictError, StaleError, type LedgerStore } from './ledgerStore';
import { openApiDocument } from './openapi';
import type { PaymentsAdapter } from './payments/adapter';
import { staticSite } from './static';

export interface AppDeps {
  config: Config;
  clock: () => Date;
  payments: PaymentsAdapter;
  /** Missing when there is no database: the site still serves, the API answers 503. */
  store?: LedgerStore;
  backups?: BackupStore;
  auth?: AuthStore;
  db?: Db;
  limiter?: FailureLimiter;
}

const COOKIE = 'depot_session';
const LEDGER_STATUS: Record<LedgerError['code'], 400 | 404 | 409> = { invalid: 400, not_found: 404, oversell: 409, already_returned: 409, bad_state: 409 };

/** The ledger without anything that must stay on the server. */
export function publicState(s: LedgerState): LedgerState {
  const members = Object.fromEntries(Object.entries(s.staff.members).map(([id, m]) => [id, { ...m, pinHash: '' }]));
  const staff = { ...s.staff, members };
  delete staff.onShift;
  return { ...s, staff };
}

function clientKey(c: Context): string {
  const fwd = c.req.header('x-forwarded-for');
  // Railway's edge appends the caller's address last; earlier entries can be forged.
  return fwd ? fwd.split(',').pop()!.trim() : 'direct';
}

export function createApp(deps: AppDeps) {
  const { config, clock, payments, store, backups, auth, db } = deps;
  const limiter = deps.limiter ?? new FailureLimiter();
  const everyone = new FailureLimiter(50);
  const site = staticSite(config.staticDir, !config.allowIndexing);
  const app = new Hono();

  app.use('*', async (c, next) => {
    await next();
    c.header('x-content-type-options', 'nosniff');
    c.header('referrer-policy', 'strict-origin-when-cross-origin');
    c.header('x-frame-options', 'DENY');
  });

  // Writes must come from this site. SameSite=Strict cookies do most of this; the Origin check covers the rest.
  app.use('/api/*', async (c, next) => {
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
      const origin = c.req.header('origin');
      if (origin) {
        let host = '';
        try {
          host = new URL(origin).host;
        } catch {
          /* bad origin */
        }
        if (host !== c.req.header('host')) throw new ApiFailure('forbidden', 403, 'Requests must come from the Depot OS site');
      }
    }
    await next();
  });

  app.onError((e, c) => {
    if (e instanceof ApiFailure) return c.json({ error: { code: e.code, message: e.message, issues: e.issues } }, e.status);
    if (e instanceof LedgerError) return c.json({ error: { code: e.code, message: e.message } }, LEDGER_STATUS[e.code] ?? 400);
    if (e instanceof StaleError) return c.json({ error: { code: 'stale', message: e.message } }, 409);
    if (e instanceof ConflictError) return c.json({ error: { code: 'conflict', message: e.message } }, 409);
    if (e instanceof SyntaxError) return c.json({ error: { code: 'invalid', message: 'The request body is not valid JSON' } }, 400);
    console.error(e);
    return c.json({ error: { code: 'internal', message: 'Something went wrong on the server. It has been logged.' } }, 500);
  });

  const need = <T>(x: T | undefined): T => {
    if (!x) throw new ApiFailure('unavailable', 503, 'The server has no database yet, so only the demo site is running');
    return x;
  };

  async function actorOf(c: Context): Promise<Actor | null> {
    if (!auth || !store) return null;
    const token = getCookie(c, COOKIE);
    if (!token) return null;
    const staffId = await auth.staffForSession(token, clock());
    if (!staffId) return null;
    const m = (await store.read()).state.staff.members[staffId];
    return m?.active ? { staffId, role: m.role } : null;
  }

  /** The signed-in staff member, if their role is one of these. */
  async function requireRole(c: Context, roles: Actor['role'][], what: string): Promise<Actor> {
    const a = await actorOf(c);
    if (!a) throw new ApiFailure('unauthorized', 401, 'Sign in with your staff PIN first');
    if (!roles.includes(a.role)) throw new ApiFailure('forbidden', 403, `Only ${roles.includes('manager') ? 'the owner or a manager' : 'the owner'} can ${what}`);
    return a;
  }

  const fileName = (when: string, version: number) => `depot-ledger-${when.slice(0, 10)}-v${version}.json`;
  function ledgerFile(c: Context, takenAt: string, version: number, state: LedgerState) {
    c.header('content-disposition', `attachment; filename="${fileName(takenAt, version)}"`);
    c.header('cache-control', 'no-store');
    return c.json({ app: 'depot-os', kind: 'ledger', takenAt, version, state: publicState(state) });
  }

  async function sessionBody(actor: Actor | null): Promise<SessionResponseT> {
    if (!actor || !store) return { staff: null };
    const m = (await store.read()).state.staff.members[actor.staffId];
    return { staff: { id: m.id, name: m.name, role: m.role } };
  }

  // ---------------------------------------------------------------- health

  app.get('/healthz', (c) => c.text('ok'));

  async function databaseStatus(): Promise<{ database: HealthResponseT['database']; migrations: HealthResponseT['migrations'] }> {
    if (!db) return { database: 'not_configured', migrations: 'unknown' };
    try {
      await db.query('SELECT 1');
    } catch {
      return { database: 'down', migrations: 'unknown' };
    }
    return { database: 'ok', migrations: await migrationState(db, config.migrationsDir) };
  }

  app.get('/readyz', async (c) => {
    const s = await databaseStatus();
    const ready = s.database === 'ok' && s.migrations === 'current';
    return c.json({ ready, ...s }, ready ? 200 : 503);
  });

  app.get('/api/health', async (c) => {
    const body: HealthResponseT = { status: 'ok', version: config.version, ...(await databaseStatus()), payments: payments.provider, time: clock().toISOString() };
    return c.json(body);
  });

  app.get('/api/openapi.json', (c) => c.json(openApiDocument(config.version)));

  // ---------------------------------------------------------------- session

  app.get('/api/session', async (c) => c.json(await sessionBody(await actorOf(c))));

  app.post('/api/session', async (c) => {
    const a = need(auth);
    const key = clientKey(c);
    const now = clock().getTime();
    if (limiter.blocked(key, now) || everyone.blocked('all', now)) throw new ApiFailure('forbidden', 403, 'Too many wrong PINs. Wait 15 minutes and try again.');
    const body = SignInRequest.safeParse(await c.req.json());
    const staffId = body.success ? await a.staffForPin(body.data.pin) : null;
    const m = staffId ? (await need(store).read()).state.staff.members[staffId] : undefined;
    if (!m?.active) {
      limiter.fail(key, now);
      everyone.fail('all', now);
      throw new ApiFailure('unauthorized', 401, 'That PIN is not on the staff list');
    }
    limiter.clear(key);
    const token = await a.createSession(m.id, clock());
    setCookie(c, COOKIE, token, { httpOnly: true, sameSite: 'Strict', secure: config.secureCookies, path: '/', maxAge: SESSION_HOURS * 3600 });
    return c.json(await sessionBody({ staffId: m.id, role: m.role }));
  });

  app.delete('/api/session', async (c) => {
    const token = getCookie(c, COOKIE);
    if (token && auth) await auth.revokeSession(token, clock());
    deleteCookie(c, COOKIE, { path: '/' });
    return c.json({ staff: null } satisfies SessionResponseT);
  });

  // ---------------------------------------------------------------- ledger

  app.get('/api/state', async (c) => {
    const s = need(store);
    if (!(await actorOf(c))) throw new ApiFailure('unauthorized', 401, 'Sign in with your staff PIN first');
    const snap = await s.read();
    return c.json({ version: snap.version, state: publicState(snap.state) });
  });

  // Cheap check for screens on other devices: has anything changed since my copy?
  app.get('/api/head', async (c) => {
    const s = need(store);
    if (!(await actorOf(c))) throw new ApiFailure('unauthorized', 401, 'Sign in with your staff PIN first');
    return c.json({ version: (await s.read()).version });
  });

  // ---------------------------------------------------------------- history and backups

  app.get('/api/audit', async (c) => {
    const s = need(store);
    await requireRole(c, ['owner', 'manager'], 'see the history');
    const limit = Math.min(200, Math.max(1, Number(c.req.query('limit') ?? 50) || 50));
    const beforeRaw = c.req.query('before');
    const before = beforeRaw === undefined ? undefined : Number(beforeRaw);
    if (before !== undefined && !(Number.isSafeInteger(before) && before >= 0)) throw new ApiFailure('invalid', 400, 'before must be a version number');
    const [rows, snap] = await Promise.all([s.history({ limit: limit + 1, before }), s.read()]);
    const page = rows.slice(0, limit);
    const names = snap.state.staff.members;
    const body: AuditResponseT = {
      entries: page.map((e) => ({ ...e, staffName: e.staffId ? (names[e.staffId]?.name ?? null) : null })),
      next: rows.length > limit ? page[page.length - 1].version : null,
    };
    return c.json(body);
  });

  app.get('/api/export', async (c) => {
    const s = need(store);
    await requireRole(c, ['owner'], 'download the books');
    const snap = await s.read();
    return ledgerFile(c, clock().toISOString(), snap.version, snap.state);
  });

  app.get('/api/backups', async (c) => {
    const b = need(backups);
    await requireRole(c, ['owner'], 'see backups');
    return c.json({ backups: await b.list(), keep: KEEP_BACKUPS } satisfies BackupsResponseT);
  });

  app.post('/api/backups', async (c) => {
    const b = need(backups);
    await requireRole(c, ['owner'], 'take a backup');
    await b.take(await need(store).read(), 'manual', clock());
    await b.prune(KEEP_BACKUPS);
    return c.json({ backups: await b.list(), keep: KEEP_BACKUPS } satisfies BackupsResponseT);
  });

  app.get('/api/backups/:id', async (c) => {
    const b = need(backups);
    await requireRole(c, ['owner'], 'download a backup');
    const row = await b.get(c.req.param('id'));
    if (!row) throw new ApiFailure('not_found', 404, 'No backup with that number');
    return ledgerFile(c, row.takenAt, row.version, row.state);
  });

  app.post('/api/commands/:name', async (c) => {
    const s = need(store);
    const body = CommandRequest.safeParse(await c.req.json());
    if (!body.success) throw new ApiFailure('invalid', 400, 'A command needs an idempotencyKey and an input', body.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
    const out = await handleCommand({ store: s, payments, clock }, c.req.param('name'), body.data.input, body.data.idempotencyKey, await actorOf(c));
    return c.json(out);
  });

  app.all('/api/*', () => {
    throw new ApiFailure('not_found', 404, 'No such API address');
  });

  // ---------------------------------------------------------------- the site

  app.on(['GET', 'HEAD'], '*', (c) => site(c.req.path, c.req.method === 'HEAD'));
  app.all('*', (c) => c.body(null, 405));

  return app;
}
