import { expect, test } from 'vitest';
import { renderToString } from 'react-dom/server';
import { emptyLedger } from '../ledger/ledger';
import { sampleLedger } from '../ledger/sample';
import { HotListPanel } from './HotList';

test('hot list shows movers, grading picks and customer asks with where the prices came from', () => {
  const html = renderToString(<HotListPanel s={sampleLedger()} onOpen={() => {}} onAsks={() => {}} />);
  expect(html).toContain('Hot list');
  expect(html).toContain('Moving up');
  expect(html).toContain('Paul Skenes');
  expect(html).toContain('Cooling: Mew ex');
  expect(html).toContain('Worth grading');
  expect(html).toContain('Customers asking');
  expect(html).toContain('Umbreon');
  expect(html).toContain('Prices: Sample prices (demo)');
});

test('hot list stays out of the way on an empty shop', () => {
  expect(renderToString(<HotListPanel s={emptyLedger()} onOpen={() => {}} onAsks={() => {}} />)).toBe('');
});
