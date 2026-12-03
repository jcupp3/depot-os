// Staff sign-in on the server (BACKLOG 44). PINs are hashed with scrypt; sessions are random tokens kept only
// as a sha256 hash, sent as an HttpOnly cookie. The ledger's own pinHash is a demo value and is never used here.
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { Db } from './db/pool';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, opts: { N: number; r: number; p: number }) => Promise<Buffer>;
const COST = { N: 16384, r: 8, p: 1 };
const KEYLEN = 32;
export const SESSION_HOURS = 12;
export const PIN_RE = /^\d{4,8}$/;

/** Stored as "scrypt:N:r:p:salt:hash", salt and hash in base64. */
export async function hashPin(pin: string): Promise<string> {
  if (!PIN_RE.test(pin)) throw new Error('A PIN is 4 to 8 digits');
  const salt = randomBytes(16);
  const key = await scrypt(pin, salt, KEYLEN, COST);
  return ['scrypt', COST.N, COST.r, COST.p, salt.toString('base64'), key.toString('base64')].join(':');
}

export async function verifyPin(pin: string, stored: string): Promise<boolean> {
  const [alg, n, r, p, salt, key] = stored.split(':');
  if (alg !== 'scrypt' || !salt || !key) return false;
  const want = Buffer.from(key, 'base64');
  const got = await scrypt(pin, Buffer.from(salt, 'base64'), want.length, { N: Number(n), r: Number(r), p: Number(p) });
  return got.length === want.length && timingSafeEqual(got, want);
}

const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

export interface AuthStore {
  /** Which staff member this PIN belongs to, if any. */
  staffForPin(pin: string): Promise<string | null>;
  setPin(staffId: string, pin: string): Promise<void>;
  /** True once this staff member has a server-side PIN, whatever it is. */
  hasPin(staffId: string): Promise<boolean>;
  createSession(staffId: string, now: Date): Promise<string>;
  staffForSession(token: string, now: Date): Promise<string | null>;
  revokeSession(token: string, now: Date): Promise<void>;
}

async function matchPin(pin: string, creds: { staffId: string; hash: string }[]): Promise<string | null> {
  if (!PIN_RE.test(pin)) return null;
  // Check every credential so the time taken doesn't hint at which one matched.
  let found: string | null = null;
  for (const c of creds) if ((await verifyPin(pin, c.hash)) && !found) found = c.staffId;
  return found;
}

export class PgAuthStore implements AuthStore {
  constructor(private db: Db) {}

  private async creds() {
    const r = await this.db.query<{ staff_id: string; pin_hash: string }>('SELECT staff_id, pin_hash FROM staff_credentials');
    return r.rows.map((x) => ({ staffId: x.staff_id, hash: x.pin_hash }));
  }

  async staffForPin(pin: string) {
    return matchPin(pin, await this.creds());
  }

  async setPin(staffId: string, pin: string) {
    const other = await this.staffForPin(pin);
    if (other && other !== staffId) throw new Error('Another staff member already uses that PIN');
    await this.db.query(
      `INSERT INTO staff_credentials (staff_id, pin_hash) VALUES ($1, $2)
       ON CONFLICT (staff_id) DO UPDATE SET pin_hash = EXCLUDED.pin_hash, updated_at = now()`,
      [staffId, await hashPin(pin)],
    );
  }

  async hasPin(staffId: string) {
    const r = await this.db.query('SELECT 1 FROM staff_credentials WHERE staff_id = $1', [staffId]);
    return !!r.rowCount;
  }

  async createSession(staffId: string, now: Date) {
    const token = randomBytes(32).toString('base64url');
    await this.db.query('INSERT INTO staff_sessions (token_hash, staff_id, created_at, expires_at) VALUES ($1, $2, $3, $4)', [
      tokenHash(token),
      staffId,
      now,
      new Date(now.getTime() + SESSION_HOURS * 3_600_000),
    ]);
    return token;
  }

  async staffForSession(token: string, now: Date) {
    const r = await this.db.query<{ staff_id: string }>(
      'SELECT staff_id FROM staff_sessions WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > $2',
      [tokenHash(token), now],
    );
    return r.rows[0]?.staff_id ?? null;
  }

  async revokeSession(token: string, now: Date) {
    await this.db.query('UPDATE staff_sessions SET revoked_at = $2 WHERE token_hash = $1 AND revoked_at IS NULL', [tokenHash(token), now]);
  }
}

export class MemoryAuthStore implements AuthStore {
  private creds = new Map<string, string>();
  private sessions = new Map<string, { staffId: string; expires: number; revoked?: boolean }>();

  async staffForPin(pin: string) {
    return matchPin(pin, [...this.creds].map(([staffId, hash]) => ({ staffId, hash })));
  }

  async setPin(staffId: string, pin: string) {
    const other = await this.staffForPin(pin);
    if (other && other !== staffId) throw new Error('Another staff member already uses that PIN');
    this.creds.set(staffId, await hashPin(pin));
  }

  async hasPin(staffId: string) {
    return this.creds.has(staffId);
  }

  async createSession(staffId: string, now: Date) {
    const token = randomBytes(32).toString('base64url');
    this.sessions.set(tokenHash(token), { staffId, expires: now.getTime() + SESSION_HOURS * 3_600_000 });
    return token;
  }

  async staffForSession(token: string, now: Date) {
    const s = this.sessions.get(tokenHash(token));
    return s && !s.revoked && s.expires > now.getTime() ? s.staffId : null;
  }

  async revokeSession(token: string) {
    const s = this.sessions.get(tokenHash(token));
    if (s) s.revoked = true;
  }
}

/** Counts failed PIN tries per address. After `max` in `windowMs`, sign-in from there waits. */
export class FailureLimiter {
  private fails = new Map<string, number[]>();
  constructor(
    private max = 10,
    private windowMs = 15 * 60_000,
  ) {}

  blocked(key: string, now: number): boolean {
    const recent = (this.fails.get(key) ?? []).filter((t) => now - t < this.windowMs);
    this.fails.set(key, recent);
    return recent.length >= this.max;
  }

  fail(key: string, now: number) {
    this.fails.set(key, [...(this.fails.get(key) ?? []), now]);
  }

  clear(key: string) {
    this.fails.delete(key);
  }
}

/** Demo PINs for the sample shop only (README). Never used with SEED=empty. */
export const SAMPLE_PINS: Record<'owner' | 'manager' | 'clerk', string> = { owner: '1111', manager: '2222', clerk: '3333' };
