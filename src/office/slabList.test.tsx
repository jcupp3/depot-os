import { expect, test } from 'vitest';
import { renderToString } from 'react-dom/server';
import { sampleLedger } from '../ledger/sample';
import { SlabList } from './SlabList';

test('slab list shows waiting buyers, first look and the add form', () => {
  const s = sampleLedger();
  const html = renderToString(<SlabList s={s} run={() => true} onOpen={() => {}} />);
  expect(html).toContain('Marcus T.');
  expect(html).toContain('First look until');
  expect(html).toContain('Give them first look');
  expect(html).toContain('Add to the slab list');
  expect(html).toContain('Priya S.');
});
