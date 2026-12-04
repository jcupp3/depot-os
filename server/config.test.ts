import { describe, expect, it } from 'vitest';
import { loadConfig } from './config';

describe('server settings', () => {
  it('defaults to the demo: no database, fake payments, noindex', () => {
    const c = loadConfig({});
    expect(c).toMatchObject({ port: 3000, databaseUrl: undefined, payments: 'fake', allowIndexing: false, seed: 'empty' });
  });
  it('treats an empty variable as not set', () => {
    expect(loadConfig({ DATABASE_URL: '', PORT: '' }).databaseUrl).toBeUndefined();
  });
  it('refuses live North', () => {
    expect(() => loadConfig({ PAYMENTS_PROVIDER: 'north' })).toThrow(/sandbox/);
    expect(() => loadConfig({ PAYMENTS_PROVIDER: 'north', NORTH_ENV: 'production' })).toThrow(/NORTH_ENV/);
    expect(loadConfig({ PAYMENTS_PROVIDER: 'north', NORTH_ENV: 'sandbox' }).payments).toBe('north_sandbox');
  });
  it('says plainly what is wrong', () => {
    expect(() => loadConfig({ PORT: 'abc' })).toThrow(/Server settings are wrong:\n {2}PORT/);
  });
});
