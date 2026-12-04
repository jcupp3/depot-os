import '../test/setupDom';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, onTestFinished, vi } from 'vitest';
import { addProduct, createOrder, createShow, emptyLedger, payOrder, receiveBatch, reserveForShow, sampleNorthReport } from '../ledger';
import { NorthReportPanel } from './NorthReport';
import { WhatnotImportBox } from './WhatnotImport';
import { MiniElement, MiniEvent } from '../test/miniDom';

const at = '2026-11-28T15:00:00.000Z';
const csv = 'Order ID,Order Date,Buyer,Product Name,SKU,Quantity,Sold Price,Shipping Paid,Commission,Payment Processing Fee,Shipping Label,Status\nWN-DEMO,2026-11-28 20:05,sample_buyer,Sample box,SMP-BOX,1,142.00,8.50,11.36,4.56,9.10,Completed';

function file(name: string) {
  let resolve!: (text: string) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<string>((yes, no) => { resolve = yes; reject = no; });
  return { name, text: () => promise, resolve, reject };
}

function screen(kind: 'north' | 'whatnot') {
  const item = addProduct(emptyLedger(), { sku: 'SMP-BOX', name: 'Sample box', shelfPriceCents: 14999, at });
  let state = receiveBatch(item.state, { productId: item.productId, qty: 8, unitCostCents: 9000, at }).state;
  const order = createOrder(state, { channel: 'counter', lines: [{ productId: item.productId, qty: 1 }], at });
  state = payOrder(order.state, { orderId: order.orderId, rest: { processor: 'north', transactionId: 'TEST-NORTH' }, at });
  const first = createShow(state, 'First sample show', '2026-11-28', at);
  state = reserveForShow(first.state, first.showId, item.productId, 2, at);
  const second = createShow(state, 'Second sample show', '2026-11-28', at);
  state = reserveForShow(second.state, second.showId, item.productId, 2, at);
  let showId = first.showId;
  const report = sampleNorthReport(state, ['2026-11-28']);
  const host = document.createElement('div');
  const box = host as unknown as MiniElement;
  const root = createRoot(host);
  const run = vi.fn((change: (s: typeof state) => typeof state) => { state = change(state); render(); return true; });
  const render = () => root.render(kind === 'north' ? <NorthReportPanel s={state} run={run} /> : <WhatnotImportBox s={state} run={run} showId={showId} />);
  act(render);
  onTestFinished(() => act(() => root.unmount()));
  return {
    box, run, report, state: () => state,
    button: (name: RegExp) => box.querySelectorAll('button').find(b => name.test(b.textContent)),
    select: (f?: Pick<File, 'name' | 'text'>) => {
      const input = box.querySelectorAll('input')[0];
      Object.assign(input, { files: f ? [f] : [] });
      input.dispatchEvent(new MiniEvent('change'));
    },
    nextShow: () => { showId = second.showId; render(); },
    dismissPicker: () => box.querySelectorAll('input')[0].dispatchEvent(new MiniEvent('cancel')),
  };
}

it('retires North fees immediately on replacement, including a stale action before rerender', async () => {
  const view = screen('north');
  await act(async () => view.select({ name: 'old.csv', text: async () => view.report }));
  const previous = view.button(/^Fill in/);
  expect(previous).toBeDefined();
  const replacement = file('replacement.csv');
  act(() => { view.select(replacement); previous!.click(); });
  expect(view.run).not.toHaveBeenCalled();
  expect(view.button(/^Fill in/)).toBeUndefined();
  await act(async () => replacement.reject(new Error('Read failed')));
  expect(view.box.textContent).toContain('Couldn’t read replacement.csv');
  expect(view.box.textContent).not.toContain('Report: old.csv');
  expect(view.button(/^Fill in/)).toBeUndefined();
});

it('keeps the chosen North sample when an older file finishes later', async () => {
  const view = screen('north');
  const pending = file('late.csv');
  act(() => view.select(pending));
  act(() => view.button(/^Try a sample report/)!.click());
  await act(async () => pending.resolve(view.report));
  expect(view.box.textContent).toContain('Report: sample report');
  expect(view.box.textContent).not.toContain('Report: late.csv');
  act(() => view.button(/^Fill in/)!.click());
  expect(view.run).toHaveBeenCalledTimes(1);
  expect(view.button(/^Fill in/)).toBeUndefined();
});

it('imports only the latest Whatnot file and ignores an earlier read failure', async () => {
  const view = screen('whatnot');
  const older = file('older.csv');
  const latest = file('latest.csv');
  act(() => { view.select(older); view.select(latest); });
  await act(async () => latest.resolve(csv));
  await act(async () => older.reject(new Error('Old failure')));
  expect(view.box.textContent).toContain('latest.csv');
  expect(view.box.textContent).not.toContain('Old failure');
  act(() => view.button(/^Import 1 order/)!.click());
  expect(view.run).toHaveBeenCalledTimes(1);
  expect(Object.values(view.state().orders).filter(o => o.channel === 'whatnot')).toHaveLength(1);
});

it('rejects stale Whatnot submission, cancellation and reads from a previous show', async () => {
  const view = screen('whatnot');
  await act(async () => view.select({ name: 'old.csv', text: async () => csv }));
  const previous = view.button(/^Import 1 order/)!;
  const pending = file('pending.csv');
  act(() => { view.select(pending); previous.click(); });
  expect(view.run).not.toHaveBeenCalled();
  act(() => view.button(/^Cancel$/)!.click());
  await act(async () => pending.resolve(csv));
  expect(view.button(/^Import/)).toBeUndefined();
  const otherShow = file('first-show.csv');
  act(() => view.select(otherShow));
  act(view.nextShow);
  await act(async () => otherShow.resolve(csv));
  expect(view.box.textContent).not.toContain('first-show.csv');
  expect(view.button(/^Import/)).toBeUndefined();
  expect(view.run).not.toHaveBeenCalled();
});

it('invalidates ready and pending files when the native picker is dismissed', async () => {
  for (const kind of ['north', 'whatnot'] as const) {
    const view = screen(kind);
    await act(async () => view.select({ name: 'ready.csv', text: async () => kind === 'north' ? view.report : csv }));
    const action = view.button(kind === 'north' ? /^Fill in/ : /^Import 1 order/)!;
    expect(action).toBeDefined();
    act(() => { view.dismissPicker(); action.click(); });
    expect(view.run).not.toHaveBeenCalled();
    expect(view.button(/^(Fill in|Import)/)).toBeUndefined();
    const pending = file('cancelled.csv');
    act(() => view.select(pending));
    act(view.dismissPicker);
    await act(async () => pending.reject(new Error('Late cancelled error')));
    expect(view.box.textContent).not.toContain('Late cancelled error');
    expect(view.box.textContent).not.toContain('cancelled.csv');
    expect(view.run).not.toHaveBeenCalled();
  }
});
