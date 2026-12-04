import '../test/setupDom';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, onTestFinished, vi } from 'vitest';
import { addNote, addProduct, emptyLedger, receiveBatch, stockOf, type LedgerState } from '../ledger';
import { MiniElement, MiniEvent } from '../test/miniDom';
import { Drops } from './Drops';

function reservationScreen(qty = 1) {
  const at = '2026-12-01T15:00:00Z';
  const { state, productId } = addProduct(emptyLedger(), { name: 'Sample box', sku: 'SAMPLE-BOX', shelfPriceCents: 12500, at });
  let ledger = receiveBatch(state, { productId, qty, unitCostCents: 7500, at }).state;
  ledger = addNote(ledger, { productId, by: 'Sample staff', text: 'One box arrived.', at }).state;
  ledger = addNote(ledger, { productId, by: 'Sample staff', text: 'Pickup is available.', at }).state;
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  const box = host as unknown as MiniElement;
  const run = vi.fn((change: (s: LedgerState) => LedgerState) => {
    ledger = change(ledger);
    render();
    return true;
  });
  const render = (): void => root.render(<Drops s={ledger} run={run} />);
  act(render);
  onTestFinished(() => { act(() => root.unmount()); host.remove(); });

  const button = (name: string) => box.querySelectorAll('button').find(el => el.textContent === name)!;
  const triggers = () => box.querySelectorAll('button').filter(el => el.textContent === 'Reserve');
  const opener = triggers()[1];
  act(() => { opener.focus(); opener.click(); });
  const click = (name: string) => act(() => button(name).click());
  const dialog = () => box.querySelector('dialog');
  const dismiss = (way: string) => {
    if (way === 'backdrop') act(() => dialog()!.click());
    else if (way === 'native cancel') act(() => { dialog()!.dispatchEvent(new MiniEvent('cancel', { bubbles: false })); });
    else click(way);
  };
  return { box, button, click, dialog, dismiss, opener, triggers, run, stock: () => stockOf(ledger, productId), orders: () => Object.values(ledger.orders) };
}

it('focuses Close on opening and returns to the exact Reserve button before an order exists', () => {
  const view = reservationScreen();
  expect(document.activeElement).toBe(view.button('Close'));
  view.click('Close');
  expect(view.dialog()).toBeNull();
  expect(document.activeElement).toBe(view.opener);
  expect(view.run).not.toHaveBeenCalled();
});

it('wraps Tab and Shift+Tab at the reservation controls', () => {
  const view = reservationScreen();
  const reserve = view.button('Reserve one');
  act(() => {
    reserve.focus();
    reserve.dispatchEvent(new MiniEvent('keydown', { key: 'Tab' }));
  });
  expect(document.activeElement).toBe(view.button('Close'));
  act(() => { view.button('Close').dispatchEvent(Object.assign(new MiniEvent('keydown', { key: 'Tab' }), { shiftKey: true })); });
  expect(document.activeElement).toBe(reserve);
});

it('creates one reachable order when Reserve one is activated twice before a rerender', () => {
  const view = reservationScreen(2);
  const reserve = view.button('Reserve one');
  act(() => { reserve.click(); reserve.click(); });
  expect(view.run).toHaveBeenCalledTimes(1);
  expect(view.orders()).toMatchObject([{ status: 'awaiting_payment' }]);
  expect(view.stock()).toMatchObject({ held: 1, available: 1 });
  view.click('Cancel');
  expect(view.stock()).toMatchObject({ held: 0, available: 2 });
});

it.each(['refusal', 'exception'])('allows a new attempt when Reserve one encounters a %s', reason => {
  const view = reservationScreen();
  if (reason === 'refusal') view.run.mockReturnValueOnce(false);
  else view.run.mockImplementationOnce(() => { throw new Error('Sample write failed'); });
  view.click('Reserve one');
  expect(view.dialog()!.textContent).toContain('The reservation did not start.');
  expect(view.orders()).toHaveLength(0);
  view.click('Reserve one');
  expect(view.orders()).toMatchObject([{ status: 'awaiting_payment' }]);
  expect(view.stock().held).toBe(1);
});

it.each(['Close', 'Cancel', 'backdrop', 'native cancel'])('releases the unpaid unit on %s and restores the same pickup entry', way => {
  const view = reservationScreen();
  view.click('Reserve one');
  expect(view.stock().held).toBe(1);
  expect(view.triggers()).toHaveLength(0);
  view.dismiss(way);
  expect(view.dialog()).toBeNull();
  expect(view.orders().map(o => o.status)).toEqual(['cancelled']);
  expect(view.stock()).toMatchObject({ held: 0, available: 1 });
  expect(document.activeElement).toBe(view.triggers()[1]);
});

it.each(['refusal', 'exception'])('keeps the same order open after a cancellation %s and releases it on retry', reason => {
  const view = reservationScreen();
  view.click('Reserve one');
  const id = view.orders()[0].id;
  if (reason === 'refusal') view.run.mockReturnValueOnce(false);
  else view.run.mockImplementationOnce(() => { throw new Error('Sample write failed'); });
  view.dismiss('native cancel');
  expect(view.dialog()!.textContent).toContain('This reservation is still open.');
  expect(view.orders()).toMatchObject([{ id, status: 'awaiting_payment' }]);
  expect(view.stock()).toMatchObject({ held: 1, available: 0 });
  view.click('Cancel');
  expect(view.orders()).toMatchObject([{ id, status: 'cancelled' }]);
  expect(view.stock()).toMatchObject({ held: 0, available: 1 });
  expect(view.dialog()).toBeNull();
});

it('closes a paid pickup without another write and returns to the heading after the last unit sells', () => {
  const view = reservationScreen();
  view.click('Reserve one');
  view.click('Pay with North (test)');
  const writes = view.run.mock.calls.length;
  view.click('Done');
  expect(view.run).toHaveBeenCalledTimes(writes);
  expect(view.orders()).toMatchObject([{ status: 'paid', fulfillment: 'pickup' }]);
  expect(view.stock().available).toBe(0);
  expect(view.dialog()).toBeNull();
  expect(document.activeElement).toBe(view.box.querySelector('h1'));
});
