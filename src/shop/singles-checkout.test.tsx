import '../test/setupDom';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, onTestFinished, vi } from 'vitest';
import { addProduct, emptyLedger, receiveBatch, stockOf, type LedgerState } from '../ledger';
import { MiniElement, MiniEvent } from '../test/miniDom';
import { SinglesCase } from './SinglesCase';

function caseScreen() {
  const at = '2026-11-28T15:00:00.000Z';
  const { state, productId } = addProduct(emptyLedger(), { name: 'Sample single', sku: 'SMP-1', kind: 'raw', shelfPriceCents: 35000, at });
  let ledger = receiveBatch(state, { productId, qty: 1, unitCostCents: 10000, at }).state;
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  const box = host as unknown as MiniElement;
  const run = vi.fn((change: (s: LedgerState) => LedgerState) => {
    ledger = change(ledger);
    render();
    return true;
  });
  const render = (): void => root.render(<SinglesCase s={ledger} run={run} shopperId={null} />);
  act(render);
  onTestFinished(() => { act(() => root.unmount()); host.remove(); });
  const card = () => box.querySelectorAll('button').find(el => el.textContent.includes('Sample single'));
  const button = (name: string) => box.querySelectorAll('button').find(el => el.textContent === name)!;
  const open = () => act(() => { const item = card()!; item.focus(); item.click(); });
  const click = (name: string) => act(() => button(name).click());
  const dialog = () => box.querySelector('dialog') ?? box.querySelectorAll('[role]').find(el => el.getAttribute('role') === 'dialog') ?? null;
  const key = (name: string) => act(() => { dialog()!.dispatchEvent(new MiniEvent('keydown', { key: name })); });
  return { box, run, open, click, key, card, button, dialog, stock: () => stockOf(ledger, productId), orders: () => Object.values(ledger.orders) };
}

it('focuses Close and returns to the card on Escape before checkout, without a ledger write', () => {
  const view = caseScreen();
  view.open();
  expect(document.activeElement).toBe(view.button('Close'));
  view.key('Escape');
  expect(view.dialog()).toBeNull();
  expect(document.activeElement).toBe(view.card());
  expect(view.run).not.toHaveBeenCalled();
});

it.each(['Cancel checkout', 'backdrop', 'Escape'])('releases an unpaid single on %s and focuses the newly available card', control => {
  const view = caseScreen();
  view.open();
  view.click('Pay now, pick up in store');
  expect(view.orders()[0].status).toBe('awaiting_payment');
  expect(view.stock().held).toBe(1);
  expect(view.card()).toBeUndefined();
  if (control === 'backdrop') act(() => view.dialog()!.click());
  else if (control === 'Escape') view.key('Escape');
  else view.click(control);
  expect(view.orders().map(o => o.status)).toEqual(['cancelled']);
  expect(view.stock().available).toBe(1);
  expect(view.stock().held).toBe(0);
  expect(view.dialog()).toBeNull();
  expect(document.activeElement).toBe(view.card());
});

it.each(['Cancel checkout', 'Decline'])('keeps the pending checkout available for retry when %s fails', control => {
  const view = caseScreen();
  view.open();
  view.click('Pay now, pick up in store');
  view.run.mockReturnValueOnce(false);
  view.click(control);
  expect(view.orders()[0].status).toBe('awaiting_payment');
  expect(view.stock().held).toBe(1);
  expect(view.dialog()!.textContent).toContain('Checkout is still open.');
  expect(view.button('Approve test payment')).toBeDefined();
  view.click('Cancel checkout');
  expect(view.orders()[0].status).toBe('cancelled');
  expect(view.stock().available).toBe(1);
});

it('preserves a paid pickup on close and focuses the case heading when its only copy has sold', () => {
  const view = caseScreen();
  view.open();
  view.click('Pay now, pick up in store');
  view.click('Approve test payment');
  expect(view.dialog()!.textContent).toContain('reserved for pickup');
  const writes = view.run.mock.calls.length;
  view.click('Close');
  expect(view.run).toHaveBeenCalledTimes(writes);
  expect(view.orders().map(o => [o.status, o.fulfillment])).toEqual([['paid', 'pickup']]);
  expect(view.stock().available).toBe(0);
  expect(view.dialog()).toBeNull();
  expect(document.activeElement).toBe(view.box.querySelector('h1'));
});
