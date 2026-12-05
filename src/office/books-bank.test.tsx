import '../test/setupDom';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, onTestFinished } from 'vitest';
import { createApiClient } from '../api/client';
import { addStaff, booksOf, emptyLedger, importBankLines, record, signIn, signOut } from '../ledger';
import { SharedContext, type Shared } from '../shared';
import type { Run } from '../ui';
import { BooksDesk } from './Books';

const at = '2026-12-01T17:00:00Z';

function desk(initial = emptyLedger(), mode: 'demo' | 'shared' = 'demo') {
  let shop = initial;
  const box = document.createElement('div');
  document.body.appendChild(box);
  const root = createRoot(box);
  const run: Run = (change) => {
    if (mode === 'shared') {
      const recorded = record(shop, change);
      expect(recorded.unsaved).toBeFalsy();
      expect(recorded.calls.map((call) => call.fn)).toEqual(['importBankLines']);
      shop = recorded.state;
    } else shop = change(shop);
    render();
    return true;
  };
  const unused = async (): Promise<never> => { throw new Error('Unexpected session command'); };
  const api = createApiClient({ fetch: unused });
  const render = () => {
    const shared: Shared | null = mode === 'shared' ? {
      mode, me: shop.staff.members[shop.staff.onShift ?? ''], state: shop, version: 0, saving: shop !== initial,
      run, api, signIn: unused, signOut: unused, command: unused, runConfirmed: unused, commandResult: unused,
    } : null;
    root.render(<SharedContext.Provider value={shared}><BooksDesk s={shop} run={run} /></SharedContext.Provider>);
  };
  act(render);
  onTestFinished(() => {
    act(() => root.unmount());
    box.remove();
  });
  return {
    box,
    books: () => booksOf(shop),
    rollBack: () => act(() => { shop = initial; render(); }),
    press: (name: string) => {
      const button = Array.from(box.querySelectorAll('button')).find((b) => b.textContent === name);
      if (!button) throw new Error(`Missing button: ${name}`);
      act(() => button.click());
    },
    upload: async (csv: string) => {
      const input = Array.from(box.querySelectorAll('input')).find((el) => el.type === 'file');
      if (!input) throw new Error('Missing bank file input');
      Object.defineProperty(input, 'files', { configurable: true, value: [new File([csv], 'fixture.csv')] });
      await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    },
  };
}

describe('Books bank workspace', () => {
  it('keeps sample imports out of a shared shop and distinguishes a file preview from a saved bank line', async () => {
    const owner = addStaff(emptyLedger(), { name: 'Sample owner', role: 'owner', pin: '1000', at }).state;
    const page = desk(owner, 'shared');
    expect(page.box.textContent).not.toContain('Load sample bank file');
    await page.upload('Date,Description,Amount\n2026-12-01,Sample paper order,-19.95\nbad,Bad row,0');
    expect(page.box.textContent).toContain('File preview · Valid rows 1 · Skipped 1');
    expect(page.box.textContent).toContain('Sample paper order');
    page.rollBack();
    expect(page.box.textContent).not.toContain('Sample paper order');
    expect(page.box.textContent).toContain('File preview');
    expect(page.box.textContent).not.toContain('Added 1');
    expect(page.box.textContent).not.toContain('Load sample bank file');
  });

  it('opens for the owner and for a new shop, and protects balances and exports for a counter PIN or signed-out till', () => {
    const owner = addStaff(emptyLedger(), { name: 'Sample owner', role: 'owner', pin: '1000', at }).state;
    const shop = addStaff(owner, { name: 'Sample counter', role: 'clerk', pin: '1001', at }).state;
    for (const allowed of [shop, emptyLedger()]) {
      expect(desk(allowed).box.textContent).toContain('For the accountant');
    }
    for (const restricted of [signIn(shop, '1001', at), signOut(shop, at)]) {
      const { box } = desk(restricted);
      expect(box.textContent).toContain('Sign in as the owner');
      expect(box.textContent).not.toContain('Profit after bills');
      expect(box.querySelector('button')).toBeNull();
    }
  });

  it('reports added, duplicate and skipped lines and makes every imported row reachable', async () => {
    const page = desk();
    const lines = Array.from({ length: 61 }, (_, i) => `2026-12-01,Transfer ${i + 1},1.00`);
    const csv = ['Date,Description,Amount', ...lines, 'bad date,Invalid line,1.00'].join('\n');
    await page.upload(csv);
    expect(page.box.textContent).toContain('Added 61 · Already imported 0 · Skipped 1');
    expect(page.box.textContent).not.toContain('Transfer 61');
    page.press('Show more bank lines (60 of 61 shown)');
    expect(page.box.textContent).toContain('Transfer 61');
    await page.upload(csv);
    expect(page.box.textContent).toContain('Added 0 · Already imported 61 · Skipped 1');
    expect(page.books().bank).toHaveLength(61);
  });

  it('keeps the sample bank when an uploaded file has no usable transaction', async () => {
    const { state } = importBankLines(emptyLedger(), {
      lines: [{ date: '2026-12-01', description: 'Sample utilities', amountCents: -4500 }], file: 'sample', sample: true, at,
    });
    const page = desk(state);
    const bank = page.books().bank;
    expect(bank.length).toBeGreaterThan(0);
    await page.upload('Date,Description,Amount\nbad date,Invalid amount,wrong');
    expect(page.box.textContent).toContain('No bank lines to import');
    expect(page.books().sample).toBe(true);
    expect(page.books().bank).toEqual(bank);
  });
});
