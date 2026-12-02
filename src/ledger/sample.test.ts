import { describe, expect, it } from 'vitest';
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
});
