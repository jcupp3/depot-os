// Ask Depot: plain questions answered from the shop's own numbers. No outside service and no guessing:
// each answer says what it was worked out from, and a question it can't place gets a list of what it can answer.
// Read only. Staff ask from the back office, and assistants ask through the ask_depot action.
import { fmt, stockOf } from './ledger';
import { shopDay, shopTimeToIso } from './shopTime';
import { inventoryValue, salesSummary, stockTable } from './reports';
import { renewalsDue } from './membership';
import { seatsLeft } from './events';
import { slabBoard } from './slabBuyers';
import type { LedgerState } from './types';

export interface Answer {
  topic: string;
  /** One plain sentence with the answer. */
  answer: string;
  /** The two or three numbers that matter, for big display. */
  figures: { label: string; value: string }[];
  /** Extra lines, like the top five. */
  lines: string[];
  /** What the answer was worked out from. */
  basis: string;
  /** Where in the back office to look closer. */
  open?: { section: string; sub?: string };
}

export const SUGGESTIONS = [
  'How much did we sell today?',
  'What sold best this week?',
  'What was our profit this month?',
  'How many Prismatic Evolutions ETBs do we have?',
  "What's running low?",
  'What stock has been sitting the longest?',
  'Who is on the slab list?',
  'How many seats are left for the prerelease?',
  'Whose memberships are due?',
];

const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
/** Midnight in the shop, `back` shop days before the day `at` falls on (daylight saving included). */
const startOfDay = (at: string, back = 0) => {
  const [y, m, d] = shopDay(at).split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d - back));
  return shopTimeToIso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate(), 0, 0) ?? t.toISOString();
};

/** The period a question names. Days are counted the way the rest of the ledger counts them. */
export function periodOf(q: string, at: string): { from: string; to: string; label: string } {
  const today = startOfDay(at);
  const tomorrow = startOfDay(at, -1);
  if (/yesterday/.test(q)) return { from: startOfDay(at, 1), to: today, label: 'yesterday' };
  if (/last week/.test(q)) return { from: startOfDay(at, 13), to: startOfDay(at, 6), label: 'the week before this one' };
  if (/(this|past) week|7 days|week/.test(q)) return { from: startOfDay(at, 6), to: tomorrow, label: 'the last 7 days' };
  if (/30 days|this month|month/.test(q)) return { from: startOfDay(at, 29), to: tomorrow, label: 'the last 30 days' };
  if (/year|all time|ever/.test(q)) return { from: '0000', to: tomorrow, label: 'all time' };
  return { from: today, to: tomorrow, label: 'today' };
}

const words = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/).filter((x) => x.length > 1);
const STOP = new Set(['how', 'many', 'much', 'do', 'we', 'have', 'got', 'any', 'in', 'stock', 'on', 'hand', 'left', 'of', 'the', 'is', 'are', 'there', 'our', 'what', 'about']);
const ALIAS: Record<string, string[]> = { etb: ['elite', 'trainer', 'box'], etbs: ['elite', 'trainer', 'box'], bb: ['booster', 'box'], pe: ['prismatic', 'evolutions'] };

function findProducts(s: LedgerState, q: string) {
  const want = words(q)
    .filter((w) => !STOP.has(w))
    .flatMap((w) => ALIAS[w] ?? [w.replace(/s$/, '')]);
  if (want.length === 0) return [];
  return Object.values(s.products)
    .filter((p) => p.active && !p.ticketFor)
    .map((p) => {
      const hay = words([p.name, p.sku, p.category, p.card?.name, p.card?.set].join(' ')).map((w) => w.replace(/s$/, ''));
      const hit = want.filter((w) => hay.includes(w)).length;
      return { p, hit };
    })
    .filter((x) => x.hit === want.length)
    .map((x) => x.p);
}

export function askDepot(s: LedgerState, question: string, at = new Date().toISOString()): Answer {
  const q = question.toLowerCase().trim();
  const per = periodOf(q, at);

  if (/best|top sell|sold most|what sold|popular/.test(q)) {
    const r = salesSummary(s, per.from, per.to);
    const top = [...r.products].sort((a, b) => b.salesCents - a.salesCents).slice(0, 5);
    return {
      topic: 'Best sellers',
      answer: top.length ? `${top[0].name} sold best ${per.label}, ${fmt(top[0].salesCents)} with ${top[0].units} sold.` : `Nothing sold ${per.label}.`,
      figures: top.length ? [{ label: 'Top item', value: fmt(top[0].salesCents) }, { label: 'Items that sold', value: String(r.products.length) }] : [],
      lines: top.map((x, i) => `${i + 1}. ${x.name}: ${fmt(x.salesCents)}, ${x.units} sold, ${fmt(x.grossProfitCents)} profit`),
      basis: `Paid orders, ${per.label}, after discounts and refunds, before tax.`,
      open: { section: 'more' },
    };
  }
  if (/profit|margin|kept|make money|net/.test(q)) {
    const t = salesSummary(s, per.from, per.to).total;
    return {
      topic: 'Profit',
      answer: `${per.label === 'today' || per.label === 'yesterday' || per.label === 'all time' ? per.label[0].toUpperCase() + per.label.slice(1) : `In ${per.label}`}, the shop kept ${fmt(t.keptCents)} after cost of goods and card fees, on ${fmt(t.salesCents)} in sales.`,
      figures: [
        { label: 'Kept', value: fmt(t.keptCents) },
        { label: 'Gross margin', value: `${Math.round(t.marginPct)}%` },
        { label: 'Fees', value: fmt(t.feesCents) },
      ],
      lines: [],
      basis: 'Sales minus what each item cost the shop, minus North and Whatnot fees, plus shipping charged minus postage.',
      open: { section: 'more' },
    };
  }
  if (/sell|sold|sales|revenue|made|take|bring in/.test(q) && !/(sell|sold) to us|buy/.test(q)) {
    const r = salesSummary(s, per.from, per.to);
    const t = r.total;
    return {
      topic: 'Sales',
      answer: t.orders ? `${fmt(t.salesCents)} in sales ${per.label}, from ${n(t.orders, 'order')}.` : `No paid sales ${per.label} yet.`,
      figures: [
        { label: 'Sales', value: fmt(t.salesCents) },
        { label: 'Orders', value: String(t.orders) },
        { label: 'Profit', value: fmt(t.grossProfitCents) },
      ],
      lines: r.channels.filter((c) => c.orders).map((c) => `${c.channel === 'web' ? 'Website' : c.channel === 'whatnot' ? 'Whatnot' : 'Counter'}: ${fmt(c.salesCents)} from ${n(c.orders, 'order')}`),
      basis: `Paid orders, ${per.label}, after discounts and refunds, before tax and shipping.${r.feesUnknown ? ` ${n(r.feesUnknown, 'order')} still waiting on a card fee.` : ''}`,
      open: { section: 'more' },
    };
  }
  if (/running low|low on|running out|reorder|restock|almost out/.test(q)) {
    const rows = stockTable(s, at).filter((r) => s.products[r.productId].kind === 'sealed' && r.available <= 2 && (r.available > 0 || r.costOnHandCents === 0));
    const low = rows.filter((r) => r.available > 0).sort((a, b) => a.available - b.available);
    const out = rows.filter((r) => r.available === 0);
    return {
      topic: 'Low stock',
      answer: low.length || out.length ? `${n(low.length, 'sealed item')} down to 2 or fewer, and ${out.length} out.` : 'No sealed item is down to 2 or fewer.',
      figures: [
        { label: 'Down to 2 or fewer', value: String(low.length) },
        { label: 'Out', value: String(out.length) },
      ],
      lines: [...low.slice(0, 6).map((r) => `${r.name}: ${r.available} left`), ...out.slice(0, 4).map((r) => `${r.name}: out`)],
      basis: 'Units on the shelf now, not counting ones held for orders or set aside for shows.',
      open: { section: 'stock' },
    };
  }
  if (/sitting|longest|oldest|aging|ageing|dead stock|not selling/.test(q)) {
    const v = inventoryValue(s, at);
    const old = stockTable(s, at)
      .filter((r) => r.oldestDays !== null && r.oldestDays > 60)
      .sort((a, b) => (b.oldestDays ?? 0) - (a.oldestDays ?? 0));
    const b90 = v.aging[v.aging.length - 1];
    return {
      topic: 'Old stock',
      answer: old.length ? `${old[0].name} has sat the longest, ${old[0].oldestDays} days. ${fmt(b90.costCents)} of cost has sat over 90 days.` : 'Nothing has sat more than 60 days.',
      figures: [
        { label: 'Cost over 90 days', value: fmt(b90.costCents) },
        { label: 'Items over 60 days', value: String(old.length) },
      ],
      lines: old.slice(0, 5).map((r) => `${r.name}: ${r.oldestDays} days, ${fmt(r.costOnHandCents)} cost on hand`),
      basis: 'Days since the oldest unit still on hand came in.',
      open: { section: 'stock' },
    };
  }
  if (/worth|value|tied up|inventory/.test(q)) {
    const v = inventoryValue(s, at);
    return {
      topic: 'Stock value',
      answer: `${v.units} units on hand cost the shop ${fmt(v.costCents)} and would sell for ${fmt(v.retailCents)} at shelf price.`,
      figures: [
        { label: 'At cost', value: fmt(v.costCents) },
        { label: 'At shelf price', value: fmt(v.retailCents) },
        { label: 'Units', value: String(v.units) },
      ],
      lines: v.aging.map((a) => `${a.label}: ${a.units} units, ${fmt(a.costCents)} cost`),
      basis: 'What the shop paid for each unit on hand, from its receiving records.',
      open: { section: 'stock' },
    };
  }
  if (/slab list|who wants|wants? (a|the|which) slab|first look/.test(q)) {
    const b = slabBoard(s, at);
    return {
      topic: 'Slab list',
      answer: `${b.wants.length} on the slab list, and ${n(b.slabs.length, 'slab')} in the case ${b.slabs.length === 1 ? 'fits' : 'fit'} someone.`,
      figures: [
        { label: 'On the list', value: String(b.wants.length) },
        { label: 'Slabs that fit', value: String(b.slabs.length) },
      ],
      lines: b.wants.map((w) => `${w.name}: ${w.want.card} ${w.want.grader ?? 'any grader'} ${w.want.minGrade}+${w.want.maxCents ? ` up to ${fmt(w.want.maxCents)}` : ''}${w.inStock.length ? ', one in the case' : ''}`),
      basis: 'The slab buyer list and the graded slabs on hand.',
      open: { section: 'singles', sub: 'slabs' },
    };
  }
  if (/event|prerelease|league|tournament|seats?|night/.test(q)) {
    const all = Object.values(s.events ?? {})
      .filter((e) => e.status === 'planned' && e.startsAt >= startOfDay(at))
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const named = all.filter((e) => words(e.name).some((w) => w.length > 3 && q.includes(w)));
    const list = named.length ? named : all;
    const first = list[0];
    return {
      topic: 'Events',
      answer: first ? `${first.name} has ${seatsLeft(s, first)} of ${first.seats} seats left.` : 'No events on the calendar.',
      figures: first ? [{ label: 'Seats left', value: String(seatsLeft(s, first)) }, { label: 'Seats', value: String(first.seats) }] : [],
      lines: list.slice(0, 4).map((e) => `${e.name}, ${new Date(e.startsAt).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}: ${seatsLeft(s, e)} seats left`),
      basis: 'Seats sold or saved on the event list, waitlist not counted.',
      open: { section: 'events' },
    };
  }
  if (/member|renew|lounge/.test(q)) {
    const members = Object.values(s.customers).filter((c) => c.member);
    const due = renewalsDue(s, shopDay(at));
    return {
      topic: 'Members',
      answer: `${n(members.length, 'lounge member')}, ${due.length} due to renew in the next two weeks or already lapsed.`,
      figures: [
        { label: 'Members', value: String(members.length) },
        { label: 'Due or lapsed', value: String(due.length) },
      ],
      lines: due.slice(0, 6).map((d) => `${d.c.name}: ${d.status === "lapsed" ? "lapsed" : `renews ${d.c.renewsOn ?? "soon"}`}`),
      basis: 'The membership list. The plan and perks are sample ones until the shop sets the real ones.',
      open: { section: 'people', sub: 'renew' },
    };
  }
  if (/how many|do we have|in stock|on hand|any .* left|got any/.test(q)) {
    const hits = findProducts(s, q);
    if (hits.length) {
      const rows = hits.map((p) => ({ p, st: stockOf(s, p.id) })).sort((a, b) => b.st.available - a.st.available);
      const total = rows.reduce((n, r) => n + r.st.available, 0);
      return {
        topic: 'Stock',
        answer: rows.length === 1 ? `${rows[0].st.available} ${rows[0].p.name} on the shelf.` : `${total} on the shelf across ${rows.length} matching items.`,
        figures: [
          { label: 'On the shelf', value: String(total) },
          { label: 'Held or set aside', value: String(rows.reduce((n, r) => n + r.st.held + r.st.reserved, 0)) },
        ],
        lines: rows.slice(0, 6).map((r) => `${r.p.name}: ${r.st.available} on the shelf${r.st.held + r.st.reserved ? `, ${r.st.held + r.st.reserved} held` : ''}, ${fmt(r.p.shelfPriceCents)}`),
        basis: 'The live shelf count, the same one the website shows.',
        open: { section: 'stock' },
      };
    }
    return { topic: 'Stock', answer: "I couldn't find an item by that name. Try the set or product name, like 151 booster bundle.", figures: [], lines: [], basis: 'The item list.', open: { section: 'stock' } };
  }
  return {
    topic: 'Not sure',
    answer: "I can't answer that one from the shop's numbers yet. Here's what I can answer:",
    figures: [],
    lines: SUGGESTIONS,
    basis: 'Sales, profit, stock, old stock, the slab list, events and members.',
  };
}
