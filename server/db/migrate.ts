// Versioned migrations: numbered SQL files in server/migrations, applied in order in one transaction
// under an advisory lock, each recorded with a checksum. A merged migration is never edited (ADR-0006).
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Db } from './pool';

export interface Migration {
  version: number;
  name: string;
  sql: string;
  checksum: string;
}

const FILE = /^(\d{4})_([a-z0-9_]+)\.sql$/;
/** Any fixed number: only one process migrates at a time. */
const LOCK_KEY = 412_2026;

export async function readMigrations(dir: string): Promise<Migration[]> {
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
  const out: Migration[] = [];
  for (const f of files) {
    const m = FILE.exec(f);
    if (!m) throw new Error(`Migration file ${f} must be named NNNN_name.sql`);
    const sql = await readFile(join(dir, f), 'utf8');
    out.push({ version: Number(m[1]), name: m[2], sql, checksum: createHash('sha256').update(sql).digest('hex') });
  }
  out.forEach((m, i) => {
    if (m.version !== i + 1) throw new Error(`Migrations must be numbered 1, 2, 3 with no gaps; found ${m.version} at position ${i + 1}`);
  });
  return out;
}

const ENSURE = `CREATE TABLE IF NOT EXISTS schema_migrations (
  version integer PRIMARY KEY,
  name text NOT NULL,
  checksum text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now()
)`;

async function applied(db: Db): Promise<Map<number, string>> {
  const r = await db.query<{ version: number; checksum: string }>('SELECT version, checksum FROM schema_migrations ORDER BY version');
  return new Map(r.rows.map((x) => [x.version, x.checksum]));
}

function checkEdits(all: Migration[], done: Map<number, string>) {
  for (const m of all) {
    const sum = done.get(m.version);
    if (sum && sum !== m.checksum) throw new Error(`Migration ${m.version}_${m.name} was changed after it ran. Put the change in a new migration.`);
  }
  for (const v of done.keys()) if (!all.some((m) => m.version === v)) throw new Error(`The database has migration ${v}, which this code doesn't know. Is this an older build?`);
}

/** Apply every pending migration. Returns the versions applied. */
export async function migrate(db: Db, dir: string, log: (s: string) => void = () => {}): Promise<number[]> {
  const all = await readMigrations(dir);
  return db.tx(async (q) => {
    await q.query('SELECT pg_advisory_xact_lock($1)', [LOCK_KEY]);
    await q.query(ENSURE);
    const r = await q.query<{ version: number; checksum: string }>('SELECT version, checksum FROM schema_migrations');
    const done = new Map(r.rows.map((x) => [x.version, x.checksum]));
    checkEdits(all, done);
    const ran: number[] = [];
    for (const m of all) {
      if (done.has(m.version)) continue;
      log(`Applying migration ${m.version}_${m.name}`);
      await q.query(m.sql);
      await q.query('INSERT INTO schema_migrations (version, name, checksum) VALUES ($1, $2, $3)', [m.version, m.name, m.checksum]);
      ran.push(m.version);
    }
    return ran;
  });
}

export type MigrationState = 'current' | 'pending' | 'unknown';

/** Whether the database is on the latest migration. Never throws. */
export async function migrationState(db: Db, dir: string): Promise<MigrationState> {
  try {
    const exists = await db.query<{ t: string | null }>("SELECT to_regclass('schema_migrations')::text AS t");
    if (!exists.rows[0]?.t) return 'pending';
    const all = await readMigrations(dir);
    const done = await applied(db);
    checkEdits(all, done);
    return all.every((m) => done.has(m.version)) ? 'current' : 'pending';
  } catch {
    return 'unknown';
  }
}
