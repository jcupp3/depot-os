import { afterEach, expect, it, vi } from 'vitest';
import { sampleLedger } from './sample';
import { sampleReleases } from './showDeskSample';
import { dropCalendar } from './dropDesk';

afterEach(() => vi.useRealTimers());

it.each([
  ['winter evening', '2026-12-04T01:00:00Z', '2026-12-27', '2026-12-05'],
  ['summer evening', '2026-07-04T01:00:00Z', '2026-07-27', '2026-07-05'],
  ['spring transition', '2026-03-07T04:30:00Z', '2026-03-30', '2026-03-08'],
  ['fall transition', '2026-10-31T04:30:00Z', '2026-11-24', '2026-11-02'],
])('keeps sample releases and arrivals on the catalog calendar in %s', (_label, at, nextDay, restockDay) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(at));
  const releases = sampleReleases(Date.parse(at));
  expect(releases[0].date).toBe(nextDay);
  expect(releases[1].date).toBe(restockDay);
  const state = sampleLedger();
  const product = Object.values(state.products).find(p => p.sku === 'PKM-NEXT-ETB')!;
  expect(product.releaseDate).toBe(nextDay);
  const incoming = Object.values(state.drops.incoming).filter(i => i.productId === product.id);
  expect(incoming).toHaveLength(1);
  expect(incoming[0].eta).toBe(nextDay);
  const entries = dropCalendar(state, releases, at).filter(e => e.productId === product.id);
  expect(entries).toHaveLength(1);
  expect(entries[0]).toMatchObject({ kind: 'incoming', date: nextDay });
});
