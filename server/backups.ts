// Daily copies of the whole ledger (migration 0002). The server takes one when the newest is a day old and
// keeps the latest 30; the owner can take one by hand and download any of them from Staff > Backups.
import type { LedgerState } from '../src/ledger';
import type { Db } from './db/pool';
import type { LedgerStore } from './ledgerStore';

export const KEEP_BACKUPS = 30;
/** A little under a day, so a server that checks hourly never drifts a day late. */
export const BACKUP_EVERY_MS = 23 * 3600_000;

export interface BackupInfo {
  id: string;
  takenAt: string;
  version: number;
  reason: 'nightly' | 'manual';
}

export interface BackupStore {
  take(snap: { version: number; state: LedgerState }, reason: BackupInfo['reason'], at: Date): Promise<BackupInfo>;
  /** Newest first. */
  list(): Promise<BackupInfo[]>;
  get(id: string): Promise<(BackupInfo & { state: LedgerState }) | undefined>;
  /** Delete all but the newest `keep`. */
  prune(keep: number): Promise<number>;
}

export class PgBackupStore implements BackupStore {
  constructor(private db: Db) {}

  async take(snap: { version: number; state: LedgerState }, reason: BackupInfo['reason'], at: Date): Promise<BackupInfo> {
    const r = await this.db.query<{ id: number; taken_at: Date }>('INSERT INTO backups (taken_at, version, reason, state) VALUES ($1, $2, $3, $4::jsonb) RETURNING id, taken_at', [
      at,
      snap.version,
      reason,
      JSON.stringify(snap.state),
    ]);
    return {
      id: String(r.rows[0].id),
      takenAt: r.rows[0].taken_at.toISOString(),
      version: snap.version,
      reason,
    };
  }

  async list(): Promise<BackupInfo[]> {
    const r = await this.db.query<{
      id: number;
      taken_at: Date;
      version: number;
      reason: BackupInfo['reason'];
    }>('SELECT id, taken_at, version, reason FROM backups ORDER BY taken_at DESC, id DESC');
    return r.rows.map((x) => ({
      id: String(x.id),
      takenAt: x.taken_at.toISOString(),
      version: x.version,
      reason: x.reason,
    }));
  }

  async get(id: string) {
    if (!/^\d{1,18}$/.test(id)) return undefined;
    const r = await this.db.query<{
      id: number;
      taken_at: Date;
      version: number;
      reason: BackupInfo['reason'];
      state: LedgerState;
    }>('SELECT id, taken_at, version, reason, state FROM backups WHERE id = $1', [id]);
    const x = r.rows[0];
    return x
      ? {
          id: String(x.id),
          takenAt: x.taken_at.toISOString(),
          version: x.version,
          reason: x.reason,
          state: x.state,
        }
      : undefined;
  }

  async prune(keep: number): Promise<number> {
    const r = await this.db.query('DELETE FROM backups WHERE id NOT IN (SELECT id FROM backups ORDER BY taken_at DESC, id DESC LIMIT $1)', [keep]);
    return r.rowCount ?? 0;
  }
}

export class MemoryBackupStore implements BackupStore {
  private rows: (BackupInfo & { state: LedgerState })[] = [];
  private seq = 0;

  async take(snap: { version: number; state: LedgerState }, reason: BackupInfo['reason'], at: Date): Promise<BackupInfo> {
    const row = {
      id: String(++this.seq),
      takenAt: at.toISOString(),
      version: snap.version,
      reason,
      state: structuredClone(snap.state),
    };
    this.rows.unshift(row);
    const { state: _state, ...info } = row;
    return info;
  }

  async list(): Promise<BackupInfo[]> {
    return this.rows.map(({ state: _state, ...info }) => info);
  }

  async get(id: string) {
    const row = this.rows.find((r) => r.id === id);
    return row && structuredClone(row);
  }

  async prune(keep: number): Promise<number> {
    const gone = Math.max(0, this.rows.length - keep);
    this.rows = this.rows.slice(0, keep);
    return gone;
  }
}

/** Take the nightly copy if the newest one is a day old (or there is none). Returns it, or undefined if not due. */
export async function backupIfDue(store: Pick<LedgerStore, 'read'>, backups: BackupStore, now: Date): Promise<BackupInfo | undefined> {
  const [newest] = await backups.list();
  if (newest && now.getTime() - new Date(newest.takenAt).getTime() < BACKUP_EVERY_MS) return undefined;
  const info = await backups.take(await store.read(), 'nightly', now);
  await backups.prune(KEEP_BACKUPS);
  return info;
}
