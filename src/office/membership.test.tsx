import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { sampleLedger } from '../ledger/sample';
import { MemberPanel, ProgramView, RenewalsView } from './Membership';
import { Lounge } from '../shop/Lounge';

const run = () => true;
describe('membership screens', () => {
  it('program settings show blanks as Shop to fill in, samples as Sample, and where each fact came from', () => {
    const html = renderToString(<ProgramView s={sampleLedger()} run={run} />);
    for (const t of ['Shop to fill in', 'Sample', 'Not checked by the shop yet', 'settings waiting on the shop', 'Lounge member', 'Where these came from', 'whatnot.com/user/carddepot412'])
      expect(html).toContain(t);
  });
  it('renewals list the due and lapsed members with a Renew button', () => {
    const html = renderToString(<RenewalsView s={sampleLedger()} run={run} onOpen={() => {}} />);
    for (const t of ['Marcus T.', 'Dana R.', 'Lapsed', 'Due', 'Renew', 'Members-first list']) expect(html).toContain(t);
  });
  it("a member's panel shows plan, status, renewal and points", () => {
    const s = sampleLedger();
    const id = Object.values(s.customers).find((c) => c.name === 'Dana R.')!.id;
    const html = renderToString(<MemberPanel s={s} run={run} id={id} />);
    for (const t of ['Lounge member', 'Lapsed', 'Renews on', 'sample rate', 'points reward is waiting on the shop']) expect(html).toContain(t);
  });
  it('the public lounge page shows only known perks and says the rest is up to the shop', () => {
    const html = renderToString(<Lounge s={sampleLedger()} run={run} shopperId={null} setShopper={() => {}} />);
    expect(html).toContain('10% off sealed');
    expect(html).toContain('The shop sets the real ones');
    expect(html).not.toContain('pack battles');
  });
});
