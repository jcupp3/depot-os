import '../test/setupDom';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyLedger, taxReport } from '../ledger';
import { TaxDesk } from './Tax';

vi.mock('../ledger', async (importOriginal) => {
  const ledger = await importOriginal<typeof import('../ledger')>();
  return { ...ledger, taxReport: vi.fn(ledger.taxReport) };
});

let host: HTMLDivElement;
let root: Root;
const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
const originalZone = env.TZ;
beforeEach(() => {
  env.TZ = 'UTC';
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.mocked(taxReport).mockClear();
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  if (originalZone === undefined) delete env.TZ;
  else env.TZ = originalZone;
});

it.each([
  ['2027-01-01T02:30:00Z', 'December 2026', '2026-12-01T05:00:00.000Z', '2027-01-01T05:00:00.000Z'],
  ['2026-04-01T02:30:00Z', 'March 2026', '2026-03-01T05:00:00.000Z', '2026-04-01T04:00:00.000Z'],
  ['2026-12-01T02:30:00Z', 'November 2026', '2026-11-01T04:00:00.000Z', '2026-12-01T05:00:00.000Z'],
])('uses the Pittsburgh report month at %s on a UTC device', (at, label, from, to) => {
  vi.setSystemTime(new Date(at));
  expect(new Date().getTimezoneOffset()).toBe(0);
  const state = emptyLedger();
  const run = vi.fn(() => true);
  act(() => root.render(<TaxDesk s={state} run={run} />));
  expect(host.textContent).toContain(`For the PA return: ${label}`);
  expect(taxReport).toHaveBeenLastCalledWith(state, from, to);
  expect(run).not.toHaveBeenCalled();
});

it('navigates across a year boundary and returns to the current shop month without changing settings', () => {
  vi.setSystemTime(new Date('2027-01-15T17:00:00Z'));
  expect(new Date().getTimezoneOffset()).toBe(0);
  const state = emptyLedger();
  const run = vi.fn(() => true);
  act(() => root.render(<TaxDesk s={state} run={run} />));
  const button = (name: string) => Array.from(host.querySelectorAll('button')).find(el => el.textContent === name)!;
  expect(button('Later').disabled).toBe(true);
  act(() => button('Earlier').click());
  expect(host.textContent).toContain('For the PA return: December 2026');
  expect(taxReport).toHaveBeenLastCalledWith(state, '2026-12-01T05:00:00.000Z', '2027-01-01T05:00:00.000Z');
  expect(button('Later').disabled).toBe(false);
  act(() => button('Later').click());
  expect(host.textContent).toContain('For the PA return: January 2027');
  expect(taxReport).toHaveBeenLastCalledWith(state, '2027-01-01T05:00:00.000Z', '2027-02-01T05:00:00.000Z');
  expect(button('Later').disabled).toBe(true);
  expect(run).not.toHaveBeenCalled();
});
