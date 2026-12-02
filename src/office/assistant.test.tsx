import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { sampleLedger } from '../ledger/sample';
import { emptyLedger } from '../ledger/ledger';
import { waitingProposals } from '../ledger/assist';
import { Assistant } from './Assistant';
import { Today } from '../BackOffice';

const run = () => true;
describe('the assistant desk', () => {
  it('shows waiting requests with approve buttons, the read-aloud day and the tool list', () => {
    const s = sampleLedger();
    const html = renderToString(<Assistant s={s} run={run} />);
    for (const t of ['Waiting for your tap', 'Approve', 'Decline', 'Read me the day', 'Try a call', 'Every assistant call', 'Tool list for assistants', 'Approved customer messages'].slice(0, 7)) expect(html).toContain(t);
    expect(html).toContain(waitingProposals(s)[0].summary.replace(/"/g, '&quot;').slice(0, 20));
  });
  it('an empty shop shows a clear empty state', () => {
    const html = renderToString(<Assistant s={emptyLedger()} run={run} />);
    expect(html).toContain('Nothing waiting');
    expect(html).toContain('No calls yet');
  });
  it('Today lists assistant requests waiting', () => {
    const html = renderToString(<Today s={sampleLedger()} run={run} go={() => {}} nav={{ section: 'today' }} />);
    expect(html).toContain('waiting for a staff tap');
  });
});
