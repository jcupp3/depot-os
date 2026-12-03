// The customer CRM: profiles, a timeline of everything a customer did, notes and tags,
// saved lists, automations, message results and duplicate merging.
// Patterns come from the clinic OS (lifecycle chip, comm timeline, consent history, consented-audience
// rule, nurture sequences, merge). No data comes from it. Nothing here sends a message: automations
// make approved-not-sent records the same way hand-written messages do.
import { fmt, log, nextId, orderSubtotal, orderTotal } from './ledger';
import { shopDay } from './shopTime';
import { CH_NAME, SHOP, SOURCE_NAME, audience, fill, gameOf, gamesFor, inSegment, sendTime } from './marketing';
import { memberStatus, planOf, pointsOf, renewalsDue } from './membership';
import { activityOf, crmSettings, daysToBirthday, ensureCrm, shopDate, stageOf, type StageFacts } from './stages';
import {
  LedgerError,
  type Campaign,
  type CrmSettings,
  type Customer,
  type CustomerSource,
  type Flow,
  type FlowEnrollment,
  type FlowStep,
  type FlowTrigger,
  type LedgerState,
  type MsgChannel,
  type Recipient,
  type SavedAudience,
  type Segment,
  type Stage,
} from './types';

const clone = <T>(v: T): T => structuredClone(v);
const DAY = 86_400_000;
/** Turning an automation on also picks up people who qualified in the two weeks before. */
const GRACE = 14 * DAY;
const first = (name: string) => name.split(/\s+/)[0];

const cust = (s: LedgerState, id: string) => {
  const c = s.customers[id];
  if (!c) throw new LedgerError('not_found', 'No such customer');
  return c;
};

// ---------------------------------------------------------------- profile

export interface CustomerProfile extends StageFacts {
  games: { game: string; n: number }[];
  channels: { counter: number; web: number; whatnot: number };
  avgOrderCents: number;
  /** What the shop has paid them for cards. */
  boughtFromCents: number;
  eventsPlayed: number;
  creditCents: number;
  points: number;
  /** One line on what to do next with this customer. */
  next: string;
}

export function customerProfile(s: LedgerState, id: string, at: string): CustomerProfile {
  const c = cust(s, id);
  const f = stageOf(s, c, at);
  const paid = Object.values(s.orders).filter((o) => o.memberId === id && o.status === 'paid');
  const channels = { counter: 0, web: 0, whatnot: 0 };
  for (const o of paid) channels[o.channel] = (channels[o.channel] ?? 0) + 1;
  const counts = new Map<string, number>();
  for (const g of gamesFor(s, id)) counts.set(g, 0);
  for (const o of paid)
    for (const l of o.lines) {
      const p = s.products[l.productId];
      const g = p?.category && !p.ticketFor ? gameOf(p.category) : '';
      if (g) counts.set(g, (counts.get(g) ?? 0) + l.qty);
    }
  const games = [...counts].map(([game, n]) => ({ game, n })).sort((a, b) => b.n - a.n || a.game.localeCompare(b.game));
  const boughtFromCents = Object.values(s.buyLots ?? {})
    .filter((l) => l.customerId === id && l.status === 'received')
    .reduce((n, l) => n + (l.paidCents ?? 0), 0);
  const eventsPlayed = Object.values(s.events ?? {}).filter((e) => e.entries.some((x) => x.customerId === id && !x.cancelled && !x.waitlist)).length;
  const points = pointsOf(s, id).left;
  return {
    ...f,
    games,
    channels,
    avgOrderCents: f.orders ? Math.round(f.spentCents / f.orders) : 0,
    boughtFromCents,
    eventsPlayed,
    creditCents: c.creditCents,
    points,
    next: nextStep(s, c, f, at),
  };
}

function nextStep(s: LedgerState, c: Customer, f: StageFacts, at: string): string {
  const reach = !!(c.phone || c.email);
  const yes = !!(c.consent?.text?.on || c.consent?.email?.on);
  const bday = daysToBirthday(c, at);
  if (memberStatus(s, c, at) === 'lapsed') return 'Membership lapsed. Ask if they want to renew next time they are in.';
  if (f.stage === 'vip' || ((f.stage === 'slipping' || f.stage === 'lapsed') && f.spent12mCents >= crmSettings(s).vipCents / 2)) {
    if (f.stage !== 'vip') return 'A good customer went quiet. A personal note works better than a blast.';
  }
  if (f.stage === 'slipping' || f.stage === 'lapsed') return yes ? 'Send a come-back note with what just came in for their games.' : 'Went quiet. Next time they are in, ask for a number or email.';
  if (bday !== undefined && bday <= 7) return bday === 0 ? 'Birthday today.' : `Birthday in ${bday} days.`;
  if (c.creditCents > 0 && (f.daysSince ?? 0) >= 30) return `Has ${fmt(c.creditCents)} in store credit sitting unused.`;
  if (!reach && f.activeDays >= 2) return 'Comes in often but there is no phone or email on file.';
  if (reach && !c.consent?.text && !c.consent?.email) return 'Ask whether they want texts or emails about new stock and events.';
  if (f.stage === 'new') return 'New customer. Say thanks and tell them about lounge nights.';
  if (f.stage === 'prospect') return 'Has not bought yet. Invite them to an event or a lounge night.';
  return 'Nothing needed right now.';
}

// ---------------------------------------------------------------- timeline

export type TimelineKind = 'order' | 'visit' | 'event' | 'sold' | 'trade' | 'message' | 'consent' | 'note' | 'want' | 'joined';

export interface TimelineItem {
  at: string;
  kind: TimelineKind;
  title: string;
  detail?: string;
  cents?: number;
}

/** Everything the shop knows happened with this customer, newest first. */
export function customerTimeline(s: LedgerState, id: string): TimelineItem[] {
  const c = cust(s, id);
  const out: TimelineItem[] = [];
  const chan = { counter: 'At the counter', web: 'On the website', whatnot: 'On Whatnot' } as const;
  for (const o of Object.values(s.orders)) {
    if (o.memberId !== id) continue;
    if (o.status !== 'paid') continue;
    const names = o.lines.map((l) => `${l.qty > 1 ? `${l.qty} x ` : ''}${s.products[l.productId]?.name ?? 'item'}`);
    out.push({ at: o.paidAt ?? o.createdAt, kind: 'order', title: `${chan[o.channel] ?? 'Order'}: ${o.number}`, detail: names.slice(0, 3).join(', ') + (names.length > 3 ? ` and ${names.length - 3} more` : ''), cents: orderTotal(o) });
  }
  for (const v of c.visits) out.push({ at: v, kind: 'visit', title: 'Checked in to the lounge' });
  for (const e of Object.values(s.events ?? {}))
    for (const x of e.entries)
      if (x.customerId === id && !x.cancelled) out.push({ at: x.at, kind: 'event', title: x.waitlist ? `On the waitlist: ${e.name}` : `Seat at ${e.name}`, detail: e.game });
  for (const l of Object.values(s.buyLots ?? {}))
    if (l.customerId === id && l.status === 'received') out.push({ at: l.receivedAt ?? l.createdAt, kind: 'sold', title: `Sold us cards: ${l.number}`, detail: l.payout === 'credit' ? 'Paid in store credit' : 'Paid in cash', cents: l.paidCents });
  for (const t of Object.values(s.trades ?? {})) if (t.customerId === id) out.push({ at: t.at, kind: 'trade', title: `Sent a trade-in list: ${t.number}`, detail: `${t.cards.length} cards, ${t.status}` });
  for (const m of Object.values(s.marketing.campaigns)) {
    if (m.status !== 'approved' || !m.approvedAt) continue;
    const r = m.recipients?.find((x) => x.customerId === id);
    if (r) out.push({ at: m.approvedAt, kind: 'message', title: `${CH_NAME[m.channel]}: ${m.name}`, detail: 'Approved, not sent (demo)' });
  }
  for (const m of s.assist?.outbox ?? []) if (m.customerId === id) out.push({ at: m.at, kind: 'message', title: 'Text from staff', detail: m.text.slice(0, 80) });
  for (const k of c.consentLog ?? []) out.push({ at: k.at, kind: 'consent', title: `${k.on ? 'Said yes to' : 'Turned off'} ${k.channel === 'text' ? 'texts' : 'email'}`, detail: k.how });
  for (const n of c.notes ?? []) out.push({ at: n.at, kind: 'note', title: n.by ? `Note from ${n.by}` : 'Note', detail: n.text });
  for (const w of Object.values(s.slabBuyers?.wants ?? {})) if (w.customerId === id) out.push({ at: w.at, kind: 'want', title: `Wants a ${w.card} slab`, detail: `${w.grader ?? 'Any grader'} ${w.minGrade}+${w.maxCents ? `, up to ${fmt(w.maxCents)}` : ''}${w.active ? '' : ' (closed)'}` });
  if (c.createdAt) out.push({ at: c.createdAt, kind: 'joined', title: 'Account opened', detail: c.source ? `Found us: ${SOURCE_NAME[c.source]}` : undefined });
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

// ---------------------------------------------------------------- notes, tags, profile

export function addCustomerNote(state: LedgerState, id: string, input: { text: string; pinned?: boolean; by?: string; at: string }): LedgerState {
  const text = input.text.trim();
  if (!text) throw new LedgerError('invalid', 'The note is empty');
  if (text.length > 1000) throw new LedgerError('invalid', 'Keep notes under 1,000 characters');
  const s = clone(state);
  const c = cust(s, id);
  c.notes = [{ id: nextId(s, 'note'), at: input.at, by: input.by, text, pinned: !!input.pinned }, ...(c.notes ?? [])];
  log(s, input.at, `Note added for ${c.name}`);
  return s;
}

export function pinCustomerNote(state: LedgerState, id: string, noteId: string, pinned: boolean, at: string): LedgerState {
  const s = clone(state);
  const c = cust(s, id);
  const n = c.notes?.find((x) => x.id === noteId);
  if (!n) throw new LedgerError('not_found', 'No such note');
  n.pinned = pinned;
  log(s, at, `${pinned ? 'Pinned' : 'Unpinned'} a note for ${c.name}`);
  return s;
}

export function deleteCustomerNote(state: LedgerState, id: string, noteId: string, at: string): LedgerState {
  const s = clone(state);
  const c = cust(s, id);
  if (!c.notes?.some((x) => x.id === noteId)) throw new LedgerError('not_found', 'No such note');
  c.notes = c.notes.filter((x) => x.id !== noteId);
  log(s, at, `Deleted a note for ${c.name}`);
  return s;
}

/** Pinned first, then newest. */
export function customerNotes(c: Customer) {
  return [...(c.notes ?? [])].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.at.localeCompare(a.at));
}

export function cleanTags(tags: string[]): string[] {
  const out: string[] = [];
  for (const raw of tags) {
    const t = raw.replace(/\s+/g, ' ').trim();
    if (!t) continue;
    if (t.length > 24) throw new LedgerError('invalid', `Keep tags under 24 characters: "${t.slice(0, 24)}..."`);
    if (!out.some((x) => x.toLowerCase() === t.toLowerCase())) out.push(t);
  }
  if (out.length > 12) throw new LedgerError('invalid', 'Twelve tags at most per customer');
  return out;
}

export function setTags(state: LedgerState, id: string, tags: string[], at: string): LedgerState {
  const next = cleanTags(tags);
  const s = clone(state);
  const c = cust(s, id);
  c.tags = next.length ? next : undefined;
  log(s, at, `Tags for ${c.name}: ${next.join(', ') || 'none'}`);
  return s;
}

/** Every tag in use, with how many customers have it. */
export function allTags(s: LedgerState): { tag: string; n: number }[] {
  const m = new Map<string, { tag: string; n: number }>();
  for (const c of Object.values(s.customers))
    for (const t of c.tags ?? []) {
      const k = t.toLowerCase();
      const e = m.get(k);
      if (e) e.n += 1;
      else m.set(k, { tag: t, n: 1 });
    }
  return [...m.values()].sort((a, b) => b.n - a.n || a.tag.localeCompare(b.tag));
}

export interface ProfileInput {
  name?: string;
  source?: CustomerSource | '';
  referredBy?: string;
  birthday?: string;
  whatnot?: string;
  instagram?: string;
}

const handle = (v: string, what: string) => {
  const h = v.trim().replace(/^@+/, '');
  if (!h) return undefined;
  if (!/^[A-Za-z0-9._]{1,40}$/.test(h)) throw new LedgerError('invalid', `That ${what} handle has characters handles can't have`);
  return `@${h}`;
};

export function setProfile(state: LedgerState, id: string, input: ProfileInput, at: string): LedgerState {
  const s = clone(state);
  const c = cust(s, id);
  if (input.name !== undefined) {
    if (!input.name.trim()) throw new LedgerError('invalid', 'A customer needs a name');
    c.name = input.name.trim();
  }
  if (input.source !== undefined) c.source = input.source || undefined;
  if (input.referredBy !== undefined) {
    if (input.referredBy && !s.customers[input.referredBy]) throw new LedgerError('not_found', 'No such customer to credit the referral to');
    if (input.referredBy === id) throw new LedgerError('invalid', "Someone can't refer themselves");
    c.referredBy = input.referredBy || undefined;
  }
  if (input.birthday !== undefined) {
    const b = input.birthday.trim();
    if (b) {
      const m = /^(\d{1,2})[-/](\d{1,2})$/.exec(b);
      const mm = m ? Number(m[1]) : 0;
      const dd = m ? Number(m[2]) : 0;
      const max = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mm - 1] ?? 0;
      if (!m || dd < 1 || dd > max) throw new LedgerError('invalid', 'Birthday should be month and day, like 07-14');
      c.birthday = `${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
    } else c.birthday = undefined;
  }
  if (input.whatnot !== undefined) c.whatnot = handle(input.whatnot, 'Whatnot');
  if (input.instagram !== undefined) c.instagram = handle(input.instagram, 'Instagram');
  log(s, at, `Updated ${c.name}'s profile`);
  return s;
}

/** Email bounced or was marked as spam: stop email to them until staff fix the address. */
export function markBounced(state: LedgerState, id: string, at: string): LedgerState {
  const s = clone(state);
  const c = cust(s, id);
  c.emailBouncedAt = at;
  log(s, at, `${c.name}'s email bounced. Email to them is paused.`);
  return s;
}

export function clearBounce(state: LedgerState, id: string, at: string): LedgerState {
  const s = clone(state);
  const c = cust(s, id);
  c.emailBouncedAt = undefined;
  log(s, at, `Email to ${c.name} turned back on`);
  return s;
}

/** Find by name, phone, email or Whatnot or Instagram handle. */
export function findCustomers(s: LedgerState, q: string): Customer[] {
  const t = q.trim().toLowerCase();
  const all = Object.values(s.customers).sort((a, b) => a.name.localeCompare(b.name));
  if (!t) return all;
  const digits = t.replace(/\D/g, '');
  const h = t.replace(/^@/, '');
  return all.filter(
    (c) =>
      c.name.toLowerCase().includes(t) ||
      (digits.length >= 4 && (c.phone ?? '').replace(/\D/g, '').includes(digits)) ||
      (c.email ?? '').includes(t) ||
      (!!h && ((c.whatnot ?? '').toLowerCase().includes(h) || (c.instagram ?? '').toLowerCase().includes(h))) ||
      (c.tags ?? []).some((x) => x.toLowerCase() === t),
  );
}

// ---------------------------------------------------------------- the whole book

export interface CrmSummary {
  total: number;
  byStage: Record<Stage, number>;
  newThisMonth: number;
  /** Share of buyers who bought more than once. */
  repeatPct: number;
  reachable: number;
  spent12mCents: number;
}

export function crmSummary(s: LedgerState, at: string): CrmSummary {
  const byStage: Record<Stage, number> = { prospect: 0, new: 0, regular: 0, vip: 0, slipping: 0, lapsed: 0 };
  let buyers = 0;
  let repeat = 0;
  let newThisMonth = 0;
  let reachable = 0;
  let spent12mCents = 0;
  const month = shopDate(at).slice(0, 7);
  for (const c of Object.values(s.customers)) {
    const f = stageOf(s, c, at);
    byStage[f.stage] += 1;
    if (f.orders > 0) buyers += 1;
    if (f.orders > 1) repeat += 1;
    if (f.firstSeen && shopDate(f.firstSeen).slice(0, 7) === month) newThisMonth += 1;
    if ((c.consent?.text?.on && c.phone) || (c.consent?.email?.on && c.email && !c.emailBouncedAt)) reachable += 1;
    spent12mCents += f.spent12mCents;
  }
  return { total: Object.keys(s.customers).length, byStage, newThisMonth, repeatPct: buyers ? Math.round((repeat / buyers) * 100) : 0, reachable, spent12mCents };
}

export function saveCrmSettings(state: LedgerState, patch: Partial<CrmSettings>, at: string): LedgerState {
  const next = { ...crmSettings(state), ...patch };
  const whole = (n: number) => Number.isInteger(n) && n >= 0;
  if (!whole(next.vipCents)) throw new LedgerError('invalid', 'VIP spend should be a dollar amount');
  if (!whole(next.newDays) || next.newDays < 1 || next.newDays > 180) throw new LedgerError('invalid', 'New should last 1 to 180 days');
  if (!whole(next.slippingDays) || next.slippingDays < 7) throw new LedgerError('invalid', 'Slipping should start after a week or more');
  if (!whole(next.lapsedDays) || next.lapsedDays <= next.slippingDays) throw new LedgerError('invalid', 'Lapsed has to come after slipping');
  const s = clone(state);
  ensureCrm(s).settings = next;
  log(s, at, 'Customer stage rules saved');
  return s;
}

// ---------------------------------------------------------------- today's list

export type TodayKind = 'vip_quiet' | 'birthday' | 'credit' | 'renewal' | 'new' | 'no_contact' | 'ask_consent' | 'slab_want' | 'bounced';

export interface TodayItem {
  kind: TodayKind;
  customerId: string;
  name: string;
  why: string;
  /** Lower comes first. */
  rank: number;
}

const RANK: Record<TodayKind, number> = { vip_quiet: 1, slab_want: 2, birthday: 3, renewal: 4, credit: 5, bounced: 6, new: 7, no_contact: 8, ask_consent: 9 };

/** Who to reach out to today, and why. One line per customer, the most useful reason first. */
export function crmToday(s: LedgerState, at: string): TodayItem[] {
  const out: TodayItem[] = [];
  const set = crmSettings(s);
  const renew = new Map(renewalsDue(s, shopDate(at), 7).map((x) => [x.c.id, x.status]));
  const inCase = Object.values(s.slabBuyers?.firstLooks ?? {}).filter((f) => !f.endedAt);
  for (const c of Object.values(s.customers)) {
    const f = stageOf(s, c, at);
    const items: Omit<TodayItem, 'customerId' | 'name' | 'rank'>[] = [];
    if ((f.stage === 'slipping' || f.stage === 'lapsed') && f.spent12mCents >= set.vipCents / 2) items.push({ kind: 'vip_quiet', why: `Spent ${fmt(f.spent12mCents)} this year, not seen in ${f.daysSince} days` });
    const look = inCase.find((x) => x.customerIds.includes(c.id));
    if (look) items.push({ kind: 'slab_want', why: `A slab they asked for is in the case: ${s.products[look.productId]?.name ?? 'slab'}` });
    const b = daysToBirthday(c, at);
    if (b !== undefined && b <= 7) items.push({ kind: 'birthday', why: b === 0 ? 'Birthday today' : `Birthday in ${b} ${b === 1 ? 'day' : 'days'}` });
    const r = renew.get(c.id);
    if (r) items.push({ kind: 'renewal', why: r === 'lapsed' ? `Membership lapsed ${c.renewsOn}` : `Membership renews ${c.renewsOn}` });
    if (c.creditCents >= 500 && (f.daysSince ?? 0) >= 30) items.push({ kind: 'credit', why: `${fmt(c.creditCents)} store credit unused for ${f.daysSince} days` });
    if (c.emailBouncedAt && c.consent?.email?.on) items.push({ kind: 'bounced', why: 'Email bounced. Get a new address.' });
    if (f.stage === 'new' && !(c.notes ?? []).length) items.push({ kind: 'new', why: f.why });
    if (!c.phone && !c.email && f.activeDays >= 3) items.push({ kind: 'no_contact', why: `${f.activeDays} visits or orders, no phone or email on file` });
    else if ((c.phone || c.email) && !c.consent?.text && !c.consent?.email && f.activeDays >= 2) items.push({ kind: 'ask_consent', why: 'Never asked about texts or email' });
    if (!items.length) continue;
    items.sort((a, b) => RANK[a.kind] - RANK[b.kind]);
    out.push({ ...items[0], customerId: c.id, name: c.name, rank: RANK[items[0].kind] });
  }
  return out.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
}

// ---------------------------------------------------------------- saved lists

export function saveAudience(state: LedgerState, input: { name: string; segment: Segment; at: string }): { state: LedgerState; audienceId: string } {
  const name = input.name.trim();
  if (!name) throw new LedgerError('invalid', 'Give the list a name');
  const s = clone(state);
  const crm = ensureCrm(s);
  if (Object.values(crm.audiences).some((a) => a.name.toLowerCase() === name.toLowerCase())) throw new LedgerError('invalid', `There's already a list called ${name}`);
  const id = nextId(s, 'aud');
  crm.audiences[id] = { id, name, segment: clone(input.segment), createdAt: input.at };
  log(s, input.at, `Saved customer list ${name}`);
  return { state: s, audienceId: id };
}

export function deleteAudience(state: LedgerState, id: string, at: string): LedgerState {
  const s = clone(state);
  const crm = ensureCrm(s);
  const a = crm.audiences[id];
  if (!a) throw new LedgerError('not_found', 'No such list');
  delete crm.audiences[id];
  log(s, at, `Deleted customer list ${a.name}`);
  return s;
}

export function audiences(s: LedgerState): SavedAudience[] {
  return Object.values(s.crm?.audiences ?? {}).sort((a, b) => a.name.localeCompare(b.name));
}

/** Everyone a rule matches, whether or not they can be messaged. */
export function audienceMembers(s: LedgerState, seg: Segment, at: string): Customer[] {
  return Object.values(s.customers)
    .filter((c) => inSegment(s, c, seg, at))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Who on a list can get a text, and who can get an email, right now. */
export function reachOf(s: LedgerState, seg: Segment, at: string) {
  const probe = (channel: MsgChannel) => audience(s, { id: '_probe', number: '', name: '', kind: 'custom', channel, segment: seg, body: 'x', fields: {}, status: 'draft', createdAt: at }, at);
  return { text: probe('text'), email: probe('email') };
}

const cell = (v: string) => {
  // Spreadsheet apps run cells that start with these as formulas.
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** A CSV of the people on a list who said yes to this channel. Only they are included. */
export function audienceCsv(s: LedgerState, seg: Segment, channel: MsgChannel, at: string): { csv: string; rows: number } {
  const a = reachOf(s, seg, at)[channel];
  const head = channel === 'text' ? ['Name', 'First name', 'Phone', 'Said yes', 'How'] : ['Name', 'First name', 'Email', 'Said yes', 'How'];
  const lines = [head.join(',')];
  for (const r of a.to) {
    const c = r.customerId ? s.customers[r.customerId] : undefined;
    const k = c?.consent?.[channel];
    lines.push([r.name, first(r.name), r.to, k ? shopDay(k.at) : '', k?.how ?? ''].map(cell).join(','));
  }
  return { csv: lines.join('\n') + '\n', rows: a.to.length };
}

// ---------------------------------------------------------------- automations

export const FLOW_TEMPLATES: Record<FlowTrigger, Omit<Flow, 'id' | 'on' | 'since'>> = {
  welcome: {
    trigger: 'welcome',
    name: 'Welcome new customers',
    steps: [
      { day: 0, channel: 'email', subject: 'Thanks for coming in', body: 'Hi {first}, thanks for stopping by {shop}. We post new boxes, singles and slabs every week, and the lounge is open for trading and play. Ask at the counter about league nights.' },
      { day: 14, channel: 'text', body: 'Hi {first}, league nights and new stock are up on our site this week. Come by and say hi.' },
    ],
  },
  win_back: {
    trigger: 'win_back',
    name: 'Win back quiet customers',
    steps: [
      { day: 0, channel: 'text', body: "Hi {first}, it's been a bit. New stock for your games just came in. Stop by and we'll show you what's fresh." },
      { day: 10, channel: 'email', subject: 'New in since your last visit', body: "Hi {first}, here's what came in since we last saw you. Reply to this email and we'll hold anything for pickup." },
    ],
  },
  credit: {
    trigger: 'credit',
    name: 'Unused store credit',
    steps: [{ day: 0, channel: 'text', body: 'Hi {first}, you have {credit} in store credit at {shop}. It never expires. Use it at the counter or on our site.' }],
  },
  birthday: {
    trigger: 'birthday',
    name: 'Birthdays',
    perk: 'a free pack on us this week',
    steps: [{ day: 0, channel: 'text', body: 'Happy birthday {first}. Come in this week for {perk}.' }],
  },
  renewal: {
    trigger: 'renewal',
    name: 'Membership renewal reminder',
    steps: [{ day: 0, channel: 'email', subject: 'Your lounge membership renews soon', body: 'Hi {first}, your {plan} membership renews on {renews}. Renew at the counter to keep your member prices and early access.' }],
  },
};

export const FLOW_ORDER: FlowTrigger[] = ['welcome', 'win_back', 'credit', 'birthday', 'renewal'];

export const FLOW_RULE: Record<FlowTrigger, string> = {
  welcome: 'Joins when someone new opens an account. Leaves if they ask us to stop.',
  win_back: 'Joins when a customer starts slipping. Leaves the moment they come back.',
  credit: 'Joins when someone has $5 or more in credit and hasn\'t been in for 30 days. Leaves when they use it or come in.',
  birthday: 'Joins 3 days before a birthday on file, once a year.',
  renewal: 'Joins 7 days before a membership renews. Leaves once they renew.',
};

/** Each automation, made from its template the first time it's looked at. */
export function flowsOf(s: LedgerState): Flow[] {
  return FLOW_ORDER.map((t) => s.crm?.flows[t] ?? { ...clone(FLOW_TEMPLATES[t]), id: t, on: false });
}

const flowOf = (s: LedgerState, id: string) => {
  const f = flowsOf(s).find((x) => x.id === id);
  if (!f) throw new LedgerError('not_found', 'No such automation');
  return f;
};

export function setFlowOn(state: LedgerState, id: string, on: boolean, at: string): LedgerState {
  const s = clone(state);
  const f = clone(flowOf(s, id));
  f.on = on;
  // Only people who qualify from now on (or in the two weeks before) join, so switching one on doesn't hit the whole list at once.
  if (on) f.since = at;
  ensureCrm(s).flows[id] = f;
  log(s, at, `Automation ${f.name} ${on ? 'on' : 'off'}`);
  return s;
}

export function editFlow(state: LedgerState, id: string, patch: { name?: string; perk?: string; steps?: FlowStep[] }, at: string): LedgerState {
  const s = clone(state);
  const f = clone(flowOf(s, id));
  if (patch.name !== undefined) {
    if (!patch.name.trim()) throw new LedgerError('invalid', 'Give the automation a name');
    f.name = patch.name.trim();
  }
  if (patch.perk !== undefined) f.perk = patch.perk.trim() || undefined;
  if (patch.steps) {
    if (patch.steps.length === 0) throw new LedgerError('invalid', 'An automation needs at least one message');
    if (patch.steps.length > 6) throw new LedgerError('invalid', 'Six messages at most');
    let last = -1;
    for (const st of patch.steps) {
      if (!st.body.trim()) throw new LedgerError('invalid', 'One of the messages is empty');
      if (st.channel === 'text' && st.body.length > 300) throw new LedgerError('invalid', 'Keep texts under 300 characters');
      if (!Number.isInteger(st.day) || st.day < 0 || st.day > 365) throw new LedgerError('invalid', 'Days should be 0 to 365');
      if (st.day < last) throw new LedgerError('invalid', 'Messages should go in day order');
      last = st.day;
    }
    f.steps = patch.steps.map((st) => ({ ...st, body: st.body.trim(), subject: st.channel === 'email' ? st.subject?.trim() || f.name : undefined }));
  }
  ensureCrm(s).flows[id] = f;
  log(s, at, `Edited automation ${f.name}`);
  return s;
}

/** Whether this customer qualifies to join now, and the run key that stops repeats. */
function qualifies(s: LedgerState, f: Flow, c: Customer, at: string): { key: string } | null {
  const facts = stageOf(s, c, at);
  const since = f.since ?? at;
  switch (f.trigger) {
    case 'welcome':
      return facts.firstSeen && facts.firstSeen >= since ? { key: 'once' } : null;
    case 'win_back':
      // Keyed to the last time they were seen, so a customer can go quiet, come back, and qualify again later.
      return facts.stage === 'slipping' && facts.lastSeen && Date.parse(facts.lastSeen) + crmSettings(s).slippingDays * DAY >= Date.parse(since) - GRACE ? { key: shopDate(facts.lastSeen) } : null;
    case 'credit':
      return c.creditCents >= 500 && (facts.daysSince ?? 0) >= 30 && facts.lastSeen && Date.parse(facts.lastSeen) + 30 * DAY >= Date.parse(since) - GRACE ? { key: shopDate(facts.lastSeen) } : null;
    case 'birthday': {
      const d = daysToBirthday(c, at);
      if (d === undefined || d > 3) return null;
      return { key: String(new Date(Date.parse(at) + d * DAY).getUTCFullYear()) };
    }
    case 'renewal':
      return c.member && c.renewsOn && memberStatus(s, c, at, 7) === 'due' ? { key: c.renewsOn } : null;
  }
}

/** Why someone in the automation should leave now, if they should. */
function exitWhy(s: LedgerState, f: Flow, e: FlowEnrollment): string | null {
  const c = s.customers[e.customerId];
  if (!c) return 'Customer removed';
  const step = f.steps[e.step];
  if (step && c.consent?.[step.channel]?.on === false) return `Asked us to stop ${step.channel === 'text' ? 'texts' : 'email'}`;
  const back = activityOf(s, c.id).some((a) => a.at > e.startedAt);
  if ((f.trigger === 'win_back' || f.trigger === 'credit') && back) return 'Came back in';
  if (f.trigger === 'credit' && c.creditCents < 500) return 'Used their credit';
  if (f.trigger === 'renewal' && c.renewsOn !== e.key) return 'Renewed';
  if (f.trigger === 'renewal' && !c.member) return 'Left the membership';
  return null;
}

export interface FlowDue {
  flowId: string;
  step: number;
  customerId: string;
  name: string;
  /** Set when they join with this message. */
  joining?: { key: string };
  enrollmentId?: string;
}

/** Messages each automation has ready right now. Pure: nothing changes until staff approve. */
export function flowQueue(s: LedgerState, at: string): FlowDue[] {
  const out: FlowDue[] = [];
  const ens = Object.values(s.crm?.enrollments ?? {});
  for (const f of flowsOf(s)) {
    if (!f.on) continue;
    const mine = ens.filter((e) => e.flowId === f.id);
    for (const e of mine) {
      if (e.doneAt || e.exitedAt || e.step >= f.steps.length) continue;
      if (exitWhy(s, f, e)) continue;
      const dueAt = Date.parse(e.startedAt) + f.steps[e.step].day * DAY;
      if (dueAt <= Date.parse(at)) out.push({ flowId: f.id, step: e.step, customerId: e.customerId, name: s.customers[e.customerId].name, enrollmentId: e.id });
    }
    for (const c of Object.values(s.customers)) {
      const q = qualifies(s, f, c, at);
      if (!q || mine.some((e) => e.customerId === c.id && e.key === q.key)) continue;
      if (f.steps[0].day === 0) out.push({ flowId: f.id, step: 0, customerId: c.id, name: c.name, joining: q });
      else out.push({ flowId: f.id, step: -1, customerId: c.id, name: c.name, joining: q });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

function flowFields(s: LedgerState, f: Flow, c: Customer): Record<string, string> {
  const plan = planOf(s, c);
  return { first: first(c.name), shop: SHOP, credit: fmt(c.creditCents), perk: f.perk ?? '', renews: c.renewsOn ?? '', plan: plan?.name ?? 'lounge' };
}

/** The message one person would get from one automation step. */
export function flowMessage(s: LedgerState, f: Flow, step: number, c: Customer): string {
  const st = f.steps[step];
  const fields = flowFields(s, f, c);
  const body = fill(st.body, fields).trim();
  const foot = fill(st.channel === 'text' ? s.marketing.policy.textFooter : s.marketing.policy.emailFooter, fields);
  return st.channel === 'text' ? `${SHOP}: ${body} ${foot}` : `${body}\n\n${foot}`;
}

/**
 * Staff approve what an automation has ready. People join or leave first, then one approved-not-sent
 * message record is made per step, using the same consent, stop, bounce and spacing rules as any message.
 * Someone held back only by spacing stays due; someone with no yes moves on, so they aren't asked again.
 */
export function approveFlow(state: LedgerState, flowId: string, at: string, by?: string): { state: LedgerState; campaignIds: string[]; sent: number; held: number } {
  const s = clone(state);
  const crm = ensureCrm(s);
  const f = clone(flowOf(s, flowId));
  if (!f.on) throw new LedgerError('bad_state', `${f.name} is off`);
  crm.flows[f.id] = f;
  // Leave first.
  for (const e of Object.values(crm.enrollments)) {
    if (e.flowId !== f.id || e.doneAt || e.exitedAt) continue;
    const why = exitWhy(s, f, e);
    if (why) Object.assign(e, { exitedAt: at, exitWhy: why });
  }
  const due = flowQueue(s, at).filter((d) => d.flowId === f.id);
  for (const d of due) {
    if (!d.joining) continue;
    const id = nextId(s, 'enr');
    crm.enrollments[id] = { id, flowId: f.id, customerId: d.customerId, startedAt: at, step: 0, key: d.joining.key };
    d.enrollmentId = id;
    d.step = 0;
  }
  const ready = due.filter((d) => f.steps[d.step] && Date.parse(crm.enrollments[d.enrollmentId!].startedAt) + f.steps[d.step].day * DAY <= Date.parse(at));
  if (ready.length === 0) {
    if (due.length === 0) throw new LedgerError('invalid', `Nothing is ready in ${f.name}`);
    log(s, at, `${due.length} joined ${f.name}`);
    return { state: s, campaignIds: [], sent: 0, held: 0 };
  }
  const campaignIds: string[] = [];
  let sent = 0;
  let held = 0;
  const cap = s.marketing.policy.capDays;
  const lastFor = (cid: string) => {
    let last = '';
    for (const m of Object.values(s.marketing.campaigns)) if (m.status === 'approved' && m.kind !== 'want' && m.approvedAt && m.recipients?.some((r) => r.customerId === cid) && m.approvedAt > last) last = m.approvedAt;
    return last;
  };
  for (const stepIdx of [...new Set(ready.map((d) => d.step))].sort()) {
    const st = f.steps[stepIdx];
    const to: Recipient[] = [];
    const skipped: { name: string; reason: string }[] = [];
    for (const d of ready.filter((x) => x.step === stepIdx)) {
      const c = s.customers[d.customerId];
      const e = crm.enrollments[d.enrollmentId!];
      const addr = st.channel === 'text' ? c.phone : c.email;
      const yes = c.consent?.[st.channel];
      const optedOut = s.marketing.optOuts.some((o) => addr && (o.from.replace(/\D/g, '').slice(-10) === addr.replace(/\D/g, '').slice(-10) || o.from.trim().toLowerCase() === addr.toLowerCase()));
      let reason = '';
      if (!addr) reason = st.channel === 'text' ? 'no phone number on file' : 'no email on file';
      else if (st.channel === 'email' && c.emailBouncedAt) reason = 'email bounced';
      else if (!yes) reason = `hasn't said yes to ${st.channel === 'text' ? 'texts' : 'email'}`;
      else if (!yes.on || optedOut) reason = 'asked us to stop';
      if (reason) {
        skipped.push({ name: c.name, reason });
        e.step += 1;
      } else {
        const last = lastFor(c.id);
        const days = last ? (Date.parse(at) - Date.parse(last)) / DAY : Infinity;
        if (days < cap) {
          skipped.push({ name: c.name, reason: `had a message ${Math.max(0, Math.floor(days))} days ago, stays due` });
          held += 1;
          continue;
        }
        to.push({ customerId: c.id, name: c.name, to: addr!, text: flowMessage(s, f, stepIdx, c) });
        e.step += 1;
        sent += 1;
      }
      if (e.step >= f.steps.length) e.doneAt = at;
    }
    if (to.length === 0) continue;
    const id = nextId(s, 'cmp');
    const number = `M${1000 + Object.keys(s.marketing.campaigns).length + 1}`;
    const m: Campaign = {
      id,
      number,
      name: `${f.name}${f.steps.length > 1 ? `, message ${stepIdx + 1}` : ''}`,
      kind: 'flow',
      channel: st.channel,
      segment: {},
      subject: st.channel === 'email' ? st.subject || f.name : undefined,
      body: st.body,
      fields: {},
      status: 'approved',
      createdAt: at,
      createdBy: by,
      approvedAt: at,
      approvedBy: by,
      recipients: to,
      skipped,
      flowId: f.id,
      flowStep: stepIdx,
    };
    if (st.channel === 'text') m.sendAfter = sendTime(s.marketing.policy, at);
    s.marketing.campaigns[id] = m;
    campaignIds.push(id);
  }
  log(s, at, `Approved ${sent} ${sent === 1 ? 'message' : 'messages'} from ${f.name} (demo: not sent)${by ? ` by ${by}` : ''}`);
  return { state: s, campaignIds, sent, held };
}

/** Counts for an automation's card. */
export function flowStats(s: LedgerState, flowId: string, at: string) {
  const ens = Object.values(s.crm?.enrollments ?? {}).filter((e) => e.flowId === flowId);
  const due = flowQueue(s, at).filter((d) => d.flowId === flowId);
  return {
    due: due.filter((d) => d.step >= 0).length,
    joining: due.filter((d) => d.joining).length,
    active: ens.filter((e) => !e.doneAt && !e.exitedAt).length,
    done: ens.filter((e) => e.doneAt).length,
    left: ens.filter((e) => e.exitedAt).length,
    cameBack: ens.filter((e) => e.exitWhy === 'Came back in').length,
  };
}

// ---------------------------------------------------------------- results

export interface CampaignResult {
  reached: number;
  /** People on the message who bought within the window after it was approved. */
  buyers: number;
  orders: number;
  revenueCents: number;
  /** Lounge check-ins or event seats in the window. */
  visits: number;
  windowDays: number;
}

/**
 * What happened after a message: who on it came in or bought within the window.
 * This is "came back after", not proof the message caused it.
 */
export function campaignResults(s: LedgerState, campaignId: string, windowDays = 7): CampaignResult {
  const m = s.marketing.campaigns[campaignId];
  if (!m) throw new LedgerError('not_found', 'No such message');
  const ids = new Set((m.recipients ?? []).map((r) => r.customerId).filter((x): x is string => !!x));
  const out: CampaignResult = { reached: m.recipients?.length ?? 0, buyers: 0, orders: 0, revenueCents: 0, visits: 0, windowDays };
  if (m.status !== 'approved' || !m.approvedAt) return out;
  const from = m.sendAfter ?? m.approvedAt;
  const until = new Date(Date.parse(from) + windowDays * DAY).toISOString();
  const bought = new Set<string>();
  for (const o of Object.values(s.orders)) {
    if (!o.memberId || !ids.has(o.memberId) || o.status !== 'paid') continue;
    const t = o.paidAt ?? o.createdAt;
    if (t < from || t > until) continue;
    out.orders += 1;
    out.revenueCents += orderSubtotal(o);
    bought.add(o.memberId);
  }
  out.buyers = bought.size;
  for (const id of ids) out.visits += activityOf(s, id).filter((a) => (a.kind === 'visit' || a.kind === 'event') && a.at >= from && a.at <= until).length;
  return out;
}

// ---------------------------------------------------------------- email preview

const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/**
 * A plain, branded email built from the message text, for the preview pane and for whatever
 * email service the shop connects later. Every value is escaped; no scripts, no remote images.
 */
export function emailHtml(s: LedgerState, m: Campaign, recipientName: string, text?: string): string {
  const body = text ?? fill(m.body, { ...m.fields, first: first(recipientName), shop: SHOP });
  const paras = body
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 14px;line-height:1.5">${esc(p).replace(/\n/g, '<br>')}</p>`)
    .join('');
  const items = (m.featured ?? [])
    .map((id) => s.products[id])
    .filter((p) => p?.active)
    .slice(0, 4)
    .map((p) => `<tr><td style="padding:8px 0;border-top:1px solid #e6e2d6">${esc(p.name)}</td><td style="padding:8px 0;border-top:1px solid #e6e2d6;text-align:right;font-weight:600">${esc(fmt(p.shelfPriceCents))}</td></tr>`)
    .join('');
  return [
    '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">',
    `<title>${esc(m.subject ?? m.name)}</title></head>`,
    '<body style="margin:0;background:#f4f1ea;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#1d1b16">',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:12px;overflow:hidden">',
    `<tr><td style="background:#14161c;color:#fff;padding:18px 24px;font-weight:700;font-size:18px">${esc(SHOP.replace(/ 412$/, ''))} <span style="color:#e3b341">412</span></td></tr>`,
    `<tr><td style="padding:24px">${m.subject ? `<h1 style="font-size:20px;margin:0 0 16px">${esc(fill(m.subject, { ...m.fields, first: first(recipientName), shop: SHOP }))}</h1>` : ''}${paras}`,
    items ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 0;font-size:15px">${items}</table>` : '',
    '</td></tr>',
    `<tr><td style="padding:16px 24px;background:#faf8f3;color:#5c584d;font-size:12px">${esc(s.marketing.policy.emailFooter)}</td></tr>`,
    '</table></td></tr></table></body></html>',
  ].join('');
}

export function setFeatured(state: LedgerState, campaignId: string, productIds: string[], at: string): LedgerState {
  const s = clone(state);
  const m = s.marketing.campaigns[campaignId];
  if (!m) throw new LedgerError('not_found', 'No such message');
  if (m.status !== 'draft') throw new LedgerError('bad_state', 'Only drafts can change');
  if (m.channel !== 'email') throw new LedgerError('invalid', 'Only emails show items');
  if (productIds.length > 4) throw new LedgerError('invalid', 'Four items at most');
  for (const id of productIds) if (!s.products[id]) throw new LedgerError('not_found', 'No such item');
  m.featured = productIds.length ? [...productIds] : undefined;
  log(s, at, `Items in ${m.number}: ${productIds.length}`);
  return s;
}

// ---------------------------------------------------------------- duplicates

const normName = (n: string) => n.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
const last10 = (p?: string) => (p ?? '').replace(/\D/g, '').slice(-10);

export interface DuplicatePair {
  keep: string;
  merge: string;
  why: string;
}

/** Accounts that look like the same person: same phone, same email, same handle or the same name. */
export function findDuplicates(s: LedgerState): DuplicatePair[] {
  const out: DuplicatePair[] = [];
  const list = Object.values(s.customers).sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? '') || a.id.localeCompare(b.id));
  const seen = new Set<string>();
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      let why = '';
      if (last10(a.phone).length === 10 && last10(a.phone) === last10(b.phone)) why = 'Same phone';
      else if (a.email && a.email === b.email) why = 'Same email';
      else if (a.whatnot && a.whatnot.toLowerCase() === b.whatnot?.toLowerCase()) why = 'Same Whatnot handle';
      else if (normName(a.name) && normName(a.name) === normName(b.name)) why = 'Same name';
      if (!why) continue;
      const k = [a.id, b.id].join('|');
      if (seen.has(k)) continue;
      seen.add(k);
      // Keep the account with more history.
      const ha = activityOf(s, a.id).length;
      const hb = activityOf(s, b.id).length;
      out.push(hb > ha ? { keep: b.id, merge: a.id, why } : { keep: a.id, merge: b.id, why });
    }
  return out;
}

/** Point every record that names `from` at `to`, anywhere in the ledger. */
function repoint(node: unknown, from: string, to: string): void {
  if (Array.isArray(node)) {
    for (const x of node) repoint(x, from, to);
    return;
  }
  if (!node || typeof node !== 'object') return;
  const o = node as Record<string, unknown>;
  for (const [k, v] of Object.entries(o)) {
    if ((k === 'customerId' || k === 'memberId' || k === 'consignorId' || k === 'referredBy') && v === from) o[k] = to;
    else if (k === 'customerIds' && Array.isArray(v)) o[k] = [...new Set(v.map((x) => (x === from ? to : x)))];
    else if (v && typeof v === 'object') repoint(v, from, to);
  }
}

/**
 * Fold one account into another. Orders, visits, seats, credit, notes, wants and every other record move over.
 * A no to texts or email on either account wins, so merging never turns marketing back on.
 */
export function mergeCustomers(state: LedgerState, keepId: string, mergeId: string, at: string): LedgerState {
  if (keepId === mergeId) throw new LedgerError('invalid', 'Pick two different customers');
  const s = clone(state);
  const a = cust(s, keepId);
  const b = cust(s, mergeId);
  delete s.customers[mergeId];
  for (const [k, v] of Object.entries(s)) if (k !== 'customers' && k !== 'log') repoint(v, mergeId, keepId);
  for (const c of Object.values(s.customers)) if (c.referredBy === mergeId) c.referredBy = keepId === c.id ? undefined : keepId;
  a.visits = [...new Set([...a.visits, ...b.visits])].sort().reverse();
  a.creditCents += b.creditCents;
  a.pointsRedeemed = (a.pointsRedeemed ?? 0) + (b.pointsRedeemed ?? 0) || undefined;
  a.notes = [...(a.notes ?? []), ...(b.notes ?? [])].sort((x, y) => y.at.localeCompare(x.at));
  if (!a.notes.length) a.notes = undefined;
  const tags = cleanTags([...(a.tags ?? []), ...(b.tags ?? [])].slice(0, 12));
  a.tags = tags.length ? tags : undefined;
  if (b.member && !a.member) {
    a.member = true;
    a.planId = b.planId;
    a.renewsOn = b.renewsOn;
  }
  if (a.member && b.renewsOn && (!a.renewsOn || b.renewsOn > a.renewsOn)) a.renewsOn = b.renewsOn;
  a.memberSince = [a.memberSince, b.memberSince].filter((x): x is string => !!x).sort()[0];
  a.createdAt = [a.createdAt, b.createdAt].filter((x): x is string => !!x).sort()[0];
  for (const k of ['phone', 'email', 'contact', 'note', 'source', 'birthday', 'whatnot', 'instagram', 'emailBouncedAt'] as const) if (!a[k] && b[k]) (a as unknown as Record<string, unknown>)[k] = b[k];
  if (!a.referredBy && b.referredBy && b.referredBy !== keepId) a.referredBy = b.referredBy;
  const consent = { ...a.consent };
  for (const ch of ['text', 'email'] as MsgChannel[]) {
    const x = a.consent?.[ch];
    const y = b.consent?.[ch];
    if (x?.on === false) consent[ch] = x;
    else if (y?.on === false) consent[ch] = { ...y, how: `${y.how} (on the merged account)` };
    else if (!x && y) consent[ch] = y;
  }
  a.consent = Object.keys(consent).length ? consent : undefined;
  const merged = [...(a.consentLog ?? []), ...(b.consentLog ?? [])].sort((x, y) => x.at.localeCompare(y.at));
  a.consentLog = merged.length ? merged : undefined;
  log(s, at, `Merged ${b.name} into ${a.name}`);
  return s;
}

