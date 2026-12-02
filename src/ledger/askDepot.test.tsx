import { describe, expect, test } from 'vitest';
import { renderToString } from 'react-dom/server';
import { sampleLedger } from './sample';
import { emptyLedger } from './ledger';
import { SUGGESTIONS, askDepot, periodOf } from './askDepot';
import { salesSummary } from './reports';
import { callAction } from './assist';
import { AskDepot } from '../office/AskDepot';

const at = new Date().toISOString();
describe('Ask Depot', () => {
  const s = sampleLedger();
  test('every suggested question gets a real answer, not the fallback', () => {
    for (const q of SUGGESTIONS) expect(askDepot(s, q, at).topic).not.toBe('Not sure');
  });
  test('sales match the owner report for the same days', () => {
    const p = periodOf('yesterday', at);
    const want = salesSummary(s, p.from, p.to).total.salesCents;
    const a = askDepot(s, 'How much did we sell yesterday?', at);
    expect(a.topic).toBe('Sales');
    expect(a.figures[0].value.replace(/[$,]/g, '')).toBe((want / 100).toFixed(2));
  });
  test('stock answers use the live shelf count', () => {
    const a = askDepot(s, 'How many Prismatic Evolutions ETBs do we have?', at);
    expect(a.topic).toBe('Stock');
    expect(a.answer).toMatch(/Prismatic Evolutions Elite Trainer Box/);
    expect(askDepot(s, 'how many zzqx do we have', at).answer).toContain("couldn't find");
  });
  test('unknown questions list what it can answer, and an empty shop says so plainly', () => {
    const a = askDepot(s, "what's the weather", at);
    expect(a.topic).toBe('Not sure');
    expect(a.lines).toEqual(SUGGESTIONS);
    expect(askDepot(emptyLedger(), 'how much did we sell today', at).answer).toContain('No paid sales');
  });
  test('periods read the way people say them', () => {
    expect(periodOf('this week', at).label).toBe('the last 7 days');
    expect(periodOf('this month', at).label).toBe('the last 30 days');
    expect(periodOf('anything', at).label).toBe('today');
  });
  test('assistants can ask through the action layer', () => {
    const r = callAction(s, { name: 'ask_depot', params: { question: 'who is on the slab list' }, by: 'Dot', at });
    expect(r.text).toContain('slab list');
    expect(r.state.products).toEqual(s.products);
  });
  test('the box shows on Today with suggestions', () => {
    const html = renderToString(<AskDepot s={s} go={() => {}} />).replace(/&#x27;/g, "'");
    expect(html).toContain('Ask Depot');
    expect(html).toContain("Answers from the shop's own numbers");
    expect(html).toContain('How much did we sell today?');
  });
});
