import '../test/setupDom';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, onTestFinished } from 'vitest';
import { createApiClient } from '../api/client';
import type { AuditEntryT, AuditResponseT } from '../contract';
import { emptyLedger } from '../ledger';
import { SharedContext, type Shared } from '../shared';
import { MiniElement } from '../test/miniDom';
import { HistoryDesk } from './History';

const at = '2026-12-02T17:00:00Z';
const entry = (version: number, text: string, staff = 'Sam'): AuditEntryT => ({
  version, at, lines: [text], staffId: staff, staffName: staff, command: 'ledger.apply', steps: [],
});

interface Request {
  before?: number | null;
  resolve: (page: AuditResponseT) => void;
  reject: (error: Error) => void;
}

function historyPage(demoLog?: { at: string; text: string; by: string }[]) {
  const requests: Request[] = [];
  const shop = emptyLedger();
  if (demoLog) shop.log = demoLog;
  const unused = async (): Promise<never> => { throw new Error('Unexpected API call'); };
  const api = {
    ...createApiClient({ fetch: unused }),
    audit: (before?: number | null) => new Promise<AuditResponseT>((resolve, reject) => { requests.push({ before, resolve, reject }); }),
  };
  const box = document.createElement('div');
  document.body.appendChild(box);
  const root = createRoot(box);
  const render = (version: number) => {
    const live: Shared | null = demoLog ? null : {
      mode: 'shared', me: { id: 'Sam', name: 'Sam', role: 'manager' }, state: shop, version, saving: false,
      api, run: () => false, signIn: unused, signOut: unused, command: unused, runConfirmed: unused, commandResult: unused,
    };
    act(() => root.render(<SharedContext.Provider value={live}><HistoryDesk s={shop} run={() => false} /></SharedContext.Provider>));
  };
  render(1);
  onTestFinished(() => { act(() => root.unmount()); box.remove(); });
  return {
    box, requests, render,
    rows: () => Array.from(box.querySelectorAll('li'), (el) => el.textContent),
    ok: (index: number, entries: AuditEntryT[], next: number | null) => act(async () => requests[index].resolve({ entries, next })),
    fail: (index: number, message: string) => act(async () => requests[index].reject(new Error(message))),
    press: (name: string) => {
      const button = Array.from(box.querySelectorAll('button')).find((b) => b.textContent === name);
      if (!button || button.disabled) throw new Error(`Unavailable history button: ${name}`);
      act(() => button.click());
    },
    filter: (kind: 'input' | 'select', value: string) => {
      const field = box.querySelector(kind);
      if (!field) throw new Error('Missing history filter');
      act(() => {
        Object.getOwnPropertyDescriptor(MiniElement.prototype, 'value')!.set!.call(field, value);
        field.dispatchEvent(new Event(kind === 'input' ? 'input' : 'change', { bubbles: true }));
      });
    },
  };
}

it.each(['success', 'error'])('ignores an older page %s after a new ledger version reloads history', async (outcome) => {
  const page = historyPage();
  await page.ok(0, [entry(5, 'First load')], 5);
  page.press('Show older');
  page.render(2);
  const older = Array.from(page.box.querySelectorAll('button')).find((b) => b.textContent === 'Show older');
  expect(older?.disabled).toBe(true);
  await page.ok(2, [entry(9, 'New head')], 9);
  if (outcome === 'success') await page.ok(1, [entry(3, 'Stale entry')], 3);
  else await page.fail(1, 'Stale failure');
  expect(page.rows()).toHaveLength(1);
  expect(page.box.textContent).toContain('New head');
  expect(page.box.textContent).not.toContain('Stale');
  page.press('Show older');
  expect(page.requests.map((r) => r.before)).toEqual([null, 5, null, 9]);
});

it('retries the failed older cursor, preserving the first page and active filters', async () => {
  const page = historyPage();
  await page.ok(0, [entry(8, 'Counter receipt'), entry(7, 'Stock received', 'Jo')], 7);
  page.filter('select', 'Sam');
  page.filter('input', 'refund');
  expect(page.box.textContent).toContain('No matches in the loaded entries.');
  page.press('Show older');
  await page.fail(1, 'Connection lost');
  expect(page.box.textContent).toContain('Connection lost');
  page.press('Try again');
  expect(page.requests.map((r) => r.before)).toEqual([null, 7, 7]);
  await page.ok(2, [entry(4, 'Refunded an order'), entry(3, 'Refunded a box', 'Jo')], null);
  expect(page.rows()).toHaveLength(1);
  expect(page.rows()[0]).toContain('Refunded an order');
  page.filter('select', '');
  page.filter('input', '');
  expect(page.rows()).toHaveLength(4);
  expect(page.rows()[0]).toContain('Counter receipt');
  expect(page.rows()[3]).toContain('Refunded a box');
});

it('filters the entire local history before showing the first 50 matches', () => {
  const changes = Array.from({ length: 51 }, (_, index) => ({ at, text: `Stock change ${index}`, by: 'Sam' }));
  const page = historyPage([...changes, { at, text: 'Rare card received', by: 'Jo' }]);
  expect(page.rows()).toHaveLength(50);
  page.filter('input', 'RARE CARD');
  expect(page.rows()[0]).toContain('Rare card received');
  page.filter('select', 'Sam');
  expect(page.box.textContent).toContain('No matching changes.');
  page.filter('input', '');
  expect(page.rows()).toHaveLength(50);
  page.press('Show older');
  expect(page.rows()).toHaveLength(51);
});
