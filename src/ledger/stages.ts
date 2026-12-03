// Customer stages: where each customer stands, worked out from what they do.
// The same idea as the clinic OS's lifecycle chip (new, active, slipping, lapsed, VIP), tuned for a card shop.
import { orderSubtotal } from './ledger';
import type { CrmSettings, CrmState, Customer, LedgerState, Stage } from './types';

export const DEFAULT_CRM_SETTINGS: CrmSettings = { vipCents: 100_000, slippingDays: 45, lapsedDays: 90, newDays: 30 };

export const STAGE_NAME: Record<Stage, string> = {
  prospect: 'Not bought yet',
  new: 'New',
  regular: 'Regular',
  vip: 'VIP',
  slipping: 'Slipping',
  lapsed: 'Lapsed',
};

export const STAGES: Stage[] = ['vip', 'regular', 'new', 'slipping', 'lapsed', 'prospect'];

const DAY = 86_400_000;

/** The shop's calendar day for a time, in Pittsburgh. */
export const shopDate = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

export function crmSettings(s: LedgerState): CrmSettings {
  return { ...DEFAULT_CRM_SETTINGS, ...s.crm?.settings };
}

/** The CRM part of the ledger, made on first use for demos saved before it existed. Mutates `s`; call on a clone. */
export function ensureCrm(s: LedgerState): CrmState {
  if (!s.crm) s.crm = { settings: { ...DEFAULT_CRM_SETTINGS }, audiences: {}, flows: {}, enrollments: {} };
  return s.crm;
}

export type ActivityKind = 'order' | 'visit' | 'event' | 'sold' | 'trade';

export interface Activity {
  at: string;
  kind: ActivityKind;
  cents?: number;
}

/** Everything a customer has done that shows they're active: orders, lounge check-ins, event seats, selling us cards. */
export function activityOf(s: LedgerState, id: string): Activity[] {
  const c = s.customers[id];
  if (!c) return [];
  const out: Activity[] = [];
  for (const o of Object.values(s.orders)) if (o.memberId === id && o.status === 'paid') out.push({ at: o.paidAt ?? o.createdAt, kind: 'order', cents: orderSubtotal(o) });
  for (const v of c.visits) out.push({ at: v, kind: 'visit' });
  for (const e of Object.values(s.events ?? {})) for (const x of e.entries) if (x.customerId === id && !x.cancelled && !x.waitlist) out.push({ at: x.at, kind: 'event' });
  for (const l of Object.values(s.buyLots ?? {})) if (l.customerId === id && l.status === 'received') out.push({ at: l.receivedAt ?? l.createdAt, kind: 'sold', cents: l.paidCents });
  for (const t of Object.values(s.trades ?? {})) if (t.customerId === id) out.push({ at: t.at, kind: 'trade' });
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

export interface StageFacts {
  stage: Stage;
  /** Why, in a few words. */
  why: string;
  firstSeen?: string;
  lastSeen?: string;
  daysSince?: number;
  /** Their usual days between visits, from their last few. */
  cadenceDays?: number;
  spent12mCents: number;
  spentCents: number;
  orders: number;
  activeDays: number;
}

/**
 * Precedence, most urgent first: lapsed, slipping, new, VIP, regular.
 * A new customer who already went quiet shows the problem, not the welcome window.
 * Someone who never bought, visited or sold to us is "not bought yet".
 */
export function stageOf(s: LedgerState, c: Customer, at: string): StageFacts {
  const set = crmSettings(s);
  const acts = activityOf(s, c.id);
  const t = Date.parse(at);
  const orders = acts.filter((a) => a.kind === 'order');
  const spentCents = orders.reduce((n, a) => n + (a.cents ?? 0), 0);
  const spent12mCents = orders.filter((a) => t - Date.parse(a.at) <= 365 * DAY).reduce((n, a) => n + (a.cents ?? 0), 0);
  const days = [...new Set(acts.map((a) => shopDate(a.at)))].sort();
  const base = { spentCents, spent12mCents, orders: orders.length, activeDays: days.length };
  const firstSeen = [c.createdAt, acts[acts.length - 1]?.at].filter((x): x is string => !!x).sort()[0];
  if (acts.length === 0) return { ...base, stage: 'prospect', why: 'No order, visit or event yet', firstSeen };
  const lastSeen = acts[0].at;
  const daysSince = Math.max(0, Math.floor((t - Date.parse(lastSeen)) / DAY));
  let cadenceDays: number | undefined;
  if (days.length >= 4) {
    const last = days.slice(-5).map((d) => Date.parse(`${d}T12:00:00Z`));
    cadenceDays = Math.round((last[last.length - 1] - last[0]) / DAY / (last.length - 1));
  }
  const facts = { ...base, firstSeen, lastSeen, daysSince, cadenceDays };
  if (daysSince >= set.lapsedDays) return { ...facts, stage: 'lapsed', why: `Not seen in ${daysSince} days` };
  if (daysSince >= set.slippingDays) return { ...facts, stage: 'slipping', why: `Not seen in ${daysSince} days` };
  if (cadenceDays && daysSince >= 14 && daysSince > cadenceDays * 2) return { ...facts, stage: 'slipping', why: `Usually in every ${cadenceDays} days, now ${daysSince}` };
  if (firstSeen && t - Date.parse(firstSeen) < set.newDays * DAY && days.length <= 2) return { ...facts, stage: 'new', why: `First seen ${Math.floor((t - Date.parse(firstSeen)) / DAY)} days ago` };
  if (set.vipCents > 0 && spent12mCents >= set.vipCents) return { ...facts, stage: 'vip', why: 'Top spender this year' };
  return { ...facts, stage: 'regular', why: `${days.length} visits or orders` };
}

/** Days until their next birthday, 0 on the day. Undefined when no birthday is on file. */
export function daysToBirthday(c: Customer, at: string): number | undefined {
  if (!c.birthday || !/^\d{2}-\d{2}$/.test(c.birthday)) return undefined;
  const today = shopDate(at);
  const y = Number(today.slice(0, 4));
  const t0 = Date.parse(`${today}T12:00:00Z`);
  for (const yr of [y, y + 1]) {
    let d = `${yr}-${c.birthday}`;
    // Feb 29 birthdays land on Feb 28 in other years.
    if (c.birthday === '02-29' && Number.isNaN(Date.parse(`${d}T12:00:00Z`))) d = `${yr}-02-28`;
    if (new Date(`${d}T12:00:00Z`).toISOString().slice(0, 10) !== d) d = `${yr}-02-28`;
    const diff = Math.round((Date.parse(`${d}T12:00:00Z`) - t0) / DAY);
    if (diff >= 0) return diff;
  }
  return undefined;
}
