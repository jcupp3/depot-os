// The HTTP app with in-memory stores and the fake processor: no port, no database, no network.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuditResponse, BackupsResponse, CLIENT_COMMAND_NAMES, CommandResponse, HealthResponse, LedgerFile, type CommandResponseT } from '../src/contract';
import { orderTotal, stockOf, type LedgerState } from '../src/ledger';
import { createApp } from './app';
import { BACKUP_EVERY_MS, backupIfDue, KEEP_BACKUPS, MemoryBackupStore } from './backups';
import { FailureLimiter, MemoryAuthStore, SAMPLE_PINS } from './auth';
import { loadConfig } from './config';
import { MemoryLedgerStore, seedState } from './ledgerStore';
import { seedSamplePins } from './main';
import { FAKE_FEE, FakePayments } from './payments/fake';

const site = mkdtempSync(join(tmpdir(), 'depot-site-'));
writeFileSync(join(site, 'index.html'), '<!doctype html><title>Depot OS</title>');
writeFileSync(join(site, 'robots.txt'), 'User-agent: *\nDisallow: /\n');

const NOW = new Date('2026-12-02T20:00:00.000Z');
// Test-only: read a JSON body without declaring every shape.
// oxlint-disable-next-line typescript/no-explicit-any
const js = async (r: Response | Promise<Response>): Promise<any> => (await r).json();

async function setup() {
  const state = seedState('sample');
  const store = new MemoryLedgerStore(state);
  const auth = new MemoryAuthStore();
  for (const m of Object.values(state.staff.members)) await auth.setPin(m.id, SAMPLE_PINS[m.role]);
  const payments = new FakePayments(() => NOW);
  const config = { ...loadConfig({ STATIC_DIR: site }), version: 'test' };
  const backups = new MemoryBackupStore();
  const app = createApp({ config, clock: () => NOW, payments, store, backups, auth, limiter: new FailureLimiter(3) });
  return { app, store, auth, payments, state, backups };
}

type App = Awaited<ReturnType<typeof setup>>['app'];
let n = 0;
const key = () => `test-key-${++n}-${Math.random().toString(36).slice(2)}`;

async function signIn(app: App, pin: string): Promise<string> {
  const r = await app.request('/api/session', { method: 'POST', body: JSON.stringify({ pin }), headers: { 'content-type': 'application/json' } });
  expect(r.status).toBe(200);
  return r.headers.get('set-cookie')!.split(';')[0];
}

function command(app: App, name: string, input: unknown, opts: { cookie?: string; k?: string; origin?: string } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json', host: 'localhost' };
  if (opts.cookie) headers.cookie = opts.cookie;
  if (opts.origin) headers.origin = opts.origin;
  return app.request(`/api/commands/${name}`, { method: 'POST', body: JSON.stringify({ idempotencyKey: opts.k ?? key(), input }), headers });
}

const sealed = (s: LedgerState) => Object.values(s.products).find((p) => p.kind === 'sealed' && !p.ticketFor && stockOf(s, p.id).available > 3)!;

describe('health and site', () => {
  it('answers health checks without a database', async () => {
    const app = createApp({ config: { ...loadConfig({ STATIC_DIR: site }), version: 'test' }, clock: () => NOW, payments: new FakePayments() });
    expect(await (await app.request('/healthz')).text()).toBe('ok');
    const h = HealthResponse.parse(await js(app.request('/api/health')));
    expect(h).toMatchObject({ database: 'not_configured', payments: 'fake', version: 'test' });
    expect((await app.request('/readyz')).status).toBe(503);
    expect((await app.request('/api/state')).status).toBe(503);
  });

  it('serves the site with the SPA fallback and noindex', async () => {
    const { app } = await setup();
    const deep = await app.request('/office/trades');
    expect(deep.status).toBe(200);
    expect(await deep.text()).toContain('Depot OS');
    expect(deep.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(deep.headers.get('x-content-type-options')).toBe('nosniff');
    expect(await (await app.request('/robots.txt')).text()).toContain('Disallow: /');
    expect((await app.request('/../../etc/passwd')).status).toBe(200);
    expect(await (await app.request('/%2e%2e/%2e%2e/etc/passwd')).text()).toContain('Depot OS');
    expect((await app.request('/', { method: 'POST' })).status).toBe(405);
    expect((await app.request('/api/nope')).status).toBe(404);
  });

  it('publishes an OpenAPI document with every client command', async () => {
    const { app } = await setup();
    const doc = (await js(app.request('/api/openapi.json'))) as { openapi: string; paths: Record<string, unknown> };
    expect(doc.openapi).toBe('3.1.0');
    for (const name of CLIENT_COMMAND_NAMES) expect(doc.paths[`/api/commands/${name}`]).toBeDefined();
  });
});

describe('staff sign-in', () => {
  it('signs in, shows who, signs out', async () => {
    const { app } = await setup();
    const cookie = await signIn(app, '2222');
    const me = await js(app.request('/api/session', { headers: { cookie } }));
    expect(me.staff.role).toBe('manager');
    await app.request('/api/session', { method: 'DELETE', headers: { cookie, host: 'localhost' } });
    expect((await js(app.request('/api/session', { headers: { cookie } }))).staff).toBeNull();
  });

  it('cookie is HttpOnly and SameSite=Strict', async () => {
    const { app } = await setup();
    const r = await app.request('/api/session', { method: 'POST', body: JSON.stringify({ pin: '1111' }) });
    const c = r.headers.get('set-cookie')!;
    expect(c).toMatch(/HttpOnly/);
    expect(c).toMatch(/SameSite=Strict/);
  });

  it('refuses a wrong PIN, then waits after too many', async () => {
    const { app } = await setup();
    const bad = () => app.request('/api/session', { method: 'POST', body: JSON.stringify({ pin: '9999' }) });
    expect((await bad()).status).toBe(401);
    await bad();
    await bad();
    expect((await bad()).status).toBe(403);
    expect((await app.request('/api/session', { method: 'POST', body: JSON.stringify({ pin: '1111' }) })).status).toBe(403);
  });

  it('the state needs a session and never shows PIN hashes', async () => {
    const { app } = await setup();
    expect((await app.request('/api/state')).status).toBe(401);
    const cookie = await signIn(app, '3333');
    const body = await js(app.request('/api/state', { headers: { cookie } }));
    for (const m of Object.values(body.state.staff.members) as { pinHash: string }[]) expect(m.pinHash).toBe('');
    expect(body.state.staff.onShift).toBeUndefined();
  });
});

describe('commands', () => {
  let ctx: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => {
    ctx = await setup();
  });

  it('refuses unknown, unsigned, invalid and cross-site commands', async () => {
    const { app } = ctx;
    const cookie = await signIn(app, '3333');
    expect((await command(app, 'lounge.finishJoin', {}, { cookie })).status).toBe(404);
    expect((await command(app, 'order.create', { channel: 'counter', lines: [] })).status).toBe(401);
    const bad = await command(app, 'order.create', { channel: 'counter', lines: [] }, { cookie });
    expect(bad.status).toBe(400);
    expect((await js(bad)).error.issues[0].path).toBe('lines');
    expect((await command(app, 'day.setFloat', { cents: 100 }, { cookie })).status).toBe(403);
    expect((await command(app, 'trade.request', { name: 'X', cards: [] }, { origin: 'https://evil.example' })).status).toBe(403);
    const missingKey = await app.request('/api/commands/order.create', { method: 'POST', body: JSON.stringify({ input: {} }), headers: { cookie } });
    expect(missingKey.status).toBe(400);
  });

  it('a client cannot send a card result', async () => {
    const { app } = ctx;
    const cookie = await signIn(app, '3333');
    const r = await command(app, 'order.pay', { orderId: 'ord_x', rest: { processor: 'north', transactionId: 'mine', feeCents: 0 } }, { cookie });
    expect(r.status).toBe(400);
  });

  it('sells at the counter on North through the adapter, and a retry never charges twice', async () => {
    const { app, store, state } = ctx;
    const cookie = await signIn(app, '3333');
    const p = sealed(state);
    const created = CommandResponse.parse(await (await command(app, 'order.create', { channel: 'counter', lines: [{ productId: p.id, qty: 1 }] }, { cookie })).json());
    const orderId = String(created.result.orderId);
    const k = key();
    const paid = (await (await command(app, 'order.pay', { orderId, rest: { processor: 'north' } }, { cookie, k })).json()) as CommandResponseT;
    const again = (await (await command(app, 'order.pay', { orderId, rest: { processor: 'north' } }, { cookie, k })).json()) as CommandResponseT;
    expect(again).toEqual({ ...paid, replayed: true });
    const s = (await store.read()).state;
    const o = s.orders[orderId];
    expect(o.status).toBe('paid');
    expect(o.payment).toMatchObject({ processor: 'north', transactionId: expect.stringMatching(/^fake_/), amountCents: orderTotal(o), feeCents: FAKE_FEE(orderTotal(o)) });
    expect(s.log[0].by).toBe(Object.values(s.staff.members).find((m) => m.role === 'clerk')!.name);
    expect(s.staff.onShift).toBeUndefined();
  });

  it('a declined card leaves the sale unpaid', async () => {
    const { app, store, state } = ctx;
    const cookie = await signIn(app, '3333');
    const p = sealed(state);
    const created = (await (await command(app, 'order.create', { channel: 'counter', lines: [{ productId: p.id, qty: 1 }] }, { cookie })).json()) as CommandResponseT;
    const orderId = String(created.result.orderId);
    const total = orderTotal((await store.read()).state.orders[orderId]);
    // The fake declines amounts ending in 13 cents; pay the rest with store credit so the card part ends in 13.
    const cust = Object.values(state.customers).find((c) => c.creditCents > 200)!;
    const credit = (total % 100) - 13 + (total % 100 < 13 ? 100 : 0);
    const r = await command(app, 'order.pay', { orderId, credit: { customerId: cust.id, cents: credit }, rest: { processor: 'north' } }, { cookie });
    expect(r.status).toBe(402);
    expect((await js(r)).error.code).toBe('payment_declined');
    const s = (await store.read()).state;
    expect(s.orders[orderId].status).toBe('awaiting_payment');
    expect(s.customers[cust.id].creditCents).toBe(cust.creditCents);
  });

  it('a ledger rule refusal comes back as a plain message', async () => {
    const { app, state } = ctx;
    const cookie = await signIn(app, '3333');
    const p = sealed(state);
    const r = await command(app, 'order.create', { channel: 'counter', lines: [{ productId: p.id, qty: 100000 }] }, { cookie });
    expect(r.status).toBe(409);
    expect((await js(r)).error.code).toBe('oversell');
  });

  it('a shopper can send a trade-in without signing in', async () => {
    const { app, store } = ctx;
    const r = await command(app, 'trade.request', { name: 'Shopper', cards: [{ card: { game: 'Pokémon', set: 'Base', number: '4', name: 'Charizard', condition: 'LP' }, qty: 1 }] });
    expect(r.status).toBe(200);
    const id = String(((await js(r)) as CommandResponseT).result.tradeId);
    expect((await store.read()).state.trades[id].status).toBe('new');
  });

  it('joins the Lounge: dues charged through the adapter, member turned on', async () => {
    const { app, store } = ctx;
    const r = await command(app, 'lounge.join', { name: 'New Member', contact: 'sample contact' });
    expect(r.status).toBe(200);
    const { customerId, orderId } = ((await js(r)) as CommandResponseT).result as { customerId: string; orderId: string };
    const s = (await store.read()).state;
    expect(s.customers[customerId].member).toBe(true);
    expect(s.orders[orderId].payment?.transactionId).toMatch(/^fake_/);
  });

  it('a manager closes the day; a clerk cannot', async () => {
    const { app, store } = ctx;
    // A day the sample shop never closed (it closes recent days relative to now).
    const input = { date: '2026-01-05', countedCashCents: 0, note: 'Test count' };
    expect((await command(app, 'day.close', input, { cookie: await signIn(app, '3333') })).status).toBe(403);
    const ok = await command(app, 'day.close', input, { cookie: await signIn(app, '2222') });
    expect(ok.status).toBe(200);
    expect((await store.read()).state.staff.closes.some((c) => c.date === '2026-01-05')).toBe(true);
  });
});

describe('payments and keys hold up under retries', () => {
  let ctx: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => {
    ctx = await setup();
  });

  const newOrder = async (app: App, cookie: string, s: LedgerState) => {
    const r = await command(app, 'order.create', { channel: 'counter', lines: [{ productId: sealed(s).id, qty: 1 }] }, { cookie });
    expect(r.status).toBe(200);
    return String(((await js(r)) as CommandResponseT).result.orderId);
  };

  it('a retry after a restart replays the stored answer and charges nothing new', async () => {
    const { app, store, auth, state } = ctx;
    const cookie = await signIn(app, '3333');
    const orderId = await newOrder(app, cookie, state);
    const k = key();
    const first = (await js(command(app, 'order.pay', { orderId, rest: { processor: 'north' } }, { cookie, k }))) as CommandResponseT;
    // A fresh processor stands in for a restarted server: it has never seen this key.
    const fresh = new FakePayments(() => NOW);
    const restarted = createApp({ config: { ...loadConfig({ STATIC_DIR: site }), version: 'test' }, clock: () => NOW, payments: fresh, store, auth, limiter: new FailureLimiter(3) });
    const again = (await js(command(restarted, 'order.pay', { orderId, rest: { processor: 'north' } }, { cookie, k }))) as CommandResponseT;
    expect(again).toEqual({ ...first, replayed: true });
    expect((await fresh.getSettlement(NOW.toISOString().slice(0, 10))).batches).toEqual([]);
  });

  it('a key used for one order cannot pay another', async () => {
    const { app, state } = ctx;
    const cookie = await signIn(app, '3333');
    const a = await newOrder(app, cookie, state);
    const b = await newOrder(app, cookie, state);
    const k = key();
    expect((await command(app, 'order.pay', { orderId: a, rest: { processor: 'cash' } }, { cookie, k })).status).toBe(200);
    expect((await command(app, 'order.pay', { orderId: b, rest: { processor: 'cash' } }, { cookie, k })).status).toBe(409);
  });

  it('a second payment on a paid order takes no credit and keeps the first payment', async () => {
    const { app, store, state } = ctx;
    const cookie = await signIn(app, '3333');
    const orderId = await newOrder(app, cookie, state);
    const cust = Object.values(state.customers).find((c) => c.creditCents > 200)!;
    const pay = () => command(app, 'order.pay', { orderId, credit: { customerId: cust.id, cents: 100 }, rest: { processor: 'cash' } }, { cookie });
    expect((await pay()).status).toBe(200);
    const after = (await store.read()).state;
    const second = await pay();
    expect(second.status).toBe(409);
    expect((await js(second)).error.message).toMatch(/already paid/);
    const s = (await store.read()).state;
    expect(s.customers[cust.id].creditCents).toBe(cust.creditCents - 100);
    expect(s.orders[orderId].payment).toEqual(after.orders[orderId].payment);
  });

  it('a voided card payment is never reused by a retry', async () => {
    const { app, store, state } = ctx;
    const cookie = await signIn(app, '3333');
    const orderId = await newOrder(app, cookie, state);
    const real = store.execute.bind(store);
    let fail = true;
    store.execute = async (...args) => {
      if (fail && args[0].name === 'order.pay') {
        fail = false;
        throw new Error('database went away');
      }
      return real(...args);
    };
    const k = key();
    expect((await command(app, 'order.pay', { orderId, rest: { processor: 'north' } }, { cookie, k })).status).toBe(500);
    const retry = await command(app, 'order.pay', { orderId, rest: { processor: 'north' } }, { cookie, k });
    expect(retry.status).toBe(402);
    expect((await js(retry)).error.message).toMatch(/voided/);
    expect((await store.read()).state.orders[orderId].status).toBe('awaiting_payment');
    expect((await command(app, 'order.pay', { orderId, rest: { processor: 'north' } }, { cookie })).status).toBe(200);
  });

  it('only a manager sells a held box or rings up a sale with no tax', async () => {
    const { app, state } = ctx;
    const lines = [{ productId: sealed(state).id, qty: 1 }];
    const clerk = await signIn(app, '3333');
    const manager = await signIn(app, '2222');
    expect((await command(app, 'order.create', { channel: 'counter', lines, override: { reason: 'Regular' } }, { cookie: clerk })).status).toBe(403);
    expect((await command(app, 'order.create', { channel: 'counter', lines, taxExempt: 'Resale certificate' }, { cookie: clerk })).status).toBe(403);
    expect((await command(app, 'order.create', { channel: 'counter', lines, override: { reason: 'Regular' } }, { cookie: manager })).status).toBe(200);
    expect((await command(app, 'order.create', { channel: 'counter', lines, taxExempt: 'Resale certificate' }, { cookie: manager })).status).toBe(200);
  });

  it('a key replayed with a different request or by someone else is refused', async () => {
    const { app, state } = ctx;
    const clerk = await signIn(app, '3333');
    const manager = await signIn(app, '2222');
    const p = sealed(state);
    const k = key();
    const input = { channel: 'counter', lines: [{ productId: p.id, qty: 1 }] };
    expect((await command(app, 'order.create', input, { cookie: clerk, k })).status).toBe(200);
    expect((await command(app, 'order.create', input, { cookie: clerk, k })).status).toBe(200);
    expect((await command(app, 'order.create', { ...input, lines: [{ productId: p.id, qty: 2 }] }, { cookie: clerk, k })).status).toBe(409);
    expect((await command(app, 'order.create', input, { cookie: manager, k })).status).toBe(409);
  });

  it('a Lounge join retried with the same key answers with the finished join', async () => {
    const { app, payments } = ctx;
    const k = key();
    const first = (await js(command(app, 'lounge.join', { name: 'Retry Member' }, { k }))) as CommandResponseT;
    const again = (await js(command(app, 'lounge.join', { name: 'Retry Member' }, { k }))) as CommandResponseT;
    expect(again).toEqual({ ...first, replayed: true });
    const day = await payments.getSettlement(NOW.toISOString().slice(0, 10));
    expect(day.batches[0].transactions.filter((t) => t.kind === 'sale')).toHaveLength(1);
  });
});

describe('sample PINs', () => {
  it('a PIN the owner changed survives a restart', async () => {
    const { store, auth, state } = await setup();
    const clerk = Object.values(state.staff.members).find((m) => m.role === 'clerk')!;
    await auth.setPin(clerk.id, '4848');
    await seedSamplePins(store, auth);
    expect(await auth.staffForPin('4848')).toBe(clerk.id);
    expect(await auth.staffForPin(SAMPLE_PINS.clerk)).toBeFalsy();
  });
});

describe('shared ledger', () => {
  it('saves a recorded change, refuses one made on an older copy, and answers the head version', async () => {
    const { app, store, state } = await setup();
    const cookie = await signIn(app, '2222');
    const p = sealed(state);
    const head = async () => (await js(app.request('/api/head', { headers: { cookie } }))).version as number;
    expect(await head()).toBe(0);
    const calls = [{ fn: 'setShelfPrice', args: [p.id, 4321, NOW.toISOString()] }];
    const ok = await command(app, 'ledger.apply', { baseVersion: 0, calls, perms: ['reprice'] }, { cookie });
    expect(ok.status).toBe(200);
    expect((await store.read()).state.products[p.id].shelfPriceCents).toBe(4321);
    expect(await head()).toBe(1);
    const stale = await command(app, 'ledger.apply', { baseVersion: 0, calls, perms: [] }, { cookie });
    expect(stale.status).toBe(409);
    expect((await js(stale)).error.code).toBe('stale');
    expect((await app.request('/api/head')).status).toBe(401);
  });

  it('a clerk cannot reprice through it, and shoppers cannot use it at all', async () => {
    const { app, state } = await setup();
    const p = sealed(state);
    const input = { baseVersion: 0, calls: [{ fn: 'setShelfPrice', args: [p.id, 1, NOW.toISOString()] }], perms: [] };
    expect((await command(app, 'ledger.apply', input)).status).toBe(401);
    expect((await command(app, 'ledger.apply', input, { cookie: await signIn(app, '3333') })).status).toBe(409);
  });
});

describe('history, export and backups', () => {
  const reprice = (app: App, cookie: string, base: number, pid: string, cents: number) =>
    command(app, 'ledger.apply', { baseVersion: base, calls: [{ fn: 'setShelfPrice', args: [pid, cents, NOW.toISOString()] }], perms: ['reprice'] }, { cookie });

  it('shows who changed what, newest first, page by page; counter staff cannot see it', async () => {
    const { app, state } = await setup();
    const manager = await signIn(app, '2222');
    const p = sealed(state);
    for (let i = 0; i < 3; i++) expect((await reprice(app, manager, i, p.id, 1000 + i)).status).toBe(200);
    const first = AuditResponse.parse(await js(app.request('/api/audit?limit=2', { headers: { cookie: manager } })));
    expect(first.entries.map((e) => e.version)).toEqual([3, 2]);
    const managerName = Object.values(state.staff.members).find((m) => m.role === 'manager')!.name;
    expect(first.entries[0]).toMatchObject({ command: 'ledger.apply', steps: ['setShelfPrice'], staffName: managerName });
    expect(first.entries[0].lines.join(' ')).toContain('$10.02');
    expect(first.next).toBe(2);
    const older = AuditResponse.parse(await js(app.request(`/api/audit?limit=2&before=${first.next}`, { headers: { cookie: manager } })));
    expect(older.entries.map((e) => e.version)).toEqual([1]);
    expect(older.next).toBeNull();
    expect((await app.request('/api/audit', { headers: { cookie: await signIn(app, '3333') } })).status).toBe(403);
    expect((await app.request('/api/audit')).status).toBe(401);
    expect((await app.request('/api/audit?before=abc', { headers: { cookie: manager } })).status).toBe(400);
  });

  it('the owner downloads the whole ledger as a file, with no PIN hashes in it', async () => {
    const { app } = await setup();
    const owner = await signIn(app, '1111');
    const r = await app.request('/api/export', { headers: { cookie: owner } });
    expect(r.status).toBe(200);
    expect(r.headers.get('content-disposition')).toBe('attachment; filename="depot-ledger-2026-12-02-v0.json"');
    const file = LedgerFile.parse(await r.json());
    expect(Object.values(file.state.staff.members as Record<string, { pinHash: string }>).every((m) => m.pinHash === '')).toBe(true);
    expect((await app.request('/api/export', { headers: { cookie: await signIn(app, '2222') } })).status).toBe(403);
  });

  it('takes, lists and downloads backups; only the owner', async () => {
    const { app, state } = await setup();
    const owner = await signIn(app, '1111');
    expect(BackupsResponse.parse(await js(app.request('/api/backups', { headers: { cookie: owner } }))).backups).toEqual([]);
    await reprice(app, owner, 0, sealed(state).id, 777);
    const taken = BackupsResponse.parse(await js(app.request('/api/backups', { method: 'POST', headers: { cookie: owner, host: 'localhost' } })));
    expect(taken.backups).toHaveLength(1);
    expect(taken.backups[0]).toMatchObject({ reason: 'manual', version: 1 });
    const file = LedgerFile.parse(await js(app.request(`/api/backups/${taken.backups[0].id}`, { headers: { cookie: owner } })));
    expect(file.version).toBe(1);
    expect((await app.request('/api/backups/999', { headers: { cookie: owner } })).status).toBe(404);
    const manager = await signIn(app, '2222');
    expect((await app.request('/api/backups', { headers: { cookie: manager } })).status).toBe(403);
    expect((await app.request(`/api/backups/${taken.backups[0].id}`, { headers: { cookie: manager } })).status).toBe(403);
  });

  it('the nightly backup runs once a day and keeps the latest 30', async () => {
    const { store } = await setup();
    const b = new MemoryBackupStore();
    let t = NOW.getTime();
    expect(await backupIfDue(store, b, new Date(t))).toMatchObject({ reason: 'nightly' });
    expect(await backupIfDue(store, b, new Date(t + 3600_000))).toBeUndefined();
    for (let i = 0; i < 40; i++) {
      t += BACKUP_EVERY_MS;
      expect(await backupIfDue(store, b, new Date(t))).toBeDefined();
    }
    const list = await b.list();
    expect(list).toHaveLength(KEEP_BACKUPS);
    expect(list[0].takenAt).toBe(new Date(t).toISOString());
  });
});
