import '../test/setupDom';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import {
  addProduct, createOrder, emptyLedger, orderTotal, receiptFor, receiptText,
  receiveBatch, recordPayment, recordReturn,
} from '../ledger';
import { fmtTime, money } from '../ui';
import { ReceiptPanel, RECEIPT_SHOP } from './Receipt';

it('shows the full item and ledger amounts while print and email keep the same plain-text slip', () => {
  const at = '2026-12-02T16:00:00Z';
  const name = 'Pittsburgh Collection: limited edition foil & collector accessories';
  const product = addProduct(emptyLedger(), { sku: 'DEMO', name, kind: 'sealed', shelfPriceCents: 1200, at });
  const { state: stock } = receiveBatch(product.state, { productId: product.productId, qty: 4, unitCostCents: 100, at });
  const { state: pending, orderId } = createOrder(stock, {
    channel: 'counter', customerName: 'Sample Buyer', shippingChargedCents: 499, at,
    lines: [{ productId: product.productId, qty: 2, discountCents: 300 }],
  });
  const tip = 200;
  const paid = recordPayment(pending, orderId, {
    processor: 'test', amountCents: orderTotal(pending.orders[orderId]) - 500 + tip,
    tenders: [{ kind: 'gift', ref: 'DEMO-4321', cents: 500 }], tipCents: tip, at,
  });
  const { state: s } = recordReturn(paid, {
    orderId, at, lines: [{ productId: product.productId, qty: 1, refundCents: 1000 }], reason: 'Sample return',
  });
  const r = receiptFor(s, orderId, RECEIPT_SHOP);
  const plain = receiptText(r, fmtTime);
  const box = document.createElement('div');
  document.body.appendChild(box);
  const root = createRoot(box);
  try {
    act(() => root.render(<ReceiptPanel s={pending} orderId={orderId} />));
    expect(box.textContent).toContain('Not paid yet. Not a receipt.');
    act(() => root.render(<ReceiptPanel s={s} orderId={orderId} />));
    expect(box.querySelector('pre')).toBeNull();
    const line = box.querySelector('li')!;
    expect(line.textContent).toContain(`2 × ${name}`);
    expect(line.textContent).toContain('$12.00 each');
    expect(line.textContent).toContain('Discount below: $3.00');
    expect(line.textContent).toContain('Before discount $24.00');
    expect(line.textContent).not.toContain('$21.00');
    expect(plain.split('\n').find(row => row.startsWith('2 x '))).toMatch(/\$24\.00$/);
    const terms = Array.from(box.querySelectorAll('dt')).map(dt => [dt.textContent, dt.parentElement?.querySelector('dd')?.textContent]);
    expect(terms).toEqual([
      ['Subtotal', '$24.00'], ['Discounts', '−$3.00'], ['Shipping', '$4.99'], [r.tax.label, money(r.tax.cents)],
      ['Total', money(r.totalCents)], ...r.paid.map(p => [p.label, money(p.cents)]), ['Includes tip', '$2.00'],
      [`Returned 1 item · ${fmtTime(at)}`, '−$10.00'],
    ]);
    for (const value of [r.warning, r.shop.name, r.shop.address, r.shop.phone, r.shop.footer, r.number, r.customer]) {
      expect(box.textContent).toContain(value);
    }
    const email = new URL(box.querySelector('a')!.getAttribute('href')!);
    expect(email.protocol).toBe('mailto:');
    expect(email.searchParams.get('body')).toBe(plain);
    const print = Array.from(box.querySelectorAll('button')).find(b => b.textContent === 'Print receipt')!;
    vi.stubGlobal('open', () => null);
    act(() => print.click());
    const status = Array.from(box.querySelectorAll('p')).find(p => p.getAttribute('role') === 'status');
    expect(status?.textContent).toContain('The browser blocked the print window.');
    const popup = { document: { write: vi.fn(), close: vi.fn() }, focus: vi.fn(), print: vi.fn() };
    vi.stubGlobal('open', () => popup);
    act(() => print.click());
    const escaped = plain.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    expect(popup.document.write).toHaveBeenCalledWith(expect.stringContaining(`<pre>${escaped}</pre>`));
    expect(popup.print).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllGlobals();
    act(() => root.unmount());
    box.remove();
  }
});
