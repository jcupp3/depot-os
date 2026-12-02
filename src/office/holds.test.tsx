import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { sampleLedger } from '../ledger/sample';
import { Holds, SplitPay } from './Holds';
import { createOrder } from '../ledger/ledger';

const run = () => true;
describe('cards and holds screens', () => {
  it('gift cards tab shows money held and the sell form', () => {
    const html = renderToString(<Holds s={sampleLedger()} run={run} sub="gift" />);
    for (const t of ['Cards and holds', 'Owed on gift cards', '75.00', 'Sell a gift card', 'counts as a sale when it', 'sample policies']) expect(html).toContain(t);
  });
  it('layaway tab shows the open layaway with what is left', () => {
    const html = renderToString(<Holds s={sampleLedger()} run={run} sub="layaway" />);
    for (const t of ['LW-1001', 'Priya S.', 'left', 'Cancel, refund to credit']) expect(html).toContain(t);
  });
  it('consignment tab shows what is owed and what is on the shelf', () => {
    const html = renderToString(<Holds s={sampleLedger()} run={run} sub="consign" />);
    for (const t of ['Owed to consignors', 'Kev from the Sunday league', 'Lugia V Alt Art', 'Hand back', 'lowest']) expect(html).toContain(t);
  });
  it('policies say they are samples until saved', () => {
    expect(renderToString(<Holds s={sampleLedger()} run={run} sub="policy" />)).toContain('Sample settings');
  });
  it('the counter split payment offers gift card and credit', () => {
    const s = sampleLedger();
    const pid = Object.values(s.products).find((p) => p.sku === 'PKM-151-BUN')!.id;
    const kev = Object.values(s.customers).find((c) => c.name.startsWith('Kev'))!.id;
    const o = createOrder(s, { channel: 'counter', at: new Date().toISOString(), lines: [{ productId: pid, qty: 1 }] });
    const html = renderToString(<SplitPay s={o.state} orderId={o.orderId} customerId={kev} onPay={() => {}} />);
    for (const t of ['Gift card number', 'store credit', 'cash']) expect(html).toContain(t);
  });
});
