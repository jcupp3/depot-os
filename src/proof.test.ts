import { describe, expect, it } from 'vitest';
import { runChecks } from './proof';

describe('live proof checks', () => {
  it('all pass', () => {
    const checks = runChecks();
    expect(checks.length).toBe(6);
    for (const c of checks) expect(c.pass, `${c.name}: ${c.detail}`).toBe(true);
  });
});
