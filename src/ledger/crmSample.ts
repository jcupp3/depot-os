// Sample CRM details for the demo: made-up people, handles, notes and tags.
// Every name, number and handle here is invented. Nothing comes from the shop or the clinic.
import { addCustomer, checkIn } from './customers';
import { addCustomerNote, saveAudience, setFeatured, setFlowOn, setProfile, setTags } from './crm';
import { draftCampaign, setConsent, setContact } from './marketing';
import { ensureCrm } from './stages';
import type { LedgerState } from './types';

const day = (offset: number, hour = 15) => {
  const d = new Date();
  d.setUTCHours(hour, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString();
};
const mmdd = (offset: number) => {
  const d = new Date(Date.now() + offset * 86_400_000);
  return d.toLocaleDateString('en-CA', { timeZone: 'America/New_York' }).slice(5);
};

export function addCrmSample(state: LedgerState): LedgerState {
  let s = state;
  ensureCrm(s);
  const id = (name: string) => Object.values(s.customers).find((c) => c.name === name)?.id;
  const at = day(-1);
  const kev = id('Kev from the Sunday league');
  const profile: [name: string, p: Parameters<typeof setProfile>[2], tags: string[], note?: [string, boolean]][] = [
    ['Marcus T.', { source: 'walk_in', birthday: mmdd(2), whatnot: 'marcus412' }, ['Pokemon', 'Slabs'], ['Collects PSA 10 Umbreon. Text him first when one comes in.', true]],
    ['Kev from the Sunday league', { source: 'event' }, ['Sports', 'Breaks'], ['Runs the Sunday league table. Buys hobby boxes by the case.', true]],
    ['Dana R.', { source: 'instagram', instagram: 'danar_cards' }, ['Lorcana']],
    ['Priya S.', { source: 'website' }, ['Pokemon', 'Slabs']],
    ['Tommy and his dad', { source: 'walk_in', referredBy: kev }, ['Family'], ['Tommy is 9 and just started Pokemon. Dad likes starter decks.', false]],
    ['Jordan L.', { source: 'whatnot', whatnot: 'jordanl_rips' }, ['Breaks']],
  ];
  for (const [name, p, tags, note] of profile) {
    const cid = id(name);
    if (!cid) continue;
    s = setProfile(s, cid, p, at);
    s = setTags(s, cid, tags, at);
    if (note) s = addCustomerNote(s, cid, { text: note[0], pinned: note[1], by: 'Owner (sample)', at: day(-20) });
  }

  // A regular who went quiet with credit still on the account.
  const steve = addCustomer(s, { name: 'Steve W.', member: true, at: day(-200) });
  s = steve.state;
  for (const ago of [75, 66, 60, 52]) s = checkIn(s, steve.customerId, day(-ago, 19));
  s.customers[steve.customerId].creditCents = 3500;
  s = setContact(s, steve.customerId, { phone: '412-555-0110' }, day(-120));
  s = setConsent(s, steve.customerId, 'text', true, 'Signed the sign-up form at the counter', day(-120));
  s = setTags(s, steve.customerId, ['Vintage', 'Sports'], at);
  s = setProfile(s, steve.customerId, { source: 'walk_in' }, at);

  // Someone who just signed up online and hasn't bought yet.
  const sam = addCustomer(s, { name: 'Sam K.', at: day(-2) });
  s = sam.state;
  s = setContact(s, sam.customerId, { email: 'sam@example.com' }, day(-2));
  s = setConsent(s, sam.customerId, 'email', true, 'Ticked the email box when joining online', day(-2));
  s = setProfile(s, sam.customerId, { source: 'instagram' }, day(-2));

  // A second account for Marcus, made when staff typed his full name at the counter. Shows up under possible duplicates.
  const dup = addCustomer(s, { name: 'Marcus Thompson', at: day(-12) });
  s = dup.state;
  s = setContact(s, dup.customerId, { phone: '(412) 555-0101' }, day(-12));

  s = saveAudience(s, { name: 'Slab buyers', segment: { hasSlabWant: true }, at }).state;
  s = saveAudience(s, { name: 'Best customers', segment: { stages: ['vip', 'regular'] }, at }).state;
  s = saveAudience(s, { name: 'Sports collectors', segment: { games: ['Sports cards'] }, at }).state;

  for (const f of ['welcome', 'win_back', 'birthday']) s = setFlowOn(s, f, true, day(-10));

  // A weekly email in draft, with three cards from the case, so the email look has something to show.
  const weekly = draftCampaign(s, {
    name: 'This week at Card Depot 412',
    channel: 'email',
    subject: 'New in the case this week',
    segment: { stages: ['vip', 'regular', 'new'] },
    body: 'Hi {first}, here is what came in this week. Come by Saturday for open play in the lounge.',
    at: day(0, 9),
  });
  s = weekly.state;
  const picks = Object.values(s.products)
    .filter((p) => p.active && !p.ticketFor)
    .sort((a, b) => b.shelfPriceCents - a.shelfPriceCents)
    .slice(0, 3)
    .map((p) => p.id);
  s = setFeatured(s, weekly.campaignId, picks, day(0, 9));
  return s;
}
