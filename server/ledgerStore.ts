// Where the ledger lives on the server (ADR-0006). Every write: lock, check the idempotency key, run the
// pure command, save snapshot + journal + log lines + read tables, all in one transaction.
import { emptyLedger, runCommand, sampleLedger, type Command, type CommandContext, type CommandResult, type LedgerState, type LogEntry } from '../src/ledger';
import { projectRows, writeProjection } from './db/projection';
import type { Db } from './db/pool';

export interface Snapshot {
  version: number;
  state: LedgerState;
}

export interface Executed {
  version: number;
  result: CommandResult;
  /** True when the key was seen before and the stored answer came back. */
  replayed: boolean;
}

export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
  }
}

/** A shared-ledger change made on an older copy: another device saved first. */
export class StaleError extends Error {
  constructor(public version: number) {
    super('Another device saved a change first. Yours was not saved. Check the screen and try again.');
    this.name = 'StaleError';
  }
}

/** Shared-ledger changes are recorded against a copy; refuse one made on an older copy than the head. */
function checkBase(cmd: Command, version: number) {
  if (cmd.name === 'ledger.apply' && cmd.input.baseVersion !== version) throw new StaleError(version);
}

export interface LedgerStore {
  read(): Promise<Snapshot>;
  execute(cmd: Command, ctx: CommandContext, idempotencyKey: string): Promise<Executed>;
  /**
   * The stored answer for a key already used for this same request, before anything outside the ledger
   * (a card charge) happens. Undefined for a new key; a conflict for a key used for a different request.
   */
  lookup(cmd: Pick<Command, 'name'> & { input?: unknown }, ctx: Pick<CommandContext, 'by'>, idempotencyKey: string): Promise<Replay | undefined>;
  /** Who changed what, newest first: every saved change, with the log lines it wrote. */
  history(opts: { limit: number; before?: number }): Promise<HistoryEntry[]>;
}

/** One saved change, as the journal holds it. Never trimmed, unlike the snapshot's log. */
export interface HistoryEntry {
  version: number;
  at: string;
  command: string;
  /** For a shared-ledger change, the steps the screen ran (sell, addCustomer, ...). */
  steps: string[];
  staffId: string | null;
  lines: string[];
}

const stepsOf = (name: string, input: unknown): string[] =>
  name === 'ledger.apply' && input && typeof input === 'object' && Array.isArray((input as { calls?: unknown }).calls)
    ? (input as { calls: { fn?: unknown }[] }).calls.map((c) => String(c.fn ?? ''))
    : [];

/** A stored answer, with the input the ledger ran, so a caller can check what it was for. */
export type Replay = Executed & { input: unknown };

/** JSON with keys sorted, so the same request reads the same however it was stored. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v)
      .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v);
}

/** A replayed key must be the same request from the same person, or it's refused. */
function sameRequest(stored: { name: string; input: unknown; by: string | null }, cmd: Pick<Command, 'name'> & { input?: unknown }, by: string | undefined) {
  if (stored.name !== cmd.name) throw new ConflictError('That idempotency key was already used for a different command');
  if ((stored.by ?? null) !== (by ?? null)) throw new ConflictError('That idempotency key was already used by someone else');
  if (cmd.input !== undefined && canonical(stored.input) !== canonical(cmd.input)) throw new ConflictError('That idempotency key was already used for a different request');
}

const LOG_CAP = 500;

/**
 * The pure step shared by every store. The snapshot's on-shift staff member is never trusted on the server:
 * the actor comes from the session only. New log lines are captured exactly (rules only ever add to the log).
 */
export function applyCommand(state: LedgerState, cmd: Command, ctx: CommandContext): { state: LedgerState; result: CommandResult; newLog: LogEntry[] } {
  const staff = { ...state.staff };
  delete staff.onShift;
  const out = runCommand({ ...state, staff, log: [] }, cmd, ctx);
  const newLog = out.state.log;
  return { state: { ...out.state, log: [...newLog, ...state.log].slice(0, LOG_CAP) }, result: out.result, newLog };
}

export function seedState(seed: 'empty' | 'sample'): LedgerState {
  const s = seed === 'sample' ? sampleLedger() : emptyLedger();
  delete s.staff.onShift;
  return s;
}

// ---------------------------------------------------------------- Postgres

export class PgLedgerStore implements LedgerStore {
  constructor(private db: Db) {}

  /** Create the ledger row if this is a new database. Safe to call on every start. */
  async ensureSeeded(seed: 'empty' | 'sample'): Promise<boolean> {
    const s = seedState(seed);
    const r = await this.db.tx(async (q) => {
      const ins = await q.query(
        `INSERT INTO ledger_head (shop, version, shape, state, genesis) VALUES ('main', 0, $1, $2::jsonb, $2::jsonb) ON CONFLICT (shop) DO NOTHING`,
        [s.version, JSON.stringify(s)],
      );
      if (ins.rowCount) await writeProjection(q, projectRows(s));
      return !!ins.rowCount;
    });
    return r;
  }

  async lookup(cmd: Pick<Command, 'name'> & { input?: unknown }, ctx: Pick<CommandContext, 'by'>, key: string): Promise<Replay | undefined> {
    const r = await this.db.query<{ name: string; input: unknown; actor_staff_id: string | null; result: CommandResult; version_after: number }>(
      'SELECT name, input, actor_staff_id, result, version_after FROM command_journal WHERE idempotency_key = $1',
      [key],
    );
    const row = r.rows[0];
    if (!row) return undefined;
    sameRequest({ name: row.name, input: row.input, by: row.actor_staff_id }, cmd, ctx.by);
    return { version: row.version_after, result: row.result, replayed: true, input: row.input };
  }

  async history(opts: { limit: number; before?: number }): Promise<HistoryEntry[]> {
    const r = await this.db.query<{ version_after: number; at: Date; name: string; input: unknown; actor_staff_id: string | null; lines: string[] | null }>(
      `SELECT j.version_after, j.at, j.name, j.input, j.actor_staff_id,
              (SELECT array_agg(l.text ORDER BY l.id) FROM ledger_log l WHERE l.version = j.version_after) AS lines
         FROM command_journal j
        WHERE ($2::bigint IS NULL OR j.version_after < $2)
        ORDER BY j.version_after DESC
        LIMIT $1`,
      [opts.limit, opts.before ?? null],
    );
    return r.rows.map((x) => ({ version: x.version_after, at: x.at.toISOString(), command: x.name, steps: stepsOf(x.name, x.input), staffId: x.actor_staff_id, lines: x.lines ?? [] }));
  }

  async read(): Promise<Snapshot> {
    const r = await this.db.query<{ version: number; state: LedgerState }>(`SELECT version, state FROM ledger_head WHERE shop = 'main'`);
    if (!r.rows[0]) throw new ConflictError('The ledger has not been set up yet');
    return r.rows[0];
  }

  async execute(cmd: Command, ctx: CommandContext, key: string): Promise<Executed> {
    return this.db.tx(async (q) => {
      const head = await q.query<{ version: number; state: LedgerState }>(`SELECT version, state FROM ledger_head WHERE shop = 'main' FOR UPDATE`);
      if (!head.rows[0]) throw new ConflictError('The ledger has not been set up yet');
      const seen = await q.query<{ name: string; input: unknown; actor_staff_id: string | null; result: CommandResult; version_after: number }>(
        'SELECT name, input, actor_staff_id, result, version_after FROM command_journal WHERE idempotency_key = $1',
        [key],
      );
      if (seen.rows[0]) {
        sameRequest({ name: seen.rows[0].name, input: seen.rows[0].input, by: seen.rows[0].actor_staff_id }, cmd, ctx.by);
        return { version: seen.rows[0].version_after, result: seen.rows[0].result, replayed: true };
      }
      const { version, state } = head.rows[0];
      checkBase(cmd, version);
      const out = applyCommand(state, cmd, ctx);
      const next = version + 1;
      await q.query(`UPDATE ledger_head SET version = $1, shape = $2, state = $3::jsonb, updated_at = now() WHERE shop = 'main'`, [next, out.state.version, JSON.stringify(out.state)]);
      await q.query(
        `INSERT INTO command_journal (idempotency_key, name, input, actor_staff_id, at, version_before, version_after, result)
         VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7, $8::jsonb)`,
        [key, cmd.name, JSON.stringify(cmd.input), ctx.by ?? null, ctx.at, version, next, JSON.stringify(out.result)],
      );
      // Oldest first, so ids follow the order things happened.
      for (const l of [...out.newLog].reverse()) {
        await q.query('INSERT INTO ledger_log (version, at, text, by_name) VALUES ($1, $2, $3, $4)', [next, l.at, l.text, l.by ?? null]);
      }
      await writeProjection(q, projectRows(out.state));
      return { version: next, result: out.result, replayed: false };
    });
  }
}

/**
 * Rebuild the ledger from its genesis and the journal, command by command. Must equal the stored snapshot;
 * the db tests check it, which proves the journal is a complete history.
 */
export async function replayJournal(db: Db): Promise<Snapshot> {
  const head = await db.query<{ genesis: LedgerState }>(`SELECT genesis FROM ledger_head WHERE shop = 'main'`);
  if (!head.rows[0]) throw new ConflictError('The ledger has not been set up yet');
  let state = head.rows[0].genesis;
  const rows = await db.query<{ name: Command['name']; input: Command['input']; actor_staff_id: string | null; at: Date; version_after: number }>(
    'SELECT name, input, actor_staff_id, at, version_after FROM command_journal ORDER BY version_after',
  );
  let version = 0;
  for (const r of rows.rows) {
    state = applyCommand(state, { name: r.name, input: r.input } as Command, { at: r.at.toISOString(), by: r.actor_staff_id ?? undefined }).state;
    version = r.version_after;
  }
  return { version, state };
}

// ---------------------------------------------------------------- in memory (tests, and the server with no database)

export class MemoryLedgerStore implements LedgerStore {
  private version = 0;
  private journal = new Map<string, { name: string; input: unknown; by: string | null; executed: Executed }>();
  private entries: HistoryEntry[] = [];
  readonly fullLog: LogEntry[] = [];
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private state: LedgerState) {}

  async read(): Promise<Snapshot> {
    return { version: this.version, state: structuredClone(this.state) };
  }

  async history(opts: { limit: number; before?: number }): Promise<HistoryEntry[]> {
    await this.queue;
    return this.entries.filter((e) => opts.before === undefined || e.version < opts.before).slice(0, opts.limit).map((e) => structuredClone(e));
  }

  async lookup(cmd: Pick<Command, 'name'> & { input?: unknown }, ctx: Pick<CommandContext, 'by'>, key: string): Promise<Replay | undefined> {
    await this.queue;
    const seen = this.journal.get(key);
    if (!seen) return undefined;
    sameRequest(seen, cmd, ctx.by);
    return { ...seen.executed, replayed: true, input: seen.input };
  }

  execute(cmd: Command, ctx: CommandContext, key: string): Promise<Executed> {
    // One at a time, like the row lock in Postgres.
    const run = this.queue.then(() => {
      const seen = this.journal.get(key);
      if (seen) {
        sameRequest(seen, cmd, ctx.by);
        return { ...seen.executed, replayed: true };
      }
      checkBase(cmd, this.version);
      const out = applyCommand(this.state, cmd, ctx);
      this.state = out.state;
      this.version += 1;
      this.fullLog.unshift(...out.newLog);
      const executed = { version: this.version, result: out.result, replayed: false };
      this.journal.set(key, { name: cmd.name, input: structuredClone(cmd.input), by: ctx.by ?? null, executed });
      this.entries.unshift({ version: this.version, at: ctx.at, command: cmd.name, steps: stepsOf(cmd.name, cmd.input), staffId: ctx.by ?? null, lines: [...out.newLog].reverse().map((l) => l.text) });
      return executed;
    });
    this.queue = run.catch(() => {});
    return run;
  }
}
