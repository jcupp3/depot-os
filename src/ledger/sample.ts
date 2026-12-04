// Sample data for the preview. Made-up quantities and costs, no real orders.
import { requestTrade } from './trades';
import { callAction } from './assist';
import { buyCard, marketFor, priceGaps } from './singles';
import { addCardToSubmission, createSubmission, markSubmissionSent, recordGrades } from './grading';
import {
  addProduct,
  createOrder,
  createShow,
  defaultTax,
  addWant,
  emptyLedger,
  stockOf,
  orderTotal,
  receiveBatch,
  recordPayment,
  recordReturn,
  reserveForShow,
  setPaymentFee,
} from './ledger';
import { CompSale, LedgerState, Order } from './types';
import { addCustomer, checkIn } from './customers';
import { addCrmSample } from './crmSample';
import { enroll, setRenewal } from './membership';
import { createLot, receiveLot, updateLot } from './bulk';
import { addStaff, closeDay, daySheet } from './staff';
import { shopDay } from './shopTime';
import { consignItem, issueGiftCard, payLayaway, payOrder, startLayaway } from './storeMoney';
import { CATALOG, HOCKEY_CASE } from '../catalog';
import { approveCampaign, draftCampaign, handleReply, setConsent, setContact } from './marketing';
import { addSlabWant, startFirstLook } from './slabBuyers';
import { addDropSample } from './dropSample';
import { createEvent, finishEvent, nextRound, payPrizes, recordResult, registerEntry, setCheckedIn, startEvent } from './events';
import { buildInPlace } from './clone';

/** A time `offset` shop days from today (the shop's calendar day in Pittsburgh, not UTC's), at `hour` UTC. */
const day = (offset: number, hour = 15) => {
  const [y, m, d] = shopDay(new Date().toISOString()).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + offset, hour)).toISOString();
};

/** Made-up price moves for a few cards, so the hot list has something to show: older sales sit this much below (or above) today's. */
const SAMPLE_TRENDS: Record<string, number> = { 'RAW-PRE-161': 0.24, 'SLB-PSA10-PRE-161': 0.18, 'RAW-SKENES-RC': 0.32, 'SLB-PSA9-SKENES': 0.27, 'RAW-151-205': -0.16 };

/** Made-up recent sales around each market price, so the comps panel has something to show. */
function sampleComps([raw, psa9, psa10]: [number | undefined, number | undefined, number | undefined], slabGrade?: string, trend?: number) {
  const wiggle = [1.04, 0.97, 1.01, 0.94, 1.06];
  const sales: CompSale[] = [];
  const add = (base: number | undefined, grade: string, venue: string[]) => {
    if (!base) return;
    wiggle.forEach((w, i) => sales.push({ at: day(-(i * 3 + 1), 20), priceCents: Math.round((base * w) / 100) * 100, venue: venue[i % venue.length], grade }));
    if (trend) [0.98, 1.03, 1.0].forEach((w, i) => sales.push({ at: day(-(i * 9 + 22), 20), priceCents: Math.round((base * w) / (1 + trend) / 100) * 100, venue: venue[i % venue.length], grade }));
  };
  if (slabGrade === 'PSA 9') add(psa9, 'PSA 9', ['eBay sold', 'Whatnot', 'eBay sold']);
  else if (slabGrade) add(psa10, 'PSA 10', ['eBay sold', 'Whatnot', 'eBay sold']);
  else {
    add(raw, 'Raw NM', ['TCGplayer', 'eBay sold', 'Whatnot']);
    add(psa10, 'PSA 10', ['eBay sold']);
  }
  sales.sort((a, b) => b.at.localeCompare(a.at));
  return { rawCents: raw, psa9Cents: psa9, psa10Cents: psa10, sales, source: 'Sample prices (demo)', updatedAt: day(0, 12) };
}

/**
 * The sample shop, with dates relative to now. Built in place (see clone.ts): the same rules run, without copying the
 * whole ledger after each of several hundred steps. sample.test.ts checks the result equals a build with copies.
 */
export function sampleLedger(opts: { copies?: boolean } = {}): LedgerState {
  // copies: true builds the slow way, with every rule copying the ledger. Only the equivalence test uses it.
  return opts.copies ? buildSampleLedger() : buildInPlace(buildSampleLedger);
}

function buildSampleLedger(): LedgerState {
  let s = emptyLedger();
  // Sales tax on at PA 6% plus Allegheny 1%, still to be confirmed by the shop's accountant.
  // Website orders are taxed too: every web checkout charges the saved order's own total (Sealed, Singles, Drops, Events).
  s.policies.tax = { ...defaultTax(), setUp: true, webOrders: true };
  const ids: Record<string, string> = {};
  for (const c of CATALOG) {
    const r = addProduct(s, {
      sku: c.sku,
      upc: c.upc,
      name: c.name,
      category: c.category,
      kind: c.kind,
      shelfPriceCents: c.price,
      description: c.description,
      releaseDate: c.releaseInDays ? day(c.releaseInDays).slice(0, 10) : undefined,
      card: c.card,
      at: day(-120),
    });
    s = r.state;
    ids[c.sku] = r.productId;
    if (c.comps) s.comps[r.productId] = sampleComps(c.comps, c.card?.grader ? `${c.card.grader} ${c.card.grade}` : undefined, SAMPLE_TRENDS[c.sku]);
    for (const [qty, cost, ago] of c.batches) {
      s = receiveBatch(s, { productId: r.productId, qty, unitCostCents: cost, at: day(-ago, 14), supplier: 'Distributor' }).state;
    }
  }

  // A hockey hobby case: 12 boxes, received whole and split when it's opened. The demo story receives it.
  const hcase = addProduct(s, {
    sku: HOCKEY_CASE.sku,
    upc: HOCKEY_CASE.upc,
    name: HOCKEY_CASE.name,
    category: HOCKEY_CASE.category,
    shelfPriceCents: HOCKEY_CASE.price,
    contains: { productId: ids['HK-UD-S1-HOB'], qty: 12 },
    description: HOCKEY_CASE.description,
    at: day(-120),
  });
  s = hcase.state;
  ids[HOCKEY_CASE.sku] = hcase.productId;

  // Regulars. Names are made up for the demo.
  const people: [name: string, member: boolean, creditCents: number, visitsAgo: number[]][] = [
    ['Marcus T.', true, 4500, [0, 2, 6, 9]],
    ['Dana R.', true, 0, [1, 5]],
    ['Kev from the Sunday league', true, 12000, [0, 3, 7, 10, 14]],
    ['Priya S.', true, 0, [4]],
    ['Tommy and his dad', false, 0, []],
    ['Jordan L.', false, 2500, []],
  ];
  const cust: string[] = [];
  for (const [name, member, credit, visits] of people) {
    const r = addCustomer(s, { name, member, contact: 'text on file', at: day(-90) });
    s = r.state;
    s.customers[r.customerId].creditCents = credit;
    for (const v of [...visits].reverse()) s = checkIn(s, r.customerId, day(-v, v === 0 ? 17 : 19));
    cust.push(r.customerId);
  }
  // Members go on the one plan we know of. Renewal dates are sample entries, the way staff would copy them from the shop's current list.
  // Demo only: a sample price, billing and early access so Join and Renew work end to end. Each is marked sample until the shop gives its real terms.
  {
    const pl = s.membership.plans['pln-lounge'];
    s.membership.plans['pln-lounge'] = { ...pl, priceCents: 2500, billing: 'monthly', earlyAccessHours: 24, sampleFields: [...new Set([...pl.sampleFields, 'priceCents', 'billing', 'earlyAccessHours'] as const)] };
  }
  for (const id of cust) if (s.customers[id].member) s = enroll(s, id, 'pln-lounge', day(-90));
  cust.forEach((id, i) => {
    if (i > 1 && s.customers[id].member) s = setRenewal(s, id, day(18 + i).slice(0, 10), day(-1));
  });
  s = setRenewal(s, cust[0], day(5).slice(0, 10), day(-1));
  s = setRenewal(s, cust[1], day(-3).slice(0, 10), day(-1));

  const paid = (o: { state: LedgerState; orderId: string }, at: string, fee?: number) => {
    const order: Order = o.state.orders[o.orderId];
    const total = orderTotal(order);
    let st = recordPayment(o.state, o.orderId, {
      processor: order.channel === 'whatnot' ? 'whatnot' : 'north',
      transactionId: order.channel === 'whatnot' ? undefined : `test_${o.orderId}`,
      amountCents: total,
      tipCents: 0,
      at,
    });
    if (fee !== undefined) st = setPaymentFee(st, o.orderId, fee, at);
    return st;
  };

  // A week of counter and web sales.
  const sales: [sku: string, qty: number, channel: 'counter' | 'web', ago: number, member?: boolean, ship?: [number, number]][] = [
    ['PKM-151-BUN', 2, 'counter', 6, true],
    ['PKM-PRE-ETB', 1, 'counter', 6],
    ['PKM-SSP-BUN', 3, 'counter', 5],
    ['PKM-DRI-ETB', 1, 'web', 5, false, [999, 1240]],
    ['SUP-PENNY', 10, 'counter', 4],
    ['FB-26-TCHR-HOB', 1, 'counter', 3, true],
    ['PKM-PFL-ETB', 2, 'web', 2],
    ['PKM-ME-TIN', 4, 'counter', 2],
    ['PKM-PRE-BUN', 2, 'counter', 1, true],
    ['BB-25-TCHR-HOB', 1, 'counter', 1],
    ['PKM-ME01-BB', 1, 'web', 1],
    ['SUP-TOP-25', 3, 'counter', 1],
  ];
  const orderIds: string[] = [];
  for (const [i, [sku, qty, channel, ago, member, ship]] of sales.entries()) {
    const p = s.products[ids[sku]];
    const discount = member ? Math.round(p.shelfPriceCents * qty * 0.1) : 0;
    const o = createOrder(s, {
      channel,
      at: day(-ago),
      fulfillment: channel === 'web' ? (ship ? 'ship' : 'pickup') : 'in_store',
      customerName: member ? s.customers[cust[i % 3]].name : channel === 'web' ? ['Alex P.', 'Bri K.', 'Jordan L.', 'Chris M.'][i % 4] : undefined,
      memberId: member ? cust[i % 3] : undefined,
      lines: [{ productId: p.id, qty, discountCents: discount }],
      shippingChargedCents: ship?.[0],
      shippingCostCents: ship?.[1],
    });
    const total = p.shelfPriceCents * qty - discount + (ship?.[0] ?? 0);
    s = paid(o, day(-ago), ago > 2 ? Math.round(total * 0.029) + 30 : undefined);
    orderIds.push(o.orderId);
  }

  // Today so far at the counter, so the back office opens on a working day. Times count back from now.
  // Never later than now: in the first minutes after midnight the clamp would put sales in the future.
  const hoursAgo = (h: number) => new Date(Math.min(Date.now() - 1000, Math.max(Date.now() - h * 3_600_000, new Date().setHours(0, 5, 0, 0)))).toISOString();
  const today: [sku: string, qty: number, h: number, member?: number][] = [
    ['PKM-ME-TIN', 3, 3.2],
    ['PKM-151-BUN', 1, 2.6, 0],
    ['BK-PRZ-BLST', 2, 1.9],
    ['SUP-PENNY', 4, 1.4],
    ['PKM-SSP-BUN', 1, 0.8, 1],
    ['PKM-PFL-ETB', 1, 0.3],
  ];
  for (const [sku, qty, h, m] of today) {
    const p = s.products[ids[sku]];
    const mid = m === undefined ? undefined : cust[m];
    const discount = mid ? Math.round(p.shelfPriceCents * qty * 0.1) : 0;
    const o = createOrder(s, { channel: 'counter', at: hoursAgo(h), fulfillment: 'in_store', memberId: mid, customerName: mid ? s.customers[mid].name : undefined, lines: [{ productId: p.id, qty, discountCents: discount }] });
    s = paid(o, hoursAgo(h), Math.round(orderTotal(o.state.orders[o.orderId]) * 0.029) + 30);
  }

  // One return after settlement.
  s = recordReturn(s, {
    orderId: orderIds[2],
    at: day(-3),
    lines: [{ productId: ids['PKM-SSP-BUN'], qty: 1 }],
    refundTransactionId: 'test_refund_1',
    reason: 'Customer changed mind',
  }).state;

  // Last week's Whatnot show (results entered from the payout), and next week's reserve.
  const last = createShow(s, 'Pokémon box breaks', day(-4).slice(0, 10), day(-8), '@carddepot412');
  s = last.state;
  s = reserveForShow(s, last.showId, ids['PKM-151-BUN'], 6, day(-8));
  const wn = createOrder(s, {
    channel: 'whatnot',
    showId: last.showId,
    externalId: 'whatnot-sample-1',
    at: day(-4, 23),
    lines: [{ productId: ids['PKM-151-BUN'], qty: 4, unitPriceCents: 5600 }],
    channelFeeCents: Math.round(4 * 5600 * 0.11),
    shippingChargedCents: 0,
    shippingCostCents: 1100,
  });
  s = paid(wn, day(-4, 23));
  // Leave last show's leftovers reserved so the owner sees the release step.
  const next = createShow(s, 'Pokémon rip night', day(3).slice(0, 10), day(-1), '@carddepot412');
  s = next.state;
  s = reserveForShow(s, next.showId, ids['PKM-PRE-ETB'], 4, day(-1));
  const fiasco = createShow(s, 'Slab night', day(4).slice(0, 10), day(-1), '@fiasco.cards');
  s = fiasco.state;
  s = reserveForShow(s, fiasco.showId, ids['SLB-PSA9-SKENES'], 1, day(-1));

  // Two trade-in requests from the website, one with prices on file and one the shop has to look up.
  s = requestTrade(s, {
    name: 'Priya S.',
    customerId: Object.values(s.customers).find((c) => c.name === 'Priya S.')?.id,
    cards: [
      { card: { game: 'Pokémon', set: '151', number: '199/165', name: 'Charizard ex', condition: 'LP' }, qty: 1 },
      { card: { game: 'Pokémon', set: 'Surging Sparks', number: '238/191', name: 'Pikachu ex', condition: 'NM' }, qty: 1 },
    ],
    bulk: [{ tierId: 'pkm-common', count: 2400 }],
    at: day(0, 11),
  }).state;
  s = requestTrade(s, {
    name: 'Walk-in, asked online',
    cards: [{ card: { game: 'Baseball', set: '2023 Bowman Chrome', number: 'BCP-1', name: 'Jackson Holliday', condition: 'NM' }, qty: 2 }],
    at: day(-1, 18),
  }).state;

  // Grading: one PSA submission back (a 10 and a 9, the 10 already sold), one at PSA now, one being built.
  const bought = (sku: string, paidCents: number, ago: number) => {
    const src = s.products[ids[sku]];
    const r = buyCard(s, { card: { ...src.card! }, kind: 'raw', category: src.category ?? 'Singles', shelfPriceCents: src.shelfPriceCents, paidCents, pay: 'cash', comps: { ...s.comps[ids[sku]] }, at: day(-ago, 16) });
    s = r.state;
    return r.productId;
  };
  const g1 = createSubmission(s, { grader: 'PSA', tier: 'Value', feePerCardCents: 3299, at: day(-52) });
  s = g1.state;
  for (const pid of [bought('RAW-DRI-231', 7000, 55), bought('RAW-SKENES-RC', 2600, 54)]) s = addCardToSubmission(s, g1.submissionId, pid, day(-52));
  s = markSubmissionSent(s, g1.submissionId, { at: day(-51), shippingCents: 1800, insuranceCents: 600, tracking: 'sample tracking' });
  s = recordGrades(s, g1.submissionId, { at: day(-5), shipBackCents: 2200, results: [{ grade: '10', cert: '10000001' }, { grade: '9', cert: '10000002' }] });
  const ten = s.grading[g1.submissionId].cards[0].result?.slabProductId;
  if (ten) {
    const sale = createOrder(s, { channel: 'counter', at: day(-2, 18), lines: [{ productId: ten, qty: 1, unitPriceCents: 31000 }] });
    s = paid(sale, day(-2, 18), Math.round(31000 * 0.029) + 30);
  }
  const g2 = createSubmission(s, { grader: 'PSA', tier: 'Value Plus', feePerCardCents: 4999, at: day(-12) });
  s = g2.state;
  for (const pid of [bought('RAW-SSP-238', 23000, 14), bought('RAW-151-199', 10500, 13)]) s = addCardToSubmission(s, g2.submissionId, pid, day(-12));
  s = markSubmissionSent(s, g2.submissionId, { at: day(-10), shippingCents: 2400, insuranceCents: 1200 });
  const g3 = createSubmission(s, { grader: 'PSA', tier: 'Value', feePerCardCents: 3299, at: day(-1) });
  s = g3.state;
  s = addCardToSubmission(s, g3.submissionId, ids['RAW-SKENES-RC'], day(-1));

  // A collection bought last week for store credit, and one on the counter now being counted. Sample cards and sample rates.
  const lotA = createLot(s, { customerId: cust[5], payout: 'credit', at: day(-6) });
  s = updateLot(lotA.state, lotA.lotId, {
    hits: [
      { name: 'Umbreon ex', game: 'Pokémon', set: 'Prismatic Evolutions', number: '060', condition: 'NM', qty: 1, marketCents: 4200, marketSource: 'Staff' },
      { name: 'Gardevoir ex', game: 'Pokémon', set: 'Scarlet & Violet', number: '086', condition: 'LP', qty: 2, marketCents: 650, marketSource: 'Staff' },
    ],
    bulk: [
      { tierId: 'pkm-common', count: 1800 },
      { tierId: 'pkm-holo', count: 140 },
    ],
  });
  s = receiveLot(s, lotA.lotId, day(-6));
  const lotB = createLot(s, { seller: 'Walk-in with a binder', payout: 'cash', at: day(0, 12) });
  s = updateLot(lotB.state, lotB.lotId, {
    hits: [{ name: 'Charizard ex', game: 'Pokémon', set: 'Obsidian Flames', number: '125', condition: 'NM', qty: 1, marketCents: 2400, marketSource: 'Staff' }],
    bulk: [{ tierId: 'pkm-common', count: 600 }],
  });

  // Staff with demo PINs. The owner is signed in so every screen works in the demo.
  const owner = addStaff(s, { name: 'Owner (sample)', role: 'owner', pin: '1111', at: day(-90) });
  s = addStaff(owner.state, { name: 'Sam (sample)', role: 'manager', pin: '2222', at: day(-90) }).state;
  s = addStaff(s, { name: 'Riley (sample)', role: 'clerk', pin: '3333', at: day(-90) }).state;
  s = closeDay(s, { date: day(-1).slice(0, 10), countedCashCents: daySheet(s, day(-1).slice(0, 10)).expectedCashCents, at: day(-1, 21) });

  // Gift cards, a layaway and consignment, all made-up demo entries.
  s = issueGiftCard(s, { amountCents: 5000, soldVia: 'cash', customerId: cust[2], at: day(-12) }).state;
  s = issueGiftCard(s, { amountCents: 2500, soldVia: 'promo', at: day(-4) }).state;
  const lay = startLayaway(s, { customerId: cust[3], lines: [{ productId: ids['PKM-PRE-ETB'], qty: 2 }], deposit: { at: day(-20), cents: 5000, processor: 'cash' }, at: day(-20) });
  s = payLayaway(lay.state, lay.layawayId, { at: day(-6), cents: 2500, processor: 'cash' });
  const slab = (name: string, card: { set: string; number: string; name: string; grade: string }, price: number, floor: number, ago: number) =>
    consignItem(s, {
      consignorId: cust[2], sku: `CON-${1001 + Object.values(s.products).filter((p) => p.consignment).length}`, name, kind: 'graded', category: 'Consigned',
      card: { game: 'Pokémon', grader: 'PSA', ...card }, shelfPriceCents: price, floorCents: floor, qty: 1, at: day(-ago),
    });
  const c1 = slab('Lugia V Alt Art 186/195 · Silver Tempest (PSA 10)', { set: 'Silver Tempest', number: '186/195', name: 'Lugia V', grade: '10' }, 44999, 40000, 18);
  s = c1.state;
  const c2 = slab('Umbreon VMAX Alt Art 215/203 · Evolving Skies (PSA 9)', { set: 'Evolving Skies', number: '215/203', name: 'Umbreon VMAX', grade: '9' }, 64999, 60000, 25);
  s = c2.state;
  const sold = createOrder(s, { channel: 'counter', at: day(-3), fulfillment: 'in_store', lines: [{ productId: c2.productId, qty: 1 }] });
  s = payOrder(sold.state, { orderId: sold.orderId, rest: { processor: 'north', transactionId: 'sample_consign_1', feeCents: 1690 }, at: day(-3) });

  // Events. Made-up nights and players: a finished One Piece league, a Lorcana night tonight and a Pokémon prerelease this weekend.
  const seat = (eventId: string, name: string, customerId: string | undefined, at: string, how: 'north' | 'cash' | 'none' = 'north', channel: 'counter' | 'web' = 'counter') => {
    const r = registerEntry(s, { eventId, name, customerId, channel, at });
    s = r.state;
    if (r.orderId && how !== 'none' && s.orders[r.orderId].status !== 'paid') s = paid({ state: s, orderId: r.orderId }, at, how === 'north' ? Math.round(orderTotal(s.orders[r.orderId]) * 0.029) + 30 : undefined);
    return r.entryId;
  };
  const extra: string[] = [];
  for (const name of ['Alex P.', 'Bri K.']) {
    const r = addCustomer(s, { name, member: false, contact: 'text on file', at: day(-30) });
    s = r.state;
    extra.push(r.customerId);
  }
  const op = createEvent(s, {
    name: 'One Piece league night',
    game: 'One Piece',
    format: 'swiss',
    startsAt: day(-6, 23),
    seats: 16,
    feeCents: 1000,
    memberFeeCents: 800,
    taxEntry: false,
    prizes: { poolCents: 4000, splitPct: [50, 30, 20], perPlayerCents: 0 },
    at: day(-13),
  });
  s = op.state;
  const opIds = [cust[0], cust[1], cust[2], cust[5], extra[0], extra[1]].map((c, i) => seat(op.eventId, '', c, day(-7 + (i % 2), 18), i % 3 === 0 ? 'cash' : 'north'));
  for (const id of opIds) s = setCheckedIn(s, op.eventId, id, true, day(-6, 22));
  s = startEvent(s, op.eventId, day(-6, 23));
  for (let r = 1; r <= (s.events[op.eventId].roundsPlanned ?? 0); r++) {
    for (const pr of s.events[op.eventId].rounds[r - 1].pairings) if (pr.b) s = recordResult(s, op.eventId, r, pr.table, pr.table % 3 === 0 ? 'draw' : opIds.indexOf(pr.a) < opIds.indexOf(pr.b) ? 'a' : 'b', day(-6, 23 + r));
    s = r < (s.events[op.eventId].roundsPlanned ?? 0) ? nextRound(s, op.eventId, day(-6, 23 + r)) : finishEvent(s, op.eventId, day(-5, 3));
  }
  s = payPrizes(s, op.eventId, day(-5, 15));

  // Weekday nights the shop is open late (Mon, Wed, Thu, Fri; closed Tuesday), and the next Saturday at least 3 days out.
  const nextOn = (days: number[], from: number) => {
    for (let o = from; o < from + 8; o++) if (days.includes(new Date(day(o, 18)).getUTCDay())) return o;
    return from;
  };
  const lorDay = nextOn([1, 3, 4, 5], 0);
  const preDay = nextOn([6], 3);
  const lor = createEvent(s, {
    name: 'Lorcana casual night',
    game: 'Disney Lorcana',
    format: 'casual',
    startsAt: day(lorDay, 23),
    seats: 16,
    feeCents: 500,
    taxEntry: false,
    note: 'Bring a deck or borrow one of the shop decks.',
    at: day(-10),
  });
  s = lor.state;
  seat(lor.eventId, '', cust[3], day(-2, 19), 'cash');
  seat(lor.eventId, 'Sam W.', undefined, day(-1, 20));
  seat(lor.eventId, '', cust[4], day(0, 12));

  const kit = addProduct(s, { sku: 'PKM-PRE-KIT', name: 'Pokémon prerelease kit', category: 'Pokémon', kind: 'sealed', shelfPriceCents: 3999, description: 'Kit each player opens at the prerelease. Kept for events.', at: day(-20) });
  s = kit.state;
  s = receiveBatch(s, { productId: kit.productId, qty: 36, unitCostCents: 2150, at: day(-9, 14), supplier: 'Distributor' }).state;
  const pre = createEvent(s, {
    name: 'Pokémon prerelease',
    game: 'Pokémon',
    format: 'swiss',
    startsAt: day(preDay, 17),
    seats: 32,
    feeCents: 3500,
    memberFeeCents: 3000,
    kit: { productId: kit.productId, qty: 1 },
    prizes: { poolCents: 0, splitPct: [40, 30, 20, 10], perPlayerCents: 500 },
    note: 'Every player gets a prerelease kit and $5 store credit. Lounge members pay $30.',
    at: day(-9),
  });
  s = pre.state;
  [cust[0], cust[3]].forEach((c, i) => seat(pre.eventId, '', c, day(-8 + i, 18), i === 1 ? 'cash' : 'north'));
  ['Chris M.', 'Taylor B.', 'Jamie and Leo', 'Riley N.', 'Pat O.'].forEach((n, i) => seat(pre.eventId, n, undefined, day(-6 + i, 17)));
  seat(pre.eventId, 'Morgan F.', undefined, day(0, 13), 'none', 'web');

  // Marketing: made-up numbers in the 555-01xx range and example.com emails. Each yes notes how it was given.
  const reach: [id: string, phone: string | undefined, email: string | undefined, text: boolean, email: boolean][] = [
    [cust[0], '412-555-0101', 'marcus@example.com', true, true],
    [cust[1], '412-555-0102', undefined, true, false],
    [cust[2], '412-555-0103', 'kev@example.com', true, true],
    [cust[3], undefined, 'priya@example.com', false, true],
    [cust[4], '412-555-0105', undefined, false, false],
    [cust[5], '412-555-0106', undefined, true, false],
    [extra[0], '412-555-0107', undefined, true, false],
    [extra[1], undefined, 'bri@example.com', false, false],
  ];
  for (const [id, phone, email, t, e] of reach) {
    s = setContact(s, id, { phone, email }, day(-60));
    if (t) s = setConsent(s, id, 'text', true, 'Signed the sign-up form at the counter', day(-60));
    if (e) s = setConsent(s, id, 'email', true, 'Ticked the email box on the sign-up form', day(-60));
  }
  const league = draftCampaign(s, {
    name: 'One Piece league this week',
    channel: 'text',
    segment: { games: ['One Piece'] },
    body: 'Hi {first}, One Piece league is back this week. $10 entry, $8 for lounge members, store credit for the top 3.',
    at: day(-9, 15),
  });
  s = approveCampaign(league.state, league.campaignId, day(-9, 16), 'Owner (sample)');
  s = handleReply(s, { from: '412-555-0106', text: 'STOP', at: day(-3, 20) }).state;
  const back = CATALOG.map((c) => ids[c.sku]).find((pid) => s.products[pid].kind === 'sealed' && stockOf(s, pid).available > 0);
  if (back) {
    s = addWant(s, { contact: '412-555-0101', productId: back, at: day(-12) });
    s = addWant(s, { contact: '412-555-0109', productId: back, at: day(-10) });
  }
  s = callAction(s, { name: 'draft_message', params: { kind: 'event', ref: pre.eventId, channel: 'text' }, by: 'Dot', at: day(0, 14) }).state;

  // Slab buyer list: two regulars waiting on slabs that are in the case, one still waiting. Made-up asks.
  const byName = (n: string) => Object.values(s.customers).find((c) => c.name === n)?.id ?? '';
  s = addSlabWant(s, { customerId: byName('Marcus T.'), card: 'Umbreon', grader: 'PSA', minGrade: 10, maxCents: 200000, at: day(-20) }).state;
  s = addSlabWant(s, { customerId: byName('Kev from the Sunday league'), card: 'Skenes', grader: 'PSA', minGrade: 9, at: day(-15) }).state;
  s = addSlabWant(s, { customerId: byName('Priya S.'), card: 'Charizard', grader: 'PSA', minGrade: 10, maxCents: 40000, note: 'Any Charizard slab under $400', at: day(-6) }).state;
  const skenes = Object.values(s.products).find((p) => p.kind === 'graded' && p.card?.name === 'Paul Skenes' && stockOf(s, p.id).available > 0);
  if (skenes) s = startFirstLook(s, skenes.id, day(0, 13));

  s = addDropSample(s, ids);

  // Staff assistants at work: Dot read the day and asked to fix a price; Duet drafted a note to a lounge member.
  s = callAction(s, { name: 'day_summary', by: 'Dot', at: day(0, 13) }).state;
  const gap = priceGaps(s)[0];
  if (gap) {
    const m = marketFor(s, gap.productId);
    if (m) s = callAction(s, { name: 'set_price', params: { item: gap.productId, price_cents: Math.round(m / 100) * 100 - 1 }, by: 'Dot', at: day(0, 13) }).state;
  }
  const regular = Object.values(s.customers).find((c) => c.contact);
  if (regular)
    s = callAction(s, {
      name: 'message_customer',
      params: { customer: regular.id, text: `Hi ${regular.name.split(' ')[0]}, new slabs just went in the case. Want us to set one aside for you to look at?` },
      by: 'Duet',
      at: day(0, 14),
    }).state;

  s = addCrmSample(s);

  s.log.unshift({ at: new Date().toISOString(), text: 'Loaded sample data. Nothing here is a real order or payment.' });
  return s;
}
