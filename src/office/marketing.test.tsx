import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { sampleLedger } from '../ledger/sample';
import { emptyLedger } from '../ledger/ledger';
import { MarketingDesk, ReachPanel } from './Marketing';
import { dailyList } from '../ledger/assist';

const s = sampleLedger();
const run = () => true;

describe('customer messages screen', () => {
  it('shows who said yes, the drafts and that nothing is sent', () => {
    const html = renderToString(<MarketingDesk s={s} run={run} />);
    for (const t of ['Yes to texts', 'Yes to email', 'Drafts to look at', 'Wants back in stock', 'Invite: Pokémon prerelease', 'drafted by Dot', 'Approved, not sent (demo)', 'STOP']) expect(html).toContain(t);
  });
  it("a customer's page shows contact and each yes with how it was given", () => {
    const id = Object.values(s.customers).find((c) => c.name.startsWith('Marcus'))!.id;
    const html = renderToString(<ReachPanel s={s} run={run} id={id} />);
    expect(html).toContain('Marketing texts');
    expect(html).toContain('Signed the sign-up form at the counter');
    const jordan = Object.values(s.customers).find((c) => c.name.startsWith('Jordan'))!.id;
    expect(renderToString(<ReachPanel s={s} run={run} id={jordan} />)).toContain('Replied');
  });
  it('the daily list flags drafts and wants that are back', () => {
    const keys = dailyList(s, new Date().toISOString()).map((x) => x.key);
    expect(keys).toContain('messages');
    expect(keys).toContain('wants');
  });
  it('an empty shop has an empty state', () => {
    expect(renderToString(<MarketingDesk s={emptyLedger()} run={run} />)).toContain('No messages yet');
  });
});
