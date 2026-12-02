import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { sampleLedger } from '../ledger/sample';
import { emptyLedger } from '../ledger/ledger';
import { StaffDesk } from './Staff';

const run = () => true;
describe('sales tax screen', () => {
  it('shows the rate, the state and county split, and the return numbers', () => {
    const html = renderToString(<StaffDesk s={sampleLedger()} run={run} sub="tax" />);
    for (const t of ['On at', '7%', 'Pennsylvania', 'Allegheny County', 'For the PA return', 'Tax to pay', 'Whatnot sales', 'accountant confirm']) expect(html).toContain(t);
  });
  it('a new shop starts with tax off and says so', () => {
    const html = renderToString(<StaffDesk s={emptyLedger()} run={run} sub="tax" />);
    expect(html).toContain('Save and turn on');
    expect(html).toContain('>Off<');
  });
  it('the day close shows the tax on top of sales', () => {
    expect(renderToString(<StaffDesk s={sampleLedger()} run={run} sub="close" />)).toContain('sales tax');
  });
});
