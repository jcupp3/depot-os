import { afterAll, beforeAll, expect, test } from 'vitest';
import { fmtClock, fmtDate, fmtTime, pickupLine } from './ui';

// A visitor whose device is on UTC (or anywhere else) still sees the shop's own times.
const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
const saved = env.TZ;
beforeAll(() => {
  env.TZ = 'UTC';
});
afterAll(() => {
  env.TZ = saved;
});

test('event times and dates read on the shop clock on a device set to UTC', () => {
  expect(new Date('2026-12-03T23:00:00Z').getHours()).toBe(23);
  expect(fmtTime('2026-12-03T23:00:00.000Z')).toBe('Dec 3, 6:00 PM');
  expect(fmtClock('2026-12-04T01:30:00.000Z')).toBe('8:30 PM');
  expect(fmtDate('2026-12-04T01:30:00.000Z')).toBe('Thu, Dec 3');
  expect(fmtDate('2026-12-27')).toBe('Sun, Dec 27');
});

test('the pickup line uses the shop clock', () => {
  // 8:30 pm Thursday in Pittsburgh is 01:30 Friday in UTC.
  expect(pickupLine(new Date('2026-12-04T01:30:00Z'))).toBe('Open now until 9 PM');
  // 9:30 pm Monday in Pittsburgh: closed, and Tuesday is closed too.
  expect(pickupLine(new Date('2026-12-08T02:30:00Z'))).toBe('Next pickup Wednesday from 4 PM');
  // 10 am Saturday in Pittsburgh.
  expect(pickupLine(new Date('2026-12-05T15:00:00Z'))).toBe('Pickup opens today at 12 PM');
});
