import '../test/setupDom';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, onTestFinished, vi } from 'vitest';
import { Counter } from '../BackOffice';
import { addProduct, emptyLedger, receiveBatch, saveTax } from '../ledger';

it('reviews the quantity and taxed total without submitting a sale', () => {
  const at = '2026-12-04T15:00:00Z';
  const item = addProduct(emptyLedger(), { sku: 'TEST-TIN', name: 'Sample tin', shelfPriceCents: 500, at });
  const stock = receiveBatch(item.state, { productId: item.productId, qty: 3, unitCostCents: 200, at }).state;
  const s = saveTax(stock, { setUp: true, parts: [{ name: 'Sample tax', bps: 700 }] }, at);
  const run = vi.fn(() => false);
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  onTestFinished(() => { act(() => root.unmount()); host.remove(); });
  act(() => root.render(<Counter s={s} run={run} nav={{ section: 'sell' }} go={() => {}} />));
  const buttons = () => Array.from(host.querySelectorAll('button'));
  const review = () => buttons().find(b => b.textContent === 'Review sale');
  const product = buttons().find(b => b.textContent?.includes('Sample tin'))!;

  expect(review()).toBeUndefined();
  act(() => product.click());
  expect(host.textContent).toContain('1 item · $5.35');
  act(() => product.click());
  expect(host.textContent).toContain('2 items · $10.70');
  act(() => review()!.click());

  expect(document.activeElement?.getAttribute('aria-label')).toBe('Sale total');
  expect(document.activeElement?.textContent).toContain('$10.70');
  expect(run).not.toHaveBeenCalled();
  expect(s.orders).toEqual({});
  expect(buttons().filter(b => b.textContent === 'Charge on North')).toHaveLength(1);
  act(() => buttons().find(b => b.textContent === 'Clear')!.click());
  expect(review()).toBeUndefined();
});
