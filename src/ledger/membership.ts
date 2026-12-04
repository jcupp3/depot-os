// Memberships: the shop's plans, who's on which, renewals, member pricing at checkout, points and rewards.
// Settings the shop hasn't given us stay null and do nothing until staff fill them in.
import { adjustCredit, customerStats } from './customers';
import { shopDay } from './shopTime';
import { log } from './ledger';
import { Billing, Customer, LedgerError, LedgerState, MemberPlan, MembershipProgram, Product } from './types';

import { clone } from './clone';

export const BILLING_LABEL: Record<Billing, string> = { monthly: 'Monthly', yearly: 'Yearly', one_time: 'One-time' };

/** Plan fields shown to staff, with their labels, in order. */
export const PLAN_FIELDS: { key: keyof MemberPlan; label: string }[] = [
  { key: 'priceCents', label: 'Price' },
  { key: 'billing', label: 'Billing' },
  { key: 'sealedPct', label: 'Off sealed' },
  { key: 'singlesPct', label: 'Off singles and slabs' },
  { key: 'pointsPerDollar', label: 'Points per dollar' },
  { key: 'earlyAccessHours', label: 'Early access to drops' },
  { key: 'loungeAccess', label: 'Lounge access' },
  { key: 'memberEvents', label: 'Member-only events' },
];

/** Settings still waiting on the shop: every null plan field plus program-level blanks. */
export function missingSettings(m: MembershipProgram): string[] {
  const out: string[] = [];
  if (!m.name) out.push('Program name');
  if (!m.howToJoin) out.push('How people join');
  if (m.rewardPoints == null || m.rewardCents == null) out.push('Points reward');
  for (const p of Object.values(m.plans).filter((x) => x.active)) {
    for (const f of PLAN_FIELDS) if (p[f.key] == null) out.push(`${p.name}: ${f.label.toLowerCase()}`);
    for (const k of p.sampleFields) out.push(`${p.name}: ${PLAN_FIELDS.find((f) => f.key === k)?.label.toLowerCase() ?? k} (sample now)`);
  }
  return out;
}

function plan(s: LedgerState, id: string): MemberPlan {
  const p = s.membership.plans[id];
  if (!p) throw new LedgerError('not_found', 'No such plan');
  return p;
}
function cust(s: LedgerState, id: string): Customer {
  const c = s.customers[id];
  if (!c) throw new LedgerError('not_found', 'No such customer');
  return c;
}

const pct = (v: number | null, what: string) => {
  if (v != null && (!Number.isFinite(v) || v < 0 || v > 100)) throw new LedgerError('invalid', `${what} must be 0 to 100 percent`);
};

/** Save program-level settings. Pass only what changed. */
export function saveProgram(state: LedgerState, patch: Partial<Pick<MembershipProgram, 'name' | 'howToJoin' | 'rewardPoints' | 'rewardCents' | 'confirmedByShop'>>, at: string): LedgerState {
  if (patch.rewardPoints != null && (!Number.isInteger(patch.rewardPoints) || patch.rewardPoints <= 0)) throw new LedgerError('invalid', 'Points for a reward must be a whole number above 0');
  if (patch.rewardCents != null && (!Number.isInteger(patch.rewardCents) || patch.rewardCents <= 0)) throw new LedgerError('invalid', 'A reward must be worth something');
  const s = clone(state);
  Object.assign(s.membership, patch);
  s.membership.updatedAt = at;
  log(s, at, 'Updated membership program settings');
  return s;
}

/** Add a plan or change one. Any field staff set stops being a sample. */
export function savePlan(state: LedgerState, input: Partial<MemberPlan> & { name: string }, at: string): { state: LedgerState; planId: string } {
  if (!input.name.trim()) throw new LedgerError('invalid', 'A plan needs a name');
  if (input.priceCents != null && (!Number.isInteger(input.priceCents) || input.priceCents < 0)) throw new LedgerError('invalid', 'Price must be whole cents');
  pct(input.sealedPct ?? null, 'Sealed discount');
  pct(input.singlesPct ?? null, 'Singles discount');
  if (input.pointsPerDollar != null && (!Number.isFinite(input.pointsPerDollar) || input.pointsPerDollar < 0)) throw new LedgerError('invalid', 'Points per dollar can’t be negative');
  if (input.earlyAccessHours != null && (!Number.isInteger(input.earlyAccessHours) || input.earlyAccessHours < 0)) throw new LedgerError('invalid', 'Early access must be whole hours');
  const s = clone(state);
  const id = input.id && s.membership.plans[input.id] ? input.id : `pln-${s.seq + 1}`;
  if (!s.membership.plans[id]) s.seq += 1;
  const prev: MemberPlan = s.membership.plans[id] ?? {
    id,
    name: input.name,
    priceCents: null,
    billing: null,
    sealedPct: null,
    singlesPct: null,
    pointsPerDollar: null,
    earlyAccessHours: null,
    loungeAccess: null,
    memberEvents: null,
    perks: [],
    active: true,
    sampleFields: [],
  };
  const next: MemberPlan = { ...prev, ...input, id, name: input.name.trim(), perks: (input.perks ?? prev.perks).map((x) => x.trim()).filter(Boolean) };
  const touched = Object.keys(input) as (keyof MemberPlan)[];
  next.sampleFields = prev.sampleFields.filter((k) => !touched.includes(k));
  s.membership.plans[id] = next;
  s.membership.updatedAt = at;
  log(s, at, `${state.membership.plans[id] ? 'Updated' : 'Added'} membership plan ${next.name}`);
  return { state: s, planId: id };
}

/** The date a plan renews after `from`, or undefined when it doesn't renew or billing isn't set. */
export function nextRenewal(billing: Billing | null, from: string): string | undefined {
  if (billing !== 'monthly' && billing !== 'yearly') return undefined;
  const d = new Date(`${shopDay(from)}T12:00:00Z`);
  const day = d.getUTCDate();
  if (billing === 'monthly') d.setUTCMonth(d.getUTCMonth() + 1, 1);
  else d.setUTCFullYear(d.getUTCFullYear() + 1, d.getUTCMonth(), 1);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString().slice(0, 10);
}

/** Put a customer on a plan. Makes them a member and sets the renewal date if the plan renews. */
export function enroll(state: LedgerState, customerId: string, planId: string, at: string): LedgerState {
  const s = clone(state);
  const c = cust(s, customerId);
  const p = plan(s, planId);
  if (!p.active) throw new LedgerError('bad_state', `${p.name} isn't offered right now`);
  c.member = true;
  c.memberSince ??= at;
  c.planId = planId;
  c.renewsOn = nextRenewal(p.billing, at);
  log(s, at, `${c.name} joined ${p.name}${c.renewsOn ? `, renews ${c.renewsOn}` : ''}`);
  return s;
}

/** Renew a membership: the next date counts from the old renewal date, or from today if it had lapsed. */
export function renew(state: LedgerState, customerId: string, at: string): LedgerState {
  const s = clone(state);
  const c = cust(s, customerId);
  if (!c.member || !c.planId) throw new LedgerError('bad_state', `${c.name} isn't on a plan`);
  const p = plan(s, c.planId);
  const today = shopDay(at);
  const from = c.renewsOn && c.renewsOn > today ? c.renewsOn : today;
  const next = nextRenewal(p.billing, from);
  if (!next) throw new LedgerError('bad_state', `${p.name} doesn't renew${p.billing == null ? ' until the shop sets its billing' : ''}`);
  c.renewsOn = next;
  log(s, at, `Renewed ${c.name} on ${p.name} through ${next}`);
  return s;
}

/** End a membership. Points and store credit stay on the account. */
export function endMembership(state: LedgerState, customerId: string, at: string): LedgerState {
  const s = clone(state);
  const c = cust(s, customerId);
  c.member = false;
  c.planId = undefined;
  c.renewsOn = undefined;
  log(s, at, `${c.name}'s membership ended`);
  return s;
}

/** The plan a customer is on. Members from before plans existed count as the first active plan. */
export function planOf(s: LedgerState, c: Customer | undefined): MemberPlan | undefined {
  if (!c?.member) return undefined;
  if (c.planId && s.membership.plans[c.planId]) return s.membership.plans[c.planId];
  return Object.values(s.membership.plans).find((p) => p.active);
}

export type MemberStatus = 'active' | 'due' | 'lapsed' | 'none';

/** Active, due within `days`, lapsed (past the renewal date), or not a member. */
export function memberStatus(_s: LedgerState, c: Customer | undefined, today: string, days = 14): MemberStatus {
  if (!c?.member) return 'none';
  if (!c.renewsOn) return 'active';
  const t = shopDay(today);
  if (c.renewsOn < t) return 'lapsed';
  const soon = new Date(`${t}T12:00:00Z`);
  soon.setUTCDate(soon.getUTCDate() + days);
  return c.renewsOn <= soon.toISOString().slice(0, 10) ? 'due' : 'active';
}

/** Members to renew in the next `days`, and those already lapsed, soonest first. */
export function renewalsDue(s: LedgerState, today: string, days = 14) {
  return Object.values(s.customers)
    .map((c) => ({ c, status: memberStatus(s, c, today, days) }))
    .filter((x) => x.status === 'due' || x.status === 'lapsed')
    .sort((a, b) => (a.c.renewsOn ?? '').localeCompare(b.c.renewsOn ?? ''));
}

const isSealed = (p: Product) => p.kind === 'sealed' && p.category !== 'Supplies' && !p.ticketFor;

/** The member discount on one unit, in cents. Zero for non-members, lapsed members, and any discount the shop hasn't set. */
export function memberDiscountCents(s: LedgerState, customerId: string | undefined, productId: string, today: string, unitCents?: number): number {
  const c = customerId ? s.customers[customerId] : undefined;
  if (memberStatus(s, c, today) === 'lapsed') return 0;
  return planDiscountCents(s, planOf(s, c), productId, unitCents);
}

/** A plan's discount on one unit of an item, in cents. */
export function planDiscountCents(s: LedgerState, p: MemberPlan | undefined, productId: string, unitCents?: number): number {
  const prod = s.products[productId];
  if (!p || !prod) return 0;
  const rate = isSealed(prod) ? p.sealedPct : prod.kind === 'raw' || prod.kind === 'graded' ? p.singlesPct : null;
  if (!rate) return 0;
  // In basis points and whole numbers: 7.25% of 3000 is exactly 217.5 cents, which rounds to 218. Multiplying by 0.0725
  // in floating point gives 217.4999... and rounds the wrong way.
  const bps = Math.round(rate * 100);
  return Math.round(((unitCents ?? prod.shelfPriceCents) * bps) / 10_000);
}

/** The first plan on offer, used for a walk-in who shows a member card but isn't picked as a customer. */
export const defaultPlan = (s: LedgerState) => Object.values(s.membership.plans).find((p) => p.active);

/** Points earned, used and left. Plans without a points rate earn nothing. */
export function pointsOf(s: LedgerState, customerId: string) {
  const c = s.customers[customerId];
  const p = planOf(s, c);
  const rate = p?.pointsPerDollar ?? 0;
  const st = customerStats(s, customerId);
  const earned = Math.floor((st.spentCents / 100) * rate);
  const used = c?.pointsRedeemed ?? 0;
  const m = s.membership;
  const left = Math.max(0, earned - used);
  const rewardsReady = m.rewardPoints && m.rewardCents ? Math.floor(left / m.rewardPoints) : 0;
  return { earned, used, left, rewardsReady, rate };
}

/** Turn points into one reward, paid as store credit. Needs the shop's reward rule. */
export function redeemReward(state: LedgerState, customerId: string, at: string): LedgerState {
  const m = state.membership;
  if (!m.rewardPoints || !m.rewardCents) throw new LedgerError('bad_state', 'The shop hasn’t set a points reward yet');
  const pts = pointsOf(state, customerId);
  if (pts.left < m.rewardPoints) throw new LedgerError('bad_state', `Needs ${m.rewardPoints} points; has ${pts.left}`);
  let s = adjustCredit(state, customerId, m.rewardCents, at, `points reward (${m.rewardPoints} points)`, 'reward');
  s = clone(s);
  const c = s.customers[customerId];
  c.pointsRedeemed = (c.pointsRedeemed ?? 0) + m.rewardPoints;
  return s;
}

/** Active members whose plan gets early access, for the members-first list on a drop or event. */
export function earlyAccessList(s: LedgerState, today: string) {
  return Object.values(s.customers)
    .filter((c) => {
      const p = planOf(s, c);
      return p && p.earlyAccessHours && memberStatus(s, c, today) !== 'lapsed';
    })
    .map((c) => ({ c, hours: planOf(s, c)!.earlyAccessHours! }));
}

/** One line per plan for the lounge page and staff: perks in plain words, samples and blanks labeled. */
export function planPerks(p: MemberPlan): { text: string; sample: boolean }[] {
  const sample = (k: keyof MemberPlan) => p.sampleFields.includes(k);
  const out: { text: string; sample: boolean }[] = [];
  if (p.sealedPct) out.push({ text: `${p.sealedPct}% off sealed`, sample: sample('sealedPct') });
  if (p.singlesPct) out.push({ text: `${p.singlesPct}% off singles and slabs`, sample: sample('singlesPct') });
  if (p.pointsPerDollar) out.push({ text: `${p.pointsPerDollar} point${p.pointsPerDollar === 1 ? '' : 's'} per dollar`, sample: sample('pointsPerDollar') });
  if (p.earlyAccessHours) out.push({ text: `Drops ${p.earlyAccessHours} hours early`, sample: sample('earlyAccessHours') });
  if (p.loungeAccess) out.push({ text: 'Lounge access', sample: sample('loungeAccess') });
  if (p.memberEvents) out.push({ text: 'Member-only events', sample: sample('memberEvents') });
  for (const x of p.perks) out.push({ text: x, sample: false });
  return out;
}

/** A one-paragraph summary for assistants and read-aloud. */
export function membershipSummary(s: LedgerState, today: string): string {
  const members = Object.values(s.customers).filter((c) => c.member);
  const due = renewalsDue(s, today);
  const lapsed = due.filter((x) => x.status === 'lapsed').length;
  const missing = missingSettings(s.membership).length;
  const parts = [`${members.length} member${members.length === 1 ? '' : 's'}`];
  if (due.length - lapsed) parts.push(`${due.length - lapsed} due to renew in two weeks`);
  if (lapsed) parts.push(`${lapsed} lapsed`);
  parts.push(missing ? `${missing} program setting${missing === 1 ? '' : 's'} still waiting on the shop` : 'all program settings filled in');
  return `${parts.join(', ')}.`;
}

/** Staff set or clear a member's renewal date by hand, e.g. when moving the shop's current member list over. */
export function setRenewal(state: LedgerState, customerId: string, date: string | undefined, at: string): LedgerState {
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new LedgerError('invalid', 'Renewal date must look like 2026-12-31');
  const s = clone(state);
  const c = cust(s, customerId);
  if (!c.member) throw new LedgerError('bad_state', `${c.name} isn't a member`);
  c.renewsOn = date || undefined;
  log(s, at, date ? `${c.name} renews ${date}` : `Cleared ${c.name}'s renewal date`);
  return s;
}
