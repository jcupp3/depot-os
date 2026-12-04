import '../test/setupDom';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { Shelf } from '../Shelf';
import { addProduct, emptyLedger, receiveBatch } from '../ledger';

it('calls the shop membership Lounge in sealed item details', () => {
  const at = '2026-12-04T15:00:00Z';
  const product = addProduct(emptyLedger(), { sku: 'COPY-BOX', name: 'Sample box', kind: 'sealed', shelfPriceCents: 2500, at });
  const { state } = receiveBatch(product.state, { productId: product.productId, qty: 2, unitCostCents: 1000, at });
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    act(() => root.render(<Shelf s={state} run={() => false} openId={product.productId} onOpen={() => {}} />));
    expect(host.textContent).toContain('Lounge price');
    expect(host.textContent).toContain("I'm a Lounge member");
    expect(host.textContent).not.toMatch(/Collectors Club|Mt\. Lebanon/i);
  } finally {
    act(() => root.unmount());
    host.remove();
  }
});

it('keeps the old shop name and unconfirmed neighborhood out of source copy', () => {
  const source = import.meta.glob<string>(['../**/*.ts', '../**/*.tsx', '!../**/*.test.*'], {
    query: '?raw', import: 'default', eager: true,
  });
  const findings: string[] = [];
  for (const [name, copy] of Object.entries(source)) {
    if (/Mt\. Lebanon/i.test(copy)) findings.push(name);
    // PSA's Collectors Club is a separate real program, not the shop's Lounge.
    if (name !== '../ledger/grading.ts' && /Collectors Club/i.test(copy)) findings.push(name);
  }
  expect(Object.keys(source)).toContain('../Shelf.tsx');
  expect(findings).toEqual([]);
});
