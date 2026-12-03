// The API client against the real server app, wired through app.request instead of the network.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createApp } from './app';
import { MemoryAuthStore, SAMPLE_PINS } from './auth';
import { loadConfig } from './config';
import { MemoryLedgerStore, seedState } from './ledgerStore';
import { FakePayments } from './payments/fake';
import { ApiClientError, createApiClient } from '../src/api/client';

async function client() {
  const site = mkdtempSync(join(tmpdir(), 'depot-site-'));
  writeFileSync(join(site, 'index.html'), '<!doctype html>');
  const state = seedState('sample');
  const auth = new MemoryAuthStore();
  for (const m of Object.values(state.staff.members)) await auth.setPin(m.id, SAMPLE_PINS[m.role]);
  const app = createApp({ config: { ...loadConfig({ STATIC_DIR: site }), version: 'test' }, clock: () => new Date(), payments: new FakePayments(), store: new MemoryLedgerStore(state), auth });
  // A tiny cookie jar, as the browser keeps one.
  let cookie = '';
  const f: typeof fetch = async (url, init) => {
    const headers = new Headers(init?.headers);
    if (cookie) headers.set('cookie', cookie);
    const res = await app.request(String(url), { ...init, headers });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return res;
  };
  return createApiClient({ fetch: f, baseUrl: 'http://localhost' });
}

describe('API client', () => {
  it('reads health, signs in, reads state, runs a command', async () => {
    const api = await client();
    expect((await api.health()).payments).toBe('fake');
    await expect(api.state()).rejects.toMatchObject({ code: 'unauthorized', status: 401 });
    expect((await api.signIn('1111')).staff?.role).toBe('owner');
    const { state, version } = await api.state();
    expect(version).toBe(0);
    const productId = Object.keys(state.products)[0];
    const r = await api.command('stock.receive', { productId, qty: 1, unitCostCents: 100 });
    expect(r.version).toBe(1);
    expect((await api.signOut()).staff).toBeNull();
  });

  it('turns server refusals into ApiClientError with the plain message', async () => {
    const api = await client();
    await api.signIn('3333');
    const e = await api.command('day.close', { date: '2026-12-02', countedCashCents: 0 }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiClientError);
    expect(e).toMatchObject({ code: 'forbidden', status: 403 });
  });

  it('refuses a state that is missing what the screens read', async () => {
    const reply = (body: unknown) => createApiClient({ fetch: async () => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } }) });
    await expect(reply({ version: 0, state: {} }).state()).rejects.toBeInstanceOf(ApiClientError);
    const full = seedState('sample');
    const { orders: _orders, ...noOrders } = full;
    await expect(reply({ version: 0, state: noOrders }).state()).rejects.toBeInstanceOf(ApiClientError);
    expect((await reply({ version: 3, state: full }).state()).version).toBe(3);
  });

  it('reports a dropped connection plainly', async () => {
    const api = createApiClient({ fetch: async () => Promise.reject(new TypeError('network')) });
    await expect(api.health()).rejects.toMatchObject({ code: 'offline' });
  });
});
