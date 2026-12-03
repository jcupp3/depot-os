import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { sampleLedger } from '../ledger/sample';
import { emptyLedger } from '../ledger/ledger';
import { AudiencesDesk, CrmProfile, CrmToday, DuplicatesPanel, EmailDesk, FlowsDesk, NotesPanel, ResultsDesk, StageRules, TimelinePanel } from './Crm';
import { Customers } from './Customers';

const s = sampleLedger();
const e = emptyLedger();
const run = () => true;
const go = () => {};
const txt = (h: string) => h.replace(/<!-- -->/g, '');
const byName = (n: string) => Object.values(s.customers).find((c) => c.name === n)!.id;

describe('CRM screens', () => {
  it('opens on Today with stages and a follow-up list', () => {
    const h = txt(renderToString(<Customers s={s} run={run} go={go} nav={{ section: 'people' }} />));
    expect(h).toContain('Reach out today');
    expect(h).toContain('Automations');
    expect(h).toContain('Steve W.');
  });

  it('Everyone tab has stage filters, duplicates and stage rules', () => {
    const h = txt(renderToString(<Customers s={s} run={run} go={go} nav={{ section: 'people', sub: 'all' }} />));
    expect(h).toContain('Slipping');
    expect(h).toContain('Marcus Thompson');
    expect(h).toContain('Members only');
  });

  it('old members link still lands on Everyone', () => {
    const h = txt(renderToString(<Customers s={s} run={run} go={go} nav={{ section: 'people', sub: 'members' }} />));
    expect(h).toContain('Members only');
  });

  it('customer card shows profile, notes and the timeline', () => {
    const h = txt(renderToString(<Customers s={s} run={run} go={go} nav={{ section: 'people', pid: byName('Steve W.') }} />));
    expect(h).toContain('Slipping');
    expect(h).toContain('Notes');
    expect(h).toContain('Store credit');
    expect(renderToString(<TimelinePanel s={s} id={byName('Steve W.')} />).length).toBeGreaterThan(200);
  });

  it('message desks render', () => {
    expect(txt(renderToString(<AudiencesDesk s={s} run={run} onDrafted={() => {}} />))).toContain('Saved lists');
    expect(renderToString(<EmailDesk s={s} run={run} />)).toContain('sandbox');
    expect(renderToString(<ResultsDesk s={s} />).length).toBeGreaterThan(50);
    expect(txt(renderToString(<FlowsDesk s={s} run={run} />))).toContain('Welcome');
  });

  it('every CRM piece renders on an empty shop', () => {
    expect(renderToString(<Customers s={e} run={run} go={go} nav={{ section: 'people' }} />)).toContain('Nobody needs a follow-up today');
    expect(renderToString(<Customers s={e} run={run} go={go} nav={{ section: 'people', sub: 'all' }} />)).toContain('No customers match');
    for (const sub of ['messages', 'auto', 'lounge', 'renew', 'program'])
      expect(renderToString(<Customers s={e} run={run} go={go} nav={{ section: 'people', sub }} />).length).toBeGreaterThan(100);
    renderToString(<CrmToday s={e} onOpen={() => {}} onTab={() => {}} />);
    renderToString(<DuplicatesPanel s={e} run={run} />);
    renderToString(<StageRules s={e} run={run} />);
    renderToString(<AudiencesDesk s={e} run={run} onDrafted={() => {}} />);
    renderToString(<EmailDesk s={e} run={run} />);
    renderToString(<ResultsDesk s={e} />);
    renderToString(<FlowsDesk s={e} run={run} />);
  });

  it('profile and notes render for a customer with nothing on file', () => {
    const id = byName('Sam K.');
    expect(renderToString(<CrmProfile s={s} run={run} id={id} />).length).toBeGreaterThan(100);
    expect(renderToString(<NotesPanel s={s} run={run} id={id} />)).toContain('Notes');
  });

  it('every sample customer card renders', () => {
    for (const c of Object.values(s.customers)) {
      const h = txt(renderToString(<Customers s={s} run={run} go={go} nav={{ section: 'people', pid: c.id }} />));
      expect(h).toContain(c.name);
      expect(h).toContain('Timeline');
    }
  });
});
