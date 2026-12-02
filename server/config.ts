// Every setting the server reads, checked once at startup. A bad value stops the server with a plain message.
import { z } from 'zod';

const Env = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  /** Railway Postgres. Without it the server only serves the demo site. */
  DATABASE_URL: z.string().url().optional(),
  /** What a brand-new database starts with: an empty shop, or the demo's sample shop. */
  SEED: z.enum(['empty', 'sample']).default('empty'),
  PAYMENTS_PROVIDER: z.enum(['fake', 'north']).default('fake'),
  /** North runs in its sandbox only until Phase 3 is signed off (ADR-0007). */
  NORTH_ENV: z.literal('sandbox').optional(),
  ALLOW_INDEXING: z.enum(['0', '1']).default('0'),
  STATIC_DIR: z.string().default('dist'),
  MIGRATIONS_DIR: z.string().default('server/migrations'),
  /** Set by Railway. Shown on /api/health. */
  RAILWAY_GIT_COMMIT_SHA: z.string().optional(),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
});

export interface Config {
  port: number;
  databaseUrl?: string;
  seed: 'empty' | 'sample';
  payments: 'fake' | 'north_sandbox';
  allowIndexing: boolean;
  staticDir: string;
  migrationsDir: string;
  version: string;
  /** Cookies are Secure everywhere but local development and tests. */
  secureCookies: boolean;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  // An empty variable means "not set" (Railway and shells can leave one empty).
  const set = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined && v !== ''));
  const r = Env.safeParse(set);
  if (!r.success) {
    const lines = r.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Server settings are wrong:\n${lines}`);
  }
  const e = r.data;
  if (e.PAYMENTS_PROVIDER === 'north' && e.NORTH_ENV !== 'sandbox') {
    throw new Error('PAYMENTS_PROVIDER=north needs NORTH_ENV=sandbox. Live North is not allowed until Phase 3 is signed off (ADR-0007).');
  }
  return {
    port: e.PORT,
    databaseUrl: e.DATABASE_URL,
    seed: e.SEED,
    payments: e.PAYMENTS_PROVIDER === 'north' ? 'north_sandbox' : 'fake',
    allowIndexing: e.ALLOW_INDEXING === '1',
    staticDir: e.STATIC_DIR,
    migrationsDir: e.MIGRATIONS_DIR,
    version: e.RAILWAY_GIT_COMMIT_SHA?.slice(0, 12) ?? 'dev',
    secureCookies: e.NODE_ENV === 'production',
  };
}
