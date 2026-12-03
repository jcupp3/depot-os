// Against a real Postgres (ADR-0009). CI runs this with REQUIRE_DB=1, so a missing database fails instead of skipping.
// It wipes the database it is given: point DATABASE_URL at a throwaway test database only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { orderTotal, stockOf, type LedgerState } from '../src/ledger';
import { createApp } from './app';
import { PgAuthStore, SAMPLE_PINS } from './auth';
import { loadConfig } from './config';
import { migrate, migrationState, readMigrations } from './db/migrate';
import { createDb, type Db } from './db/pool';
import { projectRows } from './db/projection';
import { backupIfDue, PgBackupStore } from './backups';
import { PgLedgerStore, replayJournal } from './ledgerStore';
import { FakePayments } from './payments/fake';

const url = process.env.DATABASE_URL;
const DIR = 'server/migrations';
const at = (m: number) => new Date(Date.UTC(2026, 11, 2, 15, m)).toISOString();

if (process.env.REQUIRE_DB === '1' && !url) throw new Error('REQUIRE_DB=1 but DATABASE_URL is not set');
// This suite drops every table. Refuse any database that isn't plainly a test one.
if (url && !/test/i.test(new URL(url).pathname)) throw new Error(`Refusing to wipe ${new URL(url).pathname.slice(1)}: the db tests only run on a database whose name contains "test"`);

describe.skipIf(!url)('Postgres', () => {
  let db: Db;
  let store: PgLedgerStore;
  let ownerId: string;
  let clerkId: string;
  let productId: string;

  beforeAll(async () => {
    db = createDb(url!);
    await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  });
  afterAll(async () => {
    await db?.close();
  });

  describe('migrations', () => {
    it('apply from empty, then do nothing the second time', async () => {
      expect(await migrationState(db, DIR)).toBe('pending');
      const all = await readMigrations(DIR);
      expect(await migrate(db, DIR)).toEqual(all.map((m) => m.version));
      expect(await migrate(db, DIR)).toEqual([]);
      expect(await migrationState(db, DIR)).toBe('current');
    });

    it('two at once still apply each migration once', async () => {
      const r = await Promise.all([migrate(db, DIR), migrate(db, DIR)]);
      expect(r).toEqual([[], []]);
    });

    it('notice a migration edited after it ran', async () => {
      await db.query("UPDATE schema_migrations SET checksum = 'edited' WHERE version = 1");
      await expect(migrate(db, DIR)).rejects.toThrow(/changed after it ran/);
      expect(await migrationState(db, DIR)).toBe('unknown');
      const real = (await readMigrations(DIR))[0].checksum;
      await db.query('UPDATE schema_migrations SET checksum = $1 WHERE version = 1', [real]);
    });

    it('refuse negative money and negative stock at the table level', async () => {
      await expect(db.query("INSERT INTO payouts (id, kind, paid_to, cents, at, ref) VALUES ('x', 'consignor', 'cash', -1, now(), 'r')")).rejects.toThrow(/check constraint/);
      await expect(
        db.query("INSERT INTO lots (id, item_id, received_at, qty_received, unit_cost_cents, available, held, reserved, inspect, damaged) VALUES ('l', 'i', now(), 1, 100, -1, 0, 0, 0, 0)"),
      ).rejects.toThrow(/check constraint/);
    });
  });

  describe('ledger store', () => {
    it('starts an empty ledger once', async () => {
      store = new PgLedgerStore(db);
      expect(await store.ensureSeeded('empty')).toBe(true);
      expect(await store.ensureSeeded('sample')).toBe(false);
      expect((await store.read()).version).toBe(0);
    });

    it('runs commands: snapshot, journal, full log and read tables move together', async () => {
      ownerId = String((await store.execute({ name: 'staff.add', input: { name: 'Owner', role: 'owner', pin: '4821' } }, { at: at(0) }, 'k-owner')).result.staffId);
      clerkId = String((await store.execute({ name: 'staff.add', input: { name: 'Clerk', role: 'clerk', pin: '5932' } }, { at: at(1), by: ownerId }, 'k-clerk')).result.staffId);
      productId = String((await store.execute({ name: 'product.add', input: { sku: 'BOX-1', name: 'Booster box', shelfPriceCents: 14999 } }, { at: at(2), by: ownerId }, 'k-prod')).result.productId);
      const rec = await store.execute({ name: 'stock.receive', input: { productId, qty: 6, unitCostCents: 9000 } }, { at: at(3), by: clerkId }, 'k-recv');
      expect(rec.version).toBe(4);
      const snap = await store.read();
      expect(snap.version).toBe(4);
      expect(snap.state.staff.onShift).toBeUndefined();
      const journal = await db.query<{ name: string; actor_staff_id: string | null }>('SELECT name, actor_staff_id FROM command_journal ORDER BY id');
      expect(journal.rows.map((r) => r.name)).toEqual(['staff.add', 'staff.add', 'product.add', 'stock.receive']);
      expect(journal.rows[3].actor_staff_id).toBe(clerkId);
      const log = await db.query<{ text: string; by_name: string | null }>('SELECT text, by_name FROM ledger_log ORDER BY id');
      expect(log.rows.at(-1)).toMatchObject({ by_name: 'Clerk' });
      expect(log.rows.at(-1)!.text).toMatch(/Received 6/);
      const lots = await db.query<{ available: number; unit_cost_cents: number }>('SELECT available, unit_cost_cents FROM lots');
      expect(lots.rows).toEqual([{ available: 6, unit_cost_cents: 9000 }]);
    });

    it('a retried key returns the first answer and changes nothing', async () => {
      const cmd = { name: 'order.create' as const, input: { channel: 'counter' as const, lines: [{ productId, qty: 1 }] } };
      const first = await store.execute(cmd, { at: at(4), by: clerkId }, 'k-sale-1');
      const again = await store.execute(cmd, { at: at(5), by: clerkId }, 'k-sale-1');
      expect(again).toEqual({ ...first, replayed: true });
      expect((await store.read()).version).toBe(first.version);
      await expect(store.execute({ name: 'day.setFloat', input: { cents: 1 } }, { at: at(5), by: ownerId }, 'k-sale-1')).rejects.toThrow(/different command/);
    });

    it('a refused command rolls back completely', async () => {
      const before = await store.read();
      const journal = await db.query('SELECT count(*)::int AS n FROM command_journal');
      await expect(store.execute({ name: 'order.create', input: { channel: 'counter', lines: [{ productId, qty: 999 }] } }, { at: at(6), by: clerkId }, 'k-over')).rejects.toThrow();
      expect(await store.read()).toEqual(before);
      expect((await db.query('SELECT count(*)::int AS n FROM command_journal')).rows).toEqual(journal.rows);
    });

    it('sells the last units once, even when tills race', async () => {
      const left = stockOf((await store.read()).state, productId).available;
      const tries = Array.from({ length: left + 3 }, (_, i) =>
        store.execute({ name: 'order.create', input: { channel: 'counter', lines: [{ productId, qty: 1 }] } }, { at: at(10), by: clerkId }, `k-race-${i}`).then(
          (r) => r.version,
          () => null,
        ),
      );
      const versions = (await Promise.all(tries)).filter((v): v is number => v !== null);
      expect(versions).toHaveLength(left);
      expect(new Set(versions).size).toBe(left);
      expect(stockOf((await store.read()).state, productId).available).toBe(0);
    });

    it('read tables match the snapshot exactly', async () => {
      const { state } = await store.read();
      const rows = projectRows(state);
      const sales = await db.query<{ id: string; total_cents: number }>('SELECT id, total_cents FROM sales ORDER BY id');
      expect(sales.rows).toEqual(rows.sales.map((r) => ({ id: r.id, total_cents: r.total_cents })).sort((a, b) => String(a.id).localeCompare(String(b.id))));
      const o = Object.values(state.orders)[0];
      expect(sales.rows.find((r) => r.id === o.id)!.total_cents).toBe(orderTotal(o));
    });

    it('saves shared-ledger changes, refusing one made on an older copy', async () => {
      const { version } = await store.read();
      const calls = [{ fn: 'setShelfPrice', args: [productId, 15999, at(20)] }];
      await expect(store.execute({ name: 'ledger.apply', input: { baseVersion: version - 1, calls, perms: [] } }, { at: at(20), by: ownerId }, 'k-stale')).rejects.toThrow(/saved a change first/);
      const ok = await store.execute({ name: 'ledger.apply', input: { baseVersion: version, calls, perms: ['reprice'] } }, { at: at(20), by: ownerId }, 'k-apply');
      expect(ok.version).toBe(version + 1);
      expect((await store.read()).state.products[productId].shelfPriceCents).toBe(15999);
      const items = await db.query<{ shelf_price_cents: number }>('SELECT shelf_price_cents FROM items WHERE id = $1', [productId]);
      expect(items.rows[0].shelf_price_cents).toBe(15999);
    });

    it('history reads every change from the journal, newest first, with its log lines', async () => {
      const { version } = await store.read();
      const all = await store.history({ limit: 500 });
      expect(all).toHaveLength(version);
      expect(all.map((e) => e.version)).toEqual([...all.map((e) => e.version)].sort((a, b) => b - a));
      const apply = all.find((e) => e.command === 'ledger.apply')!;
      expect(apply).toMatchObject({ steps: ['setShelfPrice'], staffId: ownerId });
      expect(apply.lines.join(' ')).toContain('$159.99');
      expect(await store.history({ limit: 2, before: version })).toHaveLength(2);
      expect((await store.history({ limit: 10, before: version }))[0].version).toBe(version - 1);
    });

    it('takes, lists, downloads and prunes backups', async () => {
      const b = new PgBackupStore(db);
      const t0 = new Date(Date.UTC(2026, 11, 2, 8));
      expect(await backupIfDue(store, b, t0)).toMatchObject({ reason: 'nightly' });
      expect(await backupIfDue(store, b, new Date(t0.getTime() + 3600_000))).toBeUndefined();
      await b.take(await store.read(), 'manual', new Date(t0.getTime() + 7200_000));
      const list = await b.list();
      expect(list.map((x) => x.reason)).toEqual(['manual', 'nightly']);
      const got = await b.get(list[0].id);
      expect(got?.state).toEqual((await store.read()).state);
      expect(await b.get('nope')).toBeUndefined();
      expect(await b.prune(1)).toBe(1);
      expect(await b.list()).toHaveLength(1);
    });

    it('replaying the journal from genesis gives the stored snapshot', async () => {
      const replayed = await replayJournal(db);
      const stored = await store.read();
      expect(replayed.version).toBe(stored.version);
      expect(replayed.state).toEqual(stored.state);
    });
  });

  describe('sign-in and the API over Postgres', () => {
    it('PINs and sessions', async () => {
      const auth = new PgAuthStore(db);
      await auth.setPin(clerkId, '5932');
      await expect(auth.setPin(ownerId, '5932')).rejects.toThrow(/already uses/);
      await auth.setPin(ownerId, SAMPLE_PINS.owner);
      expect(await auth.staffForPin('5932')).toBe(clerkId);
      expect(await auth.staffForPin('0000')).toBeNull();
      const raw = await db.query<{ pin_hash: string }>('SELECT pin_hash FROM staff_credentials');
      for (const r of raw.rows) expect(r.pin_hash).toMatch(/^scrypt:/);
      const now = new Date();
      const token = await auth.createSession(clerkId, now);
      expect(await auth.staffForSession(token, now)).toBe(clerkId);
      expect(await auth.staffForSession(token, new Date(now.getTime() + 13 * 3_600_000))).toBeNull();
      await auth.revokeSession(token, now);
      expect(await auth.staffForSession(token, now)).toBeNull();
      const stored = await db.query<{ token_hash: string }>('SELECT token_hash FROM staff_sessions');
      expect(stored.rows.some((r) => r.token_hash === token)).toBe(false);
    });

    it('is ready, and runs a command end to end', async () => {
      const config = { ...loadConfig({ DATABASE_URL: url }), version: 'test' };
      const app = createApp({ config, clock: () => new Date(at(30)), payments: new FakePayments(), store, auth: new PgAuthStore(db), db });
      const ready = await app.request('/readyz');
      expect(await ready.json()).toEqual({ ready: true, database: 'ok', migrations: 'current' });
      const signed = await app.request('/api/session', { method: 'POST', body: JSON.stringify({ pin: '1111' }) });
      const cookie = signed.headers.get('set-cookie')!.split(';')[0];
      const r = await app.request('/api/commands/stock.receive', {
        method: 'POST',
        headers: { cookie, 'content-type': 'application/json' },
        body: JSON.stringify({ idempotencyKey: 'k-api-receive', input: { productId, qty: 2, unitCostCents: 9100 } }),
      });
      expect(r.status).toBe(200);
      const st: LedgerState = (await store.read()).state;
      expect(stockOf(st, productId).available).toBe(2);
      const h = await (await app.request('/api/health')).json();
      expect(h).toMatchObject({ database: 'ok', migrations: 'current' });
    });
  });
});
