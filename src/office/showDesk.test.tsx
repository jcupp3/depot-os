import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { sampleLedger } from '../ledger/sample';
import { emptyLedger } from '../ledger/ledger';
import { ShowDesk } from './ShowDesk';

describe('show desk screen', () => {
  it('shows holds, shelf stock, the preorder rule and no made-up market prices', () => {
    const html = renderToString(<ShowDesk s={sampleLedger()} />);
    for (const t of ['Show Desk', 'Held for show', 'On the shelf', 'Hold preorders', 'not Depot stock', 'No market price on file', 'Old', 'Read only']) expect(html).toContain(t);
  });
  it('empty states', () => {
    expect(renderToString(<ShowDesk s={emptyLedger()} />)).toContain('No show planned');
    const s = sampleLedger();
    expect(renderToString(<ShowDesk s={s} releases={[]} />)).toContain('No release news loaded');
  });
});
