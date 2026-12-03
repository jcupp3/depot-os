import { describe, expect, it } from 'vitest';
import { addProduct, createOrder, emptyLedger, receiveBatch, recordPayment, orderTotal } from './ledger';
import { addCustomer, checkIn, adjustCredit } from './customers';
import { approveCampaign, audience, draftCampaign, handleReply, setConsent, setContact } from './marketing';
import { addSlabWant } from './slabBuyers';
import {
  addCustomerNote,
  approveFlow,
  audienceCsv,
  audienceMembers,
  campaignResults,
  cleanTags,
  crmSummary,
  crmToday,
  customerNotes,
  customerProfile,
  customerTimeline,
  editFlow,
  emailHtml,
  findCustomers,
  findDuplicates,
  flowQueue,
  flowsOf,
  markBounced,
  mergeCustomers,
  saveAudience,
  saveCrmSettings,
  setFlowOn,
  setProfile,
  setTags,
} from './crm';
import { daysToBirthday, stageOf } from './stages';
import { sampleLedger } from './sample';
import type { LedgerState } from './types';

const NOW = '2026-11-20T17:00:00.000Z';
const ago = (days: number, hour = 17) => new Date(Date.parse(`2026-11-20T${String(hour).padStart(2, '0')}:00:00.000Z`) - days * 86_400_000).toISOString();

function shop() {
  let s: LedgerState = emptyLedger();
  const p = addProduct(s, { sku: 'BOX-1', name: 'Booster box', kind: 'sealed', category: 'Pokémon', shelfPriceCents: 15000, at: ago(400) });
  s = p.state;
  s = receiveBatch(s, { productId: p.productId, qty: 50, unitCostCents: 9000, at: ago(400) }).state;
  return { s, pid: p.productId };
}

function buy(s: LedgerState, pid: string, memberId: string, at: string, qty = 1) {
  const o = createOrder(s, { channel: 'counter', at, fulfillment: 'in_store', memberId, lines: [{ productId: pid, qty }] });
  const total = orderTotal(o.state.orders[o.orderId]);
  return recordPayment(o.state, o.orderId, { processor: 'north', transactionId: `t_${o.orderId}`, amountCents: total, tipCents: 0, feeCents: 0, at });
}

function person(s: LedgerState, name: string, at: string, extra: { member?: boolean } = {}) {
  const r = addCustomer(s, { name, at, member: extra.member });
  return { s: r.state, id: r.customerId };
}

describe('customer stages', () => {
  it('works out each stage, most urgent first', () => {
    let { s, pid } = shop();
    let r = person(s, 'Never Bought', ago(100));
    s = r.s;
    const prospect = r.id;
    r = person(s, 'New Nina', ago(5));
    s = buy(r.s, pid, r.id, ago(5));
    const fresh = r.id;
    r = person(s, 'Quiet Quinn', ago(300));
    s = buy(r.s, pid, r.id, ago(60));
    const slipping = r.id;
    r = person(s, 'Gone Gail', ago(300));
    s = buy(r.s, pid, r.id, ago(120));
    const lapsed = r.id;
    r = person(s, 'Big Ben', ago(300));
    s = r.s;
    for (const d of [3, 10, 20, 40, 80]) s = buy(s, pid, r.id, ago(d), 2);
    const vip = r.id;
    r = person(s, 'Reg Rita', ago(300));
    s = buy(r.s, pid, r.id, ago(30));
    s = buy(s, pid, r.id, ago(10));
    const regular = r.id;
    const st = (id: string) => stageOf(s, s.customers[id], NOW).stage;
    expect(st(prospect)).toBe('prospect');
    expect(st(fresh)).toBe('new');
    expect(st(slipping)).toBe('slipping');
    expect(st(lapsed)).toBe('lapsed');
    expect(st(vip)).toBe('vip');
    expect(st(regular)).toBe('regular');
  });

  it('flags a regular who is overdue against their own rhythm, before the slipping line', () => {
    let { s } = shop();
    const r = person(s, 'Weekly Will', ago(200), { member: true });
    s = r.s;
    for (const d of [55, 48, 41, 34, 27]) s = checkIn(s, r.id, ago(d));
    const f = stageOf(s, s.customers[r.id], NOW);
    expect(f.cadenceDays).toBe(7);
    expect(f.stage).toBe('slipping');
    expect(f.why).toContain('Usually in every 7 days');
  });

  it('a VIP who went quiet shows as quiet, not VIP', () => {
    let { s, pid } = shop();
    const r = person(s, 'Big Ben', ago(300));
    s = buy(r.s, pid, r.id, ago(100), 10);
    expect(stageOf(s, s.customers[r.id], NOW).stage).toBe('lapsed');
    expect(crmToday(s, NOW).find((x) => x.customerId === r.id)?.kind).toBe('vip_quiet');
  });

  it('stage rules can change but stay in order', () => {
    const { s } = shop();
    expect(() => saveCrmSettings(s, { slippingDays: 100, lapsedDays: 90 }, NOW)).toThrow(/after slipping/);
    const t = saveCrmSettings(s, { vipCents: 50_000 }, NOW);
    expect(t.crm?.settings.vipCents).toBe(50_000);
  });
});

describe('profiles, notes and tags', () => {
  it('builds a timeline of orders, visits, notes, consent and messages', () => {
    let { s, pid } = shop();
    const r = person(s, 'Ana B.', ago(30), { member: true });
    s = buy(r.s, pid, r.id, ago(20));
    s = checkIn(s, r.id, ago(10));
    s = setContact(s, r.id, { phone: '412-555-0111' }, ago(9));
    s = setConsent(s, r.id, 'text', true, 'Signed the form', ago(9));
    s = addCustomerNote(s, r.id, { text: 'Likes Japanese packs', pinned: true, by: 'Owner', at: ago(8) });
    const d = draftCampaign(s, { name: 'New stock', channel: 'text', body: 'Hi {first}', at: ago(2) });
    s = approveCampaign(d.state, d.campaignId, ago(2), 'Owner');
    s = handleReply(s, { from: '412-555-0111', text: 'STOP', at: ago(1) }).state;
    const kinds = customerTimeline(s, r.id).map((x) => x.kind);
    expect(kinds).toEqual(['consent', 'message', 'note', 'consent', 'visit', 'order', 'joined']);
    expect(s.customers[r.id].consentLog?.map((x) => x.on)).toEqual([true, false]);
    const p = customerProfile(s, r.id, NOW);
    expect(p.orders).toBe(1);
    expect(p.games[0].game).toBe('Pokémon');
  });

  it('keeps pinned notes on top, cleans tags and checks profile fields', () => {
    let { s } = shop();
    const r = person(s, 'Ana B.', ago(30));
    s = addCustomerNote(r.s, r.id, { text: 'old pinned', pinned: true, at: ago(5) });
    s = addCustomerNote(s, r.id, { text: 'newer', at: ago(1) });
    expect(customerNotes(s.customers[r.id]).map((n) => n.text)).toEqual(['old pinned', 'newer']);
    expect(cleanTags([' Breaks ', 'breaks', 'Vintage', ''])).toEqual(['Breaks', 'Vintage']);
    expect(() => setProfile(s, r.id, { birthday: '02-30' }, NOW)).toThrow(/month and day/);
    s = setProfile(s, r.id, { birthday: '7/4', whatnot: '@@ana_rips', source: 'whatnot' }, NOW);
    expect(s.customers[r.id].birthday).toBe('07-04');
    expect(s.customers[r.id].whatnot).toBe('@ana_rips');
    expect(() => setProfile(s, r.id, { instagram: 'bad handle!' }, NOW)).toThrow(/handle/);
    expect(findCustomers(s, 'ana_rips').map((c) => c.id)).toEqual([r.id]);
  });

  it('counts birthdays across the new year', () => {
    const c = { id: 'x', name: 'x', member: false, visits: [], creditCents: 0, birthday: '01-02' };
    expect(daysToBirthday(c, '2026-12-30T17:00:00.000Z')).toBe(3);
    expect(daysToBirthday({ ...c, birthday: '12-30' }, '2026-12-30T17:00:00.000Z')).toBe(0);
  });
});

describe('saved lists', () => {
  function crowd() {
    let { s, pid } = shop();
    const ids: string[] = [];
    for (const [name, phone, yes, tag] of [
      ['Ana B.', '412-555-0111', true, 'Breaks'],
      ['Ben C.', '412-555-0112', false, 'Breaks'],
      ['=HYPERLINK("x")', '412-555-0113', true, 'Vintage'],
    ] as const) {
      const r = person(s, name, ago(200));
      s = buy(r.s, pid, r.id, ago(10));
      s = setContact(s, r.id, { phone }, ago(9));
      if (yes) s = setConsent(s, r.id, 'text', true, 'Signed the form', ago(9));
      s = setTags(s, r.id, [tag], ago(9));
      ids.push(r.id);
    }
    return { s, ids };
  }

  it('matches by tag and stage, and only consented people go in the export', () => {
    const { s } = crowd();
    const seg = { tags: ['breaks'], stages: ['regular' as const, 'new' as const] };
    expect(audienceMembers(s, seg, NOW).map((c) => c.name)).toEqual(['Ana B.', 'Ben C.']);
    const out = audienceCsv(s, seg, 'text', NOW);
    expect(out.rows).toBe(1);
    expect(out.csv).toContain('Ana B.,Ana,412-555-0111');
    expect(out.csv).not.toContain('Ben C.');
  });

  it('defuses spreadsheet formulas in the export', () => {
    const { s } = crowd();
    const out = audienceCsv(s, { tags: ['Vintage'] }, 'text', NOW);
    expect(out.csv).toContain(`"'=HYPERLINK(""x"")"`);
  });

  it('saves a list once per name', () => {
    const { s } = crowd();
    const r = saveAudience(s, { name: 'Breakers', segment: { tags: ['Breaks'] }, at: NOW });
    expect(() => saveAudience(r.state, { name: 'breakers', segment: {}, at: NOW })).toThrow(/already/);
  });

  it('a bounced email stops email to that person', () => {
    let { s } = shop();
    const r = person(s, 'Ana B.', ago(30));
    s = setContact(r.s, r.id, { email: 'ana@example.com' }, ago(9));
    s = setConsent(s, r.id, 'email', true, 'Ticked the box', ago(9));
    s = markBounced(s, r.id, ago(1));
    const d = draftCampaign(s, { name: 'News', channel: 'email', body: 'Hi {first}', at: NOW });
    const a = audience(d.state, d.state.marketing.campaigns[d.campaignId], NOW);
    expect(a.to).toEqual([]);
    expect(a.skipped).toEqual([{ name: 'Ana B.', reason: 'email bounced' }]);
  });
});

describe('automations', () => {
  it('welcome: only people who join after it is switched on, consent still rules, nothing twice', () => {
    let { s } = shop();
    const old = person(s, 'Old Olive', ago(40));
    s = setContact(old.s, old.id, { email: 'olive@example.com' }, ago(40));
    s = setConsent(s, old.id, 'email', true, 'Ticked the box', ago(40));
    s = setFlowOn(s, 'welcome', true, ago(10));
    const a = person(s, 'New Nina', ago(2));
    s = setContact(a.s, a.id, { email: 'nina@example.com' }, ago(2));
    s = setConsent(s, a.id, 'email', true, 'Ticked the box', ago(2));
    const b = person(s, 'No Email Ned', ago(1));
    s = b.s;
    const q = flowQueue(s, NOW).filter((x) => x.flowId === 'welcome');
    expect(q.map((x) => x.name)).toEqual(['New Nina', 'No Email Ned']);
    const r = approveFlow(s, 'welcome', NOW, 'Owner');
    expect(r.sent).toBe(1);
    const m = r.state.marketing.campaigns[r.campaignIds[0]];
    expect(m.kind).toBe('flow');
    expect(m.status).toBe('approved');
    expect(m.recipients?.map((x) => x.name)).toEqual(['New Nina']);
    expect(m.recipients?.[0].text).toContain('Hi New, thanks for stopping by Card Depot 412');
    expect(m.skipped).toEqual([{ name: 'No Email Ned', reason: 'no email on file' }]);
    // Message 2 isn't due for two weeks, and nobody joins twice.
    expect(flowQueue(r.state, NOW).filter((x) => x.flowId === 'welcome')).toEqual([]);
    const later = new Date(Date.parse(NOW) + 15 * 86_400_000).toISOString();
    expect(flowQueue(r.state, later).filter((x) => x.flowId === 'welcome').map((x) => [x.name, x.step])).toEqual([
      ['New Nina', 1],
      ['No Email Ned', 1],
    ]);
  });

  it('win back: a quiet customer joins, and leaves the moment they come back', () => {
    let { s, pid } = shop();
    const r = person(s, 'Quiet Quinn', ago(300));
    s = buy(r.s, pid, r.id, ago(50));
    s = setContact(s, r.id, { phone: '412-555-0120' }, ago(50));
    s = setConsent(s, r.id, 'text', true, 'Signed the form', ago(50));
    s = setFlowOn(s, 'win_back', true, ago(3));
    const a = approveFlow(s, 'win_back', NOW, 'Owner');
    expect(a.sent).toBe(1);
    s = buy(a.state, pid, r.id, ago(-2));
    const later = new Date(Date.parse(NOW) + 12 * 86_400_000).toISOString();
    expect(flowQueue(s, later).filter((x) => x.flowId === 'win_back')).toEqual([]);
    expect(() => approveFlow(s, 'win_back', later)).toThrow(/Nothing is ready/);
  });

  it('credit reminder fills in the amount, and a stop reply takes them out', () => {
    let { s } = shop();
    const r = person(s, 'Credit Cam', ago(300), { member: true });
    s = checkIn(r.s, r.id, ago(40));
    s = adjustCredit(s, r.id, 2500, ago(40), 'trade-in');
    s = setContact(s, r.id, { phone: '412-555-0130' }, ago(40));
    s = setConsent(s, r.id, 'text', true, 'Signed the form', ago(40));
    s = setFlowOn(s, 'credit', true, ago(1));
    const due = flowQueue(s, NOW).filter((x) => x.flowId === 'credit');
    expect(due.length).toBe(1);
    const stopped = handleReply(s, { from: '412-555-0130', text: 'stop', at: ago(0, 16) }).state;
    const a = approveFlow(s, 'credit', NOW);
    expect(a.state.marketing.campaigns[a.campaignIds[0]].recipients?.[0].text).toContain('you have $25.00 in store credit');
    const b = approveFlow(stopped, 'credit', NOW);
    expect(b.sent).toBe(0);
  });

  it('respects the spacing rule and keeps the person due', () => {
    let { s } = shop();
    const r = person(s, 'Busy Bea', ago(1));
    s = setContact(r.s, r.id, { email: 'bea@example.com' }, ago(1));
    s = setConsent(s, r.id, 'email', true, 'Ticked the box', ago(1));
    const d = draftCampaign(s, { name: 'News', channel: 'email', body: 'Hi', at: ago(1) });
    s = approveCampaign(d.state, d.campaignId, ago(1));
    s = setFlowOn(s, 'welcome', true, ago(5));
    const a = approveFlow(s, 'welcome', NOW);
    expect(a.sent).toBe(0);
    expect(a.held).toBe(1);
    expect(flowQueue(a.state, NOW).filter((x) => x.flowId === 'welcome').length).toBe(1);
  });

  it('edits keep messages valid', () => {
    const { s } = shop();
    const f = flowsOf(s).find((x) => x.id === 'welcome')!;
    expect(() => editFlow(s, 'welcome', { steps: [] }, NOW)).toThrow(/at least one/);
    expect(() => editFlow(s, 'welcome', { steps: [{ ...f.steps[1] }, { ...f.steps[0] }] }, NOW)).toThrow(/day order/);
    const t = editFlow(s, 'welcome', { steps: [{ day: 0, channel: 'text', body: 'Hey {first}' }] }, NOW);
    expect(flowsOf(t).find((x) => x.id === 'welcome')!.steps).toHaveLength(1);
  });
});

describe('results and email', () => {
  it('counts who came back and bought after a message', () => {
    let { s, pid } = shop();
    const r = person(s, 'Ana B.', ago(200));
    s = setContact(r.s, r.id, { phone: '412-555-0111' }, ago(9));
    s = setConsent(s, r.id, 'text', true, 'Signed the form', ago(9));
    const d = draftCampaign(s, { name: 'New stock', channel: 'text', body: 'Hi {first}', at: ago(6, 15) });
    s = approveCampaign(d.state, d.campaignId, ago(6, 15));
    s = buy(s, pid, r.id, ago(4));
    s = buy(s, pid, r.id, ago(-20));
    const res = campaignResults(s, d.campaignId);
    expect(res).toMatchObject({ reached: 1, buyers: 1, orders: 1, revenueCents: 15000 });
  });

  it('escapes everything in the email preview', () => {
    let { s } = shop();
    const d = draftCampaign(s, { name: 'News', channel: 'email', subject: '<b>Hi</b>', body: 'Hi {first} <script>alert(1)</script>', at: NOW });
    s = d.state;
    const html = emailHtml(s, s.marketing.campaigns[d.campaignId], 'Ana "<x>"');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('Hi Ana');
    expect(html).toContain('&lt;b&gt;Hi&lt;/b&gt;');
  });
});

describe('duplicates', () => {
  it('finds the same phone and merges everything onto one account', () => {
    let { s, pid } = shop();
    const a = person(s, 'Marcus T.', ago(200), { member: true });
    s = buy(a.s, pid, a.id, ago(30));
    s = checkIn(s, a.id, ago(20));
    s = setContact(s, a.id, { phone: '412-555-0101' }, ago(20));
    s = setConsent(s, a.id, 'text', true, 'Signed the form', ago(20));
    const b = person(s, 'Marcus Thompson', ago(10));
    s = buy(b.s, pid, b.id, ago(5));
    s = setContact(s, b.id, { phone: '(412) 555-0101', email: 'm@example.com' }, ago(5));
    s = setConsent(s, b.id, 'text', false, '', ago(5));
    s = adjustCredit(s, b.id, 1000, ago(5), 'trade-in');
    s = addSlabWant(s, { customerId: b.id, card: 'Umbreon', minGrade: 10, at: ago(5) }).state;
    s = addCustomerNote(s, b.id, { text: 'Second account', at: ago(5) });
    const pairs = findDuplicates(s);
    expect(pairs).toEqual([{ keep: a.id, merge: b.id, why: 'Same phone' }]);
    const m = mergeCustomers(s, a.id, b.id, NOW);
    expect(m.customers[b.id]).toBeUndefined();
    const c = m.customers[a.id];
    expect(c.creditCents).toBe(1000);
    expect(c.email).toBe('m@example.com');
    expect(c.consent?.text?.on).toBe(false);
    expect(c.notes?.map((n) => n.text)).toEqual(['Second account']);
    expect(Object.values(m.orders).filter((o) => o.memberId === a.id)).toHaveLength(2);
    expect(Object.values(m.slabBuyers.wants)[0].customerId).toBe(a.id);
    expect(JSON.stringify({ ...m, log: [] })).not.toContain(b.id);
    expect(findDuplicates(m)).toEqual([]);
  });
});

describe('sample data', () => {
  it('has a today list, possible duplicates and automations with work waiting', () => {
    const s = sampleLedger();
    const at = new Date().toISOString();
    const today = crmToday(s, at);
    expect(today.some((x) => x.kind === 'birthday')).toBe(true);
    expect(today.some((x) => x.name === 'Steve W.')).toBe(true);
    expect(findDuplicates(s).some((d) => d.why === 'Same phone')).toBe(true);
    const q = flowQueue(s, at);
    expect(q.some((x) => x.flowId === 'welcome' && x.name === 'Sam K.')).toBe(true);
    expect(q.some((x) => x.flowId === 'win_back' && x.name === 'Steve W.')).toBe(true);
    const sum = crmSummary(s, at);
    expect(sum.total).toBe(Object.keys(s.customers).length);
    expect(Object.values(sum.byStage).reduce((a, b) => a + b, 0)).toBe(sum.total);
  });
});
