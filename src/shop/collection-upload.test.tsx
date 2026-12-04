import { act } from 'react';
import { describe, expect, it } from 'vitest';
import { readCardFile, type LedgerState } from '../ledger';
import { STORE_KEY } from '../store';
import { byText, click, find, mount, text, type } from '../test/harness';
import { MiniEvent } from '../test/miniDom';

function openSell() {
  mount();
  click(byText('button', 'Sell to us'));
  type(byText('label', 'Your name').querySelector('input'), 'Sample Collector');
}

function bytes(csv: string) {
  return new TextEncoder().encode(csv).buffer;
}

function drop(name: string, arrayBuffer: () => Promise<ArrayBuffer>) {
  const zone = find(e => e.classList?.contains('sheet-drop'));
  zone.dispatchEvent(Object.assign(new MiniEvent('drop'), { dataTransfer: { files: [{ name, arrayBuffer }] } }));
}

const submit = () => byText('button', 'Send my list to the counter');

describe('collection upload', () => {
  it('keeps the drop highlight across children and clears it when leaving the zone', () => {
    openSell();
    const zone = find(e => e.classList?.contains('sheet-drop'));
    act(() => zone.dispatchEvent(new MiniEvent('dragover')));
    expect(zone.classList.contains('over')).toBe(true);
    act(() => zone.dispatchEvent(Object.assign(new MiniEvent('dragleave'), { relatedTarget: zone.querySelector('b') })));
    expect(zone.classList.contains('over')).toBe(true);
    act(() => zone.dispatchEvent(Object.assign(new MiniEvent('dragleave'), { relatedTarget: document.body })));
    expect(zone.classList.contains('over')).toBe(false);
  });

  it('downloads a CSV that the public reader imports with quantities and grade intact', async () => {
    openSell();
    const link = byText('a', 'Download a template');
    const href = link.getAttribute('href') as string;
    const csv = decodeURIComponent(href.slice(href.indexOf(',') + 1));
    const name = link.getAttribute('download');
    expect(href).toMatch(/^data:text\/csv;charset=utf-8,/);
    expect(name).toBe('card-collection-template.csv');
    expect(Array.from(new Uint8Array(bytes(csv), 0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const result = await readCardFile({ name, arrayBuffer: async () => bytes(csv) });
    expect(result).toEqual({
      skipped: 0,
      cards: [
        { card: { name: 'Charizard ex', game: 'Pokémon', set: '151', number: '199/165', condition: 'NM' }, qty: 2 },
        { card: { name: 'Umbreon ex', game: 'Pokémon', set: 'Prismatic Evolutions', number: '161/131', grader: 'PSA', grade: '10', cert: 'DEMO-001' }, qty: 1 },
      ],
    });
  });

  it('ignores an older read, submits the latest file once, and opens an empty new list', async () => {
    openSell();
    let finishFirst!: (value: ArrayBuffer) => void;
    const first = new Promise<ArrayBuffer>(resolve => { finishFirst = resolve; });
    act(() => drop('first.csv', () => first));
    await act(async () => drop('replacement.csv', async () => bytes('Card Name,Quantity\r\nSample Card,3')));
    await act(async () => finishFirst(bytes('Card Name\r\nOld Card')));
    expect(text()).toContain('replacement.csv · 3 cards in 1 row');
    expect(text()).not.toContain('Old Card');
    const zone = find(e => e.classList?.contains('sheet-drop'));
    act(() => zone.dispatchEvent(new MiniEvent('dragover')));
    expect(zone.classList.contains('over')).toBe(true);
    click(submit());
    const state: LedgerState = JSON.parse(localStorage.getItem(STORE_KEY)!);
    const requests = Object.values(state.trades).filter(t => t.name === 'Sample Collector');
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ file: 'replacement.csv', cards: [{ card: { name: 'Sample Card' }, qty: 3 }] });
    click(byText('button', 'Start another list'));
    expect(byText('button', 'Remove file')).toBeFalsy();
    expect(text()).not.toContain('replacement.csv');
    expect(find(e => e.classList?.contains('sheet-drop')).classList.contains('over')).toBe(false);
    expect(submit().disabled).toBe(true);
  });

  it('blocks submission during replacement and recovers when a file fails', async () => {
    openSell();
    await act(async () => drop('old.csv', async () => bytes('Card Name\r\nPrevious Card')));
    type(find(e => e.getAttribute('placeholder') === 'Charizard ex'), 'Manually added card');
    let fail!: (error: Error) => void;
    const pending = new Promise<ArrayBuffer>((_, reject) => { fail = reject; });
    act(() => drop('new.csv', () => pending));
    expect(submit().disabled).toBe(true);
    expect(text()).not.toContain('Previous Card');
    const saved = localStorage.getItem(STORE_KEY);
    click(submit());
    expect(localStorage.getItem(STORE_KEY)).toBe(saved);
    await act(async () => fail(new Error('File unavailable')));
    expect(text()).toContain('File unavailable');
    expect(text()).toContain('No uploaded cards are included. Choose a file again or enter cards below.');
    expect(find(e => e.getAttribute('placeholder') === 'Charizard ex').value).toBe('Manually added card');
    expect(text()).not.toContain('Previous Card');
    await act(async () => drop('new.csv', async () => bytes('Card Name\r\nRetried Card')));
    expect(text()).toContain('Retried Card');
    expect(text()).not.toContain('File unavailable');
    expect(submit().disabled).toBe(false);
  });
});
