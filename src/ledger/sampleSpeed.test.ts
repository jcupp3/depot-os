// The sample shop is built in place for speed (clone.ts). These tests prove that changes nothing.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CATALOG } from '../catalog';
import { addProduct, createOrder } from './ledger';
import { sampleLedger } from './sample';

afterEach(() => {
  vi.useRealTimers();
});

describe('building the sample shop in place', () => {
  // A winter evening and a summer morning, so day boundaries and daylight saving both get exercised.
  for (const at of ['2026-12-04T01:30:00.000Z', '2026-07-15T14:00:00.000Z']) {
    it(`gives exactly the same shop as building with copies (${at})`, () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(at));
      const slow = sampleLedger({ copies: true });
      const fast = sampleLedger();
      expect(fast).toEqual(slow);
      expect(JSON.stringify(fast)).toBe(JSON.stringify(slow));
    });
  }

  it('builds the same shop every time and never changes the catalog it reads', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-04T15:00:00.000Z'));
    const catalogBefore = JSON.stringify(CATALOG);
    const a = sampleLedger();
    const b = sampleLedger();
    expect(b).toEqual(a);
    expect(JSON.stringify(CATALOG)).toBe(catalogBefore);
  });

  it('shares nothing between two builds', () => {
    const a = sampleLedger();
    const b = sampleLedger();
    const pid = Object.keys(a.products)[0];
    a.products[pid].name = 'changed';
    a.log.length = 0;
    expect(b.products[pid].name).not.toBe('changed');
    expect(b.log.length).toBeGreaterThan(0);
  });

  it('rules still copy outside the builder: the state you pass in is never changed', () => {
    const s = sampleLedger();
    const before = JSON.stringify(s);
    const p = addProduct(s, { sku: 'X-1', name: 'Test item', shelfPriceCents: 100, at: '2026-12-04T15:00:00.000Z' });
    expect(p.state).not.toBe(s);
    const pid = Object.values(s.products).find((x) => x.kind === 'sealed' && !x.ticketFor)!.id;
    createOrder(s, { channel: 'counter', lines: [{ productId: pid, qty: 1 }], at: '2026-12-04T15:00:00.000Z' });
    expect(JSON.stringify(s)).toBe(before);
  });

  it('is fast: well under the old 270 ms on a desktop', () => {
    sampleLedger();
    const t0 = performance.now();
    for (let i = 0; i < 5; i++) sampleLedger();
    expect((performance.now() - t0) / 5).toBeLessThan(100);
  });
});
