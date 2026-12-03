// Starts the server: settings, database, migrations, seed, then HTTP. Railway runs `node dist-server/main.js`.
import { serve } from '@hono/node-server';
import { createApp } from './app';
import { backupIfDue, PgBackupStore, type BackupStore } from './backups';
import { MemoryAuthStore, PgAuthStore, SAMPLE_PINS, type AuthStore } from './auth';
import { loadConfig } from './config';
import { migrate } from './db/migrate';
import { createDb, type Db } from './db/pool';
import { PgLedgerStore } from './ledgerStore';
import { FakePayments } from './payments/fake';
import { NorthPayments } from './payments/north';

/**
 * Give the sample shop's staff their demo PINs (README). Only ever with SEED=sample, and only to staff with no
 * server-side PIN yet, so a PIN someone changed survives every restart.
 */
export async function seedSamplePins(store: Pick<PgLedgerStore, 'read'>, auth: AuthStore) {
  const { state } = await store.read();
  for (const m of Object.values(state.staff.members)) {
    if (await auth.hasPin(m.id)) continue;
    if (!(await auth.staffForPin(SAMPLE_PINS[m.role]))) await auth.setPin(m.id, SAMPLE_PINS[m.role]);
  }
}

async function main() {
  const config = loadConfig();
  const clock = () => new Date();
  const payments = config.payments === 'north_sandbox' ? new NorthPayments() : new FakePayments(clock);
  let db: Db | undefined;
  let store: PgLedgerStore | undefined;
  let auth: AuthStore | undefined;
  let backups: BackupStore | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  if (config.databaseUrl) {
    db = createDb(config.databaseUrl);
    const ran = await migrate(db, config.migrationsDir, console.log);
    if (ran.length) console.log(`Migrations applied: ${ran.join(', ')}`);
    store = new PgLedgerStore(db);
    auth = new PgAuthStore(db);
    if (await store.ensureSeeded(config.seed)) console.log(`New ledger started (${config.seed})`);
    if (config.seed === 'sample') await seedSamplePins(store, auth);
    backups = new PgBackupStore(db);
    const nightly = () =>
      backupIfDue(store!, backups!, clock()).then(
        (b) => b && console.log(`Backup ${b.id} taken (ledger version ${b.version})`),
        (e: unknown) => console.error('Backup failed:', e instanceof Error ? e.message : e),
      );
    await nightly();
    timer = setInterval(() => void nightly(), 3600_000);
    timer.unref();
  } else {
    console.log('No DATABASE_URL: serving the demo site only. The API answers 503.');
    auth = new MemoryAuthStore();
  }
  const app = createApp({ config, clock, payments, store, backups, auth, db });
  const server = serve({ fetch: app.fetch, port: config.port, hostname: '0.0.0.0' }, (i) => console.log(`Depot OS on port ${i.port} (payments: ${payments.provider})`));
  const stop = () => {
    if (timer) clearInterval(timer);
    server.close();
    void db?.close();
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

if (process.env.VITEST === undefined) {
  main().catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
