// Jobs run by hand or by Railway, not by the web server.
//   node dist-server/cli.js migrate                         apply pending migrations (Railway pre-deploy)
//   STAFF_PIN=.... node dist-server/cli.js add-staff "Name" owner   add a staff member with a server-side PIN
import { randomInt } from 'node:crypto';
import { PgAuthStore, PIN_RE } from './auth';
import { loadConfig } from './config';
import { migrate } from './db/migrate';
import { createDb } from './db/pool';
import { PgLedgerStore } from './ledgerStore';

async function run(args: string[]) {
  const config = loadConfig();
  const [cmd, ...rest] = args;
  if (!config.databaseUrl) {
    console.log('No DATABASE_URL set; nothing to do.');
    return;
  }
  const db = createDb(config.databaseUrl);
  try {
    if (cmd === 'migrate') {
      const ran = await migrate(db, config.migrationsDir, console.log);
      console.log(ran.length ? `Applied ${ran.join(', ')}` : 'Migrations are current');
      return;
    }
    if (cmd === 'add-staff') {
      const [name, role] = rest;
      const pin = process.env.STAFF_PIN ?? '';
      if (!name || !['owner', 'manager', 'clerk'].includes(role)) throw new Error('Usage: STAFF_PIN=1234 cli add-staff "Name" owner|manager|clerk');
      if (!PIN_RE.test(pin)) throw new Error('Set STAFF_PIN to 4 to 8 digits. It is never stored as typed.');
      const store = new PgLedgerStore(db);
      const auth = new PgAuthStore(db);
      await migrate(db, config.migrationsDir);
      // Check the PIN first, so a taken PIN never leaves a staff member with no way to sign in.
      if (await auth.staffForPin(pin)) throw new Error('Someone already uses that PIN. Pick another.');
      await store.ensureSeeded(config.seed);
      // The ledger keeps a demo hash of a random throwaway PIN; the real PIN lives only in staff_credentials.
      const { state } = await store.read();
      const owner = Object.values(state.staff.members).find((m) => m.active && m.role === 'owner');
      let out;
      for (let i = 0; !out; i++) {
        try {
          out = await store.execute(
            { name: 'staff.add', input: { name, role: role as 'owner' | 'manager' | 'clerk', pin: randomInt(1000, 10_000).toString() } },
            { at: new Date().toISOString(), by: owner?.id },
            `cli:add-staff:${Date.now()}:${i}`,
          );
        } catch (e) {
          if (i > 20 || !(e instanceof Error) || !e.message.includes('already uses that PIN')) throw e;
        }
      }
      await auth.setPin(String(out.result.staffId), pin);
      console.log(`Added ${name} (${role}) as ${out.result.staffId}`);
      return;
    }
    throw new Error('Commands: migrate, add-staff');
  } finally {
    await db.close();
  }
}

run(process.argv.slice(2)).catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
