import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { sampleLedger } from './ledger/sample';
import { App } from './App';
import { Shelf } from './Shelf';
import { Activity, BackOffice, Counter, Orders, Proof, Shows, Stock, Story, Today } from './BackOffice';
import { bySku } from './ui';
import { Singles } from './office/Singles';
import { Customers } from './office/Customers';
import { SinglesCase } from './shop/SinglesCase';
import { Lounge } from './shop/Lounge';

const s = sampleLedger();
const run = () => true;
const reset = () => {};

describe('every screen renders on the sample shop', () => {
  it('app and shelf', () => {
    expect(renderToString(<App />)).toContain('The Shelf');
    const pid = bySku(s, 'PKM-PRE-ETB')!.id;
    const html = renderToString(<Shelf s={s} run={run} openId={pid} onOpen={() => {}} />);
    expect(html).toContain('Prismatic');
  });
  const go = () => {};
  it('back office shell', () => {
    expect(renderToString(<BackOffice s={s} run={run} reset={reset} />)).toContain('Needs you');
  });
  it.each([
    ['today', Today, undefined],
    ['sell', Counter, undefined],
    ['stock on hand', Stock, 'onhand'],
    ['stock receive', Stock, 'receive'],
    ['stock inspect', Stock, 'inspect'],
    ['orders pull', Orders, 'pull'],
    ['orders all', Orders, 'all'],
    ['shows', Shows, undefined],
  ] as const)('%s', (_n, C, sub) => {
    const html = renderToString(<C s={s} run={run} go={go} nav={{ section: 'today', sub }} />);
    expect(html.length).toBeGreaterThan(200);
  });
  it.each([
    ['singles case', 'case'],
    ['singles reprice', 'reprice'],
    ['singles buy', 'buy'],
    ['singles grading', 'grade'],
  ] as const)('%s', (_n, sub) => {
    const html = renderToString(<Singles s={s} run={run} go={go} nav={{ section: 'singles', sub }} />);
    expect(html).toContain('Singles and slabs');
  });
  it('singles card detail with comps', () => {
    const pid = bySku(s, 'RAW-PRE-161')!.id;
    const html = renderToString(<Singles s={s} run={run} go={go} nav={{ section: 'singles', pid }} />).replace(/<!-- -->/g, '');
    expect(html).toContain('Sold listings');
    expect(html).toContain('eBay sold, PSA 10');
    expect(html).toContain('Worth grading');
  });
  it.each(['lounge', 'members', 'all'] as const)('customers %s', (sub) => {
    expect(renderToString(<Customers s={s} run={run} go={go} nav={{ section: 'people', sub }} />)).toContain('Customers');
  });
  it('customer card', () => {
    const pid = Object.keys(s.customers)[0];
    expect(renderToString(<Customers s={s} run={run} go={go} nav={{ section: 'people', pid }} />)).toContain('Store credit');
  });
  it('storefront singles and lounge', () => {
    expect(renderToString(<SinglesCase s={s} run={run} shopperId={null} />)).toContain('Umbreon');
    expect(renderToString(<Lounge s={s} run={run} shopperId={null} setShopper={() => {}} />)).toContain('The Lounge');
    const me = Object.values(s.customers).find((c) => c.member)!.id;
    expect(renderToString(<Lounge s={s} run={run} shopperId={me} setShopper={() => {}} />)).toContain('points');
  });
  it('tour and history', () => {
    expect(renderToString(<Story s={s} run={run} reset={reset} />).length).toBeGreaterThan(200);
    expect(renderToString(<Activity s={s} reset={reset} />).length).toBeGreaterThan(200);
  });
  it('proof', () => {
    expect(renderToString(<Proof />).replace(/<!-- -->/g, '')).toContain('6 of 6 pass');
  });
});
