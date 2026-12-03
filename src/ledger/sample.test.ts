import { afterEach, describe, expect, it, vi } from 'vitest';
import { sampleLedger } from './sample';
import { inventoryValue, salesSummary } from './reports';

describe('sample data', () => {
  it('builds without errors and has sales', () => {
    const s = sampleLedger();
    const now = new Date().toISOString();
    expect(inventoryValue(s, now).units).toBeGreaterThan(0);
    const week = salesSummary(s, new Date(Date.now() - 8 * 864e5).toISOString(), now);
    expect(week.total.orders).toBeGreaterThan(5);
  });

  it('leaves today open at 8 pm Eastern, when the UTC date has already turned over', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-03T01:00:00.000Z'));
    const s = sampleLedger();
    expect(s.staff.closes.map((c) => c.date)).not.toContain('2026-12-02');
    expect(s.staff.closes.map((c) => c.date)).toContain('2026-12-01');
  });
  afterEach(() => void vi.useRealTimers());
});
