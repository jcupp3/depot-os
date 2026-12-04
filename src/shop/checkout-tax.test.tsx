import '../test/setupDom';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, onTestFinished } from 'vitest';
import { addProduct, emptyLedger, receiveBatch, saveTax, setShelfPrice } from '../ledger';
import { Shelf } from '../Shelf';
import type { Run } from '../ui';

const at = '2026-11-20T15:00:00.000Z';

function checkout(webOrders = true, noTax = false) {
  const { state, productId } = addProduct(emptyLedger(), {
    sku: 'TEST-ETB', name: 'Sample trainer box', category: 'Pokémon', kind: 'sealed', shelfPriceCents: 1001, at,
  });
  let shop = receiveBatch(state, { productId, qty: 4, unitCostCents: 500, at }).state;
  shop.products[productId].noTax = noTax;
  shop = saveTax(shop, { setUp: true, webOrders }, at);

  const box = document.createElement('div');
  document.body.appendChild(box);
  const root = createRoot(box);
  const run: Run = (change) => {
    shop = change(shop);
    render();
    return true;
  };
  const render = () => root.render(<Shelf s={shop} run={run} openId={productId} onOpen={() => {}} />);
  onTestFinished(() => {
    act(() => root.unmount());
    box.remove();
  });
  act(render);
  return {
    box,
    order: () => Object.values(shop.orders)[0],
    press(name: string) {
      const button = Array.from(box.querySelectorAll('button')).find((b) => (b.getAttribute('aria-label') || b.textContent) === name);
      if (!button) throw new Error(`Missing checkout button: ${name}`);
      act(() => button.click());
    },
    changePriceAndTax() {
      act(() => {
        shop = setShelfPrice(shop, productId, 1800, at);
        shop = saveTax(shop, { webOrders: false }, at);
        render();
      });
    },
  };
}

describe('website pickup checkout', () => {
  it('previews the member price for two boxes and charges the saved order after the shop changes price and tax', () => {
    const page = checkout();
    page.press('More');
    expect(page.box.textContent).toContain('Subtotal$18.02');
    expect(page.box.textContent).toContain('Sales tax (7%)$1.26');
    expect(page.box.textContent).toContain('Total for pickup$19.28');

    page.press('Pay for pickup');
    expect(page.order().lines[0]).toMatchObject({ qty: 2, discountCents: 200 });
    expect(page.order().taxCents).toBe(126);
    page.changePriceAndTax();
    const terminalAmount = Array.from(page.box.querySelectorAll('span')).find((el) => el.classList.contains('amount'));
    expect(terminalAmount?.textContent).toBe('$19.28');
    page.press('Approve test payment');
    expect(page.order().payment).toMatchObject({ processor: 'north', amountCents: 1928, feeCents: 86 });
    expect(page.box.textContent).toContain('Paid $19.28');
  });

  it('taxes the full shelf price for a shopper without the club discount', () => {
    const page = checkout();
    const member = Array.from(page.box.querySelectorAll('input')).find((input) => input.type === 'checkbox');
    if (!member) throw new Error('Missing club membership checkbox');
    act(() => {
      // The stand-in DOM dispatches clicks but does not toggle checkboxes itself.
      member.checked = false;
      member.click();
    });
    expect(page.box.textContent).toContain('Subtotal$10.01');
    expect(page.box.textContent).toContain('Sales tax (7%)$0.70');
    expect(page.box.textContent).toContain('Total for pickup$10.71');
    page.press('Pay for pickup');
    page.press('Approve test payment');
    expect(page.order().payment?.amountCents).toBe(1071);
  });

  it.each([
    { reason: 'website tax is off', webOrders: false, noTax: false },
    { reason: 'the product is exempt', webOrders: true, noTax: true },
  ])('shows zero tax and charges the discounted subtotal when $reason', ({ webOrders, noTax }) => {
    const page = checkout(webOrders, noTax);
    expect(page.box.textContent).toContain('Sales tax$0.00');
    expect(page.box.textContent).toContain('Total for pickup$9.01');
    page.press('Pay for pickup');
    page.press('Approve test payment');
    expect(page.order().payment?.amountCents).toBe(901);
  });
});
