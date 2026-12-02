import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { sampleLedger } from '../ledger/sample';
import { BuyDesk } from './BuyDesk';

describe('buy a collection screen', () => {
  it('shows the open buy, sample rates, scanner import and what was bought', () => {
    const html = renderToString(<BuyDesk s={sampleLedger()} run={() => true} onOpen={() => {}} />);
    for (const t of ['BL-1002', 'Charizard ex', 'Read hits from a scanner file', 'Sample settings', 'sample buy rates', 'Take it in and pay', 'BL-1001', 'Commons and uncommons']) expect(html).toContain(t);
  });
});

describe('website sell page', () => {
  it('asks for a rough bulk count with the per-1,000 rates', async () => {
    const { SellCards } = await import('../shop/SellCards');
    const html = renderToString(<SellCards s={sampleLedger()} run={() => true} shopperId={null} />);
    for (const t of ['Got bulk?', 'per 1,000', 'commons and uncommons']) expect(html).toContain(t);
  });
  it('trade-in requests show the bulk count and a Start the buy button', async () => {
    const { TradeRequests } = await import('./Trades');
    const html = renderToString(<TradeRequests s={sampleLedger()} run={() => true} onPrice={() => {}} onLot={() => {}} />);
    for (const t of ['2,400', "the customer&#x27;s count", 'Start the buy']) expect(html).toContain(t);
  });
});
