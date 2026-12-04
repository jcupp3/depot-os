import '../test/setupDom';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { Stock } from '../BackOffice';
import { addProduct, createOrder, createShow, emptyLedger, receiveBatch, reserveForShow, type LedgerState } from '../ledger';

it('shows the cost of all stock, including order and show holds, and updates after receiving', () => {
  const at = '2026-12-03T15:00:00Z';
  const product = addProduct(emptyLedger(), { sku: 'SAMPLE-BOX', name: 'Sample box', shelfPriceCents: 5000, at });
  let state = receiveBatch(product.state, { productId: product.productId, qty: 4, unitCostCents: 3000, at }).state;
  state = receiveBatch(state, { productId: product.productId, qty: 6, unitCostCents: 3400, at }).state;
  state = createOrder(state, { channel: 'counter', lines: [{ productId: product.productId, qty: 2 }], at }).state;
  const show = createShow(state, 'Sample stream', '2026-12-03', at);
  state = reserveForShow(show.state, show.showId, product.productId, 3, at);

  const box = document.createElement('div');
  document.body.appendChild(box);
  const root = createRoot(box);
  const render = (s: LedgerState) => {
    const before = JSON.stringify(s);
    act(() => root.render(<Stock s={s} run={() => { throw new Error('Viewing stock must not write'); }} go={() => {}} nav={{ section: 'stock' }} />));
    expect(JSON.stringify(s)).toBe(before);
  };
  try {
    render(state);
    expect(box.textContent).toContain('5 on shelf');
    expect(box.textContent).toContain('2 in orders');
    expect(box.textContent).toContain('3 for shows');
    expect(box.textContent).toContain('cost $32.40');

    state = receiveBatch(state, { productId: product.productId, qty: 2, unitCostCents: 4200, at }).state;
    render(state);
    expect(box.textContent).toContain('7 on shelf');
    expect(box.textContent).toContain('cost $34.00');
    expect(box.textContent).not.toContain('cost $32.40');
  } finally {
    act(() => root.unmount());
    box.remove();
  }
});
