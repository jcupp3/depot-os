import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { sampleLedger } from '../ledger/sample';
import { emptyLedger } from '../ledger/ledger';
import { importBankLines, sampleBankLines } from '../ledger/books';
import { StaffDesk } from './Staff';

const run = () => true;
describe('books screen', () => {
  it('a new shop offers the sample bank file and the accountant files', () => {
    const html = renderToString(<StaffDesk s={emptyLedger()} run={run} sub="books" />);
    for (const t of ['Books for', 'Load bank file', 'Load sample bank file', 'Books tie out', 'Journal,', 'Trial balance', 'Balance sheet', 'Chart of accounts', 'North settlement', 'No report loaded']) expect(html).toContain(t);
  });
  it('shows sample lines as sample and the lines left to sort', () => {
    const now = new Date().toISOString();
    let s = sampleLedger();
    s = importBankLines(s, { lines: sampleBankLines(s, now), at: now, sample: true, file: 'sample' }).state;
    const html = renderToString(<StaffDesk s={s} run={run} sub="books" />);
    expect(html).toContain('Sample bank lines');
    expect(html).toContain('Profit and loss');
    expect(html).not.toContain('Load sample bank file');
  });
});
