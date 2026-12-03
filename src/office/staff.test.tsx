import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { sampleLedger } from '../ledger/sample';
import { StaffDesk } from './Staff';

const run = () => true;
describe('close and staff screen', () => {
  it('close tab shows what the drawer should hold and past closes', () => {
    const html = renderToString(<StaffDesk s={sampleLedger()} run={run} sub="close" />);
    for (const t of ['Close and staff', 'Owner (sample)', 'Cash in the drawer should be', 'Float to start the day', 'Past closes', 'Even', "North&#x27;s own batch report"]) expect(html).toContain(t);
  });
  it('staff tab shows roles and who can do what', () => {
    const html = renderToString(<StaffDesk s={sampleLedger()} run={run} sub="staff" />);
    for (const t of ['Sam (sample)', 'Riley (sample)', 'Who can do what', 'Close out the day', 'Counter staff']) expect(html).toContain(t);
  });
  it('import tab walks through items, customers and gift cards, with where to get each file', () => {
    const html = renderToString(<StaffDesk s={sampleLedger()} run={run} sub="import" />);
    for (const t of ['Bring your records over', '1. Items and stock', '2. Customers', '3. Gift card balances', 'Export library', 'Download an example', 'Not yet']) expect(html).toContain(t);
  });
  it('sign in tab gives the demo PINs and says real PINs are checked on the server', () => {
    expect(renderToString(<StaffDesk s={sampleLedger()} run={run} sub="till" />)).toContain('checks PINs on the shop');
  });
});
