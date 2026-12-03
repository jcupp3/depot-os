// Customer marketing: drafts only. Staff approve each one, and the demo never sends.
// Texts need a clear yes to texts, emails a yes to email. Every message carries a way out,
// texts keep to the shop's sending hours, and nobody gets more than one every few days.
// The shop should check its sign-up wording and sending rules with its own adviser.
import { batchesFor, fmt, log, nextId, stockOf } from './ledger';
import { customerStats } from './customers';
import { memberStatus } from './membership';
import { seatsLeft } from './events';
import { STAGE_NAME, daysToBirthday, stageOf } from './stages';
import {
  LedgerError,
  type Campaign,
  type Customer,
  type CustomerSource,
  type LedgerState,
  type MarketingPolicy,
  type MsgChannel,
  type Recipient,
  type Segment,
} from './types';

const clone = <T>(v: T): T => structuredClone(v);
export const SHOP = 'Card Depot 412';
export const CH_NAME: Record<MsgChannel, string> = { text: 'Text', email: 'Email' };
export const SOURCE_NAME: Record<CustomerSource, string> = {
  walk_in: 'Walked in',
  instagram: 'Instagram',
  whatnot: 'Whatnot',
  event: 'An event',
  website: 'Our website',
  referral: 'A friend',
  other: 'Other',
};

const camp = (s: LedgerState, id: string) => {
  const c = s.marketing.campaigns[id];
  if (!c) throw new LedgerError('not_found', 'No such message');
  return c;
};
const cust = (s: LedgerState, id: string) => {
  const c = s.customers[id];
  if (!c) throw new LedgerError('not_found', 'No such customer');
  return c;
};

// ---------------------------------------------------------------- contact and consent

export function setContact(state: LedgerState, id: string, input: { phone?: string; email?: string }, at: string): LedgerState {
  const s = clone(state);
  const c = cust(s, id);
  if (input.phone !== undefined) {
    const digits = input.phone.replace(/\D/g, '');
    if (input.phone.trim() && digits.length !== 10 && !(digits.length === 11 && digits.startsWith('1'))) throw new LedgerError('invalid', 'Phone numbers need 10 digits');
    c.phone = input.phone.trim() || undefined;
  }
  if (input.email !== undefined) {
    if (input.email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(input.email.trim())) throw new LedgerError('invalid', "That email doesn't look right");
    c.email = input.email.trim().toLowerCase() || undefined;
  }
  log(s, at, `Updated how to reach ${c.name}`);
  return s;
}

/** Record a yes or a no to marketing on one channel. A yes needs how they gave it. */
export function setConsent(state: LedgerState, id: string, channel: MsgChannel, on: boolean, how: string, at: string): LedgerState {
  const s = clone(state);
  const c = cust(s, id);
  if (on && !how.trim()) throw new LedgerError('invalid', 'Note how they said yes, like "signed the sign-up form at the counter"');
  if (on && channel === 'text' && !c.phone) throw new LedgerError('invalid', `Add ${c.name}'s phone number first`);
  if (on && channel === 'email' && !c.email) throw new LedgerError('invalid', `Add ${c.name}'s email first`);
  const said = how.trim() || (on ? 'yes' : 'Turned off by staff');
  c.consent = { ...c.consent, [channel]: { on, at, how: said } };
  c.consentLog = [...(c.consentLog ?? []), { at, channel, on, how: said }];
  log(s, at, `${c.name}: ${CH_NAME[channel].toLowerCase()} marketing ${on ? 'on' : 'off'}`);
  return s;
}

const STOP = /^\s*(stop|stopall|unsubscribe|cancel|end|quit|optout|opt out|revoke)\b/i;

/** A reply came in. Stop words turn that channel off for whoever it came from. */
export function handleReply(state: LedgerState, input: { from: string; text: string; at: string }): { state: LedgerState; stopped: boolean; customerId?: string } {
  if (!STOP.test(input.text)) return { state, stopped: false };
  const s = clone(state);
  const digits = input.from.replace(/\D/g, '').slice(-10);
  const email = input.from.trim().toLowerCase();
  const c = Object.values(s.customers).find((x) => (digits.length === 10 && x.phone?.replace(/\D/g, '').slice(-10) === digits) || (x.email && x.email === email));
  const channel: MsgChannel = input.from.includes('@') ? 'email' : 'text';
  if (c) {
    const how = `Replied "${input.text.trim().slice(0, 20)}"`;
    c.consent = { ...c.consent, [channel]: { on: false, at: input.at, how } };
    c.consentLog = [...(c.consentLog ?? []), { at: input.at, channel, on: false, how }];
  }
  s.marketing.optOuts.unshift({ at: input.at, from: input.from, text: input.text.trim().slice(0, 40), customerId: c?.id });
  log(s, input.at, c ? `${c.name} turned off ${CH_NAME[channel].toLowerCase()}s` : `Stop reply from an unknown sender, kept on the opt-out list`);
  return { state: s, stopped: true, customerId: c?.id };
}

/** Whether a stop reply from this address is on file, even with no customer record. */
const optedOut = (s: LedgerState, to: string) => {
  const d = to.replace(/\D/g, '').slice(-10);
  const e = to.trim().toLowerCase();
  return s.marketing.optOuts.some((o) => (d.length === 10 && o.from.replace(/\D/g, '').slice(-10) === d) || o.from.trim().toLowerCase() === e);
};

// ---------------------------------------------------------------- segments

/** The games someone buys or plays, from their orders and event seats. */
export function gamesFor(s: LedgerState, id: string): string[] {
  const out = new Set<string>();
  for (const o of Object.values(s.orders)) {
    if (o.memberId !== id || o.status !== 'paid') continue;
    for (const l of o.lines) {
      const p = s.products[l.productId];
      if (!p) continue;
      if (p.ticketFor) {
        const e = s.events[p.ticketFor];
        if (e) out.add(e.game);
      } else if (p.category) out.add(gameOf(p.category));
    }
  }
  for (const e of Object.values(s.events)) if (e.entries.some((x) => x.customerId === id && !x.cancelled)) out.add(e.game);
  return [...out].filter(Boolean);
}

/** "Pokémon singles" and "Pokémon" are one game; sports cards are one group. */
export function gameOf(category: string): string {
  const c = category.replace(/\s+singles$/i, '').trim();
  if (/^(baseball|basketball|football|hockey|soccer|sports)$/i.test(c)) return 'Sports cards';
  if (/^(graded|supplies|consigned|event entry)$/i.test(c)) return '';
  return c;
}

export function allGames(s: LedgerState): string[] {
  const out = new Set<string>();
  for (const p of Object.values(s.products)) if (p.category && !p.ticketFor) out.add(gameOf(p.category));
  for (const e of Object.values(s.events)) out.add(e.game);
  return [...out].filter(Boolean).sort();
}

export function inSegment(s: LedgerState, c: Customer, seg: Segment, at: string): boolean {
  if (seg.members) {
    const st = memberStatus(s, c, at);
    const isMember = st === 'active' || st === 'due';
    if ((seg.members === 'members') !== isMember) return false;
  }
  if (seg.games?.length) {
    const g = gamesFor(s, c.id);
    if (!seg.games.some((x) => g.includes(x))) return false;
  }
  const st = customerStats(s, c.id);
  if (seg.lapsedDays) {
    if (!st.lastSeen) return true;
    if ((Date.parse(at) - Date.parse(st.lastSeen)) / 86_400_000 < seg.lapsedDays) return false;
  }
  if (seg.minSpendCents && st.spentCents < seg.minSpendCents) return false;
  if (seg.hasCredit && c.creditCents <= 0) return false;
  if (seg.notAtEventId) {
    const e = s.events[seg.notAtEventId];
    if (e?.entries.some((x) => x.customerId === c.id && !x.cancelled)) return false;
  }
  if (seg.minOrders && st.orders < seg.minOrders) return false;
  if (seg.stages?.length && !seg.stages.includes(stageOf(s, c, at).stage)) return false;
  if (seg.tags?.length) {
    const mine = (c.tags ?? []).map((x) => x.toLowerCase());
    if (!seg.tags.some((x) => mine.includes(x.toLowerCase()))) return false;
  }
  if (seg.sources?.length && (!c.source || !seg.sources.includes(c.source))) return false;
  if (seg.birthdayWithinDays !== undefined) {
    const d = daysToBirthday(c, at);
    if (d === undefined || d > seg.birthdayWithinDays) return false;
  }
  if (seg.hasSlabWant && !Object.values(s.slabBuyers?.wants ?? {}).some((w) => w.customerId === c.id && w.active)) return false;
  if (seg.soldToUs && !Object.values(s.buyLots ?? {}).some((l) => l.customerId === c.id && l.status === 'received')) return false;
  return true;
}

export function segmentLabel(seg: Segment, s?: LedgerState): string {
  const parts: string[] = [];
  if (seg.members === 'members') parts.push('lounge members');
  if (seg.members === 'non_members') parts.push('not members');
  if (seg.games?.length) parts.push(`${seg.games.join(' or ')} players`);
  if (seg.lapsedDays) parts.push(`not seen in ${seg.lapsedDays} days`);
  if (seg.minSpendCents) parts.push(`spent ${fmt(seg.minSpendCents)} or more`);
  if (seg.hasCredit) parts.push('have store credit');
  if (seg.notAtEventId) parts.push(`no seat yet${s?.events[seg.notAtEventId] ? ` at ${s.events[seg.notAtEventId].name}` : ''}`);
  if (seg.stages?.length) parts.push(seg.stages.map((x) => STAGE_NAME[x].toLowerCase()).join(' or '));
  if (seg.tags?.length) parts.push(`tagged ${seg.tags.join(' or ')}`);
  if (seg.sources?.length) parts.push(`found us via ${seg.sources.map((x) => SOURCE_NAME[x].toLowerCase()).join(' or ')}`);
  if (seg.birthdayWithinDays !== undefined) parts.push(`birthday in the next ${seg.birthdayWithinDays} days`);
  if (seg.hasSlabWant) parts.push('waiting on a slab');
  if (seg.soldToUs) parts.push('have sold us cards');
  if (seg.minOrders) parts.push(`${seg.minOrders}+ orders`);
  return parts.length ? parts.join(', ') : 'everyone who said yes';
}

// ---------------------------------------------------------------- who gets it

const first = (name: string) => name.split(/\s+/)[0];

export function fill(text: string, fields: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (m, k: string) => fields[k] ?? m);
}

export function messageFor(s: LedgerState, c: Campaign, name: string): string {
  const f = { ...c.fields, first: first(name), shop: SHOP };
  const body = fill(c.body, f).trim();
  const foot = fill(c.channel === 'text' ? s.marketing.policy.textFooter : s.marketing.policy.emailFooter, f);
  return c.channel === 'text' ? `${SHOP}: ${body} ${foot}` : `${body}\n\n${foot}`;
}

const lastMarketed = (s: LedgerState, id: string, except?: string) => {
  let last = '';
  for (const c of Object.values(s.marketing.campaigns)) {
    if (c.status !== 'approved' || c.id === except || c.kind === 'want' || !c.approvedAt) continue;
    if (c.recipients?.some((r) => r.customerId === id) && c.approvedAt > last) last = c.approvedAt;
  }
  return last;
};

export interface Audience {
  to: Recipient[];
  skipped: { name: string; reason: string }[];
}

/** Who a draft would reach right now, and who it leaves out and why. */
export function audience(s: LedgerState, c: Campaign, at: string): Audience {
  if (c.status === 'approved') return { to: c.recipients ?? [], skipped: c.skipped ?? [] };
  const out: Audience = { to: [], skipped: [] };
  if (c.kind === 'want') {
    // They asked to hear about this item, so it's an answer, not marketing. A stop still wins.
    for (const r of c.perPerson ?? []) {
      const known = r.customerId ? s.customers[r.customerId] : undefined;
      if (optedOut(s, r.to) || known?.consent?.[c.channel]?.on === false) out.skipped.push({ name: r.name, reason: 'asked us to stop' });
      else out.to.push(r);
    }
    return out;
  }
  const cap = s.marketing.policy.capDays;
  for (const x of Object.values(s.customers).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!inSegment(s, x, c.segment, at)) continue;
    const to = c.channel === 'text' ? x.phone : x.email;
    const yes = x.consent?.[c.channel];
    if (!to) out.skipped.push({ name: x.name, reason: c.channel === 'text' ? 'no phone number on file' : 'no email on file' });
    else if (c.channel === 'email' && x.emailBouncedAt) out.skipped.push({ name: x.name, reason: 'email bounced' });
    else if (!yes) out.skipped.push({ name: x.name, reason: `hasn't said yes to ${c.channel === 'text' ? 'texts' : 'email'}` });
    else if (!yes.on || optedOut(s, to)) out.skipped.push({ name: x.name, reason: 'asked us to stop' });
    else {
      const last = lastMarketed(s, x.id, c.id);
      const days = last ? (Date.parse(at) - Date.parse(last)) / 86_400_000 : Infinity;
      if (days < cap) out.skipped.push({ name: x.name, reason: `had a message ${Math.max(0, Math.floor(days))} days ago` });
      else out.to.push({ customerId: x.id, name: x.name, to, text: messageFor(s, c, x.name) });
    }
  }
  return out;
}

// ---------------------------------------------------------------- drafts

interface DraftInput {
  name: string;
  kind?: Campaign['kind'];
  channel: MsgChannel;
  segment?: Segment;
  subject?: string;
  body: string;
  fields?: Record<string, string>;
  refId?: string;
  by?: string;
  at: string;
}

export function draftCampaign(state: LedgerState, input: DraftInput): { state: LedgerState; campaignId: string } {
  if (!input.name.trim()) throw new LedgerError('invalid', 'Give the message a name');
  if (!input.body.trim()) throw new LedgerError('invalid', 'The message is empty');
  if (input.channel === 'text' && input.body.length > 300) throw new LedgerError('invalid', 'Keep texts under 300 characters');
  const s = clone(state);
  const id = nextId(s, 'cmp');
  const number = `M${1000 + Object.keys(s.marketing.campaigns).length + 1}`;
  s.marketing.campaigns[id] = {
    id,
    number,
    name: input.name.trim(),
    kind: input.kind ?? 'custom',
    channel: input.channel,
    segment: input.segment ?? {},
    subject: input.channel === 'email' ? input.subject?.trim() || input.name.trim() : undefined,
    body: input.body.trim(),
    fields: input.fields ?? {},
    status: 'draft',
    createdAt: input.at,
    createdBy: input.by,
    refId: input.refId,
  };
  log(s, input.at, `Drafted ${CH_NAME[input.channel].toLowerCase()} ${number}: ${input.name}${input.by ? ` (by ${input.by})` : ''}`);
  return { state: s, campaignId: id };
}

export function editCampaign(state: LedgerState, id: string, patch: Partial<Pick<Campaign, 'name' | 'body' | 'subject' | 'segment' | 'channel'>>, at: string): LedgerState {
  const s = clone(state);
  const c = camp(s, id);
  if (c.status !== 'draft') throw new LedgerError('bad_state', 'Only drafts can change');
  if (patch.body !== undefined && !patch.body.trim()) throw new LedgerError('invalid', 'The message is empty');
  if ((patch.channel ?? c.channel) === 'text' && (patch.body ?? c.body).length > 300) throw new LedgerError('invalid', 'Keep texts under 300 characters');
  Object.assign(c, patch);
  if (c.channel === 'email' && !c.subject) c.subject = c.name;
  log(s, at, `Edited draft ${c.number}`);
  return s;
}

const when = (iso: string) => new Date(iso).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

/** Invite players of that game who don't have a seat yet. */
export function draftEventInvite(state: LedgerState, eventId: string, channel: MsgChannel, at: string, by?: string) {
  const e = state.events[eventId];
  if (!e) throw new LedgerError('not_found', 'No such event');
  if (e.status !== 'planned') throw new LedgerError('bad_state', `${e.name} isn't taking seats`);
  const left = seatsLeft(state, e);
  const price = e.feeCents ? `${fmt(e.feeCents)} entry${e.memberFeeCents !== undefined && e.memberFeeCents < e.feeCents ? `, ${fmt(e.memberFeeCents)} for lounge members` : ''}` : 'free to play';
  return draftCampaign(state, {
    name: `Invite: ${e.name}`,
    kind: 'event',
    channel,
    segment: { games: [e.game], notAtEventId: e.id },
    subject: `${e.name}, ${when(e.startsAt)}`,
    body: `Hi {first}, {event} is {date} at {time}. {seats} seats left, {price}. Save a seat at the counter or on our site.`,
    fields: { event: e.name, date: when(e.startsAt), time: clock(e.startsAt), seats: String(left), price },
    refId: e.id,
    by,
    at,
  });
}

/** Remind everyone who said yes about a Whatnot stream. */
export function draftShowReminder(state: LedgerState, showId: string, channel: MsgChannel, at: string, by?: string) {
  const sh = state.shows[showId];
  if (!sh || sh.status !== 'planned') throw new LedgerError('not_found', 'No upcoming show');
  const items = Object.keys(sh.reservations).map((pid) => state.products[pid]?.name).filter(Boolean).slice(0, 2);
  const games = [...new Set(Object.keys(sh.reservations).map((pid) => gameOf(state.products[pid]?.category ?? '')).filter(Boolean))];
  return draftCampaign(state, {
    name: `Show: ${sh.name}`,
    kind: 'show',
    channel,
    segment: games.length ? { games } : {},
    subject: `Live tonight: ${sh.name}`,
    body: `Hi {first}, we're live on Whatnot {account} {date}: {show}.${items.length ? ' Breaking {items}.' : ''}`,
    fields: { show: sh.name, account: sh.account ?? '@carddepot412', date: when(sh.date.length === 10 ? `${sh.date}T12:00:00` : sh.date), items: items.join(' and ') },
    refId: sh.id,
    by,
    at,
  });
}

/** What came in during the last few days, sent to people who buy those games. */
export function draftArrivals(state: LedgerState, days: number, channel: MsgChannel, at: string, by?: string) {
  const since = new Date(Date.parse(at) - days * 86_400_000).toISOString();
  const fresh = Object.values(state.products).filter(
    (p) => p.active && !p.ticketFor && stockOf(state, p.id).available > 0 && batchesFor(state, p.id).some((b) => b.receivedAt >= since),
  );
  if (fresh.length === 0) throw new LedgerError('invalid', `Nothing new came in during the last ${days} days`);
  fresh.sort((a, b) => b.shelfPriceCents - a.shelfPriceCents);
  const games = [...new Set(fresh.map((p) => gameOf(p.category ?? '')).filter(Boolean))];
  const list = fresh.slice(0, 3).map((p) => p.name);
  return draftCampaign(state, {
    name: `New in: last ${days} days`,
    kind: 'arrivals',
    channel,
    segment: games.length ? { games } : {},
    subject: 'New in at Card Depot 412',
    body: `Hi {first}, new on the shelf: {items}. Come by or shop it on our site.`,
    fields: { items: list.join(', ') + (fresh.length > 3 ? ` and ${fresh.length - 3} more` : '') },
    by,
    at,
  });
}

/** Wanted items that are back: one note each, to the person who asked. */
export function wantMatches(s: LedgerState): { wantId: string; productId: string; contact: string; customerId?: string }[] {
  const out: { wantId: string; productId: string; contact: string; customerId?: string }[] = [];
  for (const w of s.wants) {
    if (w.notifiedAt || !w.productId) continue;
    const p = s.products[w.productId];
    if (!p?.active || stockOf(s, p.id).available === 0) continue;
    const d = w.contact.replace(/\D/g, '').slice(-10);
    const known = Object.values(s.customers).find((c) => (d.length === 10 && c.phone?.replace(/\D/g, '').slice(-10) === d) || (c.email && c.email === w.contact.trim().toLowerCase()));
    out.push({ wantId: w.id, productId: p.id, contact: w.contact, customerId: known?.id });
  }
  return out;
}

const reachable = (contact: string): MsgChannel | null => {
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contact.trim())) return 'email';
  const d = contact.replace(/\D/g, '');
  return d.length === 10 || (d.length === 11 && d.startsWith('1')) ? 'text' : null;
};

export function draftWantAlerts(state: LedgerState, at: string, by?: string): { state: LedgerState; campaignId: string; unreachable: number } {
  const m = wantMatches(state);
  const ok = m.filter((x) => reachable(x.contact));
  if (ok.length === 0) throw new LedgerError('invalid', m.length ? 'The wants that are back have no phone or email to reach' : 'Nothing on the want list is back in stock');
  const channel: MsgChannel = ok.every((x) => reachable(x.contact) === 'email') ? 'email' : 'text';
  const r = draftCampaign(state, {
    name: `Back in stock: ${ok.length} ${ok.length === 1 ? 'want' : 'wants'}`,
    kind: 'want',
    channel,
    subject: 'Back in stock at Card Depot 412',
    body: 'Hi {first}, the {item} you asked about is back in stock at {price}. Reply to reserve one for pickup.',
    by,
    at,
  });
  const s = r.state;
  const c = s.marketing.campaigns[r.campaignId];
  c.wantIds = ok.map((x) => x.wantId);
  c.perPerson = ok.map((x) => {
    const p = s.products[x.productId];
    const name = x.customerId ? s.customers[x.customerId].name : 'there';
    const ch = reachable(x.contact)!;
    const tmp = { ...c, channel: ch, fields: { item: p.name, price: fmt(p.shelfPriceCents) } };
    return { customerId: x.customerId, name: x.customerId ? name : x.contact, to: x.contact, text: messageFor(s, tmp, name) };
  });
  return { state: s, campaignId: r.campaignId, unreachable: m.length - ok.length };
}

// ---------------------------------------------------------------- approve

/** The next time a text may go out, on or after `at`. */
export function sendTime(p: MarketingPolicy, at: string): string {
  const d = new Date(at);
  const h = d.getHours() + d.getMinutes() / 60;
  if (h >= p.sendFrom && h < p.sendUntil) return at;
  const next = new Date(d);
  if (h >= p.sendUntil) next.setDate(next.getDate() + 1);
  next.setHours(p.sendFrom, 0, 0, 0);
  return next.toISOString();
}

/** Staff approve: who it goes to is fixed. The demo keeps it here and never sends it. */
export function approveCampaign(state: LedgerState, id: string, at: string, by?: string): LedgerState {
  const c0 = camp(state, id);
  if (c0.status !== 'draft') throw new LedgerError('bad_state', `${c0.number} is already ${c0.status}`);
  const a = audience(state, c0, at);
  if (a.to.length === 0) throw new LedgerError('invalid', 'Nobody on this list can get it yet');
  const s = clone(state);
  const c = s.marketing.campaigns[id];
  c.status = 'approved';
  c.approvedAt = at;
  c.approvedBy = by;
  c.recipients = a.to;
  c.skipped = a.skipped;
  if (c.channel === 'text') c.sendAfter = sendTime(s.marketing.policy, at);
  if (c.wantIds) {
    const sentTo = new Set(a.to.map((r) => r.to));
    for (const w of s.wants) if (c.wantIds.includes(w.id) && sentTo.has(w.contact)) w.notifiedAt = at;
  }
  log(s, at, `Approved ${c.number} to ${a.to.length} people (demo: not sent)${by ? ` by ${by}` : ''}`);
  return s;
}

export function cancelCampaign(state: LedgerState, id: string, at: string): LedgerState {
  const s = clone(state);
  const c = camp(s, id);
  if (c.status !== 'draft') throw new LedgerError('bad_state', `${c.number} is already ${c.status}`);
  c.status = 'cancelled';
  log(s, at, `Dropped draft ${c.number}`);
  return s;
}

export function saveMarketingPolicy(state: LedgerState, patch: Partial<MarketingPolicy>, at: string): LedgerState {
  const next = { ...state.marketing.policy, ...patch };
  if (!Number.isInteger(next.capDays) || next.capDays < 0 || next.capDays > 60) throw new LedgerError('invalid', 'Days between messages should be 0 to 60');
  if (!(next.sendFrom >= 8 && next.sendUntil <= 21 && next.sendFrom < next.sendUntil)) throw new LedgerError('invalid', 'Texts should go out between 8 AM and 9 PM');
  if (!/stop/i.test(next.textFooter)) throw new LedgerError('invalid', 'Texts must say how to stop them, like "Reply STOP to stop texts."');
  if (!/unsubscribe/i.test(next.emailFooter)) throw new LedgerError('invalid', 'Emails must say how to unsubscribe');
  const s = clone(state);
  s.marketing.policy = next;
  log(s, at, 'Marketing rules saved');
  return s;
}

/** Counts for the screen and the daily list. */
export function marketingSummary(s: LedgerState) {
  const all = Object.values(s.customers);
  const yes = (ch: MsgChannel) => all.filter((c) => c.consent?.[ch]?.on).length;
  const drafts = Object.values(s.marketing.campaigns).filter((c) => c.status === 'draft').length;
  return { textYes: yes('text'), emailYes: yes('email'), noAnswer: all.filter((c) => !c.consent?.text && !c.consent?.email).length, drafts, wantsBack: wantMatches(s).length };
}

