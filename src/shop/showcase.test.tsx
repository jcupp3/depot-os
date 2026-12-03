import { expect, test } from 'vitest';
import { renderToString } from 'react-dom/server';
import { sampleLedger } from '../ledger/sample';
import { HIGH_END_CENTS, SinglesCase } from './SinglesCase';

test('the case opens with a showcase of the priciest cards and leaves them out of the grid', () => {
  const s = sampleLedger();
  const html = renderToString(<SinglesCase s={s} run={() => true} shopperId={null} />);
  expect(html).toContain('The showcase');
  expect(html).toContain('$250 and up');
  expect(html).toContain('Everything in the case');
  const umbreonSlab = (html.match(/PSA 10<\/span><span class="small muted">Cert 10000161/g) ?? []).length;
  expect(umbreonSlab).toBe(1);
  const big = Object.values(s.products).filter((p) => p.kind !== 'sealed' && p.shelfPriceCents >= HIGH_END_CENTS);
  expect(big.length).toBeGreaterThan(0);
});

test('a slab in the demo shows its cert as a sample number, not a lookup link', () => {
  const s = sampleLedger();
  const slab = Object.values(s.products).find((p) => p.card?.cert === '10000161')!;
  const html = renderToString(<SinglesCase s={s} run={() => true} shopperId={null} initialOpen={slab.id} />);
  expect(html).toContain('PSA cert 10000161 (sample number)');
  expect(html).not.toContain('psacard.com');
});
