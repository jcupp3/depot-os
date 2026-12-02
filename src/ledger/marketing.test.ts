import { describe, expect, it } from 'vitest';
import { addProduct, addWant, emptyLedger, receiveBatch } from './ledger';
import { addCustomer } from './customers';
import { approveCampaign, audience, draftCampaign, draftWantAlerts, handleReply, saveMarketingPolicy, sendTime, setConsent, setContact, wantMatches } from './marketing';
import { sampleLedger } from './sample';
import type { LedgerState } from './types';

const at = '2026-11-20T15:00:00.000Z';
function shop() {
  let s: LedgerState = emptyLedger();
  const ids: string[] = [];
  for (const [name, phone, yes] of [
    ['Ana B.', '412-555-0111', true],
    ['Ben C.', '412-555-0112', false],
    ['Cy D.', undefined, false],
  ] as const) {
    const r = addCustomer(s, { name, at });
    s = r.state;
    if (phone) s = setContact(s, r.customerId, { phone }, at);
    if (yes) s = setConsent(s, r.customerId, 'text', true, 'Signed the form', at);
    ids.push(r.customerId);
  }
  return { s, ids };
}

describe('marketing', () => {
  it('only reaches people who said yes, and says why the rest are left out', () => {
    const { s } = shop();
    const d = draftCampaign(s, { name: 'Hello', channel: 'text', body: 'Hi {first}, new boxes are in.', at });
    const a = audience(d.state, d.state.marketing.campaigns[d.campaignId], at);
    expect(a.to.map((r) => r.name)).toEqual(['Ana B.']);
    expect(a.to[0].text).toContain('Hi Ana, new boxes are in.');
    expect(a.to[0].text).toContain('Reply STOP');
    expect(a.skipped).toEqual([
      { name: 'Ben C.', reason: "hasn't said yes to texts" },
      { name: 'Cy D.', reason: 'no phone number on file' },
    ]);
  });
  it('a yes needs a phone and a note of how it was given', () => {
    const { s, ids } = shop();
    expect(() => setConsent(s, ids[2], 'text', true, 'counter', at)).toThrow(/phone/);
    expect(() => setConsent(s, ids[1], 'text', true, '  ', at)).toThrow(/how they said yes/);
  });
  it('a STOP reply turns texts off and keeps the reply as proof', () => {
    const { s, ids } = shop();
    const r = handleReply(s, { from: '(412) 555-0111', text: 'Stop please', at });
    expect(r.stopped).toBe(true);
    expect(r.state.customers[ids[0]].consent?.text?.on).toBe(false);
    expect(r.state.marketing.optOuts).toHaveLength(1);
    expect(handleReply(s, { from: '412-555-0111', text: 'Is the store open?', at }).stopped).toBe(false);
    const d = draftCampaign(r.state, { name: 'x', channel: 'text', body: 'Hi', at });
    expect(() => approveCampaign(d.state, d.campaignId, at)).toThrow(/Nobody/);
  });
  it('approving freezes the list, holds texts for sending hours and spaces out messages', () => {
    const { s } = shop();
    const d = draftCampaign(s, { name: 'One', channel: 'text', body: 'Hi', at });
    const night = new Date(at);
    night.setHours(22, 30, 0, 0);
    const a = approveCampaign(d.state, d.campaignId, night.toISOString(), 'Sam');
    const c = a.marketing.campaigns[d.campaignId];
    expect(c.status).toBe('approved');
    expect(c.recipients).toHaveLength(1);
    expect(new Date(c.sendAfter!).getHours()).toBe(9);
    const d2 = draftCampaign(a, { name: 'Two', channel: 'text', body: 'Hi again', at: night.toISOString() });
    const a2 = audience(d2.state, d2.state.marketing.campaigns[d2.campaignId], night.toISOString());
    expect(a2.to).toHaveLength(0);
    expect(a2.skipped[0].reason).toMatch(/had a message 0 days ago/);
  });
  it('want alerts go to whoever asked, once, and only when the item is back', () => {
    let s = emptyLedger();
    const p = addProduct(s, { sku: 'X1', name: 'Booster box', category: 'Pokémon', kind: 'sealed', shelfPriceCents: 14999, at });
    s = addWant(p.state, { contact: '412-555-0199', productId: p.productId, at });
    expect(wantMatches(s)).toHaveLength(0);
    s = receiveBatch(s, { productId: p.productId, qty: 2, unitCostCents: 9000, at }).state;
    const d = draftWantAlerts(s, at);
    const a = audience(d.state, d.state.marketing.campaigns[d.campaignId], at);
    expect(a.to[0].text).toContain('Booster box you asked about is back in stock at $149.99');
    const done = approveCampaign(d.state, d.campaignId, at);
    expect(done.wants[0].notifiedAt).toBe(at);
    expect(wantMatches(done)).toHaveLength(0);
  });
  it('texts can only be sent in the daytime and must say how to stop', () => {
    const s = emptyLedger();
    expect(() => saveMarketingPolicy(s, { sendUntil: 23 }, at)).toThrow(/8 AM and 9 PM/);
    expect(() => saveMarketingPolicy(s, { textFooter: 'Thanks!' }, at)).toThrow(/stop/);
    const d = new Date(at);
    d.setHours(12, 0, 0, 0);
    expect(sendTime(s.marketing.policy, d.toISOString())).toBe(d.toISOString());
  });
  it('the sample has consent on file, a stop on record and a draft from Dot', () => {
    const s = sampleLedger();
    const drafts = Object.values(s.marketing.campaigns).filter((c) => c.status === 'draft');
    expect(drafts[0].createdBy).toBe('Dot');
    expect(s.marketing.optOuts).toHaveLength(1);
    expect(wantMatches(s).length).toBe(2);
    const a = audience(s, drafts[0], new Date().toISOString());
    expect(a.to.map((r) => r.name)).toContain('Kev from the Sunday league');
    expect(a.to[0].text).toContain('Pokémon prerelease');
  });
});
