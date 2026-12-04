import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { addProduct, defaultPlan, emptyLedger, planDiscountCents, receiveBatch, savePlan, setShelfPrice, type LedgerState } from '../ledger';
import { money } from '../ui';
import { Home } from './Home';

const at = '2026-12-03T15:00:00.000Z';
const noop = () => {};

function addBox(s: LedgerState, name: string, cents: number) {
  const { state, productId } = addProduct(s, { name, sku: name, kind: 'sealed', shelfPriceCents: cents, at });
  return { s: receiveBatch(state, { productId, qty: 2, unitCostCents: 100, at }).state, productId };
}

function renderHome(s: LedgerState) {
  return renderToStaticMarkup(<Home s={s} go={noop} openSealed={noop} openSingle={noop} />);
}

describe('advertised Home member prices', () => {
  it('shows the first active plan’s discount on each current catalog price in the spotlight and best sellers', () => {
    const first = addBox(emptyLedger(), 'Spotlight box', 990);
    const second = addBox(first.s, 'Second box', 1234);
    let s = setShelfPrice(second.s, first.productId, 3000, at);
    const original = defaultPlan(s)!;
    s = savePlan(s, { id: original.id, name: original.name, active: false }, at).state;
    s = savePlan(s, { name: 'Advertised plan', sealedPct: 7.25 }, at).state;
    s = savePlan(s, { name: 'Another active plan', sealedPct: 50 }, at).state;
    const price = money(3000 - planDiscountCents(s, defaultPlan(s), first.productId, 3000));

    const html = renderHome(s);
    expect(html).toContain('$30.00');
    expect(html).toContain('$12.34');
    expect(html.match(/Members \$[\d.,]+/g)).toEqual([`Members ${price}`, `Members ${price}`, 'Members $11.45']);
  });

  it.each(['no active plan', 'zero sealed discount'] as const)('shows the regular price alone with %s', (setting) => {
    const { s } = addBox(emptyLedger(), 'Test box', 1234);
    const plan = defaultPlan(s)!;
    const patch = setting === 'no active plan' ? { active: false } : { sealedPct: 0 };
    const html = renderHome(savePlan(s, { id: plan.id, name: plan.name, ...patch }, at).state);

    expect(html).toContain('$12.34');
    expect(html).not.toContain('Members $');
  });
});
