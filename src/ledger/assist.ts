// The assistant layer: named, safe actions a staff assistant (Dot, Duet, Muse) can call.
// read actions only look. log actions make a small change and are logged.
// approve actions move money or stock, or contact a customer: they become a request a staff member approves with one tap.
// Every call, approval and refusal goes in the audit log. This is the shape an MCP server would expose as tools.
import { ageText, dropFeed, incomingBoard, mapPins, reviewQueue } from './dropDesk';
import { shopDay } from './shopTime';
import { slabBoard } from './slabBuyers';
import { findDeals } from './dealFinder';
import { askDepot } from './askDepot';
import { sampleListings } from './dealSample';
import { findSealedDeals, sportsPreorders } from './sealedDeals';
import { sampleSealedListings, sampleSealedSold, sampleSportsReleases } from './sealedSample';
import { findBySkuOrUpc, fmt, log, markReady, nextId, orderTotal, recordCount, reserveForShow, setShelfPrice, stockOf } from './ledger';
import { checkedInToday } from './customers';
import { gradeLabel, marketFor, priceGaps } from './singles';
import { openTrades, setTradeStatus, tradeTotals } from './trades';
import { siteCheck } from './siteCheck';
import { addCardToSubmission, gradingReport, lateSubmissions } from './grading';
import { membershipSummary, missingSettings, planOf, pointsOf, renewalsDue } from './membership';
import { consignedOnShelf, layawaySummary } from './storeMoney';
import { prizeLines } from './events';
import { draftArrivals, draftEventInvite, draftShowReminder, draftWantAlerts, wantMatches } from './marketing';
import { ActionRisk, AuditEntry, LedgerError, LedgerState, Product, Proposal } from './types';

import { clone, forTrial } from './clone';

type ParamType = 'string' | 'integer';
interface ParamDef {
  type: ParamType;
  description: string;
  optional?: boolean;
}
type Params = Record<string, unknown>;

export interface ActionDef {
  name: string;
  title: string;
  description: string;
  risk: ActionRisk;
  params: Record<string, ParamDef>;
  /** Plain words for what this call would do, shown to staff before they approve. */
  describe?: (s: LedgerState, p: Params) => string;
  /** Runs the action on a copy. read actions return the same state. */
  run: (s: LedgerState, p: Params, at: string, by?: string) => { state: LedgerState; result: unknown; text: string };
}

// ---------------------------------------------------------------- the daily list

export type DailyKey =
  | 'approvals'
  | 'pull'
  | 'pack'
  | 'inspect'
  | 'split'
  | 'ready'
  | 'low'
  | 'reprice'
  | 'lounge'
  | 'trades'
  | 'soldout'
  | 'nomarket'
  | 'nodesc'
  | 'grading'
  | 'renewals'
  | 'layaway'
  | 'consign'
  | 'buys'
  | 'tax'
  | 'events'
  | 'prizes'
  | 'messages'
  | 'wants'
  | 'slabs';

export interface DailyItem {
  key: DailyKey;
  n: number;
  text: string;
  tone?: 'warn' | 'bad';
  /** First item it points at, when there is one. */
  pid?: string;
}

/** What needs doing today, in the order staff should do it. The back office Today screen and the assistant read the same list. */
export function dailyList(s: LedgerState, at: string): DailyItem[] {
  const paid = Object.values(s.orders).filter((o) => o.status === 'paid');
  const count = (f: string) => paid.filter((o) => o.fulfillmentStatus === f).length;
  const products = Object.values(s.products);
  const inspect = products.reduce((n, p) => n + stockOf(s, p.id).inspect, 0);
  const cases = products.filter((p) => p.contains && stockOf(s, p.id).available > 0);
  const low = products.filter((p) => {
    const a = stockOf(s, p.id).available;
    return a > 0 && a <= 2 && !p.contains && !p.ticketFor;
  });
  const site = siteCheck(s, shopDay(at));
  const waiting = waitingProposals(s).length;
  const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
  const items: DailyItem[] = [
    { key: 'approvals', n: waiting, text: plural(waiting, 'assistant request waiting for a staff tap', 'assistant requests waiting for a staff tap'), tone: 'warn' },
    { key: 'pull', n: count('preparing'), text: plural(count('preparing'), 'paid pickup to pull from the shelf', 'paid pickups to pull from the shelf'), tone: 'warn' },
    { key: 'pack', n: count('to_pack'), text: plural(count('to_pack'), 'Whatnot or web order to pack and ship', 'Whatnot or web orders to pack and ship'), tone: 'warn' },
    { key: 'inspect', n: inspect, text: plural(inspect, 'return waiting for a seal check', 'returns waiting for a seal check'), tone: 'bad' },
    { key: 'split', n: cases.length, text: plural(cases.length, 'sealed case not split into boxes yet', 'sealed cases not split into boxes yet'), pid: cases[0]?.id },
    { key: 'ready', n: count('ready'), text: plural(count('ready'), 'pickup ready, waiting on the customer', 'pickups ready, waiting on the customer') },
    { key: 'low', n: low.length, text: plural(low.length, 'item with 2 or fewer left', 'items with 2 or fewer left') },
    { key: 'reprice', n: priceGaps(s).length, text: plural(priceGaps(s).length, 'single priced more than 15% off market', 'singles priced more than 15% off market'), tone: 'warn' },
    { key: 'lounge', n: checkedInToday(s, at).length, text: plural(checkedInToday(s, at).length, 'member checked in to the lounge today', 'members checked in to the lounge today') },
    {
      key: 'trades',
      n: Object.values(s.trades).filter((x) => x.status === 'new').length,
      text: 'trade-in requests from the website, customers coming in',
      tone: 'warn',
    },
    { key: 'soldout', n: site.soldOutSealed.length, text: 'sealed items showing Sold out on the website', pid: site.soldOutSealed[0]?.id },
    { key: 'nomarket', n: site.noMarket.length, text: 'singles in the case with no market price on file', tone: 'warn', pid: site.noMarket[0]?.id },
    {
      key: 'grading',
      n: lateSubmissions(s, shopDay(at)).length,
      text: plural(lateSubmissions(s, shopDay(at)).length, 'grading submission past its expected date', 'grading submissions past their expected date'),
      tone: 'warn',
    },
    {
      key: 'renewals',
      n: renewalsDue(s, shopDay(at)).length,
      text: plural(renewalsDue(s, shopDay(at)).length, 'membership to renew or lapsed', 'memberships to renew or lapsed'),
    },
    { key: 'layaway', n: layawaySummary(s, at).overdue.length, text: plural(layawaySummary(s, at).overdue.length, 'layaway past its due date', 'layaways past their due date'), tone: 'warn' },
    { key: 'consign', n: consignedOnShelf(s, at).filter((x) => x.overdue).length, text: plural(consignedOnShelf(s, at).filter((x) => x.overdue).length, 'consigned item past its shelf time', 'consigned items past their shelf time') },
    { key: 'buys', n: Object.values(s.buyLots).filter((l) => l.status === 'draft').length, text: plural(Object.values(s.buyLots).filter((l) => l.status === 'draft').length, 'collection buy waiting on the counter', 'collection buys waiting on the counter') },
    { key: 'nodesc', n: site.noDescription.length, text: 'items on the website with no description', pid: site.noDescription[0]?.id },
    {
      key: 'events',
      n: Object.values(s.events ?? {}).filter((e) => (e.status === 'planned' || e.status === 'running') && shopDay(e.startsAt) === shopDay(at)).length,
      text: 'event in the shop today, check players in at the door',
      tone: 'warn',
    },
    {
      key: 'prizes',
      n: Object.values(s.events ?? {}).filter((e) => e.status === 'done' && !e.prizesPaid && prizeLines(s, e).length > 0).length,
      text: 'finished event with store credit prizes still to pay',
      tone: 'warn',
    },
    {
      key: 'messages',
      n: Object.values(s.marketing.campaigns).filter((c) => c.status === 'draft').length,
      text: plural(Object.values(s.marketing.campaigns).filter((c) => c.status === 'draft').length, 'customer message drafted and waiting for a yes', 'customer messages drafted and waiting for a yes'),
    },
    { key: 'wants', n: wantMatches(s).length, text: plural(wantMatches(s).length, 'want-list item back in stock, the person who asked can hear', 'want-list items back in stock, the people who asked can hear') },
    {
      key: 'slabs',
      n: slabBoard(s, at).slabs.filter((x) => !x.firstLook).length,
      text: plural(slabBoard(s, at).slabs.filter((x) => !x.firstLook).length, 'slab in the case that someone on the slab list asked for', 'slabs in the case that people on the slab list asked for'),
    },
    { key: 'tax', n: s.policies.tax.setUp ? 0 : 1, text: 'setup step left: turn on sales tax, so sales get tax added', tone: 'bad' },
  ];
  return items.filter((x) => x.n > 0);
}

/** A short summary an assistant can read out loud at opening. */
export function daySummary(s: LedgerState, at: string): string {
  const list = dailyList(s, at);
  const localDay = new Date(at).toLocaleDateString('en-CA');
  const nextShow = Object.values(s.shows)
    .filter((x) => x.status === 'planned' && x.date >= localDay)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  const parts: string[] = [];
  if (list.length === 0) parts.push('Nothing needs you right now.');
  else {
    const top = list.slice(0, 4).map((x) => `${x.n} ${x.text}`);
    parts.push(`${top.join('; ')}.`);
    if (list.length > 4) parts.push(`Plus ${list.length - 4} smaller ${list.length - 4 === 1 ? 'item' : 'items'} on the list.`);
  }
  if (nextShow) {
    const held = Object.values(nextShow.reservations).reduce((a, b) => a + b, 0);
    parts.push(`Next show: ${nextShow.name} on ${new Date(`${nextShow.date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}, ${held} ${held === 1 ? 'item' : 'items'} held.`);
  }
  return parts.join(' ');
}

// ---------------------------------------------------------------- lookups

function product(s: LedgerState, ref: unknown): Product {
  const r = String(ref ?? '').trim();
  const p = s.products[r] ?? findBySkuOrUpc(s, r);
  if (!p) throw new LedgerError('not_found', `No item matches "${r}"`);
  return p;
}
const label = (p: Product) => (p.card ? `${p.name} (${gradeLabel(p.card)})` : p.name);
const str = (v: unknown) => String(v ?? '').trim();

// ---------------------------------------------------------------- the actions

export const ACTIONS: ActionDef[] = [
  {
    name: 'whats_needed',
    title: 'What needs doing',
    description: "Today's to-do list for the shop, most urgent first.",
    risk: 'read',
    params: {},
    run: (s, _p, at) => {
      const list = dailyList(s, at);
      return { state: s, result: list, text: list.length ? `${list.length} things on today's list` : 'Nothing on the list' };
    },
  },
  {
    name: 'day_summary',
    title: 'Read me the day',
    description: 'A short plain-language summary of today, written to be read out loud.',
    risk: 'read',
    params: {},
    run: (s, _p, at) => {
      const text = daySummary(s, at);
      return { state: s, result: { text }, text };
    },
  },
  {
    name: 'drop_desk',
    title: 'Restocks, drop notes and incoming stock',
    description: "Collector restock reports from the last day (unverified), flagged reports to review, Depot's open orders from the distributor, and staff drop notes. Read only.",
    risk: 'read',
    params: {},
    run: (s, _p, at) => {
      const pins = mapPins(s, at);
      const incoming = incomingBoard(s, at);
      const result = {
        reports: pins.map((p) => ({ product: p.report.product, store: `${p.store.name}, ${p.store.area}`, kind: p.report.kind, shelf: p.report.shelf, age: ageText(p.report.at, at), miles: p.miles, verified: false, depotStock: p.depot?.available ?? 0 })),
        toReview: reviewQueue(s).map((r) => ({ id: r.id, product: r.product, flags: r.flags.length, hidden: r.hidden ?? null })),
        incoming: incoming.map((r) => ({ item: r.product.id, name: r.product.name, qty: r.shipment.qty, eta: r.shipment.eta, status: r.shipment.status, waiting: r.waiting, late: r.late })),
        notes: dropFeed(s).map((n) => ({ by: n.by, text: n.text, at: n.at })),
      };
      return { state: s, result, text: `${pins.length} restock reports today, ${result.toReview.length} to review, ${incoming.length} orders incoming` };
    },
  },
  {
    name: 'slab_list',
    title: 'Who wants which slabs',
    description: 'The slab buyer list: who asked for which graded card, and which slabs in the case fit someone. Read only.',
    risk: 'read',
    params: {},
    run: (s, _p, at) => {
      const b = slabBoard(s, at);
      const result = {
        wants: b.wants.map((w) => ({ customer: w.name, card: w.want.card, grader: w.want.grader ?? 'any', minGrade: w.want.minGrade, maxCents: w.want.maxCents, inStock: w.inStock.map((p) => p.name) })),
        slabs: b.slabs.map((x) => ({ item: x.product.id, name: x.product.name, priceCents: x.product.shelfPriceCents, buyers: x.buyers.map((w) => s.customers[w.customerId]?.name), firstLookUntil: x.firstLook?.until })),
      };
      return { state: s, result, text: `${b.wants.length} on the slab list, ${b.slabs.length} slabs in the case that fit someone` };
    },
  },
  {
    name: 'find_deals',
    title: 'Check listings for deals',
    description: "Hold listings (sample ones in the demo) against the shop's own market prices, shipping included. Read only: nothing is bid on or bought.",
    risk: 'read',
    params: { under_pct: { type: 'integer', description: 'How far under market counts as a deal, in percent. Default 20.' } },
    run: (s, p, at) => {
      const pct = Number(p.under_pct ?? 20);
      const rows = findDeals(s, sampleListings(s, at), at, (pct > 0 && pct < 90 ? pct : 20) / 100);
      const result = rows.map((r) => ({ title: r.listing.title, landedCents: r.landedCents, marketCents: r.marketCents, verdict: r.verdict, why: r.why, slabList: r.buyers.map((b) => b.name), flags: r.flags }));
      const n = rows.filter((r) => r.verdict === 'deal').length;
      return { state: s, result, text: `${n} of ${rows.length} sample listings under market` };
    },
  },
  {
    name: 'find_sealed_deals',
    title: 'Check sealed sports listings',
    description: "Hold hobby box and case listings (sample ones in the demo) against the shop's shelf price, recent sales and its own distributor cost, per box with shipping. Flags resealed risk and overstock, and lists what to preorder. Read only: nothing is bid on or bought.",
    risk: 'read',
    params: { margin_pct: { type: 'integer', description: 'Profit margin that counts as a deal, in percent. Default 15.' } },
    run: (s, p, at) => {
      const pct = Number(p.margin_pct ?? 15);
      const rows = findSealedDeals(s, sampleSealedListings(s, at), sampleSealedSold(s, at), at, (pct > 0 && pct < 90 ? pct : 15) / 100);
      const deals = rows.map((r) => ({ title: r.listing.title, boxes: r.listing.boxes, perBoxCents: r.perBoxCents, profitPerBoxCents: r.profitPerBoxCents, costPerBoxCents: r.cost?.cents, costFrom: r.cost?.from, verdict: r.verdict, why: r.why, resealedRisk: r.risk, riskWhy: r.riskWhy, overstock: r.overstock, flags: r.flags }));
      const preorders = sportsPreorders(s, sampleSportsReleases(Date.parse(at)), at).map((r) => ({ title: r.title, date: r.date, suggest: r.suggest, why: r.why }));
      const n = rows.filter((r) => r.verdict === 'deal' && r.risk !== 'high').length;
      return { state: s, result: { deals, preorders }, text: `${n} of ${rows.length} sample sealed listings are clean deals` };
    },
  },
  {
    name: 'ask_depot',
    title: 'Ask a plain question',
    description: "Ask about sales, profit, best sellers, stock, low or old stock, stock value, the slab list, events or members in plain words, like 'how much did we sell this week'. Answers from the shop's own numbers and says what it used.",
    risk: 'read',
    params: { question: { type: 'string', description: 'The question in plain words' } },
    run: (s, p, at) => {
      const a = askDepot(s, str(p.question), at);
      return { state: s, result: a, text: a.answer };
    },
  },
  {
    name: 'find_item',
    title: 'Find an item',
    description: 'Search stock by name, SKU, UPC or card name. Returns up to 10 matches with stock and price.',
    risk: 'read',
    params: { query: { type: 'string', description: 'Words to search for, e.g. "151 booster bundle" or "Charizard"' } },
    run: (s, p) => {
      const q = str(p.query).toLowerCase();
      const words = q.split(/\s+/).filter(Boolean);
      const hits = Object.values(s.products)
        .filter((x) => x.active && !x.ticketFor)
        .filter((x) => {
          const hay = [x.name, x.sku, x.upc, x.card?.name, x.card?.set, x.card?.number].join(' ').toLowerCase();
          return words.every((w) => hay.includes(w));
        })
        .slice(0, 10)
        .map((x) => ({ id: x.id, sku: x.sku, name: label(x), kind: x.kind, available: stockOf(s, x.id).available, priceCents: x.shelfPriceCents }));
      return { state: s, result: hits, text: `${hits.length} ${hits.length === 1 ? 'match' : 'matches'} for "${str(p.query)}"` };
    },
  },
  {
    name: 'stock_check',
    title: 'How many do we have',
    description: 'Units of one item: on the shelf, held for orders, set aside for shows, waiting for a check, damaged.',
    risk: 'read',
    params: { item: { type: 'string', description: 'Item id, SKU, UPC or slab cert number' } },
    run: (s, p) => {
      const x = product(s, p.item);
      const st = stockOf(s, x.id);
      return { state: s, result: { id: x.id, name: label(x), ...st }, text: `${label(x)}: ${st.available} on the shelf, ${st.reserved} held for shows, ${st.held} on open orders` };
    },
  },
  {
    name: 'price_check',
    title: 'What is it worth',
    description: 'Shelf price and market price for one item, with where the market price came from and when.',
    risk: 'read',
    params: { item: { type: 'string', description: 'Item id, SKU, UPC or slab cert number' } },
    run: (s, p) => {
      const x = product(s, p.item);
      const m = marketFor(s, x.id);
      const c = s.comps[x.id];
      const text =
        m !== undefined && c
          ? `${label(x)}: priced ${fmt(x.shelfPriceCents)}, market ${fmt(m)} (${c.source}, updated ${shopDay(c.updatedAt)})`
          : `${label(x)}: priced ${fmt(x.shelfPriceCents)}, no market price on file`;
      return {
        state: s,
        result: { id: x.id, name: label(x), shelfPriceCents: x.shelfPriceCents, marketCents: m ?? null, source: c?.source ?? null, updatedAt: c?.updatedAt ?? null },
        text,
      };
    },
  },
  {
    name: 'open_orders',
    title: 'Orders to work',
    description: 'Paid orders still to pull, hand over or ship.',
    risk: 'read',
    params: {},
    run: (s) => {
      const list = Object.values(s.orders)
        .filter((o) => o.status === 'paid' && ['preparing', 'ready', 'to_pack'].includes(o.fulfillmentStatus ?? ''))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map((o) => ({ id: o.id, number: o.number, channel: o.channel, customer: o.customerName ?? null, status: o.fulfillmentStatus, totalCents: orderTotal(o) }));
      return { state: s, result: list, text: `${list.length} open ${list.length === 1 ? 'order' : 'orders'}` };
    },
  },
  {
    name: 'trade_requests',
    title: 'Trade-ins coming in',
    description: 'Trade-in lists customers sent from the website, with the rough cash and credit offer.',
    risk: 'read',
    params: {},
    run: (s) => {
      const list = openTrades(s).map((t) => {
        const tt = tradeTotals(t);
        return { id: t.id, number: t.number, name: t.name, status: t.status, cards: tt.total, cashCents: tt.cashCents, creditCents: tt.creditCents };
      });
      return { state: s, result: list, text: `${list.length} open trade-in ${list.length === 1 ? 'request' : 'requests'}` };
    },
  },
  {
    name: 'show_run_sheet',
    title: 'Show run sheet',
    description: 'What is set aside for a planned Whatnot show.',
    risk: 'read',
    params: { show: { type: 'string', description: 'Show id' } },
    run: (s, p) => {
      const sh = s.shows[str(p.show)];
      if (!sh) throw new LedgerError('not_found', 'No such show');
      const items = Object.entries(sh.reservations).map(([pid, qty]) => ({ id: pid, name: label(s.products[pid]), qty, priceCents: s.products[pid].shelfPriceCents }));
      return { state: s, result: { id: sh.id, name: sh.name, date: sh.date, account: sh.account ?? null, status: sh.status, items }, text: `${sh.name}: ${items.length} items` };
    },
  },
  {
    name: 'grading_status',
    title: 'Grading status',
    description: 'Every grading submission: what is being built, what is at the grader and when it is due, and what came back with its true cost per slab.',
    risk: 'read',
    params: {},
    run: (s) => {
      const r = gradingReport(s);
      const subs = Object.values(s.grading)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((x) => ({ id: x.id, number: x.number, grader: x.grader, tier: x.tier, status: x.status, cards: x.cards.length, sentAt: x.sentAt ?? null, expectedBy: x.expectedBy ?? null }));
      return {
        state: s,
        result: { summary: r, submissions: subs },
        text: `${r.atGrader} ${r.atGrader === 1 ? 'card' : 'cards'} at the grader, ${r.graded} graded so far (${r.tens} ${r.tens === 1 ? 'ten' : 'tens'}), average slab cost ${fmt(r.avgSlabCostCents)}`,
      };
    },
  },
  {
    name: 'membership_status',
    title: 'Membership status',
    description: 'Members, who is due to renew or lapsed, each plan with its perks, and which program settings the shop still has to fill in. Blank settings are null, not zero.',
    risk: 'read',
    params: {},
    run: (s, _p, at) => {
      const today = shopDay(at);
      const plans = Object.values(s.membership.plans).map((p) => ({ id: p.id, name: p.name, priceCents: p.priceCents, billing: p.billing, sealedPct: p.sealedPct, singlesPct: p.singlesPct, pointsPerDollar: p.pointsPerDollar, earlyAccessHours: p.earlyAccessHours, loungeAccess: p.loungeAccess, memberEvents: p.memberEvents, perks: p.perks, sampleFields: p.sampleFields }));
      const due = renewalsDue(s, today).map(({ c, status }) => ({ id: c.id, name: c.name, plan: planOf(s, c)?.name ?? null, renewsOn: c.renewsOn ?? null, status, points: pointsOf(s, c.id).left }));
      return { state: s, result: { program: s.membership.name, confirmedByShop: s.membership.confirmedByShop, plans, due, missing: missingSettings(s.membership) }, text: membershipSummary(s, today) };
    },
  },
  {
    name: 'draft_message',
    title: 'Draft a customer message',
    description: 'Drafts a text or email to customers who said yes: an event invite, a show reminder, new stock this week, or want-list alerts. It only makes a draft; staff look it over and approve it, and the demo never sends.',
    risk: 'log',
    params: {
      kind: { type: 'string', description: 'event, show, arrivals or wants' },
      ref: { type: 'string', description: 'Event or show id, for event and show' },
      channel: { type: 'string', description: 'text or email' },
    },
    run: (s, p, at, who) => {
      const ch = str(p.channel) === 'email' ? 'email' : 'text';
      const by = who || 'assistant';
      const k = str(p.kind);
      const r =
        k === 'event' ? draftEventInvite(s, str(p.ref), ch, at, by) : k === 'show' ? draftShowReminder(s, str(p.ref), ch, at, by) : k === 'arrivals' ? draftArrivals(s, 7, ch, at, by) : k === 'wants' ? draftWantAlerts(s, at, by) : null;
      if (!r) throw new LedgerError('invalid', 'kind should be event, show, arrivals or wants');
      const c = r.state.marketing.campaigns[r.campaignId];
      return { state: r.state, result: { id: c.id, number: c.number }, text: `Drafted ${c.number}: ${c.name}. Staff approve it under Customers, Messages.` };
    },
  },
  {
    name: 'mark_trade_seen',
    title: 'Mark a trade-in seen',
    description: 'Marks a website trade-in request as seen by staff. Changes nothing else.',
    risk: 'log',
    params: { trade: { type: 'string', description: 'Trade-in request id' } },
    run: (s, p, at) => {
      const t = s.trades[str(p.trade)];
      if (!t) throw new LedgerError('not_found', 'No such trade-in request');
      if (t.status !== 'new') throw new LedgerError('bad_state', `${t.number} is already ${t.status}`);
      return { state: setTradeStatus(s, t.id, 'seen', at), result: { id: t.id }, text: `${t.number} marked seen` };
    },
  },
  {
    name: 'set_price',
    title: 'Change a price',
    description: 'Changes the shelf price of an item. Needs a staff tap.',
    risk: 'approve',
    params: {
      item: { type: 'string', description: 'Item id, SKU, UPC or slab cert number' },
      price_cents: { type: 'integer', description: 'New price in cents, e.g. 4999 for $49.99' },
    },
    describe: (s, p) => {
      const x = product(s, p.item);
      const m = marketFor(s, x.id);
      return `Change the price of ${label(x)} from ${fmt(x.shelfPriceCents)} to ${fmt(Number(p.price_cents))}${m !== undefined ? ` (market ${fmt(m)})` : ''}`;
    },
    run: (s, p, at) => {
      const x = product(s, p.item);
      const cents = Number(p.price_cents);
      if (cents <= 0) throw new LedgerError('invalid', 'Price must be more than $0');
      return { state: setShelfPrice(s, x.id, cents, at), result: { id: x.id, priceCents: cents }, text: `${label(x)} now ${fmt(cents)}` };
    },
  },
  {
    name: 'hold_for_show',
    title: 'Hold stock for a show',
    description: 'Sets units aside for a planned Whatnot show so the counter and website cannot sell them. Needs a staff tap.',
    risk: 'approve',
    params: {
      show: { type: 'string', description: 'Show id' },
      item: { type: 'string', description: 'Item id, SKU, UPC or slab cert number' },
      qty: { type: 'integer', description: 'Units to hold' },
    },
    describe: (s, p) => {
      const x = product(s, p.item);
      const sh = s.shows[str(p.show)];
      return `Hold ${Number(p.qty)} × ${label(x)} for ${sh?.name ?? 'a show'} (${stockOf(s, x.id).available} on the shelf now)`;
    },
    run: (s, p, at) => {
      const x = product(s, p.item);
      const qty = Number(p.qty);
      return { state: reserveForShow(s, str(p.show), x.id, qty, at), result: { id: x.id, qty }, text: `${qty} × ${label(x)} held for the show` };
    },
  },
  {
    name: 'count_stock',
    title: 'Record a shelf count',
    description: 'Sets the counted number on the shelf for an item. Missing or found units are logged. Needs a staff tap.',
    risk: 'approve',
    params: {
      item: { type: 'string', description: 'Item id, SKU, UPC or slab cert number' },
      counted: { type: 'integer', description: 'How many are on the shelf right now' },
    },
    describe: (s, p) => {
      const x = product(s, p.item);
      const was = stockOf(s, x.id).available;
      const n = Number(p.counted);
      const diff = n - was;
      return `Count ${label(x)} as ${n} on the shelf (system says ${was}${diff ? `, ${diff > 0 ? `${diff} found` : `${-diff} missing`}` : ', no change'})`;
    },
    run: (s, p, at) => {
      const x = product(s, p.item);
      const n = Number(p.counted);
      return { state: recordCount(s, x.id, n, at, 'Counted by assistant, approved by staff'), result: { id: x.id, counted: n }, text: `${label(x)} counted at ${n}` };
    },
  },
  {
    name: 'add_to_grading',
    title: 'Add a card to a grading submission',
    description: 'Takes one raw card off the shelf and into a grading submission that is still being built. Needs a staff tap.',
    risk: 'approve',
    params: {
      submission: { type: 'string', description: 'Submission id' },
      item: { type: 'string', description: 'Raw card id or SKU' },
    },
    describe: (s, p) => {
      const x = product(s, p.item);
      const g = s.grading[str(p.submission)];
      return `Take ${label(x)} off the shelf and add it to ${g?.number ?? 'a submission'} (${g?.grader ?? ''} ${g?.tier ?? ''})`.replace(/\s+\)/, ')');
    },
    run: (s, p, at) => {
      const x = product(s, p.item);
      return { state: addCardToSubmission(s, str(p.submission), x.id, at), result: { id: x.id }, text: `${label(x)} added to the submission` };
    },
  },
  {
    name: 'mark_pickup_ready',
    title: 'Mark a pickup ready',
    description: 'Marks a pulled web order ready, which tells the customer to come in. Needs a staff tap.',
    risk: 'approve',
    params: { order: { type: 'string', description: 'Order id or order number' } },
    describe: (s, p) => {
      const o = orderRef(s, p.order);
      return `Mark ${o.number} ready for pickup and tell ${o.customerName ?? 'the customer'} it's ready`;
    },
    run: (s, p, at) => {
      const o = orderRef(s, p.order);
      return { state: markReady(s, o.id, at), result: { id: o.id }, text: `${o.number} marked ready` };
    },
  },
  {
    name: 'message_customer',
    title: 'Message a customer',
    description: 'Drafts a message to a customer. Staff read it and approve before it goes. The demo never sends it.',
    risk: 'approve',
    params: {
      customer: { type: 'string', description: 'Customer id' },
      text: { type: 'string', description: 'The message, in the shop voice' },
    },
    describe: (s, p) => {
      const c = s.customers[str(p.customer)];
      return `Message ${c?.name ?? 'a customer'}: "${str(p.text)}"`;
    },
    run: (s0, p, at) => {
      const c = s0.customers[str(p.customer)];
      if (!c) throw new LedgerError('not_found', 'No such customer');
      if (!str(p.text)) throw new LedgerError('invalid', 'The message is empty');
      if (!c.contact) throw new LedgerError('invalid', `${c.name} has no phone or email on file`);
      const s = clone(s0);
      s.assist.outbox.unshift({ id: nextId(s, 'msg'), at, customerId: c.id, text: str(p.text), status: 'approved, not sent (demo)' });
      log(s, at, `Message to ${c.name} approved (demo: not sent)`);
      return { state: s, result: { customerId: c.id }, text: `Message to ${c.name} approved` };
    },
  },
];

function orderRef(s: LedgerState, ref: unknown) {
  const r = str(ref);
  const o = s.orders[r] ?? Object.values(s.orders).find((x) => x.number.toLowerCase() === r.toLowerCase());
  if (!o) throw new LedgerError('not_found', `No order matches "${r}"`);
  return o;
}

export const actionByName = (name: string) => ACTIONS.find((a) => a.name === name);

function checkParams(def: ActionDef, p: Params) {
  for (const [k, d] of Object.entries(def.params)) {
    const v = p[k];
    if (v === undefined || v === null || v === '') {
      if (d.optional) continue;
      throw new LedgerError('invalid', `Missing ${k}`);
    }
    if (d.type === 'integer' && (!Number.isInteger(Number(v)) || Number(v) < 0)) throw new LedgerError('invalid', `${k} must be a whole number`);
  }
  for (const k of Object.keys(p)) if (!def.params[k]) throw new LedgerError('invalid', `Unknown input ${k}`);
}

// ---------------------------------------------------------------- calling, approving, the audit log

function audit(s: LedgerState, e: AuditEntry) {
  s.assist.audit.unshift(e);
  if (s.assist.audit.length > 500) s.assist.audit.length = 500;
}

export interface CallResult {
  state: LedgerState;
  outcome: 'read' | 'done' | 'asked' | 'refused';
  text: string;
  result?: unknown;
  proposalId?: string;
}

/** An assistant calls an action. Reads answer at once, log actions happen at once, approve actions wait for staff. A bad call is refused with a reason and logged, never thrown. */
export function callAction(state: LedgerState, input: { name: string; params?: Params; by: string; at: string }): CallResult {
  const { name, by, at } = input;
  const params = input.params ?? {};
  const def = actionByName(name);
  const refuse = (text: string): CallResult => {
    const s = clone(state);
    audit(s, { at, by, action: name, outcome: 'refused', text });
    return { state: s, outcome: 'refused', text };
  };
  if (!def) return refuse(`No action called ${name}`);
  try {
    checkParams(def, params);
    // Approve actions run here only to check they would work; the result is thrown away until staff approve.
    const tried = def.run(def.risk === 'approve' ? forTrial(state) : state, params, at, input.by);
    if (def.risk === 'read') {
      const s = clone(state);
      audit(s, { at, by, action: name, outcome: 'read', text: tried.text });
      return { state: s, outcome: 'read', text: tried.text, result: tried.result };
    }
    if (def.risk === 'log') {
      const s = clone(tried.state);
      audit(s, { at, by, action: name, outcome: 'done', text: tried.text });
      return { state: s, outcome: 'done', text: tried.text, result: tried.result };
    }
    const s = clone(state);
    const id = nextId(s, 'ask');
    const summary = def.describe ? def.describe(state, params) : def.title;
    const prop: Proposal = { id, at, by, action: name, params, summary, status: 'waiting' };
    s.assist.proposals[id] = prop;
    audit(s, { at, by, action: name, outcome: 'asked', text: summary, proposalId: id });
    return { state: s, outcome: 'asked', text: `Waiting for a staff tap: ${summary}`, proposalId: id };
  } catch (e) {
    return refuse(e instanceof Error ? e.message : String(e));
  }
}

export const waitingProposals = (s: LedgerState) =>
  Object.values(s.assist?.proposals ?? {})
    .filter((p) => p.status === 'waiting')
    .sort((a, b) => a.at.localeCompare(b.at));

/** A staff member approves. The action runs against the ledger as it is now; if things changed and it can't, the reason is thrown and the request stays waiting. */
export function approveProposal(state: LedgerState, id: string, staff: string, at: string): LedgerState {
  const prop = state.assist.proposals[id];
  if (!prop) throw new LedgerError('not_found', 'No such request');
  if (prop.status !== 'waiting') throw new LedgerError('bad_state', `That request is already ${prop.status}`);
  if (!staff.trim()) throw new LedgerError('invalid', 'Say who is approving');
  const def = actionByName(prop.action);
  if (!def) throw new LedgerError('not_found', `No action called ${prop.action}`);
  const done = def.run(state, prop.params, at);
  const s = clone(done.state);
  Object.assign(s.assist.proposals[id], { status: 'approved', decidedAt: at, decidedBy: staff.trim() });
  audit(s, { at, by: staff.trim(), action: prop.action, outcome: 'approved', text: `${prop.summary} (asked by ${prop.by})`, proposalId: id });
  return s;
}

export function declineProposal(state: LedgerState, id: string, staff: string, at: string): LedgerState {
  const prop = state.assist.proposals[id];
  if (!prop) throw new LedgerError('not_found', 'No such request');
  if (prop.status !== 'waiting') throw new LedgerError('bad_state', `That request is already ${prop.status}`);
  const s = clone(state);
  Object.assign(s.assist.proposals[id], { status: 'declined', decidedAt: at, decidedBy: staff.trim() || 'Staff' });
  audit(s, { at, by: staff.trim() || 'Staff', action: prop.action, outcome: 'declined', text: `${prop.summary} (asked by ${prop.by})`, proposalId: id });
  return s;
}

// ---------------------------------------------------------------- the tool list an MCP server would serve

export function toolManifest() {
  return ACTIONS.map((a) => ({
    name: a.name,
    description: `${a.description}${a.risk === 'approve' ? ' Returns a request id; nothing changes until a staff member approves.' : ''}`,
    annotations: { title: a.title, readOnlyHint: a.risk === 'read', needsStaffApproval: a.risk === 'approve' },
    inputSchema: {
      type: 'object',
      properties: Object.fromEntries(Object.entries(a.params).map(([k, d]) => [k, { type: d.type, description: d.description }])),
      required: Object.entries(a.params)
        .filter(([, d]) => !d.optional)
        .map(([k]) => k),
      additionalProperties: false,
    },
  }));
}
