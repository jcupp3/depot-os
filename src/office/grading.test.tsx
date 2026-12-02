import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { sampleLedger } from '../ledger/sample';
import { emptyLedger } from '../ledger/ledger';
import { callAction } from '../ledger/assist';
import { Grading } from './Grading';

const run = () => true;
describe('the grading desk', () => {
  it('shows totals, each submission by stage, and the slab profit table', () => {
    const html = renderToString(<Grading s={sampleLedger()} run={run} onOpen={() => {}} />);
    for (const t of ['At the grader', 'Average slab cost', 'Slab profit', 'Start a submission', 'Being built', 'At the grader', 'Back ', 'True cost', 'Enter grades', 'Mark sent', 'Raw cards on the shelf', '10000001'])
      expect(html).toContain(t);
  });
  it('an empty shop explains how to start', () => {
    const html = renderToString(<Grading s={emptyLedger()} run={run} onOpen={() => {}} />);
    expect(html).toContain('No grading submissions yet');
    expect(html).toContain('No raw cards on the shelf');
  });
  it('assistants can read grading status and ask to add a card', () => {
    const s = sampleLedger();
    const r = callAction(s, { name: 'grading_status', by: 'Dot', at: new Date().toISOString() });
    expect(r.outcome).toBe('read');
    expect(r.text).toMatch(/at the grader/);
    const building = Object.values(s.grading).find((x) => x.status === 'building')!;
    const raw = Object.values(s.products).find((p) => p.sku === 'RAW-151-205')!;
    const ask = callAction(s, { name: 'add_to_grading', params: { submission: building.id, item: raw.sku }, by: 'Dot', at: new Date().toISOString() });
    expect(ask.outcome).toBe('asked');
  });
});
