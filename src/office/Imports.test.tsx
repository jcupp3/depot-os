import '../test/setupDom';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyLedger, type LedgerState } from '../ledger';
import { MiniElement, MiniEvent } from '../test/miniDom';
import { ImportDesk } from './Imports';

const items = 'SKU,Item Name,Price,Unit Cost,Quantity\nDEMO-001,Sample box,5,2,1';
const gifts = 'Gift Card Number,Balance,Status\nDEMO-2000,12.00,Active';
type TestFile = Pick<File, 'name' | 'text'>;

function pendingFile(name: string) {
  let resolve!: (text: string) => void;
  let reject!: (error: Error) => void;
  const contents = new Promise<string>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { name, text: () => contents, resolve, reject };
}

let root: Root;
afterEach(() => {
  act(() => root.unmount());
});

function screen() {
  const host = document.createElement('div');
  const box = host as unknown as MiniElement;
  let state = emptyLedger();
  const run = vi.fn((change: (s: LedgerState) => LedgerState) => {
    state = change(state);
    return true;
  });
  root = createRoot(host);
  act(() => root.render(<ImportDesk s={state} run={run} />));
  const [stock, customers, cards] = box.querySelectorAll('input');
  const button = (name: string) => box.querySelectorAll('button').find((b) => b.textContent === name);
  return { box, stock, customers, cards, button, run, state: () => state };
}

function select(input: MiniElement, file?: TestFile) {
  Object.assign(input, { files: file ? [file] : [] });
  input.value = file ? `C:\\fakepath\\${file.name}` : '';
  input.dispatchEvent(new MiniEvent('change'));
}

describe('import file selection', () => {
  it('previews and imports only the latest file across sections when the first read finishes last', async () => {
    const view = screen();
    const a = pendingFile('stock.csv');
    const b = pendingFile('cards.csv');
    act(() => select(view.stock, a));
    act(() => select(view.cards, b));
    expect(view.button('Import')).toBeUndefined();
    await act(async () => b.resolve(gifts));
    await act(async () => a.resolve(items));
    expect(view.box.textContent).toContain('cards.csv');
    expect(view.box.textContent).not.toContain('stock.csv');
    act(() => view.button('Import')!.click());
    expect(view.run).toHaveBeenCalledTimes(1);
    expect(Object.values(view.state().giftCards)).toMatchObject([{ code: 'DEMO-2000', balanceCents: 1200 }]);
    expect(view.state().products).toEqual({});
    expect(view.button('Import')).toBeUndefined();
  });

  it('retires the ready preview immediately and keeps it retired if the replacement fails', async () => {
    const view = screen();
    await act(async () => select(view.stock, { name: 'old.csv', text: async () => items }));
    const previousImport = view.button('Import')!;
    const replacement = pendingFile('replacement.csv');
    act(() => {
      select(view.stock, replacement);
      previousImport.click();
    });
    expect(view.run).not.toHaveBeenCalled();
    expect(view.button('Import')).toBeUndefined();
    await act(async () => replacement.reject(new Error('File unavailable')));
    const section = view.box.querySelectorAll('section').find((s) => s.getAttribute('aria-label') === 'Items and stock')!;
    expect(section.textContent).toContain('replacement.csv');
    expect(section.textContent).toContain('File unavailable');
    expect(view.box.textContent).not.toContain('old.csv');
    expect(view.button('Import')).toBeUndefined();
  });

  it('ignores a late read or error after cancelling or clearing a selection', async () => {
    const view = screen();
    const a = pendingFile('cancelled.csv');
    act(() => select(view.stock, a));
    act(() => view.button('Cancel')!.click());
    await act(async () => a.resolve(items));
    const b = pendingFile('cleared.csv');
    act(() => select(view.cards, b));
    act(() => select(view.cards));
    await act(async () => b.reject(new Error('Read failed')));
    expect(view.box.textContent).not.toMatch(/cancelled\.csv|cleared\.csv|Read failed/);
    expect(view.button('Import')).toBeUndefined();
    expect(view.run).not.toHaveBeenCalled();
  });

  it('keeps the latest preview when an earlier file fails and accepts the same file again after cancel', async () => {
    const view = screen();
    const earlier = pendingFile('earlier.csv');
    const sameFile = { name: 'cards.csv', text: vi.fn(async () => gifts) };
    act(() => select(view.customers, earlier));
    await act(async () => select(view.cards, sameFile));
    await act(async () => earlier.reject(new Error('Old read failed')));
    expect(view.box.textContent).not.toContain('Old read failed');
    expect(view.box.textContent).toContain('cards.csv');
    act(() => view.button('Cancel')!.click());
    expect(view.cards.value).toBe('');
    await act(async () => select(view.cards, sameFile));
    expect(sameFile.text).toHaveBeenCalledTimes(2);
    expect(view.button('Import')).toBeDefined();
    expect(view.run).not.toHaveBeenCalled();
  });

  it('keeps the native file controls focusable and clears a preview when the picker is dismissed', async () => {
    const view = screen();
    for (const input of [view.stock, view.customers, view.cards]) {
      expect(input.type).toBe('file');
      expect(input.hasAttribute('hidden')).toBe(false);
      expect(input.getAttribute('tabindex')).not.toBe('-1');
      expect(input.getAttribute('aria-label')).toMatch(/ file$/);
    }
    await act(async () => select(view.stock, { name: 'ready.csv', text: async () => items }));
    expect(view.button('Import')).toBeDefined();
    act(() => {
      view.stock.dispatchEvent(new MiniEvent('cancel'));
    });
    expect(view.button('Import')).toBeUndefined();
    expect(view.run).not.toHaveBeenCalled();
  });
});
