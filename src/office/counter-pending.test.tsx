import '../test/setupDom';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, onTestFinished, vi } from 'vitest';
import { Counter } from '../BackOffice';
import { createApiClient } from '../api/client';
import { addCustomer, addProduct, adjustCredit, cancelOrder, emptyLedger, payOrder, receiveBatch, type LedgerState } from '../ledger';
import { SharedContext, type Shared } from '../shared';
import { MiniElement } from '../test/miniDom';

const at = '2026-12-02T17:00:00Z';

function counterPage() {
  const item = addProduct(emptyLedger(), { sku: 'TIN-100', name: 'Test tin', shelfPriceCents: 500, at });
  const received = receiveBatch(item.state, { productId: item.productId, qty: 4, unitCostCents: 300, at });
  const customer = addCustomer(received.state, { name: 'Sample collector', at });
  let ledger = adjustCredit(customer.state, customer.customerId, 800, at, 'Sample credit');
  const requests: Array<(ok: boolean) => void> = [];
  const command = vi.fn<Shared['command']>(() => new Promise<boolean>((resolve) => { requests.push(resolve); }));
  const unused = async (): Promise<never> => { throw new Error('Unexpected API request'); };
  const api = createApiClient({ fetch: unused });
  const box = document.createElement('div');
  document.body.appendChild(box);
  const root = createRoot(box);
  const run = vi.fn<Shared['run']>((change) => {
    ledger = change(ledger);
    render();
    return true;
  });
  function render() {
    const live: Shared = {
      mode: 'shared', state: ledger, me: { id: 'staff', name: 'Sam', role: 'manager' },
      version: 1, saving: false, command, api, run, signIn: unused, signOut: unused, runConfirmed: unused, commandResult: unused,
    };
    root.render(<SharedContext.Provider value={live}><Counter s={ledger} run={run} nav={{ section: 'sell' }} go={() => {}} /></SharedContext.Provider>);
  }
  act(render);
  onTestFinished(() => { act(() => root.unmount()); box.remove(); });
  const button = (name: RegExp) => {
    const match = Array.from(box.querySelectorAll('button')).find((el) => name.test(el.textContent ?? ''));
    if (!match) throw new Error(`Missing counter control ${name}`);
    return match;
  };
  const field = (selector: 'input' | 'select', value: string) => {
    const el = box.querySelector(selector)!;
    act(() => {
      Object.getOwnPropertyDescriptor(MiniElement.prototype, 'value')!.set!.call(el, value);
      el.dispatchEvent(new Event(selector === 'input' ? 'input' : 'change', { bubbles: true }));
    });
  };
  return {
    box, button, field, command, run, customerId: customer.customerId,
    orders: () => Object.values(ledger.orders),
    order: () => Object.values(ledger.orders)[0],
    refresh: (update: (s: LedgerState) => LedgerState) => act(() => {
      ledger = update(ledger);
      render();
    }),
    press: (name: RegExp) => act(() => button(name).click()),
    settle: (index: number, update?: (s: LedgerState) => LedgerState) => act(async () => {
      if (update) { ledger = update(ledger); render(); }
      requests[index](!!update);
    }),
  };
}

it('creates one order for two checkout activations in one batch, then permits checkout after cancellation', async () => {
  const page = counterPage();
  page.press(/Test tin/);
  const charge = page.button(/^Charge on North$/);
  act(() => { charge.click(); charge.click(); });
  expect(page.run).toHaveBeenCalledTimes(1);
  expect(page.orders()).toHaveLength(1);
  const first = page.order();
  expect(first.status).toBe('awaiting_payment');
  page.press(/^Decline$/);
  await page.settle(0, (s) => cancelOrder(s, first.id, at));
  page.press(/^Charge on North$/);
  expect(page.orders().map((order) => order.status)).toEqual(['cancelled', 'awaiting_payment']);
});

it('keeps checkout available after a refused local creation', () => {
  const page = counterPage();
  page.press(/Test tin/);
  page.run.mockReturnValueOnce(false);
  page.press(/^Charge on North$/);
  expect(page.orders()).toHaveLength(0);
  expect(page.box.textContent).toContain('1 in sale');
  page.press(/^Charge on North$/);
  expect(page.orders()).toHaveLength(1);
  expect(page.order().status).toBe('awaiting_payment');
});

it('shows the receipt when a later shared refresh confirms an unconfirmed payment', async () => {
  const page = counterPage();
  page.press(/Test tin/);
  page.press(/^Charge on North$/);
  const order = page.order();
  page.press(/^Charge on North$/);
  await page.settle(0);
  expect(page.box.textContent).toContain('Payment unconfirmed');
  expect(page.box.textContent).not.toContain('Receipt, order');
  page.refresh((s) => payOrder(s, { orderId: order.id, rest: { processor: 'north', transactionId: 'sample-paid' }, at }));
  expect(page.box.textContent).toContain(`Receipt, order ${order.number}`);
  expect(page.box.textContent).not.toContain('Payment unconfirmed');
  page.press(/^Done$/);
  expect(page.box.textContent).toContain('Tap an item to add it.');
  expect(page.button(/^Charge on North$/).disabled).toBe(true);
  expect(page.command).toHaveBeenCalledTimes(1);
  expect(page.run).toHaveBeenCalledTimes(1);
  expect(page.orders()).toHaveLength(1);
});

it('locks North, split cash and decline together and retries the same order after a refusal', async () => {
  const page = counterPage();
  page.press(/Test tin/);
  page.press(/^Charge on North$/);
  const order = page.order();
  const north = page.button(/^Charge on North$/);
  const cash = page.button(/^Take .* cash$/);
  const decline = page.button(/^Decline$/);
  act(() => { north.click(); north.click(); cash.click(); decline.click(); });
  expect(page.command).toHaveBeenCalledTimes(1);
  expect(page.command.mock.calls[0].slice(0, 2)).toEqual(['order.pay', { orderId: order.id, rest: { processor: 'north' } }]);
  expect(page.box.querySelector('fieldset')?.hasAttribute('disabled')).toBe(true);
  expect(page.box.textContent).toContain('Confirming payment');
  await page.settle(0);
  expect(page.box.textContent).toContain('Payment unconfirmed');
  expect(page.box.textContent).not.toContain('Receipt, order');
  expect(page.box.querySelector('fieldset')?.hasAttribute('disabled')).toBe(false);
  page.press(/^Take .* cash$/);
  expect(page.command.mock.calls[1].slice(0, 2)).toEqual(['order.pay', { orderId: order.id, rest: { processor: 'cash' } }]);
  await page.settle(1, (s) => payOrder(s, { orderId: order.id, rest: { processor: 'cash' }, at }));
  expect(page.box.textContent).toContain(`Receipt, order ${order.number}`);
});

it('holds the original cart through a failed cancellation and ignores Enter while the terminal is open', async () => {
  const page = counterPage();
  page.press(/Test tin/);
  page.field('input', 'TIN-100');
  page.press(/^Charge on North$/);
  const order = page.order();
  const search = page.box.querySelector('input')!;
  expect(search.disabled).toBe(true);
  act(() => { search.dispatchEvent(Object.assign(new Event('keydown', { bubbles: true }), { key: 'Enter' })); });
  page.press(/^Decline$/);
  expect(page.box.textContent).toContain('Cancelling order');
  page.press(/^Charge on North$/);
  expect(page.command).toHaveBeenCalledTimes(1);
  await page.settle(0);
  expect(page.box.textContent).toContain('Cancellation unconfirmed');
  page.press(/^Decline$/);
  const cancel = ['order.cancel', { orderId: order.id, reason: 'card declined at the counter' }];
  expect(page.command.mock.calls.map((args) => args.slice(0, 2))).toEqual([cancel, cancel]);
  await page.settle(1, (s) => cancelOrder(s, order.id, at));
  expect(page.box.textContent).toContain('1 in sale');
  expect(page.box.textContent).not.toContain('2 in sale');
  expect(search.disabled).toBe(false);
});

it('keeps the terminal and store credit available until full-credit payment is confirmed', async () => {
  const page = counterPage();
  page.field('select', page.customerId);
  page.press(/Test tin/);
  page.press(/^Charge on North$/);
  const order = page.order();
  const credit = { customerId: page.customerId, cents: 500 };
  page.press(/^Use .* store credit instead$/);
  expect(page.command.mock.calls[0].slice(0, 2)).toEqual(['order.pay', { orderId: order.id, credit }]);
  await page.settle(0);
  expect(page.box.textContent).toContain('Payment unconfirmed');
  expect(page.order().status).toBe('awaiting_payment');
  page.press(/^Use .* store credit instead$/);
  await page.settle(1, (s) => payOrder(s, { orderId: order.id, credit, at }));
  expect(page.box.textContent).toContain(`Receipt, order ${order.number}`);
});

it.each(['rejects', 'throws'])('releases the terminal when the shared command %s and keeps the same order', async (failure) => {
  const page = counterPage();
  page.press(/Test tin/);
  page.press(/^Charge on North$/);
  const order = page.order();
  const error = new Error('Sample connection lost');
  if (failure === 'rejects') page.command.mockRejectedValueOnce(error);
  else page.command.mockImplementationOnce(() => { throw error; });
  await act(async () => { page.button(/^Charge on North$/).click(); });
  expect(page.box.textContent).toContain('Payment unconfirmed');
  expect(page.box.querySelector('fieldset')?.hasAttribute('disabled')).toBe(false);
  expect(page.order().status).toBe('awaiting_payment');
  page.press(/^Charge on North$/);
  expect(page.command.mock.calls[1][1]).toEqual({ orderId: order.id, rest: { processor: 'north' } });
  await page.settle(0, (s) => payOrder(s, { orderId: order.id, rest: { processor: 'north', transactionId: 'sample-confirmed' }, at }));
  expect(page.box.textContent).toContain(`Receipt, order ${order.number}`);
});
