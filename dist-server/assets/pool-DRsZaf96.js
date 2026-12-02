import { z } from "zod";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
function startingProgram() {
	return {
		name: null,
		howToJoin: null,
		rewardPoints: null,
		rewardCents: null,
		confirmedByShop: false,
		plans: { "pln-lounge": {
			id: "pln-lounge",
			name: "Lounge member",
			priceCents: null,
			billing: null,
			sealedPct: 10,
			singlesPct: null,
			pointsPerDollar: 1,
			earlyAccessHours: null,
			loungeAccess: true,
			memberEvents: null,
			perks: [],
			active: true,
			sampleFields: ["sealedPct", "pointsPerDollar"]
		} },
		sources: [
			{
				field: "Program",
				text: "The shop already runs a membership of some kind.",
				source: "Jeff, Nov 24",
				checkedAt: "2026-11-24"
			},
			{
				field: "Lounge",
				text: "The shop has a members lounge.",
				source: "Jeff's notes on the shop, Nov 23",
				checkedAt: "2026-11-23"
			},
			{
				field: "Events",
				text: "Whatnot profile says \"Weekly breaks & singles shows\". Nothing about members there.",
				source: "whatnot.com/user/carddepot412",
				checkedAt: "2026-11-24"
			},
			{
				field: "Instagram",
				text: "Not checked: Instagram asks for a sign-in to see the profile.",
				source: "instagram.com/carddepot412",
				checkedAt: "2026-11-24"
			}
		]
	};
}
// src/ledger/bulkDefaults.ts
function sampleBuyRates() {
	return {
		sample: true,
		hitLineCents: 200,
		hitCashPct: 60,
		hitCreditPct: 70,
		costMethod: "market_value",
		tiers: {
			"pkm-common": {
				id: "pkm-common",
				game: "Pokémon",
				label: "Commons and uncommons",
				unit: "per_1000",
				cashCents: 800,
				creditCents: 1200,
				binPriceCents: 10,
				active: true
			},
			"pkm-holo": {
				id: "pkm-holo",
				game: "Pokémon",
				label: "Holos and reverse holos",
				unit: "per_card",
				cashCents: 2,
				creditCents: 3,
				binPriceCents: 25,
				active: true
			},
			"pkm-ultra": {
				id: "pkm-ultra",
				game: "Pokémon",
				label: "ex, V, GX and full art under the hit line",
				unit: "per_card",
				cashCents: 10,
				creditCents: 15,
				binPriceCents: 100,
				active: true
			},
			"mtg-common": {
				id: "mtg-common",
				game: "Magic",
				label: "Commons and uncommons",
				unit: "per_1000",
				cashCents: 500,
				creditCents: 700,
				binPriceCents: 10,
				active: true
			},
			"sports-base": {
				id: "sports-base",
				game: "Sports",
				label: "Base cards",
				unit: "per_1000",
				cashCents: 300,
				creditCents: 500,
				binPriceCents: 10,
				active: true
			}
		}
	};
}
// src/ledger/types.ts
var LedgerError = class extends Error {
	code;
	constructor(code, message) {
		super(message);
		this.code = code;
		this.name = "LedgerError";
	}
};
// src/ledger/ledger.ts
var DEFAULT_FULFILLMENT = {
	counter: "in_store",
	web: "pickup",
	whatnot: "ship"
};
function emptyLedger() {
	return {
		version: 1,
		seq: 0,
		products: {},
		batches: {},
		stock: {},
		shows: {},
		orders: {},
		returns: {},
		adjustments: [],
		seenExternalIds: {},
		channelHealth: {
			counter: { status: "ok" },
			web: { status: "ok" },
			whatnot: { status: "ok" }
		},
		wants: [],
		marketing: {
			campaigns: {},
			policy: defaultMarketing(),
			optOuts: []
		},
		slabBuyers: {
			wants: {},
			firstLooks: {},
			hours: 24
		},
		log: [],
		comps: {},
		customers: {},
		trades: {},
		grading: {},
		assist: {
			proposals: {},
			audit: [],
			outbox: []
		},
		membership: startingProgram(),
		buyRates: sampleBuyRates(),
		buyLots: {},
		giftCards: {},
		layaways: {},
		consignment: {
			sales: [],
			payouts: []
		},
		policies: samplePolicies(),
		staff: {
			members: {},
			closes: [],
			floatCents: 15e3
		},
		events: {},
		drops: {
			stores: {},
			reports: {},
			notes: {},
			incoming: {},
			watches: {},
			flagLimit: 3,
			officialFeed: null
		}
	};
}
/** Sample policies for gift cards, layaway and consignment, in the range card shops commonly post. Not Card Depot 412's. */
function samplePolicies() {
	return {
		sample: true,
		layawayDepositPct: 20,
		layawayDays: 60,
		layawayMinCents: 5e3,
		layawayCancelFeeCents: 500,
		consignPayoutPct: 80,
		consignDays: 90,
		giftCardMaxCents: 5e4,
		tax: defaultTax()
	};
}
/**
* Pennsylvania's 6% plus Allegheny County's 1%, as the PA Department of Revenue
* lists them. Off until the shop confirms the rate with its accountant.
*/
function defaultMarketing() {
	return {
		capDays: 7,
		sendFrom: 9,
		sendUntil: 20,
		textFooter: "Reply STOP to stop texts.",
		emailFooter: "You're getting this because you signed up at {shop}. Reply UNSUBSCRIBE or use the unsubscribe link to stop. Shop address to be confirmed."
	};
}
function defaultTax() {
	return {
		setUp: false,
		parts: [{
			name: "Pennsylvania",
			bps: 600
		}, {
			name: "Allegheny County",
			bps: 100
		}],
		onShipping: true,
		webOrders: true
	};
}
function taxRateBps(s) {
	const t = s.policies?.tax;
	if (!t?.setUp) return 0;
	return t.parts.reduce((n, p) => n + p.bps, 0);
}
/** Tax on an amount at a rate in basis points, rounded to the cent (half up). */
function taxOn(cents, bps) {
	if (cents <= 0 || bps <= 0) return 0;
	return Math.floor((cents * bps + 5e3) / 1e4);
}
var clone$13 = (v) => structuredClone(v);
function nextId(s, prefix) {
	s.seq += 1;
	return `${prefix}_${s.seq.toString(36).padStart(4, "0")}`;
}
function log(s, at, text) {
	const who = s.staff?.onShift ? s.staff.members[s.staff.onShift]?.name : void 0;
	s.log.unshift(who ? {
		at,
		text,
		by: who
	} : {
		at,
		text
	});
	if (s.log.length > 500) s.log.length = 500;
}
function requireInt(n, what, min = 0) {
	if (!Number.isInteger(n) || n < min) throw new LedgerError("invalid", `${what} must be a whole number of at least ${min}`);
}
function product$1(s, id) {
	const p = s.products[id];
	if (!p) throw new LedgerError("not_found", `No product ${id}`);
	return p;
}
function emptyStock() {
	return {
		available: 0,
		held: {},
		reserved: {},
		inspect: 0,
		damaged: 0
	};
}
/** Batches of a product, oldest first. */
function batchesFor(s, productId) {
	return Object.values(s.batches).filter((b) => b.productId === productId).sort((a, b) => a.receivedAt.localeCompare(b.receivedAt) || a.id.localeCompare(b.id));
}
function findBySkuOrUpc(s, code) {
	const c = code.trim().toLowerCase();
	if (!c) return void 0;
	return Object.values(s.products).find((p) => p.sku.toLowerCase() === c || p.upc && p.upc.toLowerCase() === c || p.card?.cert && p.card.cert.toLowerCase() === c);
}
function addProduct(state, input) {
	const sku = input.sku.trim();
	if (!sku || !input.name.trim()) throw new LedgerError("invalid", "A product needs a SKU and a name");
	requireInt(input.shelfPriceCents, "Shelf price");
	if (findBySkuOrUpc(state, sku) || input.upc && findBySkuOrUpc(state, input.upc)) throw new LedgerError("invalid", `SKU or barcode ${sku} is already in use`);
	const s = clone$13(state);
	const id = nextId(s, "prd");
	s.products[id] = {
		id,
		sku,
		upc: input.upc?.trim() || void 0,
		name: input.name.trim(),
		category: input.category?.trim() || void 0,
		kind: input.kind ?? "sealed",
		shelfPriceCents: input.shelfPriceCents,
		active: true,
		contains: input.contains,
		releaseDate: input.releaseDate,
		description: input.description,
		card: input.card
	};
	if (input.contains) {
		product$1(s, input.contains.productId);
		requireInt(input.contains.qty, "Units per case", 2);
	}
	log(s, input.at, `Added ${s.products[id].name}`);
	return {
		state: s,
		productId: id
	};
}
function setShelfPrice(state, productId, cents, at) {
	requireInt(cents, "Shelf price");
	const s = clone$13(state);
	const p = product$1(s, productId);
	const old = p.shelfPriceCents;
	p.shelfPriceCents = cents;
	log(s, at, `Price of ${p.name} changed from ${fmt(old)} to ${fmt(cents)}`);
	return s;
}
function receiveBatch(state, input) {
	requireInt(input.qty, "Quantity", 1);
	requireInt(input.unitCostCents, "Unit cost");
	const s = clone$13(state);
	const p = product$1(s, input.productId);
	const id = nextId(s, "bat");
	s.batches[id] = {
		id,
		productId: p.id,
		receivedAt: input.at,
		qtyReceived: input.qty,
		unitCostCents: input.unitCostCents,
		supplier: input.supplier?.trim() || void 0,
		reference: input.reference?.trim() || void 0
	};
	s.stock[id] = {
		...emptyStock(),
		available: input.qty
	};
	log(s, input.at, `Received ${input.qty} × ${p.name} at ${fmt(input.unitCostCents)} each`);
	return {
		state: s,
		batchId: id
	};
}
function createShow(state, name, date, at, account) {
	if (!name.trim()) throw new LedgerError("invalid", "A show needs a name");
	const s = clone$13(state);
	const id = nextId(s, "shw");
	s.shows[id] = {
		id,
		name: name.trim(),
		date,
		status: "planned",
		reservations: {},
		account: account?.trim() || void 0
	};
	log(s, at, `Planned show ${name.trim()}`);
	return {
		state: s,
		showId: id
	};
}
function reserveForShow(state, showId, productId, qty, at) {
	requireInt(qty, "Quantity", 1);
	const s = clone$13(state);
	const show = s.shows[showId];
	if (!show) throw new LedgerError("not_found", `No show ${showId}`);
	if (show.status !== "planned") throw new LedgerError("bad_state", `${show.name} has ended`);
	const p = product$1(s, productId);
	const avail = stockOf(s, productId).available;
	if (qty > avail) throw new LedgerError("oversell", `Only ${avail} of ${p.name} available to reserve`);
	let left = qty;
	for (const b of batchesFor(s, productId)) {
		if (left === 0) break;
		const st = s.stock[b.id];
		const take = Math.min(st.available, left);
		if (take === 0) continue;
		st.available -= take;
		st.reserved[showId] = (st.reserved[showId] ?? 0) + take;
		left -= take;
	}
	show.reservations[productId] = (show.reservations[productId] ?? 0) + qty;
	log(s, at, `Reserved ${qty} × ${p.name} for ${show.name}`);
	return s;
}
/**
* End a show. Unsold units go back on sale only where staff confirmed them
* still sealed (count per product); the rest wait in Inspect.
*/
function releaseShow(state, showId, at, confirmedSealed) {
	const s = clone$13(state);
	const show = s.shows[showId];
	if (!show) throw new LedgerError("not_found", `No show ${showId}`);
	if (show.status === "ended") throw new LedgerError("bad_state", `${show.name} has already ended`);
	const left = { ...confirmedSealed };
	let released = 0;
	let toInspect = 0;
	for (const b of Object.values(s.batches).sort((a, c) => a.receivedAt.localeCompare(c.receivedAt))) {
		const st = s.stock[b.id];
		const n = st.reserved[showId] ?? 0;
		if (n === 0) continue;
		const ok = Math.min(n, Math.max(0, left[b.productId] ?? 0));
		left[b.productId] = (left[b.productId] ?? 0) - ok;
		st.available += ok;
		st.inspect += n - ok;
		if (n - ok > 0) s.adjustments.push({
			id: nextId(s, "adj"),
			at,
			batchId: b.id,
			qty: n - ok,
			kind: "show_to_inspect"
		});
		released += ok;
		toInspect += n - ok;
		delete st.reserved[showId];
	}
	show.status = "ended";
	show.endedAt = at;
	log(s, at, `${show.name} ended: ${released} unsold back on sale` + (toInspect ? `, ${toInspect} to Inspect` : ""));
	return s;
}
/**
* Create an order and hold its units. Counter and web orders then wait for a
* payment result from North. Units are taken oldest batch first.
*/
function createOrder(state, input) {
	if (input.externalId && state.seenExternalIds[input.externalId]) return {
		state,
		orderId: state.seenExternalIds[input.externalId],
		duplicate: true
	};
	if (input.lines.length === 0) throw new LedgerError("invalid", "An order needs at least one item");
	const health = state.channelHealth[input.channel];
	if (health?.status === "paused") throw new LedgerError("bad_state", `${input.channel} sales are paused: ${health.reason ?? "sync problem"}`);
	if (input.override && !input.override.reason.trim()) throw new LedgerError("invalid", "An override needs a reason");
	if (input.taxExempt !== void 0 && !input.taxExempt.trim()) throw new LedgerError("invalid", "A sale with no tax needs the certificate or reason");
	const s = clone$13(state);
	if (input.showId && !s.shows[input.showId]) throw new LedgerError("not_found", `No show ${input.showId}`);
	const id = nextId(s, "ord");
	const number = `D${(1e3 + s.seq).toString()}`;
	const lines = [];
	const merged = /* @__PURE__ */ new Map();
	for (const l of input.lines) {
		requireInt(l.qty, "Quantity", 1);
		const prev = merged.get(l.productId);
		if (prev) {
			prev.qty += l.qty;
			prev.discountCents = (prev.discountCents ?? 0) + (l.discountCents ?? 0);
		} else merged.set(l.productId, { ...l });
	}
	for (const l of merged.values()) {
		const p = product$1(s, l.productId);
		const unitPrice = l.unitPriceCents ?? p.shelfPriceCents;
		const discount = l.discountCents ?? 0;
		requireInt(unitPrice, "Price");
		requireInt(discount, "Discount");
		if (discount > unitPrice * l.qty) throw new LedgerError("invalid", `Discount on ${p.name} is more than its price`);
		const allocations = takeUnits(s, p, l.qty, id, input.showId, input.override);
		lines.push({
			productId: p.id,
			qty: l.qty,
			unitPriceCents: unitPrice,
			discountCents: discount,
			allocations
		});
	}
	const order = {
		id,
		number,
		channel: input.channel,
		status: "awaiting_payment",
		createdAt: input.at,
		externalId: input.externalId,
		showId: input.showId,
		memberId: input.memberId,
		customerName: input.customerName,
		fulfillment: input.fulfillment ?? DEFAULT_FULFILLMENT[input.channel],
		lines,
		shippingChargedCents: input.shippingChargedCents ?? 0,
		shippingCostCents: input.shippingCostCents ?? 0,
		channelFeeCents: input.channelFeeCents ?? 0,
		override: input.override,
		note: input.note
	};
	const bps = taxRateBps(s);
	const skipWeb = input.channel === "web" && !s.policies.tax.webOrders;
	if (input.channel !== "whatnot" && bps > 0 && !skipWeb) {
		if (input.taxExempt) order.taxExempt = input.taxExempt.trim();
		else {
			const taxedLines = order.lines.filter((l) => !s.products[l.productId]?.noTax).reduce((n, l) => n + l.unitPriceCents * l.qty - l.discountCents, 0);
			const taxable = taxedLines + (s.policies.tax.onShipping && taxedLines > 0 ? order.shippingChargedCents : 0);
			if (taxable > 0) {
				order.taxBps = bps;
				order.taxCents = taxOn(taxable, bps);
			}
		}
	}
	s.orders[id] = order;
	if (input.externalId) s.seenExternalIds[input.externalId] = id;
	log(s, input.at, `Order ${number} (${input.channel}) opened for ${fmt(orderTotal(order))}` + (input.override ? `, override: ${input.override.reason}` : ""));
	return {
		state: s,
		orderId: id,
		duplicate: false
	};
}
function takeUnits(s, p, qty, orderId, showId, override) {
	const batches = batchesFor(s, p.id);
	const fromShow = showId ? batches.reduce((n, b) => n + (s.stock[b.id].reserved[showId] ?? 0), 0) : 0;
	const available = batches.reduce((n, b) => n + s.stock[b.id].available, 0);
	const otherReserved = batches.reduce((n, b) => n + Object.entries(s.stock[b.id].reserved).filter(([k]) => k !== showId).reduce((m, [, v]) => m + v, 0), 0);
	if (qty > fromShow + available + (override ? otherReserved : 0)) {
		const hint = !override && otherReserved > 0 ? ` (${otherReserved} more are reserved for a show)` : "";
		throw new LedgerError("oversell", `Only ${fromShow + available} of ${p.name} can be sold${hint}`);
	}
	const allocations = [];
	let left = qty;
	const pull = (b, from, key) => {
		if (left === 0) return;
		const st = s.stock[b.id];
		const have = from === "available" ? st.available : st.reserved[key] ?? 0;
		const take = Math.min(have, left);
		if (take === 0) return;
		if (from === "available") st.available -= take;
		else {
			st.reserved[key] -= take;
			if (st.reserved[key] === 0) delete st.reserved[key];
		}
		st.held[orderId] = (st.held[orderId] ?? 0) + take;
		allocations.push({
			batchId: b.id,
			qty: take,
			unitCostCents: b.unitCostCents,
			from,
			showId: key
		});
		left -= take;
	};
	if (showId) for (const b of batches) pull(b, "reserved", showId);
	for (const b of batches) pull(b, "available");
	if (override) {
		for (const b of batches) for (const key of Object.keys(s.stock[b.id].reserved)) if (key !== showId) pull(b, "reserved", key);
	}
	return allocations;
}
/** North (or another processor) approved the payment: the held units are sold. */
function recordPayment(state, orderId, payment) {
	const s = clone$13(state);
	const o = s.orders[orderId];
	if (!o) throw new LedgerError("not_found", `No order ${orderId}`);
	if (o.status === "paid") {
		if (payment.transactionId && o.payment?.transactionId === payment.transactionId) return state;
		throw new LedgerError("bad_state", `Order ${o.number} is already paid`);
	}
	if (o.status === "cancelled") throw new LedgerError("bad_state", `Order ${o.number} was cancelled`);
	requireInt(payment.amountCents, "Payment amount");
	requireInt(payment.tipCents, "Tip");
	for (const t of payment.tenders ?? []) requireInt(t.cents, "Tender", 1);
	const due = orderTotal(o);
	const covered = payment.amountCents + (payment.tenders ?? []).reduce((n, t) => n + t.cents, 0) - payment.tipCents;
	if (covered !== due) throw new LedgerError("invalid", `Payment of ${fmt(covered)} doesn't match order ${o.number} total ${fmt(due)}`);
	for (const st of Object.values(s.stock)) delete st.held[orderId];
	o.status = "paid";
	o.paidAt = payment.at;
	o.fulfillmentStatus = o.fulfillment === "in_store" ? "done" : o.fulfillment === "pickup" ? "preparing" : "to_pack";
	if (o.lines.every((l) => s.products[l.productId]?.ticketFor)) o.fulfillmentStatus = "done";
	o.payment = { ...payment };
	delete o.layawayId;
	for (const l of o.lines) {
		const c = s.products[l.productId]?.consignment;
		if (!c) continue;
		const sale = l.unitPriceCents * l.qty - l.discountCents;
		s.consignment.sales.push({
			id: nextId(s, "csl"),
			consignorId: c.consignorId,
			orderId: o.id,
			productId: l.productId,
			qty: l.qty,
			saleCents: sale,
			owedCents: Math.round(sale * c.payoutPct / 100),
			at: payment.at
		});
	}
	log(s, payment.at, `Order ${o.number} paid ${fmt(payment.amountCents)} via ${payment.processor}${payment.tenders?.length ? ` plus ${payment.tenders.map((t) => `${fmt(t.cents)} ${t.kind}`).join(", ")}` : ""}`);
	return s;
}
/** A decline, a walk-away or a staff cancel: held units go back where they came from. */
function cancelOrder(state, orderId, at, reason = "cancelled") {
	const s = clone$13(state);
	const o = s.orders[orderId];
	if (!o) throw new LedgerError("not_found", `No order ${orderId}`);
	if (o.status !== "awaiting_payment") throw new LedgerError("bad_state", `Order ${o.number} can't be cancelled now`);
	for (const line of o.lines) for (const a of line.allocations) {
		const st = s.stock[a.batchId];
		st.held[orderId] = (st.held[orderId] ?? 0) - a.qty;
		if (st.held[orderId] <= 0) delete st.held[orderId];
		if (a.from === "reserved" && a.showId && s.shows[a.showId]?.status === "planned") st.reserved[a.showId] = (st.reserved[a.showId] ?? 0) + a.qty;
		else st.available += a.qty;
	}
	o.status = "cancelled";
	log(s, at, `Order ${o.number} ${reason}; units back on sale`);
	return s;
}
/** Record the processing fee once it is known (from North reporting or a deposit match). */
function setPaymentFee(state, orderId, feeCents, at) {
	requireInt(feeCents, "Fee");
	const s = clone$13(state);
	const o = s.orders[orderId];
	if (!o?.payment) throw new LedgerError("bad_state", "That order has no payment yet");
	o.payment.feeCents = feeCents;
	log(s, at, `Fee for order ${o.number} set to ${fmt(feeCents)}`);
	return s;
}
/** Units sold on this order and not yet returned, by product. */
function returnableQty(s, orderId) {
	const o = s.orders[orderId];
	const out = {};
	if (!o || o.status !== "paid") return out;
	for (const l of o.lines) out[l.productId] = (out[l.productId] ?? 0) + l.qty;
	for (const r of Object.values(s.returns)) {
		if (r.orderId !== orderId) continue;
		for (const l of r.lines) out[l.productId] -= l.qty;
	}
	return out;
}
/**
* Take units back. They come back at the cost of the batch they left, newest
* allocation first, and wait in Inspect until staff check them.
*/
function recordReturn(state, input) {
	if (input.externalId && state.seenExternalIds[input.externalId]) return {
		state,
		returnId: state.seenExternalIds[input.externalId],
		duplicate: true
	};
	const s = clone$13(state);
	const o = s.orders[input.orderId];
	if (!o) throw new LedgerError("not_found", `No order ${input.orderId}`);
	if (o.status !== "paid") throw new LedgerError("bad_state", `Order ${o.number} isn't paid, so cancel it instead`);
	const left = returnableQty(s, o.id);
	const id = nextId(s, "ret");
	const lines = [];
	const used = /* @__PURE__ */ new Map();
	for (const r of Object.values(s.returns)) {
		if (r.orderId !== o.id) continue;
		for (const l of r.lines) for (const a of l.allocations) used.set(`${l.productId}|${a.batchId}`, (used.get(`${l.productId}|${a.batchId}`) ?? 0) + a.qty);
	}
	for (const rl of input.lines) {
		requireInt(rl.qty, "Quantity", 1);
		const p = product$1(s, rl.productId);
		if ((left[p.id] ?? 0) < rl.qty) throw new LedgerError("already_returned", `Only ${left[p.id] ?? 0} of ${p.name} on order ${o.number} can still be returned`);
		left[p.id] -= rl.qty;
		const line = o.lines.find((l) => l.productId === p.id);
		const netPerUnit = Math.round((line.unitPriceCents * line.qty - line.discountCents) / line.qty);
		const refund = rl.refundCents ?? netPerUnit * rl.qty;
		requireInt(refund, "Refund");
		const allocations = [];
		let need = rl.qty;
		for (const a of [...line.allocations].reverse()) {
			if (need === 0) break;
			const key = `${p.id}|${a.batchId}`;
			const free = a.qty - (used.get(key) ?? 0);
			const take = Math.min(free, need);
			if (take <= 0) continue;
			used.set(key, (used.get(key) ?? 0) + take);
			s.stock[a.batchId].inspect += take;
			allocations.push({
				...a,
				qty: take
			});
			need -= take;
		}
		const taxBack = o.taxCents && o.taxBps && !p.noTax ? taxOn(refund, o.taxBps) : 0;
		lines.push(taxBack ? {
			productId: p.id,
			qty: rl.qty,
			refundCents: refund,
			taxRefundCents: taxBack,
			allocations
		} : {
			productId: p.id,
			qty: rl.qty,
			refundCents: refund,
			allocations
		});
		const sold = s.consignment.sales.filter((x) => x.orderId === o.id && x.productId === p.id);
		if (sold.length) {
			const owedEach = sold.reduce((n, x) => n + x.owedCents, 0) / Math.max(1, sold.reduce((n, x) => n + x.qty, 0));
			s.consignment.sales.push({
				id: nextId(s, "csl"),
				consignorId: sold[0].consignorId,
				orderId: o.id,
				productId: p.id,
				qty: -rl.qty,
				saleCents: -refund,
				owedCents: -Math.round(owedEach * rl.qty),
				at: input.at,
				reversal: true
			});
		}
	}
	const ret = {
		id,
		orderId: o.id,
		at: input.at,
		externalId: input.externalId,
		lines,
		refundTransactionId: input.refundTransactionId,
		feeRefundCents: input.feeRefundCents ?? 0,
		reason: input.reason
	};
	s.returns[id] = ret;
	if (input.externalId) s.seenExternalIds[input.externalId] = id;
	const units = lines.reduce((n, l) => n + l.qty, 0);
	log(s, input.at, `Return on order ${o.number}: ${units} unit(s) to Inspect, refund ${fmt(returnTotal(ret))}`);
	return {
		state: s,
		returnId: id,
		duplicate: false
	};
}
/** A shelf count. Missing units come off the oldest batch; found units go to the newest. */
function recordCount(state, productId, countedAvailable, at, note) {
	requireInt(countedAvailable, "Count");
	const s = clone$13(state);
	const p = product$1(s, productId);
	const batches = batchesFor(s, productId);
	let diff = countedAvailable - batches.reduce((n, b) => n + s.stock[b.id].available, 0);
	if (diff === 0) {
		log(s, at, `Counted ${p.name}: ${countedAvailable}, matches`);
		return s;
	}
	if (batches.length === 0) throw new LedgerError("invalid", `${p.name} has no batches; receive it first`);
	if (diff > 0) {
		const b = batches[batches.length - 1];
		s.stock[b.id].available += diff;
		s.adjustments.push({
			id: nextId(s, "adj"),
			at,
			batchId: b.id,
			qty: diff,
			kind: "count_found",
			note
		});
	} else {
		let missing = -diff;
		for (const b of batches) {
			const st = s.stock[b.id];
			const take = Math.min(st.available, missing);
			if (take === 0) continue;
			st.available -= take;
			missing -= take;
			s.adjustments.push({
				id: nextId(s, "adj"),
				at,
				batchId: b.id,
				qty: take,
				kind: "count_missing",
				note
			});
		}
	}
	log(s, at, `Counted ${p.name}: ${countedAvailable} on shelf, ${diff > 0 ? "+" : ""}${diff} vs the ledger`);
	return s;
}
function markReady(state, orderId, at) {
	const s = clone$13(state);
	const o = s.orders[orderId];
	if (!o || o.fulfillment !== "pickup" || o.fulfillmentStatus !== "preparing") throw new LedgerError("bad_state", "That order isn't a pickup waiting to be pulled");
	o.fulfillmentStatus = "ready";
	o.readyAt = at;
	log(s, at, `Order ${o.number} ready for pickup; customer told it's ready`);
	return s;
}
function addWant(state, input) {
	if (!input.contact.trim()) throw new LedgerError("invalid", "A want list entry needs a way to reach the collector");
	if (!input.productId && !input.text?.trim()) throw new LedgerError("invalid", "Say what they want");
	const s = clone$13(state);
	if (input.productId) product$1(s, input.productId);
	s.wants.push({
		id: nextId(s, "wnt"),
		at: input.at,
		contact: input.contact.trim(),
		productId: input.productId,
		text: input.text?.trim() || void 0
	});
	return s;
}
function stockOf(s, productId) {
	const out = {
		available: 0,
		held: 0,
		reserved: 0,
		inspect: 0,
		damaged: 0
	};
	for (const b of batchesFor(s, productId)) {
		const st = s.stock[b.id];
		out.available += st.available;
		out.held += Object.values(st.held).reduce((a, n) => a + n, 0);
		out.reserved += Object.values(st.reserved).reduce((a, n) => a + n, 0);
		out.inspect += st.inspect;
		out.damaged += st.damaged;
	}
	return out;
}
function orderSubtotal(o) {
	return o.lines.reduce((n, l) => n + l.unitPriceCents * l.qty - l.discountCents, 0);
}
function orderTotal(o) {
	return orderSubtotal(o) + o.shippingChargedCents + (o.taxCents ?? 0);
}
/** What the customer gets back on a return, tax included. */
function returnTotal(r) {
	return r.lines.reduce((n, l) => n + l.refundCents + (l.taxRefundCents ?? 0), 0);
}
function fmt(cents) {
	return `${cents < 0 ? "-" : ""}$${(Math.abs(cents) / 100).toLocaleString("en-US", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2
	})}`;
}
// src/ledger/customers.ts
var clone$12 = (v) => structuredClone(v);
function customer(s, id) {
	const c = s.customers[id];
	if (!c) throw new LedgerError("not_found", "No such customer");
	return c;
}
function addCustomer(state, input) {
	if (!input.name.trim()) throw new LedgerError("invalid", "A customer needs a name");
	const s = clone$12(state);
	const id = nextId(s, "cus");
	s.customers[id] = {
		id,
		name: input.name.trim(),
		contact: input.contact?.trim() || void 0,
		member: !!input.member,
		memberSince: input.member ? input.at : void 0,
		visits: [],
		creditCents: 0
	};
	log(s, input.at, `Added customer ${s.customers[id].name}${input.member ? " as a lounge member" : ""}`);
	return {
		state: s,
		customerId: id
	};
}
/** A lounge check-in. Members only; one per day. */
function checkIn(state, id, at) {
	const s = clone$12(state);
	const c = customer(s, id);
	if (!c.member) throw new LedgerError("bad_state", `${c.name} isn't a lounge member yet`);
	const day = at.slice(0, 10);
	if (c.visits.some((v) => v.slice(0, 10) === day)) throw new LedgerError("bad_state", `${c.name} already checked in today`);
	c.visits.unshift(at);
	log(s, at, `${c.name} checked in to the lounge`);
	return s;
}
function adjustCredit(state, id, cents, at, reason) {
	if (!Number.isInteger(cents)) throw new LedgerError("invalid", "Credit must be whole cents");
	const s = clone$12(state);
	const c = customer(s, id);
	if (c.creditCents + cents < 0) throw new LedgerError("bad_state", `${c.name} only has ${(c.creditCents / 100).toFixed(2)} in credit`);
	c.creditCents += cents;
	log(s, at, `${cents >= 0 ? "Added" : "Used"} ${(Math.abs(cents) / 100).toFixed(2)} store credit for ${c.name}: ${reason}`);
	return s;
}
function customerStats(s, id) {
	const mine = Object.values(s.orders).filter((o) => o.memberId === id && o.status === "paid");
	const spent = mine.reduce((n, o) => n + orderSubtotal(o), 0);
	const c = s.customers[id];
	const dates = [...mine.map((o) => o.paidAt ?? o.createdAt), ...c?.visits ?? []].sort();
	return {
		orders: mine.length,
		spentCents: spent,
		points: Math.floor(spent / 100),
		lastSeen: dates[dates.length - 1]
	};
}
function checkedInToday(s, at = (/* @__PURE__ */ new Date()).toISOString()) {
	const day = at.slice(0, 10);
	return Object.values(s.customers).filter((c) => c.visits.some((v) => v.slice(0, 10) === day));
}
// src/ledger/membership.ts
var clone$11 = (v) => structuredClone(v);
/** Plan fields shown to staff, with their labels, in order. */
var PLAN_FIELDS = [
	{
		key: "priceCents",
		label: "Price"
	},
	{
		key: "billing",
		label: "Billing"
	},
	{
		key: "sealedPct",
		label: "Off sealed"
	},
	{
		key: "singlesPct",
		label: "Off singles and slabs"
	},
	{
		key: "pointsPerDollar",
		label: "Points per dollar"
	},
	{
		key: "earlyAccessHours",
		label: "Early access to drops"
	},
	{
		key: "loungeAccess",
		label: "Lounge access"
	},
	{
		key: "memberEvents",
		label: "Member-only events"
	}
];
/** Settings still waiting on the shop: every null plan field plus program-level blanks. */
function missingSettings(m) {
	const out = [];
	if (!m.name) out.push("Program name");
	if (!m.howToJoin) out.push("How people join");
	if (m.rewardPoints == null || m.rewardCents == null) out.push("Points reward");
	for (const p of Object.values(m.plans).filter((x) => x.active)) {
		for (const f of PLAN_FIELDS) if (p[f.key] == null) out.push(`${p.name}: ${f.label.toLowerCase()}`);
		for (const k of p.sampleFields) out.push(`${p.name}: ${PLAN_FIELDS.find((f) => f.key === k)?.label.toLowerCase() ?? k} (sample now)`);
	}
	return out;
}
function plan(s, id) {
	const p = s.membership.plans[id];
	if (!p) throw new LedgerError("not_found", "No such plan");
	return p;
}
function cust$1(s, id) {
	const c = s.customers[id];
	if (!c) throw new LedgerError("not_found", "No such customer");
	return c;
}
/** The date a plan renews after `from`, or undefined when it doesn't renew or billing isn't set. */
function nextRenewal(billing, from) {
	if (billing !== "monthly" && billing !== "yearly") return void 0;
	const d = /* @__PURE__ */ new Date(`${from.slice(0, 10)}T12:00:00Z`);
	const day = d.getUTCDate();
	if (billing === "monthly") d.setUTCMonth(d.getUTCMonth() + 1, 1);
	else d.setUTCFullYear(d.getUTCFullYear() + 1, d.getUTCMonth(), 1);
	const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
	d.setUTCDate(Math.min(day, last));
	return d.toISOString().slice(0, 10);
}
/** Put a customer on a plan. Makes them a member and sets the renewal date if the plan renews. */
function enroll(state, customerId, planId, at) {
	const s = clone$11(state);
	const c = cust$1(s, customerId);
	const p = plan(s, planId);
	if (!p.active) throw new LedgerError("bad_state", `${p.name} isn't offered right now`);
	c.member = true;
	c.memberSince ??= at;
	c.planId = planId;
	c.renewsOn = nextRenewal(p.billing, at);
	log(s, at, `${c.name} joined ${p.name}${c.renewsOn ? `, renews ${c.renewsOn}` : ""}`);
	return s;
}
/** The plan a customer is on. Members from before plans existed count as the first active plan. */
function planOf(s, c) {
	if (!c?.member) return void 0;
	if (c.planId && s.membership.plans[c.planId]) return s.membership.plans[c.planId];
	return Object.values(s.membership.plans).find((p) => p.active);
}
/** Active, due within `days`, lapsed (past the renewal date), or not a member. */
function memberStatus(_s, c, today, days = 14) {
	if (!c?.member) return "none";
	if (!c.renewsOn) return "active";
	const t = today.slice(0, 10);
	if (c.renewsOn < t) return "lapsed";
	const soon = /* @__PURE__ */ new Date(`${t}T12:00:00Z`);
	soon.setUTCDate(soon.getUTCDate() + days);
	return c.renewsOn <= soon.toISOString().slice(0, 10) ? "due" : "active";
}
/** Members to renew in the next `days`, and those already lapsed, soonest first. */
function renewalsDue(s, today, days = 14) {
	return Object.values(s.customers).map((c) => ({
		c,
		status: memberStatus(s, c, today, days)
	})).filter((x) => x.status === "due" || x.status === "lapsed").sort((a, b) => (a.c.renewsOn ?? "").localeCompare(b.c.renewsOn ?? ""));
}
/** The first plan on offer, used for a walk-in who shows a member card but isn't picked as a customer. */
var defaultPlan = (s) => Object.values(s.membership.plans).find((p) => p.active);
/** Points earned, used and left. Plans without a points rate earn nothing. */
function pointsOf(s, customerId) {
	const c = s.customers[customerId];
	const rate = planOf(s, c)?.pointsPerDollar ?? 0;
	const st = customerStats(s, customerId);
	const earned = Math.floor(st.spentCents / 100 * rate);
	const used = c?.pointsRedeemed ?? 0;
	const m = s.membership;
	const left = Math.max(0, earned - used);
	return {
		earned,
		used,
		left,
		rewardsReady: m.rewardPoints && m.rewardCents ? Math.floor(left / m.rewardPoints) : 0,
		rate
	};
}
/** A one-paragraph summary for assistants and read-aloud. */
function membershipSummary(s, today) {
	const members = Object.values(s.customers).filter((c) => c.member);
	const due = renewalsDue(s, today);
	const lapsed = due.filter((x) => x.status === "lapsed").length;
	const missing = missingSettings(s.membership).length;
	const parts = [`${members.length} member${members.length === 1 ? "" : "s"}`];
	if (due.length - lapsed) parts.push(`${due.length - lapsed} due to renew in two weeks`);
	if (lapsed) parts.push(`${lapsed} lapsed`);
	parts.push(missing ? `${missing} program setting${missing === 1 ? "" : "s"} still waiting on the shop` : "all program settings filled in");
	return `${parts.join(", ")}.`;
}
/** Staff set or clear a member's renewal date by hand, e.g. when moving the shop's current member list over. */
function setRenewal(state, customerId, date, at) {
	if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new LedgerError("invalid", "Renewal date must look like 2026-12-31");
	const s = clone$11(state);
	const c = cust$1(s, customerId);
	if (!c.member) throw new LedgerError("bad_state", `${c.name} isn't a member`);
	c.renewsOn = date || void 0;
	log(s, at, date ? `${c.name} renews ${date}` : `Cleared ${c.name}'s renewal date`);
	return s;
}
// src/ledger/events.ts
var clone$10 = (v) => structuredClone(v);
var ev = (s, id) => {
	const e = s.events?.[id];
	if (!e) throw new LedgerError("not_found", `No event ${id}`);
	return e;
};
var DEFAULT_PRIZES = {
	poolCents: 0,
	splitPct: [
		40,
		30,
		20,
		10
	],
	perPlayerCents: 0
};
/** Set up an event and its seats. */
function createEvent(state, input) {
	if (!input.name.trim()) throw new LedgerError("invalid", "The event needs a name");
	if (!Number.isInteger(input.seats) || input.seats < 2 || input.seats > 512) throw new LedgerError("invalid", "Seats should be between 2 and 512");
	if (!Number.isInteger(input.feeCents) || input.feeCents < 0) throw new LedgerError("invalid", "Entry fee should be $0 or more");
	if (input.memberFeeCents !== void 0 && (input.memberFeeCents < 0 || input.memberFeeCents > input.feeCents)) throw new LedgerError("invalid", "The member price can't be more than the entry fee");
	if (input.kit) {
		if (!state.products[input.kit.productId]) throw new LedgerError("not_found", "Pick the kit from stock");
		if (!Number.isInteger(input.kit.qty) || input.kit.qty < 1) throw new LedgerError("invalid", "Kits per player should be 1 or more");
	}
	checkPrizes(input.prizes ?? DEFAULT_PRIZES);
	let s = clone$10(state);
	s.events ??= {};
	const id = nextId(s, "evt");
	const number = `E${1e3 + Object.keys(s.events).length + 1}`;
	const prod = addProduct(s, {
		sku: `EVT-${number}`,
		name: `Entry: ${input.name.trim()}`,
		category: "Event entry",
		kind: "sealed",
		shelfPriceCents: input.feeCents,
		description: `${input.game} · ${input.startsAt.slice(0, 10)}`,
		at: input.at
	});
	s = prod.state;
	s.products[prod.productId].ticketFor = id;
	if (input.taxEntry === false) s.products[prod.productId].noTax = true;
	s = receiveBatch(s, {
		productId: prod.productId,
		qty: input.seats,
		unitCostCents: 0,
		at: input.at,
		supplier: "Event seats"
	}).state;
	s.events[id] = {
		id,
		number,
		name: input.name.trim(),
		game: input.game.trim() || "Other",
		format: input.format,
		startsAt: input.startsAt,
		seats: input.seats,
		feeCents: input.feeCents,
		memberFeeCents: input.memberFeeCents,
		ticketProductId: prod.productId,
		kit: input.kit,
		taxEntry: input.taxEntry !== false,
		status: "planned",
		entries: [],
		rounds: [],
		prizes: input.prizes ?? DEFAULT_PRIZES,
		createdAt: input.at,
		note: input.note
	};
	log(s, input.at, `Event ${number} set up: ${input.name}, ${input.seats} seats at ${fmt(input.feeCents)}`);
	return {
		state: s,
		eventId: id
	};
}
function checkPrizes(p) {
	if (!Number.isInteger(p.poolCents) || p.poolCents < 0 || !Number.isInteger(p.perPlayerCents) || p.perPlayerCents < 0) throw new LedgerError("invalid", "Prizes should be $0 or more");
	if (p.splitPct.some((x) => x < 0) || p.splitPct.reduce((n, x) => n + x, 0) > 100) throw new LedgerError("invalid", "The prize split adds up to more than 100%");
}
function entryStatus(s, e) {
	if (e.cancelled) return "cancelled";
	if (e.waitlist || !e.orderId) return "waitlist";
	const o = s.orders[e.orderId];
	if (!o || o.status === "cancelled") return "cancelled";
	return o.status === "paid" ? "paid" : "pending";
}
function seatsLeft(s, e) {
	return stockOf(s, e.ticketProductId).available;
}
/** People with a paid seat, in sign-up order. */
function players(s, e) {
	return e.entries.filter((x) => entryStatus(s, x) === "paid");
}
function feeFor(s, e, customerId, today) {
	if (e.memberFeeCents === void 0 || !customerId) return e.feeCents;
	const st = memberStatus(s, s.customers[customerId], today);
	return st === "active" || st === "due" ? e.memberFeeCents : e.feeCents;
}
/**
* Hold a seat with an order that waits for payment, or put them on the
* waitlist when it's full. A $0 seat is paid straight away.
*/
function registerEntry(state, input) {
	const name = (input.customerId ? state.customers[input.customerId]?.name : void 0) ?? input.name.trim();
	if (!name) throw new LedgerError("invalid", "Who is the seat for?");
	const e0 = ev(state, input.eventId);
	if (e0.status !== "planned" && e0.status !== "running") throw new LedgerError("bad_state", `${e0.name} is over`);
	if (input.customerId && e0.entries.some((x) => x.customerId === input.customerId && entryStatus(state, x) !== "cancelled")) throw new LedgerError("invalid", `${name} already has a seat or a waitlist spot`);
	let s = clone$10(state);
	const entryId = nextId(s, "ent");
	if (seatsLeft(s, e0) === 0) {
		s.events[e0.id].entries.push({
			id: entryId,
			name,
			customerId: input.customerId,
			at: input.at,
			waitlist: true
		});
		log(s, input.at, `${name} is on the waitlist for ${e0.name}`);
		return {
			state: s,
			entryId
		};
	}
	const r = seatOrder(s, e0, name, input.customerId, input.channel, input.at);
	s = r.state;
	s.events[e0.id].entries.push({
		id: entryId,
		name,
		customerId: input.customerId,
		orderId: r.orderId,
		at: input.at
	});
	return {
		state: s,
		entryId,
		orderId: r.orderId
	};
}
function seatOrder(s, e, name, customerId, channel, at) {
	const fee = feeFor(s, e, customerId, at);
	const r = createOrder(s, {
		channel,
		at,
		fulfillment: channel === "web" ? "pickup" : "in_store",
		customerName: name,
		memberId: customerId,
		note: `Seat at ${e.name}`,
		lines: [{
			productId: e.ticketProductId,
			qty: 1,
			discountCents: e.feeCents - fee
		}]
	});
	let st = r.state;
	if (fee === 0) st = recordPayment(st, r.orderId, {
		processor: "cash",
		amountCents: 0,
		tipCents: 0,
		at
	});
	return {
		state: st,
		orderId: r.orderId
	};
}
function setCheckedIn(state, eventId, entryId, on, at) {
	const e0 = ev(state, eventId);
	const en = e0.entries.find((x) => x.id === entryId);
	if (!en || entryStatus(state, en) !== "paid") throw new LedgerError("bad_state", "Only people with a paid seat check in");
	if (!on && e0.rounds.length > 0) throw new LedgerError("bad_state", "The event has started. Drop the player instead.");
	const s = clone$10(state);
	s.events[eventId].entries.find((x) => x.id === entryId).checkedIn = on;
	log(s, at, `${en.name} ${on ? "checked in" : "not checked in"} at ${e0.name}`);
	return s;
}
var active = (s, e) => players(s, e).filter((x) => x.checkedIn && !x.dropped);
function suggestedRounds(n) {
	return n < 2 ? 0 : Math.max(1, Math.ceil(Math.log2(n)));
}
/** Start: take the kits out of stock, settle the rounds, pair round one. */
function startEvent(state, eventId, at) {
	const e0 = ev(state, eventId);
	if (e0.status !== "planned") throw new LedgerError("bad_state", `${e0.name} has already started`);
	const here = active(state, e0);
	if (here.length < 2) throw new LedgerError("invalid", "Check in at least 2 players first");
	const s = clone$10(state);
	const e = s.events[eventId];
	if (e.kit) {
		const need = here.length * e.kit.qty;
		const have = stockOf(s, e.kit.productId).available;
		if (have < need) throw new LedgerError("oversell", `Only ${have} of ${s.products[e.kit.productId].name} on hand for ${need} kits`);
		let left = need;
		let cost = 0;
		for (const b of batchesFor(s, e.kit.productId)) {
			const take = Math.min(left, s.stock[b.id].available);
			if (!take) continue;
			s.stock[b.id].available -= take;
			cost += take * b.unitCostCents;
			left -= take;
			s.adjustments.push({
				id: nextId(s, "adj"),
				at,
				batchId: b.id,
				qty: take,
				kind: "event_kit",
				note: e.name
			});
			if (!left) break;
		}
		e.kitsUsed = {
			qty: need,
			costCents: cost
		};
	}
	e.status = "running";
	e.roundsPlanned ??= e.format === "swiss" ? suggestedRounds(here.length) : 0;
	if (e.format === "swiss") e.rounds.push(pairRound(s, e, 1));
	log(s, at, `${e.name} started with ${here.length} players${e.kit ? `, ${e.kitsUsed.qty} kits used (${fmt(e.kitsUsed.costCents)} at cost)` : ""}`);
	return s;
}
/** A small seeded shuffle so round one is random but the same every time for the same event. */
function seeded(seed) {
	let h = 2166136261;
	for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
	return () => {
		h ^= h << 13;
		h >>>= 0;
		h ^= h >>> 17;
		h ^= h << 5;
		h >>>= 0;
		return h / 4294967296;
	};
}
function opponents(e, id) {
	const out = [];
	for (const r of e.rounds) for (const p of r.pairings) {
		if (p.a === id && p.b) out.push(p.b);
		if (p.b === id) out.push(p.a);
	}
	return out;
}
var hadBye = (e, id) => e.rounds.some((r) => r.pairings.some((p) => p.a === id && !p.b));
/** Swiss: pair players on the same points, never the same two twice if it can be helped, a bye to the lowest player who hasn't had one. */
function pairRound(s, e, n) {
	const ids = active(s, e).map((x) => x.id);
	let order;
	if (n === 1) {
		const rnd = seeded(`${e.id}:${e.entries.length}`);
		order = [...ids];
		for (let i = order.length - 1; i > 0; i--) {
			const j = Math.floor(rnd() * (i + 1));
			[order[i], order[j]] = [order[j], order[i]];
		}
	} else {
		const rank = new Map(standings(s, e).map((r, i) => [r.entryId, i]));
		order = [...ids].sort((a, b) => (rank.get(a) ?? 99) - (rank.get(b) ?? 99));
	}
	const pairings = [];
	let bye;
	if (order.length % 2 === 1) {
		bye = [...order].reverse().find((id) => !hadBye(e, id)) ?? order[order.length - 1];
		order = order.filter((id) => id !== bye);
	}
	const played = new Map(order.map((id) => [id, new Set(opponents(e, id))]));
	const solve = (left) => {
		if (left.length === 0) return [];
		const [first, ...rest] = left;
		for (let i = 0; i < rest.length; i++) {
			if (played.get(first).has(rest[i])) continue;
			const r = solve([...rest.slice(0, i), ...rest.slice(i + 1)]);
			if (r) return [[first, rest[i]], ...r];
		}
		return null;
	};
	((order.length <= 64 ? solve(order) : null) ?? order.reduce((acc, id, i) => i % 2 === 0 ? [...acc, [id, order[i + 1]]] : acc, [])).forEach(([a, b], i) => pairings.push({
		table: i + 1,
		a,
		b
	}));
	if (bye) pairings.push({
		table: pairings.length + 1,
		a: bye,
		result: "a"
	});
	return {
		n,
		pairings
	};
}
function recordResult(state, eventId, round, table, result, at) {
	const e0 = ev(state, eventId);
	if (e0.status !== "running") throw new LedgerError("bad_state", `${e0.name} isn't running`);
	const r = e0.rounds.find((x) => x.n === round);
	if (!r) throw new LedgerError("not_found", `No round ${round}`);
	if (round !== e0.rounds.length) throw new LedgerError("bad_state", "Only the current round can change");
	const p = r.pairings.find((x) => x.table === table);
	if (!p) throw new LedgerError("not_found", `No table ${table}`);
	if (!p.b) throw new LedgerError("bad_state", "A bye is already a win");
	const s = clone$10(state);
	const mine = s.events[eventId].rounds.find((x) => x.n === round).pairings.find((x) => x.table === table);
	mine.result = result;
	const name = (id) => e0.entries.find((x) => x.id === id)?.name ?? "";
	log(s, at, `${e0.name} round ${round}, table ${table}: ${result === "draw" ? "draw" : result ? `${name(result === "a" ? p.a : p.b)} won` : "result cleared"}`);
	return s;
}
function roundDone(e) {
	const r = e.rounds[e.rounds.length - 1];
	return !!r && r.pairings.every((p) => p.result);
}
function nextRound(state, eventId, at) {
	const e0 = ev(state, eventId);
	if (e0.status !== "running" || e0.format !== "swiss") throw new LedgerError("bad_state", `${e0.name} has no rounds to pair`);
	if (!roundDone(e0)) throw new LedgerError("invalid", "Enter every result for this round first");
	if (e0.rounds.length >= (e0.roundsPlanned ?? 0)) throw new LedgerError("bad_state", "That was the last round. Finish the event.");
	if (active(state, e0).length < 2) throw new LedgerError("invalid", "Fewer than 2 players are left");
	const s = clone$10(state);
	const e = s.events[eventId];
	e.rounds.push(pairRound(s, e, e.rounds.length + 1));
	log(s, at, `${e.name} round ${e.rounds.length} paired`);
	return s;
}
var FLOOR = 1 / 3;
/** Standings from finished tables: points, then opponents' win rate, then name. */
function standings(s, e) {
	const ps = players(s, e).filter((x) => x.checkedIn);
	const rec = new Map(ps.map((p) => [p.id, {
		w: 0,
		l: 0,
		d: 0,
		rounds: 0,
		opps: []
	}]));
	for (const r of e.rounds) for (const p of r.pairings) {
		if (!p.result) continue;
		const a = rec.get(p.a);
		const b = p.b ? rec.get(p.b) : void 0;
		if (a) a.rounds += 1;
		if (b) b.rounds += 1;
		if (!p.b) {
			if (a) a.w += 1;
			continue;
		}
		a?.opps.push(p.b);
		b?.opps.push(p.a);
		if (p.result === "draw") {
			if (a) a.d += 1;
			if (b) b.d += 1;
		} else if (p.result === "a") {
			if (a) a.w += 1;
			if (b) b.l += 1;
		} else {
			if (b) b.w += 1;
			if (a) a.l += 1;
		}
	}
	const mwp = (id) => {
		const x = rec.get(id);
		if (!x || x.rounds === 0) return FLOOR;
		return Math.max(FLOOR, (x.w * 3 + x.d) / (x.rounds * 3));
	};
	return ps.map((p) => {
		const x = rec.get(p.id);
		const omw = x.opps.length ? x.opps.reduce((n, o) => n + mwp(o), 0) / x.opps.length : 0;
		return {
			entryId: p.id,
			name: p.name,
			customerId: p.customerId,
			wins: x.w,
			losses: x.l,
			draws: x.d,
			points: x.w * 3 + x.d,
			omw,
			dropped: !!p.dropped
		};
	}).sort((a, b) => b.points - a.points || b.omw - a.omw || a.name.localeCompare(b.name));
}
function finishEvent(state, eventId, at) {
	const e0 = ev(state, eventId);
	if (e0.status !== "running") throw new LedgerError("bad_state", `${e0.name} isn't running`);
	if (e0.format === "swiss" && !roundDone(e0)) throw new LedgerError("invalid", "Enter every result for this round first");
	const s = clone$10(state);
	s.events[eventId].status = "done";
	log(s, at, `${e0.name} finished`);
	return s;
}
/** Who gets what. The pool goes by place; everyone who played gets the per-player amount. */
function prizeLines(s, e) {
	return (e.format === "swiss" ? standings(s, e) : players(s, e).filter((x) => x.checkedIn).map((p) => ({
		entryId: p.id,
		name: p.name,
		customerId: p.customerId
	}))).map((x, i) => {
		const place = e.format === "swiss" ? i + 1 : void 0;
		const share = place && e.prizes.splitPct[i] ? Math.floor(e.prizes.poolCents * e.prizes.splitPct[i] / 100) : 0;
		return {
			entryId: x.entryId,
			name: x.name,
			customerId: x.customerId,
			place,
			cents: share + e.prizes.perPlayerCents
		};
	}).filter((l) => l.cents > 0);
}
/** Put the prizes on each winner's store credit. Every winner must be a customer first. */
function payPrizes(state, eventId, at) {
	const e0 = ev(state, eventId);
	if (e0.status !== "done") throw new LedgerError("bad_state", "Finish the event first");
	if (e0.prizesPaid) throw new LedgerError("bad_state", "Prizes are already paid");
	const lines = prizeLines(state, e0);
	if (lines.length === 0) throw new LedgerError("invalid", "This event has no store credit prizes");
	const guest = lines.find((l) => !l.customerId);
	if (guest) throw new LedgerError("invalid", `Link ${guest.name} to a customer first, so the credit has a home`);
	let s = state;
	for (const l of lines) s = adjustCredit(s, l.customerId, l.cents, at, `${e0.name} prize${l.place ? `, place ${l.place}` : ""}`);
	s = clone$10(s);
	s.events[eventId].prizesPaid = {
		at,
		lines: lines.map((l) => ({
			entryId: l.entryId,
			customerId: l.customerId,
			cents: l.cents,
			place: l.place
		}))
	};
	log(s, at, `${e0.name} prizes paid: ${fmt(lines.reduce((n, l) => n + l.cents, 0))} in store credit to ${lines.length} players`);
	return s;
}
// src/ledger/marketing.ts
var clone$9 = (v) => structuredClone(v);
var SHOP = "Card Depot 412";
var CH_NAME = {
	text: "Text",
	email: "Email"
};
var camp = (s, id) => {
	const c = s.marketing.campaigns[id];
	if (!c) throw new LedgerError("not_found", "No such message");
	return c;
};
var cust = (s, id) => {
	const c = s.customers[id];
	if (!c) throw new LedgerError("not_found", "No such customer");
	return c;
};
function setContact(state, id, input, at) {
	const s = clone$9(state);
	const c = cust(s, id);
	if (input.phone !== void 0) {
		const digits = input.phone.replace(/\D/g, "");
		if (input.phone.trim() && digits.length !== 10 && !(digits.length === 11 && digits.startsWith("1"))) throw new LedgerError("invalid", "Phone numbers need 10 digits");
		c.phone = input.phone.trim() || void 0;
	}
	if (input.email !== void 0) {
		if (input.email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(input.email.trim())) throw new LedgerError("invalid", "That email doesn't look right");
		c.email = input.email.trim().toLowerCase() || void 0;
	}
	log(s, at, `Updated how to reach ${c.name}`);
	return s;
}
/** Record a yes or a no to marketing on one channel. A yes needs how they gave it. */
function setConsent(state, id, channel, on, how, at) {
	const s = clone$9(state);
	const c = cust(s, id);
	if (on && !how.trim()) throw new LedgerError("invalid", "Note how they said yes, like \"signed the sign-up form at the counter\"");
	if (on && channel === "text" && !c.phone) throw new LedgerError("invalid", `Add ${c.name}'s phone number first`);
	if (on && channel === "email" && !c.email) throw new LedgerError("invalid", `Add ${c.name}'s email first`);
	c.consent = {
		...c.consent,
		[channel]: {
			on,
			at,
			how: how.trim() || (on ? "yes" : "Turned off by staff")
		}
	};
	log(s, at, `${c.name}: ${CH_NAME[channel].toLowerCase()} marketing ${on ? "on" : "off"}`);
	return s;
}
var STOP$1 = /^\s*(stop|stopall|unsubscribe|cancel|end|quit|optout|opt out|revoke)\b/i;
/** A reply came in. Stop words turn that channel off for whoever it came from. */
function handleReply(state, input) {
	if (!STOP$1.test(input.text)) return {
		state,
		stopped: false
	};
	const s = clone$9(state);
	const digits = input.from.replace(/\D/g, "").slice(-10);
	const email = input.from.trim().toLowerCase();
	const c = Object.values(s.customers).find((x) => digits.length === 10 && x.phone?.replace(/\D/g, "").slice(-10) === digits || x.email && x.email === email);
	const channel = input.from.includes("@") ? "email" : "text";
	if (c) c.consent = {
		...c.consent,
		[channel]: {
			on: false,
			at: input.at,
			how: `Replied "${input.text.trim().slice(0, 20)}"`
		}
	};
	s.marketing.optOuts.unshift({
		at: input.at,
		from: input.from,
		text: input.text.trim().slice(0, 40),
		customerId: c?.id
	});
	log(s, input.at, c ? `${c.name} turned off ${CH_NAME[channel].toLowerCase()}s` : `Stop reply from an unknown sender, kept on the opt-out list`);
	return {
		state: s,
		stopped: true,
		customerId: c?.id
	};
}
/** Whether a stop reply from this address is on file, even with no customer record. */
var optedOut = (s, to) => {
	const d = to.replace(/\D/g, "").slice(-10);
	const e = to.trim().toLowerCase();
	return s.marketing.optOuts.some((o) => d.length === 10 && o.from.replace(/\D/g, "").slice(-10) === d || o.from.trim().toLowerCase() === e);
};
/** The games someone buys or plays, from their orders and event seats. */
function gamesFor(s, id) {
	const out = /* @__PURE__ */ new Set();
	for (const o of Object.values(s.orders)) {
		if (o.memberId !== id || o.status !== "paid") continue;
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
function gameOf(category) {
	const c = category.replace(/\s+singles$/i, "").trim();
	if (/^(baseball|basketball|football|hockey|soccer|sports)$/i.test(c)) return "Sports cards";
	if (/^(graded|supplies|consigned|event entry)$/i.test(c)) return "";
	return c;
}
function inSegment(s, c, seg, at) {
	if (seg.members) {
		const st = memberStatus(s, c, at);
		const isMember = st === "active" || st === "due";
		if (seg.members === "members" !== isMember) return false;
	}
	if (seg.games?.length) {
		const g = gamesFor(s, c.id);
		if (!seg.games.some((x) => g.includes(x))) return false;
	}
	const st = customerStats(s, c.id);
	if (seg.lapsedDays) {
		if (!st.lastSeen) return true;
		if ((Date.parse(at) - Date.parse(st.lastSeen)) / 864e5 < seg.lapsedDays) return false;
	}
	if (seg.minSpendCents && st.spentCents < seg.minSpendCents) return false;
	if (seg.hasCredit && c.creditCents <= 0) return false;
	if (seg.notAtEventId) {
		if (s.events[seg.notAtEventId]?.entries.some((x) => x.customerId === c.id && !x.cancelled)) return false;
	}
	return true;
}
var first = (name) => name.split(/\s+/)[0];
function fill(text, fields) {
	return text.replace(/\{(\w+)\}/g, (m, k) => fields[k] ?? m);
}
function messageFor(s, c, name) {
	const f = {
		...c.fields,
		first: first(name),
		shop: SHOP
	};
	const body = fill(c.body, f).trim();
	const foot = fill(c.channel === "text" ? s.marketing.policy.textFooter : s.marketing.policy.emailFooter, f);
	return c.channel === "text" ? `${SHOP}: ${body} ${foot}` : `${body}\n\n${foot}`;
}
var lastMarketed = (s, id, except) => {
	let last = "";
	for (const c of Object.values(s.marketing.campaigns)) {
		if (c.status !== "approved" || c.id === except || c.kind === "want" || !c.approvedAt) continue;
		if (c.recipients?.some((r) => r.customerId === id) && c.approvedAt > last) last = c.approvedAt;
	}
	return last;
};
/** Who a draft would reach right now, and who it leaves out and why. */
function audience(s, c, at) {
	if (c.status === "approved") return {
		to: c.recipients ?? [],
		skipped: c.skipped ?? []
	};
	const out = {
		to: [],
		skipped: []
	};
	if (c.kind === "want") {
		for (const r of c.perPerson ?? []) {
			const known = r.customerId ? s.customers[r.customerId] : void 0;
			if (optedOut(s, r.to) || known?.consent?.[c.channel]?.on === false) out.skipped.push({
				name: r.name,
				reason: "asked us to stop"
			});
			else out.to.push(r);
		}
		return out;
	}
	const cap = s.marketing.policy.capDays;
	for (const x of Object.values(s.customers).sort((a, b) => a.name.localeCompare(b.name))) {
		if (!inSegment(s, x, c.segment, at)) continue;
		const to = c.channel === "text" ? x.phone : x.email;
		const yes = x.consent?.[c.channel];
		if (!to) out.skipped.push({
			name: x.name,
			reason: c.channel === "text" ? "no phone number on file" : "no email on file"
		});
		else if (!yes) out.skipped.push({
			name: x.name,
			reason: `hasn't said yes to ${c.channel === "text" ? "texts" : "email"}`
		});
		else if (!yes.on || optedOut(s, to)) out.skipped.push({
			name: x.name,
			reason: "asked us to stop"
		});
		else {
			const last = lastMarketed(s, x.id, c.id);
			const days = last ? (Date.parse(at) - Date.parse(last)) / 864e5 : Infinity;
			if (days < cap) out.skipped.push({
				name: x.name,
				reason: `had a message ${Math.max(0, Math.floor(days))} days ago`
			});
			else out.to.push({
				customerId: x.id,
				name: x.name,
				to,
				text: messageFor(s, c, x.name)
			});
		}
	}
	return out;
}
function draftCampaign(state, input) {
	if (!input.name.trim()) throw new LedgerError("invalid", "Give the message a name");
	if (!input.body.trim()) throw new LedgerError("invalid", "The message is empty");
	if (input.channel === "text" && input.body.length > 300) throw new LedgerError("invalid", "Keep texts under 300 characters");
	const s = clone$9(state);
	const id = nextId(s, "cmp");
	const number = `M${1e3 + Object.keys(s.marketing.campaigns).length + 1}`;
	s.marketing.campaigns[id] = {
		id,
		number,
		name: input.name.trim(),
		kind: input.kind ?? "custom",
		channel: input.channel,
		segment: input.segment ?? {},
		subject: input.channel === "email" ? input.subject?.trim() || input.name.trim() : void 0,
		body: input.body.trim(),
		fields: input.fields ?? {},
		status: "draft",
		createdAt: input.at,
		createdBy: input.by,
		refId: input.refId
	};
	log(s, input.at, `Drafted ${CH_NAME[input.channel].toLowerCase()} ${number}: ${input.name}${input.by ? ` (by ${input.by})` : ""}`);
	return {
		state: s,
		campaignId: id
	};
}
var when = (iso) => new Date(iso).toLocaleString("en-US", {
	weekday: "short",
	month: "short",
	day: "numeric"
});
var clock = (iso) => new Date(iso).toLocaleTimeString("en-US", {
	hour: "numeric",
	minute: "2-digit"
});
/** Invite players of that game who don't have a seat yet. */
function draftEventInvite(state, eventId, channel, at, by) {
	const e = state.events[eventId];
	if (!e) throw new LedgerError("not_found", "No such event");
	if (e.status !== "planned") throw new LedgerError("bad_state", `${e.name} isn't taking seats`);
	const left = seatsLeft(state, e);
	const price = e.feeCents ? `${fmt(e.feeCents)} entry${e.memberFeeCents !== void 0 && e.memberFeeCents < e.feeCents ? `, ${fmt(e.memberFeeCents)} for lounge members` : ""}` : "free to play";
	return draftCampaign(state, {
		name: `Invite: ${e.name}`,
		kind: "event",
		channel,
		segment: {
			games: [e.game],
			notAtEventId: e.id
		},
		subject: `${e.name}, ${when(e.startsAt)}`,
		body: `Hi {first}, {event} is {date} at {time}. {seats} seats left, {price}. Save a seat at the counter or on our site.`,
		fields: {
			event: e.name,
			date: when(e.startsAt),
			time: clock(e.startsAt),
			seats: String(left),
			price
		},
		refId: e.id,
		by,
		at
	});
}
/** Remind everyone who said yes about a Whatnot stream. */
function draftShowReminder(state, showId, channel, at, by) {
	const sh = state.shows[showId];
	if (!sh || sh.status !== "planned") throw new LedgerError("not_found", "No upcoming show");
	const items = Object.keys(sh.reservations).map((pid) => state.products[pid]?.name).filter(Boolean).slice(0, 2);
	const games = [...new Set(Object.keys(sh.reservations).map((pid) => gameOf(state.products[pid]?.category ?? "")).filter(Boolean))];
	return draftCampaign(state, {
		name: `Show: ${sh.name}`,
		kind: "show",
		channel,
		segment: games.length ? { games } : {},
		subject: `Live tonight: ${sh.name}`,
		body: `Hi {first}, we're live on Whatnot {account} {date}: {show}.${items.length ? " Breaking {items}." : ""}`,
		fields: {
			show: sh.name,
			account: sh.account ?? "@carddepot412",
			date: when(sh.date.length === 10 ? `${sh.date}T12:00:00` : sh.date),
			items: items.join(" and ")
		},
		refId: sh.id,
		by,
		at
	});
}
/** What came in during the last few days, sent to people who buy those games. */
function draftArrivals(state, days, channel, at, by) {
	const since = (/* @__PURE__ */ new Date(Date.parse(at) - days * 864e5)).toISOString();
	const fresh = Object.values(state.products).filter((p) => p.active && !p.ticketFor && stockOf(state, p.id).available > 0 && batchesFor(state, p.id).some((b) => b.receivedAt >= since));
	if (fresh.length === 0) throw new LedgerError("invalid", `Nothing new came in during the last ${days} days`);
	fresh.sort((a, b) => b.shelfPriceCents - a.shelfPriceCents);
	const games = [...new Set(fresh.map((p) => gameOf(p.category ?? "")).filter(Boolean))];
	const list = fresh.slice(0, 3).map((p) => p.name);
	return draftCampaign(state, {
		name: `New in: last ${days} days`,
		kind: "arrivals",
		channel,
		segment: games.length ? { games } : {},
		subject: "New in at Card Depot 412",
		body: `Hi {first}, new on the shelf: {items}. Come by or shop it on our site.`,
		fields: { items: list.join(", ") + (fresh.length > 3 ? ` and ${fresh.length - 3} more` : "") },
		by,
		at
	});
}
/** Wanted items that are back: one note each, to the person who asked. */
function wantMatches(s) {
	const out = [];
	for (const w of s.wants) {
		if (w.notifiedAt || !w.productId) continue;
		const p = s.products[w.productId];
		if (!p?.active || stockOf(s, p.id).available === 0) continue;
		const d = w.contact.replace(/\D/g, "").slice(-10);
		const known = Object.values(s.customers).find((c) => d.length === 10 && c.phone?.replace(/\D/g, "").slice(-10) === d || c.email && c.email === w.contact.trim().toLowerCase());
		out.push({
			wantId: w.id,
			productId: p.id,
			contact: w.contact,
			customerId: known?.id
		});
	}
	return out;
}
var reachable = (contact) => {
	if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contact.trim())) return "email";
	const d = contact.replace(/\D/g, "");
	return d.length === 10 || d.length === 11 && d.startsWith("1") ? "text" : null;
};
function draftWantAlerts(state, at, by) {
	const m = wantMatches(state);
	const ok = m.filter((x) => reachable(x.contact));
	if (ok.length === 0) throw new LedgerError("invalid", m.length ? "The wants that are back have no phone or email to reach" : "Nothing on the want list is back in stock");
	const channel = ok.every((x) => reachable(x.contact) === "email") ? "email" : "text";
	const r = draftCampaign(state, {
		name: `Back in stock: ${ok.length} ${ok.length === 1 ? "want" : "wants"}`,
		kind: "want",
		channel,
		subject: "Back in stock at Card Depot 412",
		body: "Hi {first}, the {item} you asked about is back in stock at {price}. Reply to reserve one for pickup.",
		by,
		at
	});
	const s = r.state;
	const c = s.marketing.campaigns[r.campaignId];
	c.wantIds = ok.map((x) => x.wantId);
	c.perPerson = ok.map((x) => {
		const p = s.products[x.productId];
		const name = x.customerId ? s.customers[x.customerId].name : "there";
		const ch = reachable(x.contact);
		const tmp = {
			...c,
			channel: ch,
			fields: {
				item: p.name,
				price: fmt(p.shelfPriceCents)
			}
		};
		return {
			customerId: x.customerId,
			name: x.customerId ? name : x.contact,
			to: x.contact,
			text: messageFor(s, tmp, name)
		};
	});
	return {
		state: s,
		campaignId: r.campaignId,
		unreachable: m.length - ok.length
	};
}
/** The next time a text may go out, on or after `at`. */
function sendTime(p, at) {
	const d = new Date(at);
	const h = d.getHours() + d.getMinutes() / 60;
	if (h >= p.sendFrom && h < p.sendUntil) return at;
	const next = new Date(d);
	if (h >= p.sendUntil) next.setDate(next.getDate() + 1);
	next.setHours(p.sendFrom, 0, 0, 0);
	return next.toISOString();
}
/** Staff approve: who it goes to is fixed. The demo keeps it here and never sends it. */
function approveCampaign(state, id, at, by) {
	const c0 = camp(state, id);
	if (c0.status !== "draft") throw new LedgerError("bad_state", `${c0.number} is already ${c0.status}`);
	const a = audience(state, c0, at);
	if (a.to.length === 0) throw new LedgerError("invalid", "Nobody on this list can get it yet");
	const s = clone$9(state);
	const c = s.marketing.campaigns[id];
	c.status = "approved";
	c.approvedAt = at;
	c.approvedBy = by;
	c.recipients = a.to;
	c.skipped = a.skipped;
	if (c.channel === "text") c.sendAfter = sendTime(s.marketing.policy, at);
	if (c.wantIds) {
		const sentTo = new Set(a.to.map((r) => r.to));
		for (const w of s.wants) if (c.wantIds.includes(w.id) && sentTo.has(w.contact)) w.notifiedAt = at;
	}
	log(s, at, `Approved ${c.number} to ${a.to.length} people (demo: not sent)${by ? ` by ${by}` : ""}`);
	return s;
}
// src/ledger/singles.ts
var clone$8 = (v) => structuredClone(v);
var CONDITIONS = [
	[
		"NM",
		"Near mint",
		1
	],
	[
		"LP",
		"Lightly played",
		.85
	],
	[
		"MP",
		"Moderately played",
		.7
	],
	[
		"HP",
		"Heavily played",
		.5
	],
	[
		"DMG",
		"Damaged",
		.3
	]
];
var FACTOR = Object.fromEntries(CONDITIONS.map(([c, , f]) => [c, f]));
function gradeLabel(c) {
	if (!c) return "";
	if (c.grader) return `${c.grader} ${c.grade ?? ""}`.trim();
	return `Raw ${c.condition ?? "NM"}`;
}
/** What this exact copy is worth on the market: raw price scaled for condition, or the price for its grade. */
function marketFor(s, productId) {
	const p = s.products[productId];
	const c = s.comps?.[productId];
	if (!p || !c) return void 0;
	if (p.card?.grader) {
		if (p.card.grade === "10") return c.psa10Cents;
		if (p.card.grade === "9") return c.psa9Cents;
		return;
	}
	if (c.rawCents === void 0) return void 0;
	return Math.round(c.rawCents * FACTOR[p.card?.condition ?? "NM"]);
}
/** Singles in stock whose shelf price is more than `threshold` away from market. */
function priceGaps(s, threshold = .15) {
	const out = [];
	for (const p of Object.values(s.products)) {
		if (p.kind === "sealed" || !p.active) continue;
		const st = stockOf(s, p.id);
		if (st.available + st.reserved + st.held === 0) continue;
		const m = marketFor(s, p.id);
		if (!m) continue;
		const pct = (p.shelfPriceCents - m) / m;
		if (Math.abs(pct) > threshold) out.push({
			productId: p.id,
			shelfCents: p.shelfPriceCents,
			marketCents: m,
			pct
		});
	}
	return out.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
}
/** Buy-list offer: cash or a higher store-credit number, as a share of market. Shop sets the rates. */
function buyOffer(marketCents, cashPct = 60, creditPct = 75) {
	const round = (n) => Math.round(n / 100) * 100;
	return {
		cashCents: round(marketCents * cashPct / 100),
		creditCents: round(marketCents * creditPct / 100)
	};
}
/**
* Buy a card from a customer. It becomes a one-of-one product with its own batch at the price paid,
* so profit on it is exact. Store credit goes on the customer's account.
*/
function buyCard(state, input) {
	if (!Number.isInteger(input.paidCents) || input.paidCents < 0) throw new LedgerError("invalid", "Price paid must be whole cents");
	if (input.pay === "credit" && !input.customerId) throw new LedgerError("invalid", "Store credit needs a customer");
	if (input.customerId && !state.customers[input.customerId]) throw new LedgerError("not_found", "No such customer");
	const c = input.card;
	const label = c.grader ? `${c.grader} ${c.grade}` : `raw, ${c.condition ?? "NM"}`;
	const name = `${c.name} ${c.number} · ${c.set} (${label})`;
	let r = addProduct(state, {
		sku: `BUY-${(state.seq + 1).toString(36).toUpperCase().padStart(4, "0")}`,
		name,
		category: input.category,
		kind: input.kind,
		shelfPriceCents: input.shelfPriceCents,
		card: c,
		description: "Bought in store. Exact card shown.",
		at: input.at
	});
	let s = r.state;
	const seller = input.customerId ? s.customers[input.customerId].name : "walk-in";
	s = receiveBatch(s, {
		productId: r.productId,
		qty: 1,
		unitCostCents: input.paidCents,
		at: input.at,
		supplier: `Bought from ${seller}`,
		reference: input.pay === "credit" ? "store credit" : "cash"
	}).state;
	s = clone$8(s);
	if (input.comps) s.comps[r.productId] = input.comps;
	if (input.pay === "credit" && input.customerId) s.customers[input.customerId].creditCents += input.paidCents;
	log(s, input.at, `Bought ${name} from ${seller} for ${(input.paidCents / 100).toFixed(2)} ${input.pay === "credit" ? "in store credit" : "cash"}`);
	return {
		state: s,
		productId: r.productId
	};
}
// src/ledger/slabBuyers.ts
var clone$7 = (v) => structuredClone(v);
function addSlabWant(state, input) {
	const c = state.customers[input.customerId];
	if (!c) throw new LedgerError("not_found", "Pick the customer first");
	if (input.card.trim().length < 3) throw new LedgerError("invalid", "Say which card, like \"Charizard\" or \"Skenes\"");
	if (!(input.minGrade >= 1 && input.minGrade <= 10)) throw new LedgerError("invalid", "Grade should be 1 to 10");
	if (input.maxCents !== void 0 && (!Number.isInteger(input.maxCents) || input.maxCents <= 0)) throw new LedgerError("invalid", "Top price should be more than $0");
	const s = clone$7(state);
	const id = nextId(s, "swt");
	s.slabBuyers.wants[id] = {
		id,
		customerId: c.id,
		card: input.card.trim(),
		set: input.set?.trim() || void 0,
		grader: input.grader,
		minGrade: input.minGrade,
		maxCents: input.maxCents,
		note: input.note?.trim() || void 0,
		at: input.at,
		active: true
	};
	log(s, input.at, `${c.name} is on the slab list for ${input.card.trim()} ${input.grader ?? "any grader"} ${input.minGrade}+${input.maxCents ? ` up to ${fmt(input.maxCents)}` : ""}`);
	return {
		state: s,
		wantId: id
	};
}
var words$3 = (t) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/).filter((x) => x.length > 1);
/** Does this slab fit what they asked for? Name words must all appear; grade, grader and price must fit. */
function fits(p, w) {
	if (p.kind !== "graded" || !p.card?.grader || !w.active) return false;
	const have = /* @__PURE__ */ new Set([...words$3(p.card.name), ...words$3(p.name)]);
	if (!words$3(w.card).every((x) => have.has(x))) return false;
	if (w.set && !words$3(w.set).every((x) => words$3(`${p.card.set} ${p.name}`).includes(x))) return false;
	if (w.grader && p.card.grader !== w.grader) return false;
	if (Number(p.card.grade) < w.minGrade) return false;
	if (w.maxCents !== void 0 && p.shelfPriceCents > w.maxCents) return false;
	return true;
}
function buyersFor(s, productId) {
	const p = s.products[productId];
	if (!p) return [];
	return Object.values(s.slabBuyers.wants).filter((w) => fits(p, w)).sort((a, b) => a.at.localeCompare(b.at));
}
/** Slabs in stock that someone on the list would want. */
function slabsFor(s, wantId) {
	const w = s.slabBuyers.wants[wantId];
	if (!w) return [];
	return Object.values(s.products).filter((p) => p.active && fits(p, w) && stockOf(s, p.id).available > 0);
}
function onFirstLook(s, productId, at) {
	const f = s.slabBuyers?.firstLooks[productId];
	return !!f && !f.endedAt && f.until > at;
}
/** Hold a new slab off the website while the people who asked get first look. */
function startFirstLook(state, productId, at, hours) {
	const p = state.products[productId];
	if (!p || p.kind !== "graded") throw new LedgerError("invalid", "First look is for slabs");
	if (stockOf(state, productId).available === 0) throw new LedgerError("invalid", `${p.name} isn't on hand`);
	if (onFirstLook(state, productId, at)) throw new LedgerError("bad_state", `${p.name} is already on first look`);
	const buyers = buyersFor(state, productId);
	if (buyers.length === 0) throw new LedgerError("invalid", `Nobody on the slab list wants ${p.name}`);
	const h = hours ?? state.slabBuyers.hours;
	if (!(h >= 1 && h <= 168)) throw new LedgerError("invalid", "First look should last 1 hour to 7 days");
	const s = clone$7(state);
	s.slabBuyers.firstLooks[productId] = {
		productId,
		at,
		until: new Date(Date.parse(at) + h * 36e5).toISOString(),
		customerIds: [...new Set(buyers.map((b) => b.customerId))]
	};
	log(s, at, `${p.name} on first look for ${buyers.length} on the slab list, ${h} hours, off the website until then`);
	return s;
}
/** The list for the screen: each want with what's in stock that fits. */
function slabBoard(s, at) {
	return {
		wants: Object.values(s.slabBuyers.wants).filter((w) => w.active).sort((a, b) => a.at.localeCompare(b.at)).map((w) => ({
			want: w,
			name: s.customers[w.customerId]?.name ?? "Customer",
			inStock: slabsFor(s, w.id)
		})),
		slabs: Object.values(s.products).filter((p) => p.kind === "graded" && p.active && stockOf(s, p.id).available > 0).map((p) => ({
			product: p,
			buyers: buyersFor(s, p.id),
			firstLook: onFirstLook(s, p.id, at) ? s.slabBuyers.firstLooks[p.id] : void 0
		})).filter((x) => x.buyers.length > 0 || x.firstLook).sort((a, b) => b.buyers.length - a.buyers.length || b.product.shelfPriceCents - a.product.shelfPriceCents)
	};
}
// src/ledger/reports.ts
var CHANNELS = [
	"counter",
	"web",
	"whatnot"
];
var AGE_BUCKETS = [
	{
		label: "0–30 days",
		max: 30
	},
	{
		label: "31–60 days",
		max: 60
	},
	{
		label: "61–90 days",
		max: 90
	},
	{
		label: "90+ days",
		max: Infinity
	}
];
function daysBetween(a, b) {
	return Math.floor((Date.parse(b) - Date.parse(a)) / 864e5);
}
/** Units the shop still owns (available, held, reserved, inspect), valued at batch cost. */
function inventoryValue(s, now) {
	const aging = AGE_BUCKETS.map((b) => ({
		label: b.label,
		costCents: 0,
		units: 0
	}));
	let units = 0;
	let cost = 0;
	let retail = 0;
	for (const b of Object.values(s.batches)) {
		const st = s.stock[b.id];
		const n = st.available + st.inspect + Object.values(st.held).reduce((a, x) => a + x, 0) + Object.values(st.reserved).reduce((a, x) => a + x, 0);
		if (n === 0) continue;
		if (s.products[b.productId]?.consignment) continue;
		if (s.products[b.productId]?.ticketFor) continue;
		units += n;
		cost += n * b.unitCostCents;
		retail += n * (s.products[b.productId]?.shelfPriceCents ?? 0);
		const age = daysBetween(b.receivedAt, now);
		const i = AGE_BUCKETS.findIndex((x) => age <= x.max);
		aging[i].costCents += n * b.unitCostCents;
		aging[i].units += n;
	}
	return {
		units,
		costCents: cost,
		retailCents: retail,
		aging
	};
}
/** Sales between from (inclusive) and to (exclusive). Returns count on their own date. */
function salesSummary(s, from, to) {
	const inRange = (t) => !!t && t >= from && t < to;
	const byCh = new Map(CHANNELS.map((c) => [c, {
		channel: c,
		orders: 0,
		units: 0,
		salesCents: 0,
		cogsCents: 0,
		grossProfitCents: 0,
		feesCents: 0,
		shippingNetCents: 0,
		keptCents: 0
	}]));
	const byProd = /* @__PURE__ */ new Map();
	const prod = (id) => {
		let p = byProd.get(id);
		if (!p) {
			p = {
				productId: id,
				name: s.products[id]?.name ?? id,
				units: 0,
				salesCents: 0,
				cogsCents: 0,
				grossProfitCents: 0
			};
			byProd.set(id, p);
		}
		return p;
	};
	let feesUnknown = 0;
	const owed = /* @__PURE__ */ new Map();
	for (const x of s.consignment.sales) if (!x.reversal) owed.set(`${x.orderId}|${x.productId}`, (owed.get(`${x.orderId}|${x.productId}`) ?? 0) + x.owedCents);
	const owedBack = /* @__PURE__ */ new Map();
	for (const x of s.consignment.sales) if (x.reversal) owedBack.set(`${x.orderId}|${x.productId}`, (owedBack.get(`${x.orderId}|${x.productId}`) ?? 0) - x.owedCents);
	for (const o of Object.values(s.orders)) {
		if (o.status !== "paid" || !inRange(o.paidAt)) continue;
		const c = byCh.get(o.channel);
		c.orders += 1;
		for (const l of o.lines) {
			const sales = l.unitPriceCents * l.qty - l.discountCents;
			const cogs = l.allocations.reduce((n, a) => n + a.qty * a.unitCostCents, 0) + (owed.get(`${o.id}|${l.productId}`) ?? 0);
			c.units += l.qty;
			c.salesCents += sales;
			c.cogsCents += cogs;
			const p = prod(l.productId);
			p.units += l.qty;
			p.salesCents += sales;
			p.cogsCents += cogs;
		}
		const fee = (o.payment?.feeCents ?? 0) + o.channelFeeCents;
		if (o.payment && o.payment.feeCents === void 0 && o.payment.processor === "north") feesUnknown += 1;
		c.feesCents += fee;
		c.shippingNetCents += o.shippingChargedCents - o.shippingCostCents;
	}
	for (const r of Object.values(s.returns)) {
		if (!inRange(r.at)) continue;
		const o = s.orders[r.orderId];
		if (!o) continue;
		const c = byCh.get(o.channel);
		for (const l of r.lines) {
			const back = owedBack.get(`${o.id}|${l.productId}`) ?? 0;
			owedBack.delete(`${o.id}|${l.productId}`);
			const cogs = l.allocations.reduce((n, a) => n + a.qty * a.unitCostCents, 0) + back;
			c.units -= l.qty;
			c.salesCents -= l.refundCents;
			c.cogsCents -= cogs;
			const p = prod(l.productId);
			p.units -= l.qty;
			p.salesCents -= l.refundCents;
			p.cogsCents -= cogs;
		}
		c.feesCents -= r.feeRefundCents;
	}
	const channels = [...byCh.values()].map((c) => {
		c.grossProfitCents = c.salesCents - c.cogsCents;
		c.keptCents = c.grossProfitCents - c.feesCents + c.shippingNetCents;
		return c;
	});
	const total = channels.reduce((t, c) => ({
		...t,
		orders: t.orders + c.orders,
		units: t.units + c.units,
		salesCents: t.salesCents + c.salesCents,
		cogsCents: t.cogsCents + c.cogsCents,
		grossProfitCents: t.grossProfitCents + c.grossProfitCents,
		feesCents: t.feesCents + c.feesCents,
		shippingNetCents: t.shippingNetCents + c.shippingNetCents,
		keptCents: t.keptCents + c.keptCents
	}), {
		channel: "counter",
		orders: 0,
		units: 0,
		salesCents: 0,
		cogsCents: 0,
		grossProfitCents: 0,
		feesCents: 0,
		shippingNetCents: 0,
		keptCents: 0,
		marginPct: 0
	});
	total.marginPct = total.salesCents > 0 ? Math.round(total.grossProfitCents / total.salesCents * 1e3) / 10 : 0;
	return {
		channels,
		total,
		products: [...byProd.values()].map((p) => ({
			...p,
			grossProfitCents: p.salesCents - p.cogsCents
		})).sort((a, b) => b.grossProfitCents - a.grossProfitCents),
		feesUnknown
	};
}
function stockTable(s, now) {
	return Object.values(s.products).filter((p) => !p.ticketFor).map((p) => {
		const st = stockOf(s, p.id);
		let units = 0;
		let cost = 0;
		let oldest = null;
		for (const b of batchesFor(s, p.id)) {
			const x = s.stock[b.id];
			const n = x.available + x.inspect + Object.values(x.held).reduce((a, v) => a + v, 0) + Object.values(x.reserved).reduce((a, v) => a + v, 0);
			if (n === 0) continue;
			units += n;
			cost += n * b.unitCostCents;
			const age = daysBetween(b.receivedAt, now);
			if (oldest === null || age > oldest) oldest = age;
		}
		return {
			productId: p.id,
			sku: p.sku,
			name: p.name,
			priceCents: p.shelfPriceCents,
			...st,
			costOnHandCents: cost,
			avgCostCents: units ? Math.round(cost / units) : 0,
			oldestDays: oldest
		};
	}).sort((a, b) => a.name.localeCompare(b.name));
}
// src/ledger/askDepot.ts
var SUGGESTIONS = [
	"How much did we sell today?",
	"What sold best this week?",
	"What was our profit this month?",
	"How many Prismatic Evolutions ETBs do we have?",
	"What's running low?",
	"What stock has been sitting the longest?",
	"Who is on the slab list?",
	"How many seats are left for the prerelease?",
	"Whose memberships are due?"
];
var DAY = 864e5;
var n = (k, one, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
var startOfDay = (at, back = 0) => (/* @__PURE__ */ new Date(Date.parse(at.slice(0, 10) + "T00:00:00.000Z") - back * DAY)).toISOString();
/** The period a question names. Days are counted the way the rest of the ledger counts them. */
function periodOf(q, at) {
	const today = startOfDay(at);
	const tomorrow = new Date(Date.parse(today) + DAY).toISOString();
	if (/yesterday/.test(q)) return {
		from: startOfDay(at, 1),
		to: today,
		label: "yesterday"
	};
	if (/last week/.test(q)) return {
		from: startOfDay(at, 13),
		to: startOfDay(at, 6),
		label: "the week before this one"
	};
	if (/(this|past) week|7 days|week/.test(q)) return {
		from: startOfDay(at, 6),
		to: tomorrow,
		label: "the last 7 days"
	};
	if (/30 days|this month|month/.test(q)) return {
		from: startOfDay(at, 29),
		to: tomorrow,
		label: "the last 30 days"
	};
	if (/year|all time|ever/.test(q)) return {
		from: "0000",
		to: tomorrow,
		label: "all time"
	};
	return {
		from: today,
		to: tomorrow,
		label: "today"
	};
}
var words$2 = (t) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/).filter((x) => x.length > 1);
var STOP = /* @__PURE__ */ new Set([
	"how",
	"many",
	"much",
	"do",
	"we",
	"have",
	"got",
	"any",
	"in",
	"stock",
	"on",
	"hand",
	"left",
	"of",
	"the",
	"is",
	"are",
	"there",
	"our",
	"what",
	"about"
]);
var ALIAS = {
	etb: [
		"elite",
		"trainer",
		"box"
	],
	etbs: [
		"elite",
		"trainer",
		"box"
	],
	bb: ["booster", "box"],
	pe: ["prismatic", "evolutions"]
};
function findProducts(s, q) {
	const want = words$2(q).filter((w) => !STOP.has(w)).flatMap((w) => ALIAS[w] ?? [w.replace(/s$/, "")]);
	if (want.length === 0) return [];
	return Object.values(s.products).filter((p) => p.active && !p.ticketFor).map((p) => {
		const hay = words$2([
			p.name,
			p.sku,
			p.category,
			p.card?.name,
			p.card?.set
		].join(" ")).map((w) => w.replace(/s$/, ""));
		return {
			p,
			hit: want.filter((w) => hay.includes(w)).length
		};
	}).filter((x) => x.hit === want.length).map((x) => x.p);
}
function askDepot(s, question, at = (/* @__PURE__ */ new Date()).toISOString()) {
	const q = question.toLowerCase().trim();
	const per = periodOf(q, at);
	if (/best|top sell|sold most|what sold|popular/.test(q)) {
		const r = salesSummary(s, per.from, per.to);
		const top = [...r.products].sort((a, b) => b.salesCents - a.salesCents).slice(0, 5);
		return {
			topic: "Best sellers",
			answer: top.length ? `${top[0].name} sold best ${per.label}, ${fmt(top[0].salesCents)} with ${top[0].units} sold.` : `Nothing sold ${per.label}.`,
			figures: top.length ? [{
				label: "Top item",
				value: fmt(top[0].salesCents)
			}, {
				label: "Items that sold",
				value: String(r.products.length)
			}] : [],
			lines: top.map((x, i) => `${i + 1}. ${x.name}: ${fmt(x.salesCents)}, ${x.units} sold, ${fmt(x.grossProfitCents)} profit`),
			basis: `Paid orders, ${per.label}, after discounts and refunds, before tax.`,
			open: { section: "more" }
		};
	}
	if (/profit|margin|kept|make money|net/.test(q)) {
		const t = salesSummary(s, per.from, per.to).total;
		return {
			topic: "Profit",
			answer: `${per.label === "today" || per.label === "yesterday" || per.label === "all time" ? per.label[0].toUpperCase() + per.label.slice(1) : `In ${per.label}`}, the shop kept ${fmt(t.keptCents)} after cost of goods and card fees, on ${fmt(t.salesCents)} in sales.`,
			figures: [
				{
					label: "Kept",
					value: fmt(t.keptCents)
				},
				{
					label: "Gross margin",
					value: `${Math.round(t.marginPct)}%`
				},
				{
					label: "Fees",
					value: fmt(t.feesCents)
				}
			],
			lines: [],
			basis: "Sales minus what each item cost the shop, minus North and Whatnot fees, plus shipping charged minus postage.",
			open: { section: "more" }
		};
	}
	if (/sell|sold|sales|revenue|made|take|bring in/.test(q) && !/(sell|sold) to us|buy/.test(q)) {
		const r = salesSummary(s, per.from, per.to);
		const t = r.total;
		return {
			topic: "Sales",
			answer: t.orders ? `${fmt(t.salesCents)} in sales ${per.label}, from ${n(t.orders, "order")}.` : `No paid sales ${per.label} yet.`,
			figures: [
				{
					label: "Sales",
					value: fmt(t.salesCents)
				},
				{
					label: "Orders",
					value: String(t.orders)
				},
				{
					label: "Profit",
					value: fmt(t.grossProfitCents)
				}
			],
			lines: r.channels.filter((c) => c.orders).map((c) => `${c.channel === "web" ? "Website" : c.channel === "whatnot" ? "Whatnot" : "Counter"}: ${fmt(c.salesCents)} from ${n(c.orders, "order")}`),
			basis: `Paid orders, ${per.label}, after discounts and refunds, before tax and shipping.${r.feesUnknown ? ` ${n(r.feesUnknown, "order")} still waiting on a card fee.` : ""}`,
			open: { section: "more" }
		};
	}
	if (/running low|low on|running out|reorder|restock|almost out/.test(q)) {
		const rows = stockTable(s, at).filter((r) => s.products[r.productId].kind === "sealed" && r.available <= 2 && (r.available > 0 || r.costOnHandCents === 0));
		const low = rows.filter((r) => r.available > 0).sort((a, b) => a.available - b.available);
		const out = rows.filter((r) => r.available === 0);
		return {
			topic: "Low stock",
			answer: low.length || out.length ? `${n(low.length, "sealed item")} down to 2 or fewer, and ${out.length} out.` : "No sealed item is down to 2 or fewer.",
			figures: [{
				label: "Down to 2 or fewer",
				value: String(low.length)
			}, {
				label: "Out",
				value: String(out.length)
			}],
			lines: [...low.slice(0, 6).map((r) => `${r.name}: ${r.available} left`), ...out.slice(0, 4).map((r) => `${r.name}: out`)],
			basis: "Units on the shelf now, not counting ones held for orders or set aside for shows.",
			open: { section: "stock" }
		};
	}
	if (/sitting|longest|oldest|aging|ageing|dead stock|not selling/.test(q)) {
		const v = inventoryValue(s, at);
		const old = stockTable(s, at).filter((r) => r.oldestDays !== null && r.oldestDays > 60).sort((a, b) => (b.oldestDays ?? 0) - (a.oldestDays ?? 0));
		const b90 = v.aging[v.aging.length - 1];
		return {
			topic: "Old stock",
			answer: old.length ? `${old[0].name} has sat the longest, ${old[0].oldestDays} days. ${fmt(b90.costCents)} of cost has sat over 90 days.` : "Nothing has sat more than 60 days.",
			figures: [{
				label: "Cost over 90 days",
				value: fmt(b90.costCents)
			}, {
				label: "Items over 60 days",
				value: String(old.length)
			}],
			lines: old.slice(0, 5).map((r) => `${r.name}: ${r.oldestDays} days, ${fmt(r.costOnHandCents)} cost on hand`),
			basis: "Days since the oldest unit still on hand came in.",
			open: { section: "stock" }
		};
	}
	if (/worth|value|tied up|inventory/.test(q)) {
		const v = inventoryValue(s, at);
		return {
			topic: "Stock value",
			answer: `${v.units} units on hand cost the shop ${fmt(v.costCents)} and would sell for ${fmt(v.retailCents)} at shelf price.`,
			figures: [
				{
					label: "At cost",
					value: fmt(v.costCents)
				},
				{
					label: "At shelf price",
					value: fmt(v.retailCents)
				},
				{
					label: "Units",
					value: String(v.units)
				}
			],
			lines: v.aging.map((a) => `${a.label}: ${a.units} units, ${fmt(a.costCents)} cost`),
			basis: "What the shop paid for each unit on hand, from its receiving records.",
			open: { section: "stock" }
		};
	}
	if (/slab list|who wants|wants? (a|the|which) slab|first look/.test(q)) {
		const b = slabBoard(s, at);
		return {
			topic: "Slab list",
			answer: `${b.wants.length} on the slab list, and ${n(b.slabs.length, "slab")} in the case ${b.slabs.length === 1 ? "fits" : "fit"} someone.`,
			figures: [{
				label: "On the list",
				value: String(b.wants.length)
			}, {
				label: "Slabs that fit",
				value: String(b.slabs.length)
			}],
			lines: b.wants.map((w) => `${w.name}: ${w.want.card} ${w.want.grader ?? "any grader"} ${w.want.minGrade}+${w.want.maxCents ? ` up to ${fmt(w.want.maxCents)}` : ""}${w.inStock.length ? ", one in the case" : ""}`),
			basis: "The slab buyer list and the graded slabs on hand.",
			open: {
				section: "singles",
				sub: "slabs"
			}
		};
	}
	if (/event|prerelease|league|tournament|seats?|night/.test(q)) {
		const all = Object.values(s.events ?? {}).filter((e) => e.status === "planned" && e.startsAt >= startOfDay(at)).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
		const named = all.filter((e) => words$2(e.name).some((w) => w.length > 3 && q.includes(w)));
		const list = named.length ? named : all;
		const first = list[0];
		return {
			topic: "Events",
			answer: first ? `${first.name} has ${seatsLeft(s, first)} of ${first.seats} seats left.` : "No events on the calendar.",
			figures: first ? [{
				label: "Seats left",
				value: String(seatsLeft(s, first))
			}, {
				label: "Seats",
				value: String(first.seats)
			}] : [],
			lines: list.slice(0, 4).map((e) => `${e.name}, ${new Date(e.startsAt).toLocaleDateString("en-US", {
				weekday: "short",
				month: "short",
				day: "numeric"
			})}: ${seatsLeft(s, e)} seats left`),
			basis: "Seats sold or saved on the event list, waitlist not counted.",
			open: { section: "events" }
		};
	}
	if (/member|renew|lounge/.test(q)) {
		const members = Object.values(s.customers).filter((c) => c.member);
		const due = renewalsDue(s, at.slice(0, 10));
		return {
			topic: "Members",
			answer: `${n(members.length, "lounge member")}, ${due.length} due to renew in the next two weeks or already lapsed.`,
			figures: [{
				label: "Members",
				value: String(members.length)
			}, {
				label: "Due or lapsed",
				value: String(due.length)
			}],
			lines: due.slice(0, 6).map((d) => `${d.c.name}: ${d.status === "lapsed" ? "lapsed" : `renews ${d.c.renewsOn ?? "soon"}`}`),
			basis: "The membership list. The plan and perks are sample ones until the shop sets the real ones.",
			open: {
				section: "people",
				sub: "renew"
			}
		};
	}
	if (/how many|do we have|in stock|on hand|any .* left|got any/.test(q)) {
		const hits = findProducts(s, q);
		if (hits.length) {
			const rows = hits.map((p) => ({
				p,
				st: stockOf(s, p.id)
			})).sort((a, b) => b.st.available - a.st.available);
			const total = rows.reduce((n, r) => n + r.st.available, 0);
			return {
				topic: "Stock",
				answer: rows.length === 1 ? `${rows[0].st.available} ${rows[0].p.name} on the shelf.` : `${total} on the shelf across ${rows.length} matching items.`,
				figures: [{
					label: "On the shelf",
					value: String(total)
				}, {
					label: "Held or set aside",
					value: String(rows.reduce((n, r) => n + r.st.held + r.st.reserved, 0))
				}],
				lines: rows.slice(0, 6).map((r) => `${r.p.name}: ${r.st.available} on the shelf${r.st.held + r.st.reserved ? `, ${r.st.held + r.st.reserved} held` : ""}, ${fmt(r.p.shelfPriceCents)}`),
				basis: "The live shelf count, the same one the website shows.",
				open: { section: "stock" }
			};
		}
		return {
			topic: "Stock",
			answer: "I couldn't find an item by that name. Try the set or product name, like 151 booster bundle.",
			figures: [],
			lines: [],
			basis: "The item list.",
			open: { section: "stock" }
		};
	}
	return {
		topic: "Not sure",
		answer: "I can't answer that one from the shop's numbers yet. Here's what I can answer:",
		figures: [],
		lines: SUGGESTIONS,
		basis: "Sales, profit, stock, old stock, the slab list, events and members."
	};
}
// src/ledger/dropDesk.ts
var clone$6 = (v) => structuredClone(v);
var HOUR = 36e5;
function ageBucket(reportAt, at) {
	const h = (Date.parse(at) - Date.parse(reportAt)) / HOUR;
	return h <= 1 ? "hour" : h <= 6 ? "six" : "older";
}
function ageText(reportAt, at) {
	const min = Math.max(0, Math.round((Date.parse(at) - Date.parse(reportAt)) / 6e4));
	if (min < 1) return "just now";
	if (min < 60) return `${min} min ago`;
	const h = Math.round(min / 60);
	return `${h} hr${h === 1 ? "" : "s"} ago`;
}
/** Straight-line miles between two spots on the drawn map. */
function milesBetween(a, b) {
	return Math.round(Math.hypot(a.x - b.x, a.y - b.y) * 10) / 10;
}
function store(s, id) {
	const st = s.drops.stores[id];
	if (!st) throw new LedgerError("not_found", "That store is not on the map");
	return st;
}
function report(s, id) {
	const r = s.drops.reports[id];
	if (!r) throw new LedgerError("not_found", "That report is gone");
	return r;
}
var handleOf = (h) => h.trim().replace(/^@/, "").toLowerCase();
function addReport(state, input) {
	const by = handleOf(input.by);
	if (!by) throw new LedgerError("invalid", "Add your name or handle so others can see who reported it");
	if (!input.product.trim()) throw new LedgerError("invalid", "Say what product you saw");
	const s = clone$6(state);
	const st = store(s, input.storeId);
	if (st.depot) throw new LedgerError("invalid", "Card Depot 412's own stock comes from its inventory, not from reports");
	if (input.kind === "restock" && !input.shelf) throw new LedgerError("invalid", "Pick how many were on the shelf");
	if (input.productId && !s.products[input.productId]) throw new LedgerError("not_found", "That item is not in the catalog");
	const id = nextId(s, "rpt");
	s.drops.reports[id] = {
		id,
		at: input.at,
		storeId: st.id,
		product: input.product.trim(),
		productId: input.productId ?? matchProduct(s, input.product)?.id,
		shelf: input.shelf,
		kind: input.kind,
		by,
		confirms: [],
		flags: []
	};
	return {
		state: s,
		reportId: id
	};
}
/** Someone else saw it too. The reporter can't confirm their own report. */
function confirmReport(state, id, who) {
	const h = handleOf(who);
	if (!h) throw new LedgerError("invalid", "Add your name or handle");
	const s = clone$6(state);
	const r = report(s, id);
	if (r.by === h) throw new LedgerError("invalid", "You can't confirm your own report");
	if (!r.confirms.includes(h)) r.confirms.push(h);
	r.flags = r.flags.filter((f) => f !== h);
	return s;
}
/** Mark a report as wrong. Once enough people flag it, it leaves the map until staff restore it. */
function flagReport(state, id, who) {
	const h = handleOf(who);
	if (!h) throw new LedgerError("invalid", "Add your name or handle");
	const s = clone$6(state);
	const r = report(s, id);
	if (r.by === h) throw new LedgerError("invalid", "You can't flag your own report. Ask staff to remove it.");
	if (!r.flags.includes(h)) r.flags.push(h);
	r.confirms = r.confirms.filter((c) => c !== h);
	if (!r.hidden && r.flags.length >= s.drops.flagLimit) r.hidden = "flags";
	return s;
}
var depotSpot = (s) => Object.values(s.drops.stores).find((x) => x.depot) ?? {
	x: 0,
	y: 0
};
/** Reports on the map: the last day only, hidden ones left out, newest first. */
function mapPins(s, at, opts = {}) {
	const home = depotSpot(s);
	const q = opts.query?.trim().toLowerCase();
	return Object.values(s.drops.reports).filter((r) => !r.hidden && Date.parse(at) - Date.parse(r.at) <= 24 * HOUR && Date.parse(r.at) <= Date.parse(at)).map((r) => {
		const st = s.drops.stores[r.storeId];
		return {
			report: r,
			store: st,
			bucket: ageBucket(r.at, at),
			miles: milesBetween(st, home),
			depot: depotLine(s, r.productId)
		};
	}).filter((p) => opts.radiusMi === void 0 ? true : p.miles <= opts.radiusMi).filter((p) => !q || p.report.product.toLowerCase().includes(q) || p.report.productId && s.products[p.report.productId]?.name.toLowerCase().includes(q)).sort((a, b) => b.report.at.localeCompare(a.report.at));
}
/** Reports staff should look at: flagged or hidden, newest first. */
function reviewQueue(s) {
	return Object.values(s.drops.reports).filter((r) => r.hidden || r.flags.length > 0).sort((a, b) => b.at.localeCompare(a.at));
}
function addWatch(state, input) {
	const handle = handleOf(input.handle);
	if (!handle) throw new LedgerError("invalid", "Add a name or handle for the alert");
	if (!input.query.trim()) throw new LedgerError("invalid", "Say what to watch for");
	if (!Number.isFinite(input.radiusMi) || input.radiusMi <= 0 || input.radiusMi > 50) throw new LedgerError("invalid", "Pick a radius between 1 and 50 miles");
	const s = clone$6(state);
	const id = nextId(s, "wch");
	s.drops.watches[id] = {
		id,
		handle,
		query: input.query.trim(),
		radiusMi: input.radiusMi
	};
	return {
		state: s,
		watchId: id
	};
}
var words$1 = (t) => t.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2);
var ALIASES = {
	etb: "elite trainer box",
	bb: "booster box"
};
/** The catalog item a collector's words most likely mean. Needs at least two matching words. */
function matchProduct(s, text) {
	const want = words$1(text.toLowerCase().replace(/\b(etb|bb)\b/g, (m) => ALIASES[m]));
	let best;
	let score = 1;
	for (const p of Object.values(s.products)) {
		if (!p.active || p.kind !== "sealed") continue;
		const have = new Set(words$1(p.name));
		const n = want.filter((w) => have.has(w)).length;
		if (n > score) {
			best = p;
			score = n;
		}
	}
	return best;
}
/** Only when Card Depot 412 has it for sale right now. No line means no stock, so nothing is shown. */
function depotLine(s, productId) {
	if (!productId) return void 0;
	const p = s.products[productId];
	if (!p || !p.active) return void 0;
	const available = stockOf(s, productId).available;
	if (available <= 0) return void 0;
	return {
		productId,
		name: p.name,
		priceCents: p.shelfPriceCents,
		available
	};
}
function addIncoming(state, input) {
	if (!Number.isInteger(input.qty) || input.qty < 1) throw new LedgerError("invalid", "Quantity must be a whole number of at least 1");
	if (!Number.isInteger(input.unitCostCents) || input.unitCostCents < 0) throw new LedgerError("invalid", "Unit cost must be whole cents");
	if (!/^\d{4}-\d{2}-\d{2}$/.test(input.eta)) throw new LedgerError("invalid", "Give the arrival date as a day");
	if (!input.supplier.trim()) throw new LedgerError("invalid", "Name the supplier");
	const s = clone$6(state);
	const p = s.products[input.productId];
	if (!p) throw new LedgerError("not_found", "That item is not in the catalog");
	const id = nextId(s, "inc");
	s.drops.incoming[id] = {
		id,
		productId: p.id,
		qty: input.qty,
		unitCostCents: input.unitCostCents,
		eta: input.eta,
		supplier: input.supplier.trim(),
		status: "ordered"
	};
	log(s, input.at, `${input.qty} × ${p.name} on order from ${input.supplier.trim()}, due ${input.eta}`);
	return {
		state: s,
		incomingId: id
	};
}
function markIncomingShipped(state, id, at) {
	const s = clone$6(state);
	const inc = s.drops.incoming[id];
	if (!inc) throw new LedgerError("not_found", "That shipment is gone");
	if (inc.status !== "ordered") throw new LedgerError("bad_state", "Only an ordered shipment can be marked shipped");
	inc.status = "shipped";
	log(s, at, `Shipment of ${s.products[inc.productId]?.name} marked shipped`);
	return s;
}
/** Depot's open orders, soonest first. */
function incomingBoard(s, at) {
	const today = at.slice(0, 10);
	return Object.values(s.drops.incoming).filter((i) => i.status !== "received").map((i) => ({
		shipment: i,
		product: s.products[i.productId],
		waiting: s.wants.filter((w) => w.productId === i.productId && !w.notifiedAt).length,
		late: i.eta < today
	})).filter((r) => r.product).sort((a, b) => a.shipment.eta.localeCompare(b.shipment.eta));
}
function addNote(state, input) {
	if (!input.by.trim()) throw new LedgerError("invalid", "Who is posting this?");
	const text = input.text.trim();
	if (!text) throw new LedgerError("invalid", "Write the note first");
	if (text.length > 280) throw new LedgerError("invalid", "Keep a drop note under 280 characters");
	const s = clone$6(state);
	if (input.productId && !s.products[input.productId]) throw new LedgerError("not_found", "That item is not in the catalog");
	const id = nextId(s, "nte");
	s.drops.notes[id] = {
		id,
		at: input.at,
		by: input.by.trim(),
		text,
		productId: input.productId
	};
	log(s, input.at, `${input.by.trim()} posted a drop note`);
	return {
		state: s,
		noteId: id
	};
}
function dropFeed(s) {
	return Object.values(s.drops.notes).sort((a, b) => b.at.localeCompare(a.at));
}
var words = (t) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/).filter((x) => x.length > 1);
/** Products for the same card: every word of the listing's card name, and the number when both have one. */
function sameCard(s, l) {
	const need = words(l.card.name);
	const num = l.card.number?.split("/")[0].replace(/^0+/, "");
	return Object.values(s.products).filter((p) => {
		if (!p.card) return false;
		const have = /* @__PURE__ */ new Set([...words(p.card.name), ...words(p.name)]);
		if (!need.every((w) => have.has(w))) return false;
		const pn = p.card.number?.split("/")[0].replace(/^0+/, "");
		if (num && pn && num !== pn) return false;
		if (l.card.set && p.card.set && !words(l.card.set).every((w) => words(`${p.card.set} ${p.name}`).includes(w))) return false;
		return true;
	});
}
function marketForListing(s, l) {
	for (const p of sameCard(s, l)) {
		const c = s.comps?.[p.id];
		if (!c || !c.source) continue;
		const cents = !l.card.grader ? c.rawCents : l.card.grade === "10" ? c.psa10Cents : l.card.grade === "9" ? c.psa9Cents : void 0;
		if (l.card.grader && l.card.grader !== "PSA") return {};
		if (cents) return {
			cents,
			from: c.source
		};
	}
	return {};
}
/** Score each listing. dealPct is how far under market counts as a deal (0.2 = 20% under). */
function findDeals(s, listings, at = (/* @__PURE__ */ new Date()).toISOString(), dealPct = .2) {
	const wants = Object.values(s.slabBuyers?.wants ?? {}).filter((w) => w.active);
	return listings.map((l) => {
		const landed = l.priceCents + l.shippingCents;
		const m = marketForListing(s, l);
		const stale = (Date.parse(at) - Date.parse(l.fetchedAt)) / 36e5 > 24;
		const ended = !!l.endsAt && l.endsAt <= at;
		const flags = [];
		if (l.source === "sample") flags.push("Sample listing");
		if (l.kind === "auction") flags.push("Auction: the price can still go up");
		if (stale) flags.push(`Read more than 24 hours ago`);
		if (ended) flags.push("Listing has ended");
		if (l.seller?.pct !== void 0 && l.seller.pct < 98) flags.push(`Seller feedback ${l.seller.pct}%`);
		if (l.seller?.feedback !== void 0 && l.seller.feedback < 50) flags.push("New seller");
		const buyers = l.card.grader ? wants.filter((w) => slabFits(l, landed, w)).map((w) => ({
			customerId: w.customerId,
			name: s.customers[w.customerId]?.name ?? "Customer",
			maxCents: w.maxCents
		})) : [];
		const onHand = sameCard(s, l).filter((p) => l.card.grader ? p.card?.grader === l.card.grader && p.card?.grade === l.card.grade : !p.card?.grader).reduce((n, p) => n + stockOf(s, p.id).available, 0);
		if (!m.cents) return {
			listing: l,
			landedCents: landed,
			verdict: "unknown",
			why: "No market price on file for this card at this grade. Look it up before deciding.",
			buyers,
			onHand,
			stale,
			flags
		};
		const gap = (m.cents - landed) / m.cents;
		const verdict = ended ? "unknown" : gap >= dealPct ? "deal" : gap >= 0 ? "fair" : "over";
		const why = verdict === "deal" ? `${fmt(m.cents - landed)} under the shop's market price, shipping included.` : verdict === "fair" ? `Close to market: ${fmt(m.cents - landed)} under, shipping included.` : verdict === "over" ? `${fmt(landed - m.cents)} over the shop's market price.` : "Listing has ended.";
		return {
			listing: l,
			landedCents: landed,
			marketCents: m.cents,
			marketFrom: m.from,
			gapPct: gap,
			verdict,
			why,
			buyers,
			onHand,
			stale,
			flags
		};
	}).sort((a, b) => rank(a) - rank(b) || (b.gapPct ?? -9) - (a.gapPct ?? -9));
}
var rank = (r) => (r.verdict === "deal" ? 0 : r.verdict === "fair" ? 1 : r.verdict === "unknown" ? 2 : 3) - (r.buyers.length ? .5 : 0) + (r.stale ? .8 : 0);
function slabFits(l, landed, w) {
	return fits({
		kind: "graded",
		name: l.title,
		shelfPriceCents: landed,
		card: {
			name: l.card.name,
			set: l.card.set ?? "",
			number: l.card.number ?? "",
			grader: l.card.grader,
			grade: l.card.grade,
			game: ""
		}
	}, w);
}
// src/ledger/dealSample.ts
function sampleListings(s, at = (/* @__PURE__ */ new Date()).toISOString()) {
	const hr = (h) => (/* @__PURE__ */ new Date(Date.parse(at) - h * 36e5)).toISOString();
	const later = (h) => new Date(Date.parse(at) + h * 36e5).toISOString();
	const comp = (name, grade) => {
		const p = Object.values(s.products).find((x) => x.card?.name === name && s.comps?.[x.id]);
		const c = p ? s.comps[p.id] : void 0;
		return (grade === "10" ? c?.psa10Cents : grade === "9" ? c?.psa9Cents : c?.rawCents) ?? 0;
	};
	const at$ = (cents, k, fallback) => cents ? Math.round(cents * k / 100) * 100 - 1 : fallback;
	let n = 0;
	const id = () => `smp_${++n}`;
	return [
		{
			id: id(),
			source: "sample",
			kind: "buy_now",
			title: "PSA 10 Umbreon ex 161/131 Prismatic Evolutions",
			fetchedAt: hr(2),
			priceCents: at$(comp("Umbreon ex", "10"), .72, 139999),
			shippingCents: 1500,
			seller: {
				feedback: 2140,
				pct: 99.8
			},
			card: {
				name: "Umbreon ex",
				set: "Prismatic Evolutions",
				number: "161/131",
				grader: "PSA",
				grade: "10"
			}
		},
		{
			id: id(),
			source: "sample",
			kind: "buy_now",
			title: "Charizard ex 199/165 SIR 151 PSA 10 GEM MINT",
			fetchedAt: hr(1),
			priceCents: at$(comp("Charizard ex", "10"), .74, 32999),
			shippingCents: 1200,
			seller: {
				feedback: 860,
				pct: 100
			},
			card: {
				name: "Charizard ex",
				set: "151",
				number: "199/165",
				grader: "PSA",
				grade: "10"
			}
		},
		{
			id: id(),
			source: "sample",
			kind: "auction",
			title: "2024 Topps Chrome Paul Skenes RC PSA 9",
			fetchedAt: hr(3),
			endsAt: later(20),
			priceCents: at$(comp("Paul Skenes", "9"), .6, 6500),
			shippingCents: 500,
			seller: {
				feedback: 310,
				pct: 99.1
			},
			card: {
				name: "Paul Skenes",
				set: "2024 Topps Chrome",
				grader: "PSA",
				grade: "9"
			}
		},
		{
			id: id(),
			source: "sample",
			kind: "buy_now",
			title: "Team Rocket's Mewtwo ex 231/182 NM raw",
			fetchedAt: hr(4),
			priceCents: at$(comp("Team Rocket's Mewtwo ex"), .92, 9999),
			shippingCents: 400,
			seller: {
				feedback: 95,
				pct: 98.9
			},
			card: {
				name: "Team Rocket's Mewtwo ex",
				set: "Destined Rivals",
				number: "231/182"
			}
		},
		{
			id: id(),
			source: "sample",
			kind: "buy_now",
			title: "Umbreon ex 161/131 raw pack fresh",
			fetchedAt: hr(2),
			priceCents: at$(comp("Umbreon ex"), 1.18, 129999),
			shippingCents: 500,
			seller: {
				feedback: 12,
				pct: 100
			},
			card: {
				name: "Umbreon ex",
				set: "Prismatic Evolutions",
				number: "161/131"
			}
		},
		{
			id: id(),
			source: "sample",
			kind: "buy_now",
			title: "Charizard ex 199/165 BGS 9.5",
			fetchedAt: hr(5),
			priceCents: 27500,
			shippingCents: 1200,
			seller: {
				feedback: 4400,
				pct: 99.6
			},
			card: {
				name: "Charizard ex",
				set: "151",
				number: "199/165",
				grader: "BGS",
				grade: "9.5"
			}
		},
		{
			id: id(),
			source: "sample",
			kind: "buy_now",
			title: "PSA 10 Charizard ex 199/165 (read yesterday)",
			fetchedAt: hr(30),
			priceCents: at$(comp("Charizard ex", "10"), .7, 30999),
			shippingCents: 1500,
			seller: {
				feedback: 40,
				pct: 96.5
			},
			card: {
				name: "Charizard ex",
				set: "151",
				number: "199/165",
				grader: "PSA",
				grade: "10"
			}
		}
	];
}
// src/ledger/trades.ts
/** What a bulk count is worth at a tier's rate. */
var bulkTierOffer = (t, count, payout) => {
	const rate = payout === "cash" ? t.cashCents : t.creditCents;
	return t.unit === "per_1000" ? Math.round(count * rate / 1e3) : count * rate;
};
var clone$5 = (v) => structuredClone(v);
var norm = (x) => (x ?? "").trim().toLowerCase();
/** Market price for a card from any matching card already priced in the system. Undefined when there's nothing on file. */
function marketOnFile(s, card) {
	const name = norm(card.name);
	if (name.length < 3) return void 0;
	for (const [pid, c] of Object.entries(s.comps)) {
		const pc = s.products[pid]?.card;
		if (!pc || norm(pc.name) !== name) continue;
		if (card.number && norm(pc.number) !== norm(card.number)) continue;
		if (card.grader) {
			const v = card.grade === "10" ? c.psa10Cents : card.grade === "9" ? c.psa9Cents : void 0;
			if (v) return v;
			continue;
		}
		if (c.rawCents) {
			const f = CONDITIONS.find((x) => x[0] === (card.condition ?? "NM"))?.[2] ?? 1;
			return Math.round(c.rawCents * f);
		}
	}
}
function estimate(s, card) {
	const m = marketOnFile(s, card);
	if (!m) return void 0;
	return {
		marketCents: m,
		...buyOffer(m, s.buyRates.hitCashPct, s.buyRates.hitCreditPct)
	};
}
function requestTrade(state, input) {
	if (!input.name.trim()) throw new LedgerError("invalid", "Add a name so the shop knows who is coming in");
	const cards = input.cards.filter((c) => c.card.name.trim());
	const bulk = (input.bulk ?? []).filter((b) => b.count > 0);
	if (cards.length === 0 && bulk.length === 0) throw new LedgerError("invalid", "Add at least one card or a bulk count");
	for (const b of bulk) {
		if (!state.buyRates.tiers[b.tierId]) throw new LedgerError("not_found", "No such bulk tier");
		if (!Number.isInteger(b.count) || b.count < 0) throw new LedgerError("invalid", "Bulk counts must be whole numbers");
	}
	for (const c of cards) if (!Number.isInteger(c.qty) || c.qty < 1) throw new LedgerError("invalid", "Quantity must be 1 or more");
	if (input.customerId && !state.customers[input.customerId]) throw new LedgerError("not_found", "No such customer");
	const s = clone$5(state);
	const id = nextId(s, "trd");
	const n = Object.keys(s.trades).length + 1;
	const req = {
		id,
		number: `TR-${String(1e3 + n)}`,
		at: input.at,
		name: input.name.trim(),
		contact: input.contact?.trim() || void 0,
		customerId: input.customerId,
		cards: cards.map((c) => ({
			card: {
				...c.card,
				name: c.card.name.trim(),
				set: c.card.set.trim(),
				number: c.card.number.trim()
			},
			qty: c.qty,
			estimate: estimate(state, c.card)
		})),
		status: "new",
		bulk: bulk.length ? bulk : void 0,
		file: input.file?.trim().slice(0, 120) || void 0
	};
	s.trades[id] = req;
	const bulkN = bulk.reduce((n, b) => n + b.count, 0);
	log(s, input.at, `Trade-in request ${req.number} from ${req.name}: ${cards.length} card${cards.length === 1 ? "" : "s"}${bulkN ? ` and about ${bulkN} bulk` : ""}${req.file ? ` (from ${req.file})` : ""}`);
	return {
		state: s,
		tradeId: id
	};
}
function setTradeStatus(state, id, status, at) {
	const s = clone$5(state);
	const t = s.trades[id];
	if (!t) throw new LedgerError("not_found", "No such trade-in request");
	t.status = status;
	t.closedAt = status === "bought" || status === "declined" ? at : void 0;
	log(s, at, `Trade-in ${t.number} marked ${status}`);
	return s;
}
/** Totals for a request's cards that have an estimate. */
function tradeTotals(t, r) {
	let cash = 0;
	let credit = 0;
	let priced = 0;
	for (const c of t.cards) {
		if (!c.estimate) continue;
		cash += c.estimate.cashCents * c.qty;
		credit += c.estimate.creditCents * c.qty;
		priced += c.qty;
	}
	const total = t.cards.reduce((n, c) => n + c.qty, 0);
	let bulkCards = 0;
	for (const b of t.bulk ?? []) {
		const tier = r?.tiers[b.tierId];
		bulkCards += b.count;
		if (!tier) continue;
		cash += bulkTierOffer(tier, b.count, "cash");
		credit += bulkTierOffer(tier, b.count, "credit");
	}
	return {
		cashCents: cash,
		creditCents: credit,
		priced,
		total,
		bulkCards
	};
}
var openTrades = (s) => Object.values(s.trades).filter((t) => t.status === "new" || t.status === "seen").sort((a, b) => b.at.localeCompare(a.at));
// src/ledger/siteCheck.ts
function siteCheck(s, today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)) {
	const live = Object.values(s.products).filter((p) => p.active && !p.ticketFor);
	return {
		soldOutSealed: live.filter((p) => p.kind === "sealed" && !p.contains && stockOf(s, p.id).available === 0 && !(p.releaseDate && p.releaseDate > today)),
		noMarket: live.filter((p) => p.kind !== "sealed" && stockOf(s, p.id).available > 0 && !marketFor(s, p.id)),
		noDescription: live.filter((p) => p.kind === "sealed" && !p.contains && stockOf(s, p.id).available > 0 && !p.description?.trim())
	};
}
// src/ledger/grading.ts
var clone$4 = (v) => structuredClone(v);
/** PSA prices as listed on psacard.com/pricing from Feb 10, 2026 (checked Nov 24, 2026). Other graders: the shop enters its own fee. */
var GRADING_TIERS = [
	{
		grader: "PSA",
		name: "Value Bulk",
		feeCents: 2499,
		note: "Collectors Club members only"
	},
	{
		grader: "PSA",
		name: "Value",
		feeCents: 3299
	},
	{
		grader: "PSA",
		name: "Value Plus",
		feeCents: 4999,
		days: 45
	},
	{
		grader: "PSA",
		name: "Value Max",
		feeCents: 6499,
		days: 35
	},
	{
		grader: "PSA",
		name: "Regular",
		feeCents: 7999,
		days: 25
	},
	{
		grader: "BGS",
		name: "Standard",
		note: "Enter your fee"
	},
	{
		grader: "CGC",
		name: "Standard",
		note: "Enter your fee"
	},
	{
		grader: "SGC",
		name: "Standard",
		note: "Enter your fee"
	}
];
var int$1 = (n, what) => {
	if (n === void 0) return 0;
	if (!Number.isInteger(n) || n < 0) throw new LedgerError("invalid", `${what} must be whole cents, $0 or more`);
	return n;
};
function addBusinessDays(iso, days) {
	const d = new Date(iso);
	let left = days;
	while (left > 0) {
		d.setUTCDate(d.getUTCDate() + 1);
		const wd = d.getUTCDay();
		if (wd !== 0 && wd !== 6) left -= 1;
	}
	return d.toISOString().slice(0, 10);
}
function sub(s, id) {
	const x = s.grading[id];
	if (!x) throw new LedgerError("not_found", "No such grading submission");
	return x;
}
function createSubmission(state, input) {
	const fee = int$1(input.feePerCardCents, "Grading fee");
	if (fee === 0) throw new LedgerError("invalid", "Enter the grading fee per card");
	const s = clone$4(state);
	const id = nextId(s, "gsb");
	const number = `GS-${1e3 + Object.keys(s.grading).length + 1}`;
	s.grading[id] = {
		id,
		number,
		grader: input.grader,
		tier: input.tier.trim() || "Standard",
		feePerCardCents: fee,
		createdAt: input.at,
		status: "building",
		cards: [],
		note: input.note
	};
	log(s, input.at, `Started ${input.grader} submission ${number} (${input.tier}, ${(fee / 100).toFixed(2)} a card)`);
	return {
		state: s,
		submissionId: id
	};
}
/** Takes one copy of a raw card off the shelf and into a submission that's still being built. */
function addCardToSubmission(state, submissionId, productId, at) {
	const s = clone$4(state);
	const x = sub(s, submissionId);
	if (x.status !== "building") throw new LedgerError("bad_state", `${x.number} has already been sent`);
	const p = s.products[productId];
	if (!p) throw new LedgerError("not_found", "No such item");
	if (p.kind !== "raw") throw new LedgerError("invalid", "Only raw cards can go in a grading submission");
	const b = batchesFor(s, productId).find((y) => s.stock[y.id].available > 0);
	if (!b) throw new LedgerError("oversell", `${p.name} has none on the shelf to send`);
	s.stock[b.id].available -= 1;
	s.adjustments.push({
		id: nextId(s, "adj"),
		at,
		batchId: b.id,
		qty: 1,
		kind: "to_grading",
		note: `Into ${x.number}`
	});
	x.cards.push({
		productId,
		batchId: b.id,
		rawCostCents: b.unitCostCents
	});
	log(s, at, `Added ${p.name} to ${x.number}`);
	return s;
}
function markSubmissionSent(state, submissionId, input) {
	const s = clone$4(state);
	const x = sub(s, submissionId);
	if (x.status !== "building") throw new LedgerError("bad_state", `${x.number} has already been sent`);
	if (x.cards.length === 0) throw new LedgerError("invalid", "Add at least one card before sending");
	x.status = "sent";
	x.sentAt = input.at;
	x.shipToCents = int$1(input.shippingCents, "Shipping");
	x.insuranceCents = int$1(input.insuranceCents, "Insurance");
	x.tracking = input.tracking?.trim() || void 0;
	const tier = GRADING_TIERS.find((t) => t.grader === x.grader && t.name === x.tier);
	x.expectedBy = tier?.days ? addBusinessDays(input.at, tier.days) : void 0;
	log(s, input.at, `Sent ${x.number} to ${x.grader}: ${x.cards.length} card${x.cards.length === 1 ? "" : "s"}`);
	return s;
}
/** What one card in a submission really costs: the raw card, the fee, and its share of shipping and insurance both ways. */
function cardCost(x, c) {
	const n = Math.max(1, x.cards.length);
	const shared = (x.shipToCents ?? 0) + (x.insuranceCents ?? 0) + (x.shipBackCents ?? 0);
	const share = Math.floor(shared / n) + (x.cards.indexOf(c) < shared % n ? 1 : 0);
	return {
		rawCents: c.rawCostCents,
		feeCents: x.feePerCardCents,
		shippingCents: share,
		totalCents: c.rawCostCents + x.feePerCardCents + share
	};
}
/** Enter what came back. Every graded card becomes its own slab at its true cost; a card that came back without a grade goes back on the shelf. */
function recordGrades(state, submissionId, input) {
	const x0 = sub(state, submissionId);
	if (x0.status !== "sent") throw new LedgerError("bad_state", x0.status === "returned" ? `${x0.number} is already back` : `${x0.number} hasn't been sent yet`);
	if (input.results.length !== x0.cards.length) throw new LedgerError("invalid", "Enter a result for every card");
	for (const r of input.results) {
		if (r.grade && !/^(10|[1-9](\.5)?)$/.test(r.grade.trim())) throw new LedgerError("invalid", `"${r.grade}" isn't a grade`);
		if (r.priceCents !== void 0) int$1(r.priceCents, "Price");
	}
	let s = clone$4(state);
	const x = s.grading[submissionId];
	x.shipBackCents = int$1(input.shipBackCents, "Return shipping");
	for (let i = 0; i < x0.cards.length; i++) {
		const cur = s.grading[submissionId];
		const c = cur.cards[i];
		const r = input.results[i];
		const raw = s.products[c.productId];
		const cost = cardCost(cur, c);
		if (!r.grade?.trim()) {
			s.stock[c.batchId].available += 1;
			s.adjustments.push({
				id: nextId(s, "adj"),
				at: input.at,
				batchId: c.batchId,
				qty: 1,
				kind: "from_grading",
				note: `${x.number}: no grade`
			});
			c.result = {
				grade: void 0,
				lostCents: cost.feeCents + cost.shippingCents
			};
			continue;
		}
		const grade = r.grade.trim();
		const card = {
			...raw.card,
			condition: void 0,
			grader: x.grader,
			grade,
			cert: r.cert?.trim() || void 0
		};
		const comps = s.comps[c.productId];
		const market = x.grader === "PSA" && comps ? grade === "10" ? comps.psa10Cents : grade === "9" ? comps.psa9Cents : void 0 : void 0;
		const price = r.priceCents ?? (market ? Math.round(market / 100) * 100 - 1 : raw.shelfPriceCents);
		const sku = `SLB-${(s.seq + 1).toString(36).toUpperCase().padStart(4, "0")}`;
		const added = addProduct(s, {
			sku,
			name: `${x.grader} ${grade} ${card.name} ${card.number} · ${card.set}`,
			category: "Graded",
			kind: "graded",
			shelfPriceCents: price,
			card,
			description: `Graded by ${x.grader} through the shop (${x.number}). Exact slab shown.`,
			at: input.at
		});
		s = added.state;
		s = receiveBatch(s, {
			productId: added.productId,
			qty: 1,
			unitCostCents: cost.totalCents,
			at: input.at,
			supplier: `Graded by ${x.grader} (${x.number})`,
			reference: card.cert ? `cert ${card.cert}` : x.number
		}).state;
		s = clone$4(s);
		if (comps) s.comps[added.productId] = { ...comps };
		s.grading[submissionId].cards[i].result = {
			grade,
			cert: card.cert,
			slabProductId: added.productId
		};
	}
	const y = s.grading[submissionId];
	y.status = "returned";
	y.returnedAt = input.at;
	const graded = y.cards.filter((c) => c.result?.grade);
	log(s, input.at, `${y.number} back from ${y.grader}: ${graded.length} graded${graded.length ? ` (${graded.map((c) => c.result.grade).join(", ")})` : ""}`);
	return s;
}
function soldFor(s, productId) {
	let total;
	for (const o of Object.values(s.orders)) {
		if (o.status !== "paid") continue;
		for (const l of o.lines) if (l.productId === productId) total = (total ?? 0) + l.unitPriceCents * l.qty - l.discountCents;
	}
	return total;
}
function slabLines(s) {
	const out = [];
	for (const x of Object.values(s.grading)) {
		if (x.status !== "returned") continue;
		for (const c of x.cards) {
			const cost = cardCost(x, c).totalCents;
			const raw = s.products[c.productId];
			if (!c.result?.slabProductId) {
				out.push({
					submission: x.number,
					name: raw?.name ?? "Card",
					costCents: c.result?.lostCents ?? 0
				});
				continue;
			}
			const slab = s.products[c.result.slabProductId];
			const m = marketFor(s, slab.id);
			const sold = soldFor(s, slab.id);
			out.push({
				submission: x.number,
				name: `${slab.card?.name ?? slab.name} (${gradeLabel(slab.card)})`,
				grade: c.result.grade,
				cert: c.result.cert,
				costCents: cost,
				marketCents: m,
				expectedMarginCents: sold === void 0 && m !== void 0 ? m - cost : void 0,
				soldCents: sold,
				keptCents: sold !== void 0 ? sold - cost : void 0,
				slabProductId: slab.id
			});
		}
	}
	return out;
}
function gradingReport(s) {
	const subs = Object.values(s.grading);
	const out = subs.filter((x) => x.status === "sent");
	const atGrader = out.reduce((n, x) => n + x.cards.length, 0);
	const atGraderCostCents = out.reduce((n, x) => n + x.cards.reduce((a, c) => a + c.rawCostCents + x.feePerCardCents, 0), 0);
	const lines = slabLines(s);
	const graded = lines.filter((l) => l.grade);
	const tens = graded.filter((l) => l.grade === "10").length;
	const avgSlabCostCents = graded.length ? Math.round(graded.reduce((n, l) => n + l.costCents, 0) / graded.length) : 0;
	const expectedMarginCents = graded.reduce((n, l) => n + (l.expectedMarginCents ?? 0), 0);
	const keptCents = graded.reduce((n, l) => n + (l.keptCents ?? 0), 0);
	const sold = graded.filter((l) => l.soldCents !== void 0).length;
	const noGradeLostCents = lines.filter((l) => !l.grade).reduce((n, l) => n + l.costCents, 0);
	return {
		building: subs.filter((x) => x.status === "building").length,
		sent: out.length,
		atGrader,
		atGraderCostCents,
		returnedCards: lines.length,
		graded: graded.length,
		tens,
		tenRatePct: graded.length ? Math.round(tens / graded.length * 100) : 0,
		avgSlabCostCents,
		expectedMarginCents,
		sold,
		keptCents,
		noGradeLostCents
	};
}
/** Sent submissions past their expected date. */
function lateSubmissions(s, today) {
	return Object.values(s.grading).filter((x) => x.status === "sent" && x.expectedBy && x.expectedBy < today);
}
// src/ledger/storeMoney.ts
var clone$3 = (v) => structuredClone(v);
var int = (v, what, min = 0) => {
	if (!Number.isInteger(v) || v < min) throw new LedgerError("invalid", `${what} must be whole cents${min ? " and more than zero" : ""}`);
};
var normCode = (c) => c.replace(/[\s-]/g, "").toUpperCase();
/** Codes look like DG-4821-7730. The check digit at the end catches a mistyped code at the counter. */
function makeCode(seq) {
	const body = String((seq * 7919 + 104729) % 1e8).padStart(8, "0").slice(0, 7);
	const all = body + body.split("").reduce((n, d, i) => n + Number(d) * (i % 2 ? 3 : 1), 0) % 10;
	return `DG-${all.slice(0, 4)}-${all.slice(4)}`;
}
function validCode(code) {
	const d = normCode(code).replace(/^DG/, "");
	if (!/^\d{8}$/.test(d)) return false;
	return d.slice(0, 7).split("").reduce((n, x, i) => n + Number(x) * (i % 2 ? 3 : 1), 0) % 10 === Number(d[7]);
}
function findGiftCard(s, code) {
	const c = normCode(code);
	return Object.values(s.giftCards).find((g) => normCode(g.code) === c);
}
/** Sell a gift card. The money is held for the card's holder, not counted as a sale until it's spent. */
function issueGiftCard(state, input) {
	int(input.amountCents, "Gift card amount", 1);
	if (input.amountCents > state.policies.giftCardMaxCents) throw new LedgerError("invalid", `Gift cards top out at ${fmt(state.policies.giftCardMaxCents)}`);
	if (input.customerId && !state.customers[input.customerId]) throw new LedgerError("not_found", "No such customer");
	const s = clone$3(state);
	const id = nextId(s, "gft");
	const code = makeCode(s.seq);
	s.giftCards[id] = {
		id,
		code,
		issuedAt: input.at,
		initialCents: input.amountCents,
		balanceCents: input.amountCents,
		customerId: input.customerId,
		soldVia: input.soldVia,
		history: [{
			at: input.at,
			cents: input.amountCents,
			ref: input.soldVia === "promo" ? "given as a promo" : `sold, paid by ${input.soldVia}`
		}],
		status: "active"
	};
	log(s, input.at, `Gift card ${code} issued for ${fmt(input.amountCents)} (${input.soldVia})`);
	return {
		state: s,
		giftCardId: id,
		code
	};
}
function spendGift(s, code, cents, at, ref) {
	const g = findGiftCard(s, code);
	if (!g) throw new LedgerError("not_found", validCode(code) ? "No gift card with that code" : "That code doesn't check out. Look again at the card.");
	if (g.status !== "active") throw new LedgerError("bad_state", `Gift card ${g.code} was voided`);
	if (g.balanceCents < cents) throw new LedgerError("bad_state", `Gift card ${g.code} only has ${fmt(g.balanceCents)} on it`);
	const out = clone$3(s);
	const x = out.giftCards[g.id];
	x.balanceCents -= cents;
	x.history.push({
		at,
		cents: -cents,
		ref
	});
	return out;
}
/** Pay one sale with any mix of gift card, store credit and North or cash. Either everything goes through, or nothing changes. */
function payOrder(state, input) {
	const o = state.orders[input.orderId];
	if (!o) throw new LedgerError("not_found", "No such order");
	const due = orderTotal(o);
	const tenders = [];
	let s = state;
	if (input.gift && input.gift.cents > 0) {
		int(input.gift.cents, "Gift card amount", 1);
		s = spendGift(s, input.gift.code, input.gift.cents, input.at, `order ${o.number}`);
		tenders.push({
			kind: "gift",
			ref: findGiftCard(s, input.gift.code).code,
			cents: input.gift.cents
		});
	}
	if (input.credit && input.credit.cents > 0) {
		int(input.credit.cents, "Store credit", 1);
		s = adjustCredit(s, input.credit.customerId, -input.credit.cents, input.at, `order ${o.number}`);
		tenders.push({
			kind: "credit",
			ref: input.credit.customerId,
			cents: input.credit.cents
		});
	}
	const covered = tenders.reduce((n, t) => n + t.cents, 0);
	if (covered > due) throw new LedgerError("invalid", `That covers ${fmt(covered)}, more than the ${fmt(due)} due`);
	const left = due - covered;
	if (left > 0 && !input.rest) throw new LedgerError("invalid", `${fmt(left)} still due. Run a card or take cash for the rest.`);
	const only = tenders.length === 1 && left === 0 ? tenders[0].kind : void 0;
	const pay = left > 0 ? {
		processor: input.rest.processor,
		transactionId: input.rest.transactionId,
		amountCents: left,
		tipCents: 0,
		feeCents: input.rest.processor === "cash" ? 0 : input.rest.feeCents,
		at: input.at,
		tenders: tenders.length ? tenders : void 0
	} : {
		processor: only === "credit" ? "credit" : only === "gift" ? "gift" : "credit",
		transactionId: `${tenders.map((t) => t.kind).join("+")}_${o.id}`,
		amountCents: 0,
		tipCents: 0,
		feeCents: 0,
		at: input.at,
		tenders
	};
	return recordPayment(s, o.id, pay);
}
var addDays = (iso, days) => new Date(Date.parse(iso) + days * 864e5).toISOString();
function layawayPaid(l) {
	return l.payments.reduce((n, p) => n + p.cents, 0);
}
function layawayStatus(s, id, now) {
	const l = s.layaways[id];
	const o = s.orders[l.orderId];
	const total = orderTotal(o);
	const paid = layawayPaid(l);
	return {
		total,
		paid,
		left: total - paid,
		overdue: l.status === "open" && now > l.dueBy,
		daysLeft: Math.ceil((Date.parse(l.dueBy) - Date.parse(now)) / 864e5)
	};
}
/** Hold items for a customer who pays over time. The first payment must meet the deposit. Items are held off the shelf until it's paid or cancelled. */
function startLayaway(state, input) {
	const c = state.customers[input.customerId];
	if (!c) throw new LedgerError("invalid", "A layaway needs a customer on file");
	const pol = state.policies;
	const r = createOrder(state, {
		channel: "counter",
		at: input.at,
		fulfillment: "pickup",
		memberId: c.id,
		customerName: c.name,
		lines: input.lines
	});
	const total = orderTotal(r.state.orders[r.orderId]);
	if (total < pol.layawayMinCents) throw new LedgerError("invalid", `Layaway starts at ${fmt(pol.layawayMinCents)}. This is ${fmt(total)}.`);
	const need = Math.ceil(total * pol.layawayDepositPct / 100);
	int(input.deposit.cents, "Deposit", 1);
	if (input.deposit.cents < need) throw new LedgerError("invalid", `The deposit is at least ${fmt(need)} (${pol.layawayDepositPct}%)`);
	if (input.deposit.cents >= total) throw new LedgerError("invalid", "That's the whole price. Ring it up as a sale instead.");
	let s = input.deposit.processor === "credit" ? adjustCredit(r.state, c.id, -input.deposit.cents, input.at, "layaway deposit") : r.state;
	s = clone$3(s);
	const id = nextId(s, "lay");
	const number = `LW-${1e3 + Object.keys(s.layaways).length + 1}`;
	s.layaways[id] = {
		id,
		number,
		customerId: c.id,
		orderId: r.orderId,
		createdAt: input.at,
		dueBy: addDays(input.at, pol.layawayDays),
		payments: [{
			...input.deposit,
			at: input.at
		}],
		status: "open"
	};
	s.orders[r.orderId].layawayId = id;
	s.orders[r.orderId].note = `Layaway ${number}`;
	log(s, input.at, `Layaway ${number} for ${c.name}: ${fmt(total)}, deposit ${fmt(input.deposit.cents)}`);
	return {
		state: s,
		layawayId: id
	};
}
/** Take a payment. The payment that finishes it pays the order and the items are ready for pickup. */
function payLayaway(state, id, p) {
	const l = state.layaways[id];
	if (!l) throw new LedgerError("not_found", "No such layaway");
	if (l.status !== "open") throw new LedgerError("bad_state", `${l.number} is ${l.status}`);
	int(p.cents, "Payment", 1);
	const st = layawayStatus(state, id, p.at);
	if (p.cents > st.left) throw new LedgerError("invalid", `Only ${fmt(st.left)} is left on ${l.number}`);
	let s = p.processor === "credit" ? adjustCredit(state, l.customerId, -p.cents, p.at, `layaway ${l.number}`) : state;
	s = clone$3(s);
	const x = s.layaways[id];
	x.payments.push({ ...p });
	if (p.cents === st.left) {
		const earlier = layawayPaid(x) - p.cents;
		s = recordPayment(s, x.orderId, {
			processor: p.processor === "credit" ? "credit" : p.processor,
			transactionId: p.transactionId ?? `layaway_${x.id}`,
			amountCents: p.cents,
			tipCents: 0,
			feeCents: p.processor === "north" ? void 0 : 0,
			at: p.at,
			tenders: [{
				kind: "layaway",
				ref: x.number,
				cents: earlier
			}]
		});
		s = clone$3(s);
		s.layaways[id].status = "completed";
		s.layaways[id].closedAt = p.at;
		log(s, p.at, `Layaway ${x.number} paid off; ready for pickup`);
	} else log(s, p.at, `Layaway ${x.number}: ${fmt(p.cents)} paid, ${fmt(st.left - p.cents)} left`);
	return s;
}
function layawaySummary(s, now) {
	const open = Object.values(s.layaways).filter((l) => l.status === "open");
	return {
		open: open.length,
		heldCents: open.reduce((n, l) => n + layawayPaid(l), 0),
		leftCents: open.reduce((n, l) => n + layawayStatus(s, l.id, now).left, 0),
		overdue: open.filter((l) => layawayStatus(s, l.id, now).overdue)
	};
}
/** Take a consigned card in. It goes on the shelf like any other, but it stays the consignor's until it sells. */
function consignItem(state, input) {
	const c = state.customers[input.consignorId];
	if (!c) throw new LedgerError("invalid", "Consignment needs the owner on file as a customer");
	const pct = input.payoutPct ?? state.policies.consignPayoutPct;
	if (!(pct > 0 && pct <= 100)) throw new LedgerError("invalid", "Payout percent must be between 1 and 100");
	if (input.floorCents != null && input.floorCents > input.shelfPriceCents) throw new LedgerError("invalid", "The owner's lowest price can't be above the shelf price");
	const r = addProduct(state, {
		sku: input.sku,
		name: input.name,
		category: input.category,
		kind: input.kind,
		card: input.card,
		shelfPriceCents: input.shelfPriceCents,
		description: `Consigned. Sold for its owner.`,
		at: input.at
	});
	let s = receiveBatch(r.state, {
		productId: r.productId,
		qty: input.qty,
		unitCostCents: 0,
		at: input.at,
		supplier: `Consigned by ${c.name}`,
		reference: "consignment"
	}).state;
	s = clone$3(s);
	s.products[r.productId].consignment = {
		consignorId: c.id,
		payoutPct: pct,
		floorCents: input.floorCents,
		since: input.at
	};
	log(s, input.at, `Consigned from ${c.name}: ${input.qty} × ${input.name} at ${fmt(input.shelfPriceCents)}, ${pct}% to the owner`);
	return {
		state: s,
		productId: r.productId
	};
}
/** Consigned items still on the shelf, with how long they've been there. Past the policy's days, they go back to the owner. */
function consignedOnShelf(s, now) {
	return Object.values(s.products).filter((p) => p.consignment && p.active).map((p) => {
		const left = Object.values(s.batches).filter((b) => b.productId === p.id).reduce((n, b) => n + s.stock[b.id].available + Object.values(s.stock[b.id].held).reduce((a, x) => a + x, 0), 0);
		const days = Math.floor((Date.parse(now) - Date.parse(p.consignment.since)) / 864e5);
		return {
			product: p,
			left,
			days,
			overdue: days > s.policies.consignDays
		};
	}).filter((x) => x.left > 0);
}
// src/ledger/assist.ts
var clone$2 = (v) => structuredClone(v);
/** What needs doing today, in the order staff should do it. The back office Today screen and the assistant read the same list. */
function dailyList(s, at) {
	const paid = Object.values(s.orders).filter((o) => o.status === "paid");
	const count = (f) => paid.filter((o) => o.fulfillmentStatus === f).length;
	const products = Object.values(s.products);
	const inspect = products.reduce((n, p) => n + stockOf(s, p.id).inspect, 0);
	const cases = products.filter((p) => p.contains && stockOf(s, p.id).available > 0);
	const low = products.filter((p) => {
		const a = stockOf(s, p.id).available;
		return a > 0 && a <= 2 && !p.contains && !p.ticketFor;
	});
	const site = siteCheck(s, at.slice(0, 10));
	const waiting = waitingProposals(s).length;
	const plural = (n, one, many) => n === 1 ? one : many;
	return [
		{
			key: "approvals",
			n: waiting,
			text: plural(waiting, "assistant request waiting for a staff tap", "assistant requests waiting for a staff tap"),
			tone: "warn"
		},
		{
			key: "pull",
			n: count("preparing"),
			text: plural(count("preparing"), "paid pickup to pull from the shelf", "paid pickups to pull from the shelf"),
			tone: "warn"
		},
		{
			key: "pack",
			n: count("to_pack"),
			text: plural(count("to_pack"), "Whatnot or web order to pack and ship", "Whatnot or web orders to pack and ship"),
			tone: "warn"
		},
		{
			key: "inspect",
			n: inspect,
			text: plural(inspect, "return waiting for a seal check", "returns waiting for a seal check"),
			tone: "bad"
		},
		{
			key: "split",
			n: cases.length,
			text: plural(cases.length, "sealed case not split into boxes yet", "sealed cases not split into boxes yet"),
			pid: cases[0]?.id
		},
		{
			key: "ready",
			n: count("ready"),
			text: plural(count("ready"), "pickup ready, waiting on the customer", "pickups ready, waiting on the customer")
		},
		{
			key: "low",
			n: low.length,
			text: plural(low.length, "item with 2 or fewer left", "items with 2 or fewer left")
		},
		{
			key: "reprice",
			n: priceGaps(s).length,
			text: plural(priceGaps(s).length, "single priced more than 15% off market", "singles priced more than 15% off market"),
			tone: "warn"
		},
		{
			key: "lounge",
			n: checkedInToday(s, at).length,
			text: plural(checkedInToday(s, at).length, "member checked in to the lounge today", "members checked in to the lounge today")
		},
		{
			key: "trades",
			n: Object.values(s.trades).filter((x) => x.status === "new").length,
			text: "trade-in requests from the website, customers coming in",
			tone: "warn"
		},
		{
			key: "soldout",
			n: site.soldOutSealed.length,
			text: "sealed items showing Sold out on the website",
			pid: site.soldOutSealed[0]?.id
		},
		{
			key: "nomarket",
			n: site.noMarket.length,
			text: "singles in the case with no market price on file",
			tone: "warn",
			pid: site.noMarket[0]?.id
		},
		{
			key: "grading",
			n: lateSubmissions(s, at.slice(0, 10)).length,
			text: plural(lateSubmissions(s, at.slice(0, 10)).length, "grading submission past its expected date", "grading submissions past their expected date"),
			tone: "warn"
		},
		{
			key: "renewals",
			n: renewalsDue(s, at.slice(0, 10)).length,
			text: plural(renewalsDue(s, at.slice(0, 10)).length, "membership to renew or lapsed", "memberships to renew or lapsed")
		},
		{
			key: "layaway",
			n: layawaySummary(s, at).overdue.length,
			text: plural(layawaySummary(s, at).overdue.length, "layaway past its due date", "layaways past their due date"),
			tone: "warn"
		},
		{
			key: "consign",
			n: consignedOnShelf(s, at).filter((x) => x.overdue).length,
			text: plural(consignedOnShelf(s, at).filter((x) => x.overdue).length, "consigned item past its shelf time", "consigned items past their shelf time")
		},
		{
			key: "buys",
			n: Object.values(s.buyLots).filter((l) => l.status === "draft").length,
			text: plural(Object.values(s.buyLots).filter((l) => l.status === "draft").length, "collection buy waiting on the counter", "collection buys waiting on the counter")
		},
		{
			key: "nodesc",
			n: site.noDescription.length,
			text: "items on the website with no description",
			pid: site.noDescription[0]?.id
		},
		{
			key: "events",
			n: Object.values(s.events ?? {}).filter((e) => (e.status === "planned" || e.status === "running") && e.startsAt.slice(0, 10) === at.slice(0, 10)).length,
			text: "event in the shop today, check players in at the door",
			tone: "warn"
		},
		{
			key: "prizes",
			n: Object.values(s.events ?? {}).filter((e) => e.status === "done" && !e.prizesPaid && prizeLines(s, e).length > 0).length,
			text: "finished event with store credit prizes still to pay",
			tone: "warn"
		},
		{
			key: "messages",
			n: Object.values(s.marketing.campaigns).filter((c) => c.status === "draft").length,
			text: plural(Object.values(s.marketing.campaigns).filter((c) => c.status === "draft").length, "customer message drafted and waiting for a yes", "customer messages drafted and waiting for a yes")
		},
		{
			key: "wants",
			n: wantMatches(s).length,
			text: plural(wantMatches(s).length, "want-list item back in stock, the person who asked can hear", "want-list items back in stock, the people who asked can hear")
		},
		{
			key: "slabs",
			n: slabBoard(s, at).slabs.filter((x) => !x.firstLook).length,
			text: plural(slabBoard(s, at).slabs.filter((x) => !x.firstLook).length, "slab in the case that someone on the slab list asked for", "slabs in the case that people on the slab list asked for")
		},
		{
			key: "tax",
			n: s.policies.tax.setUp ? 0 : 1,
			text: "setup step left: turn on sales tax, so sales get tax added",
			tone: "bad"
		}
	].filter((x) => x.n > 0);
}
/** A short summary an assistant can read out loud at opening. */
function daySummary(s, at) {
	const list = dailyList(s, at);
	const localDay = new Date(at).toLocaleDateString("en-CA");
	const nextShow = Object.values(s.shows).filter((x) => x.status === "planned" && x.date >= localDay).sort((a, b) => a.date.localeCompare(b.date))[0];
	const parts = [];
	if (list.length === 0) parts.push("Nothing needs you right now.");
	else {
		const top = list.slice(0, 4).map((x) => `${x.n} ${x.text}`);
		parts.push(`${top.join("; ")}.`);
		if (list.length > 4) parts.push(`Plus ${list.length - 4} smaller ${list.length - 4 === 1 ? "item" : "items"} on the list.`);
	}
	if (nextShow) {
		const held = Object.values(nextShow.reservations).reduce((a, b) => a + b, 0);
		parts.push(`Next show: ${nextShow.name} on ${(/* @__PURE__ */ new Date(`${nextShow.date}T12:00:00`)).toLocaleDateString("en-US", {
			weekday: "long",
			month: "short",
			day: "numeric"
		})}, ${held} ${held === 1 ? "item" : "items"} held.`);
	}
	return parts.join(" ");
}
function product(s, ref) {
	const r = String(ref ?? "").trim();
	const p = s.products[r] ?? findBySkuOrUpc(s, r);
	if (!p) throw new LedgerError("not_found", `No item matches "${r}"`);
	return p;
}
var label = (p) => p.card ? `${p.name} (${gradeLabel(p.card)})` : p.name;
var str = (v) => String(v ?? "").trim();
var ACTIONS = [
	{
		name: "whats_needed",
		title: "What needs doing",
		description: "Today's to-do list for the shop, most urgent first.",
		risk: "read",
		params: {},
		run: (s, _p, at) => {
			const list = dailyList(s, at);
			return {
				state: s,
				result: list,
				text: list.length ? `${list.length} things on today's list` : "Nothing on the list"
			};
		}
	},
	{
		name: "day_summary",
		title: "Read me the day",
		description: "A short plain-language summary of today, written to be read out loud.",
		risk: "read",
		params: {},
		run: (s, _p, at) => {
			const text = daySummary(s, at);
			return {
				state: s,
				result: { text },
				text
			};
		}
	},
	{
		name: "drop_desk",
		title: "Restocks, drop notes and incoming stock",
		description: "Collector restock reports from the last day (unverified), flagged reports to review, Depot's open orders from the distributor, and staff drop notes. Read only.",
		risk: "read",
		params: {},
		run: (s, _p, at) => {
			const pins = mapPins(s, at);
			const incoming = incomingBoard(s, at);
			const result = {
				reports: pins.map((p) => ({
					product: p.report.product,
					store: `${p.store.name}, ${p.store.area}`,
					kind: p.report.kind,
					shelf: p.report.shelf,
					age: ageText(p.report.at, at),
					miles: p.miles,
					verified: false,
					depotStock: p.depot?.available ?? 0
				})),
				toReview: reviewQueue(s).map((r) => ({
					id: r.id,
					product: r.product,
					flags: r.flags.length,
					hidden: r.hidden ?? null
				})),
				incoming: incoming.map((r) => ({
					item: r.product.id,
					name: r.product.name,
					qty: r.shipment.qty,
					eta: r.shipment.eta,
					status: r.shipment.status,
					waiting: r.waiting,
					late: r.late
				})),
				notes: dropFeed(s).map((n) => ({
					by: n.by,
					text: n.text,
					at: n.at
				}))
			};
			return {
				state: s,
				result,
				text: `${pins.length} restock reports today, ${result.toReview.length} to review, ${incoming.length} orders incoming`
			};
		}
	},
	{
		name: "slab_list",
		title: "Who wants which slabs",
		description: "The slab buyer list: who asked for which graded card, and which slabs in the case fit someone. Read only.",
		risk: "read",
		params: {},
		run: (s, _p, at) => {
			const b = slabBoard(s, at);
			return {
				state: s,
				result: {
					wants: b.wants.map((w) => ({
						customer: w.name,
						card: w.want.card,
						grader: w.want.grader ?? "any",
						minGrade: w.want.minGrade,
						maxCents: w.want.maxCents,
						inStock: w.inStock.map((p) => p.name)
					})),
					slabs: b.slabs.map((x) => ({
						item: x.product.id,
						name: x.product.name,
						priceCents: x.product.shelfPriceCents,
						buyers: x.buyers.map((w) => s.customers[w.customerId]?.name),
						firstLookUntil: x.firstLook?.until
					}))
				},
				text: `${b.wants.length} on the slab list, ${b.slabs.length} slabs in the case that fit someone`
			};
		}
	},
	{
		name: "find_deals",
		title: "Check listings for deals",
		description: "Hold listings (sample ones in the demo) against the shop's own market prices, shipping included. Read only: nothing is bid on or bought.",
		risk: "read",
		params: { under_pct: {
			type: "integer",
			description: "How far under market counts as a deal, in percent. Default 20."
		} },
		run: (s, p, at) => {
			const pct = Number(p.under_pct ?? 20);
			const rows = findDeals(s, sampleListings(s, at), at, (pct > 0 && pct < 90 ? pct : 20) / 100);
			return {
				state: s,
				result: rows.map((r) => ({
					title: r.listing.title,
					landedCents: r.landedCents,
					marketCents: r.marketCents,
					verdict: r.verdict,
					why: r.why,
					slabList: r.buyers.map((b) => b.name),
					flags: r.flags
				})),
				text: `${rows.filter((r) => r.verdict === "deal").length} of ${rows.length} sample listings under market`
			};
		}
	},
	{
		name: "ask_depot",
		title: "Ask a plain question",
		description: "Ask about sales, profit, best sellers, stock, low or old stock, stock value, the slab list, events or members in plain words, like 'how much did we sell this week'. Answers from the shop's own numbers and says what it used.",
		risk: "read",
		params: { question: {
			type: "string",
			description: "The question in plain words"
		} },
		run: (s, p, at) => {
			const a = askDepot(s, str(p.question), at);
			return {
				state: s,
				result: a,
				text: a.answer
			};
		}
	},
	{
		name: "find_item",
		title: "Find an item",
		description: "Search stock by name, SKU, UPC or card name. Returns up to 10 matches with stock and price.",
		risk: "read",
		params: { query: {
			type: "string",
			description: "Words to search for, e.g. \"151 booster bundle\" or \"Charizard\""
		} },
		run: (s, p) => {
			const words = str(p.query).toLowerCase().split(/\s+/).filter(Boolean);
			const hits = Object.values(s.products).filter((x) => x.active && !x.ticketFor).filter((x) => {
				const hay = [
					x.name,
					x.sku,
					x.upc,
					x.card?.name,
					x.card?.set,
					x.card?.number
				].join(" ").toLowerCase();
				return words.every((w) => hay.includes(w));
			}).slice(0, 10).map((x) => ({
				id: x.id,
				sku: x.sku,
				name: label(x),
				kind: x.kind,
				available: stockOf(s, x.id).available,
				priceCents: x.shelfPriceCents
			}));
			return {
				state: s,
				result: hits,
				text: `${hits.length} ${hits.length === 1 ? "match" : "matches"} for "${str(p.query)}"`
			};
		}
	},
	{
		name: "stock_check",
		title: "How many do we have",
		description: "Units of one item: on the shelf, held for orders, set aside for shows, waiting for a check, damaged.",
		risk: "read",
		params: { item: {
			type: "string",
			description: "Item id, SKU, UPC or slab cert number"
		} },
		run: (s, p) => {
			const x = product(s, p.item);
			const st = stockOf(s, x.id);
			return {
				state: s,
				result: {
					id: x.id,
					name: label(x),
					...st
				},
				text: `${label(x)}: ${st.available} on the shelf, ${st.reserved} held for shows, ${st.held} on open orders`
			};
		}
	},
	{
		name: "price_check",
		title: "What is it worth",
		description: "Shelf price and market price for one item, with where the market price came from and when.",
		risk: "read",
		params: { item: {
			type: "string",
			description: "Item id, SKU, UPC or slab cert number"
		} },
		run: (s, p) => {
			const x = product(s, p.item);
			const m = marketFor(s, x.id);
			const c = s.comps[x.id];
			const text = m !== void 0 && c ? `${label(x)}: priced ${fmt(x.shelfPriceCents)}, market ${fmt(m)} (${c.source}, updated ${c.updatedAt.slice(0, 10)})` : `${label(x)}: priced ${fmt(x.shelfPriceCents)}, no market price on file`;
			return {
				state: s,
				result: {
					id: x.id,
					name: label(x),
					shelfPriceCents: x.shelfPriceCents,
					marketCents: m ?? null,
					source: c?.source ?? null,
					updatedAt: c?.updatedAt ?? null
				},
				text
			};
		}
	},
	{
		name: "open_orders",
		title: "Orders to work",
		description: "Paid orders still to pull, hand over or ship.",
		risk: "read",
		params: {},
		run: (s) => {
			const list = Object.values(s.orders).filter((o) => o.status === "paid" && [
				"preparing",
				"ready",
				"to_pack"
			].includes(o.fulfillmentStatus ?? "")).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((o) => ({
				id: o.id,
				number: o.number,
				channel: o.channel,
				customer: o.customerName ?? null,
				status: o.fulfillmentStatus,
				totalCents: orderTotal(o)
			}));
			return {
				state: s,
				result: list,
				text: `${list.length} open ${list.length === 1 ? "order" : "orders"}`
			};
		}
	},
	{
		name: "trade_requests",
		title: "Trade-ins coming in",
		description: "Trade-in lists customers sent from the website, with the rough cash and credit offer.",
		risk: "read",
		params: {},
		run: (s) => {
			const list = openTrades(s).map((t) => {
				const tt = tradeTotals(t);
				return {
					id: t.id,
					number: t.number,
					name: t.name,
					status: t.status,
					cards: tt.total,
					cashCents: tt.cashCents,
					creditCents: tt.creditCents
				};
			});
			return {
				state: s,
				result: list,
				text: `${list.length} open trade-in ${list.length === 1 ? "request" : "requests"}`
			};
		}
	},
	{
		name: "show_run_sheet",
		title: "Show run sheet",
		description: "What is set aside for a planned Whatnot show.",
		risk: "read",
		params: { show: {
			type: "string",
			description: "Show id"
		} },
		run: (s, p) => {
			const sh = s.shows[str(p.show)];
			if (!sh) throw new LedgerError("not_found", "No such show");
			const items = Object.entries(sh.reservations).map(([pid, qty]) => ({
				id: pid,
				name: label(s.products[pid]),
				qty,
				priceCents: s.products[pid].shelfPriceCents
			}));
			return {
				state: s,
				result: {
					id: sh.id,
					name: sh.name,
					date: sh.date,
					account: sh.account ?? null,
					status: sh.status,
					items
				},
				text: `${sh.name}: ${items.length} items`
			};
		}
	},
	{
		name: "grading_status",
		title: "Grading status",
		description: "Every grading submission: what is being built, what is at the grader and when it is due, and what came back with its true cost per slab.",
		risk: "read",
		params: {},
		run: (s) => {
			const r = gradingReport(s);
			return {
				state: s,
				result: {
					summary: r,
					submissions: Object.values(s.grading).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((x) => ({
						id: x.id,
						number: x.number,
						grader: x.grader,
						tier: x.tier,
						status: x.status,
						cards: x.cards.length,
						sentAt: x.sentAt ?? null,
						expectedBy: x.expectedBy ?? null
					}))
				},
				text: `${r.atGrader} ${r.atGrader === 1 ? "card" : "cards"} at the grader, ${r.graded} graded so far (${r.tens} ${r.tens === 1 ? "ten" : "tens"}), average slab cost ${fmt(r.avgSlabCostCents)}`
			};
		}
	},
	{
		name: "membership_status",
		title: "Membership status",
		description: "Members, who is due to renew or lapsed, each plan with its perks, and which program settings the shop still has to fill in. Blank settings are null, not zero.",
		risk: "read",
		params: {},
		run: (s, _p, at) => {
			const today = at.slice(0, 10);
			const plans = Object.values(s.membership.plans).map((p) => ({
				id: p.id,
				name: p.name,
				priceCents: p.priceCents,
				billing: p.billing,
				sealedPct: p.sealedPct,
				singlesPct: p.singlesPct,
				pointsPerDollar: p.pointsPerDollar,
				earlyAccessHours: p.earlyAccessHours,
				loungeAccess: p.loungeAccess,
				memberEvents: p.memberEvents,
				perks: p.perks,
				sampleFields: p.sampleFields
			}));
			const due = renewalsDue(s, today).map(({ c, status }) => ({
				id: c.id,
				name: c.name,
				plan: planOf(s, c)?.name ?? null,
				renewsOn: c.renewsOn ?? null,
				status,
				points: pointsOf(s, c.id).left
			}));
			return {
				state: s,
				result: {
					program: s.membership.name,
					confirmedByShop: s.membership.confirmedByShop,
					plans,
					due,
					missing: missingSettings(s.membership)
				},
				text: membershipSummary(s, today)
			};
		}
	},
	{
		name: "draft_message",
		title: "Draft a customer message",
		description: "Drafts a text or email to customers who said yes: an event invite, a show reminder, new stock this week, or want-list alerts. It only makes a draft; staff look it over and approve it, and the demo never sends.",
		risk: "log",
		params: {
			kind: {
				type: "string",
				description: "event, show, arrivals or wants"
			},
			ref: {
				type: "string",
				description: "Event or show id, for event and show"
			},
			channel: {
				type: "string",
				description: "text or email"
			}
		},
		run: (s, p, at, who) => {
			const ch = str(p.channel) === "email" ? "email" : "text";
			const by = who || "assistant";
			const k = str(p.kind);
			const r = k === "event" ? draftEventInvite(s, str(p.ref), ch, at, by) : k === "show" ? draftShowReminder(s, str(p.ref), ch, at, by) : k === "arrivals" ? draftArrivals(s, 7, ch, at, by) : k === "wants" ? draftWantAlerts(s, at, by) : null;
			if (!r) throw new LedgerError("invalid", "kind should be event, show, arrivals or wants");
			const c = r.state.marketing.campaigns[r.campaignId];
			return {
				state: r.state,
				result: {
					id: c.id,
					number: c.number
				},
				text: `Drafted ${c.number}: ${c.name}. Staff approve it under Customers, Messages.`
			};
		}
	},
	{
		name: "mark_trade_seen",
		title: "Mark a trade-in seen",
		description: "Marks a website trade-in request as seen by staff. Changes nothing else.",
		risk: "log",
		params: { trade: {
			type: "string",
			description: "Trade-in request id"
		} },
		run: (s, p, at) => {
			const t = s.trades[str(p.trade)];
			if (!t) throw new LedgerError("not_found", "No such trade-in request");
			if (t.status !== "new") throw new LedgerError("bad_state", `${t.number} is already ${t.status}`);
			return {
				state: setTradeStatus(s, t.id, "seen", at),
				result: { id: t.id },
				text: `${t.number} marked seen`
			};
		}
	},
	{
		name: "set_price",
		title: "Change a price",
		description: "Changes the shelf price of an item. Needs a staff tap.",
		risk: "approve",
		params: {
			item: {
				type: "string",
				description: "Item id, SKU, UPC or slab cert number"
			},
			price_cents: {
				type: "integer",
				description: "New price in cents, e.g. 4999 for $49.99"
			}
		},
		describe: (s, p) => {
			const x = product(s, p.item);
			const m = marketFor(s, x.id);
			return `Change the price of ${label(x)} from ${fmt(x.shelfPriceCents)} to ${fmt(Number(p.price_cents))}${m !== void 0 ? ` (market ${fmt(m)})` : ""}`;
		},
		run: (s, p, at) => {
			const x = product(s, p.item);
			const cents = Number(p.price_cents);
			if (cents <= 0) throw new LedgerError("invalid", "Price must be more than $0");
			return {
				state: setShelfPrice(s, x.id, cents, at),
				result: {
					id: x.id,
					priceCents: cents
				},
				text: `${label(x)} now ${fmt(cents)}`
			};
		}
	},
	{
		name: "hold_for_show",
		title: "Hold stock for a show",
		description: "Sets units aside for a planned Whatnot show so the counter and website cannot sell them. Needs a staff tap.",
		risk: "approve",
		params: {
			show: {
				type: "string",
				description: "Show id"
			},
			item: {
				type: "string",
				description: "Item id, SKU, UPC or slab cert number"
			},
			qty: {
				type: "integer",
				description: "Units to hold"
			}
		},
		describe: (s, p) => {
			const x = product(s, p.item);
			const sh = s.shows[str(p.show)];
			return `Hold ${Number(p.qty)} × ${label(x)} for ${sh?.name ?? "a show"} (${stockOf(s, x.id).available} on the shelf now)`;
		},
		run: (s, p, at) => {
			const x = product(s, p.item);
			const qty = Number(p.qty);
			return {
				state: reserveForShow(s, str(p.show), x.id, qty, at),
				result: {
					id: x.id,
					qty
				},
				text: `${qty} × ${label(x)} held for the show`
			};
		}
	},
	{
		name: "count_stock",
		title: "Record a shelf count",
		description: "Sets the counted number on the shelf for an item. Missing or found units are logged. Needs a staff tap.",
		risk: "approve",
		params: {
			item: {
				type: "string",
				description: "Item id, SKU, UPC or slab cert number"
			},
			counted: {
				type: "integer",
				description: "How many are on the shelf right now"
			}
		},
		describe: (s, p) => {
			const x = product(s, p.item);
			const was = stockOf(s, x.id).available;
			const n = Number(p.counted);
			const diff = n - was;
			return `Count ${label(x)} as ${n} on the shelf (system says ${was}${diff ? `, ${diff > 0 ? `${diff} found` : `${-diff} missing`}` : ", no change"})`;
		},
		run: (s, p, at) => {
			const x = product(s, p.item);
			const n = Number(p.counted);
			return {
				state: recordCount(s, x.id, n, at, "Counted by assistant, approved by staff"),
				result: {
					id: x.id,
					counted: n
				},
				text: `${label(x)} counted at ${n}`
			};
		}
	},
	{
		name: "add_to_grading",
		title: "Add a card to a grading submission",
		description: "Takes one raw card off the shelf and into a grading submission that is still being built. Needs a staff tap.",
		risk: "approve",
		params: {
			submission: {
				type: "string",
				description: "Submission id"
			},
			item: {
				type: "string",
				description: "Raw card id or SKU"
			}
		},
		describe: (s, p) => {
			const x = product(s, p.item);
			const g = s.grading[str(p.submission)];
			return `Take ${label(x)} off the shelf and add it to ${g?.number ?? "a submission"} (${g?.grader ?? ""} ${g?.tier ?? ""})`.replace(/\s+\)/, ")");
		},
		run: (s, p, at) => {
			const x = product(s, p.item);
			return {
				state: addCardToSubmission(s, str(p.submission), x.id, at),
				result: { id: x.id },
				text: `${label(x)} added to the submission`
			};
		}
	},
	{
		name: "mark_pickup_ready",
		title: "Mark a pickup ready",
		description: "Marks a pulled web order ready, which tells the customer to come in. Needs a staff tap.",
		risk: "approve",
		params: { order: {
			type: "string",
			description: "Order id or order number"
		} },
		describe: (s, p) => {
			const o = orderRef(s, p.order);
			return `Mark ${o.number} ready for pickup and tell ${o.customerName ?? "the customer"} it's ready`;
		},
		run: (s, p, at) => {
			const o = orderRef(s, p.order);
			return {
				state: markReady(s, o.id, at),
				result: { id: o.id },
				text: `${o.number} marked ready`
			};
		}
	},
	{
		name: "message_customer",
		title: "Message a customer",
		description: "Drafts a message to a customer. Staff read it and approve before it goes. The demo never sends it.",
		risk: "approve",
		params: {
			customer: {
				type: "string",
				description: "Customer id"
			},
			text: {
				type: "string",
				description: "The message, in the shop voice"
			}
		},
		describe: (s, p) => {
			return `Message ${s.customers[str(p.customer)]?.name ?? "a customer"}: "${str(p.text)}"`;
		},
		run: (s0, p, at) => {
			const c = s0.customers[str(p.customer)];
			if (!c) throw new LedgerError("not_found", "No such customer");
			if (!str(p.text)) throw new LedgerError("invalid", "The message is empty");
			if (!c.contact) throw new LedgerError("invalid", `${c.name} has no phone or email on file`);
			const s = clone$2(s0);
			s.assist.outbox.unshift({
				id: nextId(s, "msg"),
				at,
				customerId: c.id,
				text: str(p.text),
				status: "approved, not sent (demo)"
			});
			log(s, at, `Message to ${c.name} approved (demo: not sent)`);
			return {
				state: s,
				result: { customerId: c.id },
				text: `Message to ${c.name} approved`
			};
		}
	}
];
function orderRef(s, ref) {
	const r = str(ref);
	const o = s.orders[r] ?? Object.values(s.orders).find((x) => x.number.toLowerCase() === r.toLowerCase());
	if (!o) throw new LedgerError("not_found", `No order matches "${r}"`);
	return o;
}
var actionByName = (name) => ACTIONS.find((a) => a.name === name);
function checkParams(def, p) {
	for (const [k, d] of Object.entries(def.params)) {
		const v = p[k];
		if (v === void 0 || v === null || v === "") {
			if (d.optional) continue;
			throw new LedgerError("invalid", `Missing ${k}`);
		}
		if (d.type === "integer" && (!Number.isInteger(Number(v)) || Number(v) < 0)) throw new LedgerError("invalid", `${k} must be a whole number`);
	}
	for (const k of Object.keys(p)) if (!def.params[k]) throw new LedgerError("invalid", `Unknown input ${k}`);
}
function audit(s, e) {
	s.assist.audit.unshift(e);
	if (s.assist.audit.length > 500) s.assist.audit.length = 500;
}
/** An assistant calls an action. Reads answer at once, log actions happen at once, approve actions wait for staff. A bad call is refused with a reason and logged, never thrown. */
function callAction(state, input) {
	const { name, by, at } = input;
	const params = input.params ?? {};
	const def = actionByName(name);
	const refuse = (text) => {
		const s = clone$2(state);
		audit(s, {
			at,
			by,
			action: name,
			outcome: "refused",
			text
		});
		return {
			state: s,
			outcome: "refused",
			text
		};
	};
	if (!def) return refuse(`No action called ${name}`);
	try {
		checkParams(def, params);
		const tried = def.run(state, params, at, input.by);
		if (def.risk === "read") {
			const s = clone$2(state);
			audit(s, {
				at,
				by,
				action: name,
				outcome: "read",
				text: tried.text
			});
			return {
				state: s,
				outcome: "read",
				text: tried.text,
				result: tried.result
			};
		}
		if (def.risk === "log") {
			const s = clone$2(tried.state);
			audit(s, {
				at,
				by,
				action: name,
				outcome: "done",
				text: tried.text
			});
			return {
				state: s,
				outcome: "done",
				text: tried.text,
				result: tried.result
			};
		}
		const s = clone$2(state);
		const id = nextId(s, "ask");
		const summary = def.describe ? def.describe(state, params) : def.title;
		const prop = {
			id,
			at,
			by,
			action: name,
			params,
			summary,
			status: "waiting"
		};
		s.assist.proposals[id] = prop;
		audit(s, {
			at,
			by,
			action: name,
			outcome: "asked",
			text: summary,
			proposalId: id
		});
		return {
			state: s,
			outcome: "asked",
			text: `Waiting for a staff tap: ${summary}`,
			proposalId: id
		};
	} catch (e) {
		return refuse(e instanceof Error ? e.message : String(e));
	}
}
var waitingProposals = (s) => Object.values(s.assist?.proposals ?? {}).filter((p) => p.status === "waiting").sort((a, b) => a.at.localeCompare(b.at));
// src/ledger/bulk.ts
var clone$1 = (v) => structuredClone(v);
function lot(s, id) {
	const l = s.buyLots[id];
	if (!l) throw new LedgerError("not_found", "No such buy");
	return l;
}
function createLot(state, input) {
	if (input.customerId && !state.customers[input.customerId]) throw new LedgerError("not_found", "No such customer");
	const s = clone$1(state);
	const id = nextId(s, "lot");
	const n = Object.keys(s.buyLots).length + 1001;
	s.buyLots[id] = {
		id,
		number: `BL-${n}`,
		createdAt: input.at,
		seller: input.customerId ? s.customers[input.customerId].name : input.seller?.trim() || "Walk-in",
		customerId: input.customerId,
		payout: input.payout,
		hits: [],
		bulk: [],
		status: "draft"
	};
	return {
		state: s,
		lotId: id
	};
}
function updateLot(state, lotId, patch) {
	const cur = lot(state, lotId);
	if (cur.status !== "draft") throw new LedgerError("bad_state", `${cur.number} is already received`);
	if (patch.paidCents != null && (!Number.isInteger(patch.paidCents) || patch.paidCents < 0)) throw new LedgerError("invalid", "Price paid must be whole cents");
	for (const h of patch.hits ?? []) {
		if (!h.name.trim()) throw new LedgerError("invalid", "Every hit needs a card name");
		if (!Number.isInteger(h.qty) || h.qty < 1) throw new LedgerError("invalid", `${h.name}: quantity must be 1 or more`);
		if (!Number.isInteger(h.marketCents) || h.marketCents < 0) throw new LedgerError("invalid", `${h.name}: market value must be whole cents`);
	}
	for (const b of patch.bulk ?? []) {
		if (!state.buyRates.tiers[b.tierId]) throw new LedgerError("not_found", "No such bulk tier");
		if (!Number.isInteger(b.count) || b.count < 0) throw new LedgerError("invalid", "Bulk counts must be whole numbers");
	}
	if (patch.customerId && !state.customers[patch.customerId]) throw new LedgerError("not_found", "No such customer");
	const s = clone$1(state);
	const l = s.buyLots[lotId];
	Object.assign(l, patch);
	if (patch.bulk) l.bulk = patch.bulk.filter((b) => b.count > 0);
	if (patch.customerId) l.seller = s.customers[patch.customerId].name;
	return s;
}
/**
* Open a buy at the counter from a trade-in request sent on the website.
* Raw cards become hits at the price on file (0 when there is none, for staff to fill in), bulk counts carry over.
* Graded cards are listed in the note: buy those one at a time with Buy a card, since each slab has its own cert.
*/
function tradeToLot(state, tradeId, at) {
	const t = state.trades[tradeId];
	if (!t) throw new LedgerError("not_found", "No such trade-in request");
	if (t.status === "bought" || t.status === "declined") throw new LedgerError("bad_state", `${t.number} is already closed`);
	if (t.lotId && state.buyLots[t.lotId]) return {
		state,
		lotId: t.lotId
	};
	const known = (x) => state.buyRates.tiers[x];
	const c = createLot(state, {
		seller: t.name,
		customerId: t.customerId,
		payout: t.customerId ? "credit" : "cash",
		at
	});
	const hits = t.cards.filter((x) => !x.card.grader).map((x) => ({
		name: x.card.name,
		game: x.card.game,
		set: x.card.set || "Unknown set",
		number: x.card.number,
		condition: x.card.condition ?? "NM",
		qty: x.qty,
		marketCents: x.estimate?.marketCents ?? 0,
		marketSource: x.estimate ? `Price on file at request ${t.number}` : "Staff"
	}));
	const slabs = t.cards.filter((x) => x.card.grader).map((x) => `${x.qty > 1 ? `${x.qty} × ` : ""}${x.card.name} ${x.card.grader} ${x.card.grade}`);
	let s = updateLot(c.state, c.lotId, {
		hits,
		bulk: (t.bulk ?? []).filter((b) => known(b.tierId)),
		note: [`From website request ${t.number}. Counts are the customer's, so count again.`, slabs.length ? `Slabs to buy one at a time: ${slabs.join(", ")}.` : ""].filter(Boolean).join(" ")
	});
	s = clone$1(s);
	s.trades[tradeId].lotId = c.lotId;
	if (s.trades[tradeId].status === "new") s.trades[tradeId].status = "seen";
	log(s, at, `Opened ${s.buyLots[c.lotId].number} from trade-in ${t.number}`);
	return {
		state: s,
		lotId: c.lotId
	};
}
var tierOffer = bulkTierOffer;
/** What to offer for a lot at the shop's buy rates. Hits under the hit line are flagged so staff can move them to bulk. */
function lotOffer(r, l) {
	const pct = l.payout === "cash" ? r.hitCashPct : r.hitCreditPct;
	const hits = l.hits.map((h) => ({
		offerCents: Math.round(h.marketCents * h.qty * (pct / 100)),
		belowLine: h.marketCents < r.hitLineCents
	}));
	const bulk = l.bulk.map((b) => ({ offerCents: r.tiers[b.tierId] ? tierOffer(r.tiers[b.tierId], b.count, l.payout) : 0 }));
	const hitsCents = hits.reduce((n, x) => n + x.offerCents, 0);
	const bulkCents = bulk.reduce((n, x) => n + x.offerCents, 0);
	return {
		hits,
		bulk,
		hitsCents,
		bulkCents,
		totalCents: hitsCents + bulkCents,
		hitMarketCents: l.hits.reduce((n, h) => n + h.marketCents * h.qty, 0),
		bulkCards: l.bulk.reduce((n, b) => n + b.count, 0)
	};
}
/** Split `total` cents by weight, to the cent (largest remainder). Equal shares if every weight is zero. */
function allocate(total, weights) {
	if (weights.length === 0) return [];
	const w = weights.every((x) => x <= 0) ? weights.map(() => 1) : weights.map((x) => Math.max(0, x));
	const sum = w.reduce((a, b) => a + b, 0);
	const raw = w.map((x) => total * x / sum);
	const out = raw.map(Math.floor);
	let left = total - out.reduce((a, b) => a + b, 0);
	const order = raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
	for (let k = 0; left > 0; k = (k + 1) % order.length, left--) out[order[k][1]] += 1;
	return out;
}
/** The share of the price paid that lands on each hit line and each bulk line. Always adds up to `paid`. */
function splitCost(r, l, paid, method) {
	const hitW = l.hits.map((h) => h.marketCents * h.qty);
	const bulkW = l.bulk.map((b) => (r.tiers[b.tierId]?.binPriceCents ?? 0) * b.count);
	const byValue = () => {
		const all = allocate(paid, [...hitW, ...bulkW]);
		return {
			hits: all.slice(0, hitW.length),
			bulk: all.slice(hitW.length)
		};
	};
	if (method === "market_value" || l.hits.length === 0 || l.bulk.length === 0) {
		const note = method !== "market_value" && (l.hits.length === 0 || l.bulk.length === 0) ? "Only one kind of card in this lot, so the price is split by market value." : void 0;
		return {
			...byValue(),
			note
		};
	}
	if (method === "zero_bulk") return {
		hits: allocate(paid, hitW),
		bulk: l.bulk.map(() => 0)
	};
	const fixed = lotOffer(r, l).bulk.map((x) => x.offerCents);
	const fixedTotal = Math.min(paid, fixed.reduce((a, b) => a + b, 0));
	const bulk = allocate(fixedTotal, fixed);
	return {
		hits: allocate(paid - fixedTotal, hitW),
		bulk
	};
}
/** Batches that carry a line's exact total cost in whole cents: some units a cent higher, the rest a cent lower. */
function exactBatches(totalCents, qty) {
	const base = Math.floor(totalCents / qty);
	const extra = totalCents - base * qty;
	return [{
		qty: extra,
		unitCostCents: base + 1
	}, {
		qty: qty - extra,
		unitCostCents: base
	}].filter((x) => x.qty > 0);
}
var bulkSku = (tierId) => `BULK-${tierId.toUpperCase()}`;
/** Take the lot in: each hit becomes a card on the shelf, bulk goes into its tier's bin, cost lands on each, and the seller is paid. */
function receiveLot(state, lotId, at) {
	const l0 = lot(state, lotId);
	if (l0.status !== "draft") throw new LedgerError("bad_state", `${l0.number} is already received`);
	if (l0.hits.length === 0 && l0.bulk.length === 0) throw new LedgerError("invalid", "Add hits or bulk counts first");
	if (l0.payout === "credit" && !l0.customerId) throw new LedgerError("invalid", "Store credit needs a customer on the buy");
	const unpriced = l0.hits.find((h) => h.marketCents <= 0);
	if (unpriced) throw new LedgerError("invalid", `Add a market price for ${unpriced.name}, or count it in bulk`);
	const offer = lotOffer(state.buyRates, l0);
	const paid = l0.paidCents ?? offer.totalCents;
	const method = state.buyRates.costMethod;
	const split = splitCost(state.buyRates, l0, paid, method);
	let s = state;
	const ref = `${l0.number}, ${l0.payout}`;
	const supplier = `Bought from ${l0.seller}`;
	const hits = [];
	for (let i = 0; i < l0.hits.length; i++) {
		const h = l0.hits[i];
		const name = `${h.name} ${h.number} · ${h.set} (raw, ${h.condition})`;
		const sku = `${l0.number}-${String(i + 1).padStart(2, "0")}`;
		const r = addProduct(s, {
			sku,
			name,
			category: h.game,
			kind: "raw",
			shelfPriceCents: h.marketCents,
			card: {
				game: h.game,
				set: h.set,
				number: h.number,
				name: h.name,
				condition: h.condition
			},
			description: `From collection ${l0.number}.`,
			at
		});
		s = r.state;
		for (const b of exactBatches(split.hits[i], h.qty)) s = receiveBatch(s, {
			productId: r.productId,
			qty: b.qty,
			unitCostCents: b.unitCostCents,
			at,
			supplier,
			reference: ref
		}).state;
		s = clone$1(s);
		s.comps[r.productId] = {
			rawCents: h.marketCents,
			sales: [],
			source: h.marketSource === "Staff" ? `Entered by staff at buy ${l0.number}` : `${h.marketSource}, read at buy ${l0.number}`,
			updatedAt: at
		};
		hits.push({
			...h,
			productId: r.productId,
			costCents: split.hits[i]
		});
	}
	const bulk = [];
	for (let i = 0; i < l0.bulk.length; i++) {
		const b = l0.bulk[i];
		const t = s.buyRates.tiers[b.tierId];
		let pid = findBySkuOrUpc(s, bulkSku(b.tierId))?.id;
		if (!pid) {
			const r = addProduct(s, {
				sku: bulkSku(b.tierId),
				name: `Bulk: ${t.game} ${t.label.toLowerCase()}`,
				category: t.game,
				kind: "raw",
				shelfPriceCents: t.binPriceCents,
				description: "Sold from the bulk bin, by the card.",
				at
			});
			s = r.state;
			pid = r.productId;
		}
		for (const x of exactBatches(split.bulk[i], b.count)) s = receiveBatch(s, {
			productId: pid,
			qty: x.qty,
			unitCostCents: x.unitCostCents,
			at,
			supplier,
			reference: ref
		}).state;
		bulk.push({
			...b,
			productId: pid,
			costCents: split.bulk[i]
		});
	}
	s = clone$1(s);
	const l = s.buyLots[lotId];
	Object.assign(l, {
		hits,
		bulk,
		paidCents: paid,
		status: "received",
		receivedAt: at,
		costMethod: method
	});
	if (l.payout === "credit") s.customers[l.customerId].creditCents += paid;
	for (const t of Object.values(s.trades)) if (t.lotId === lotId) {
		t.status = "bought";
		t.closedAt = at;
	}
	log(s, at, `Bought ${l.number} from ${l.seller}: ${hits.reduce((n, h) => n + h.qty, 0)} hits and ${offer.bulkCards} bulk for ${(paid / 100).toFixed(2)} ${l.payout === "credit" ? "in store credit" : "cash"}`);
	return s;
}
// src/ledger/dropSample.ts
var STORES = [
	{
		id: "st-depot",
		name: "Card Depot 412",
		area: "Our shop",
		x: 0,
		y: 0,
		depot: true
	},
	{
		id: "st-a",
		name: "Big-box store A",
		area: "Route 19 South",
		x: -1.8,
		y: -3.4
	},
	{
		id: "st-b",
		name: "Big-box store B",
		area: "North Hills",
		x: 1.2,
		y: 6.8
	},
	{
		id: "st-c",
		name: "Pharmacy",
		area: "Banksville",
		x: 1.6,
		y: 2.1
	},
	{
		id: "st-d",
		name: "Grocery store",
		area: "Robinson",
		x: -6.2,
		y: 1.4
	},
	{
		id: "st-e",
		name: "Big-box store C",
		area: "Monroeville",
		x: 11.5,
		y: 2.6
	},
	{
		id: "st-f",
		name: "Bookstore",
		area: "South Hills",
		x: .8,
		y: -6.1
	}
];
function addDropSample(state, ids, from = Date.now()) {
	let s = structuredClone(state);
	for (const st of STORES) s.drops.stores[st.id] = st;
	const ago = (min) => (/* @__PURE__ */ new Date(from - min * 6e4)).toISOString();
	const inDays = (d) => new Date(from + d * 864e5).toISOString().slice(0, 10);
	const rep = (min, storeId, product, kind, by, shelf, productId) => {
		const r = addReport(s, {
			storeId,
			product,
			productId,
			kind,
			shelf,
			by,
			at: ago(min)
		});
		s = r.state;
		return r.reportId;
	};
	const r1 = rep(22, "st-a", "Prismatic Evolutions ETB", "restock", "mike412", "under10", ids["PKM-PRE-ETB"]);
	s = confirmReport(s, r1, "jess.pulls");
	s = confirmReport(s, r1, "yinzerbinder");
	rep(48, "st-e", "Pokémon product on pallets", "truck", "nightshiftnate");
	const r3 = rep(130, "st-c", "Mega Evolution mini tins", "restock", "dana.r", "10plus", ids["PKM-ME-TIN"]);
	s = confirmReport(s, r3, "mike412");
	rep(250, "st-d", "Surging Sparks booster bundles", "shelf_stocked", "coachkev");
	rep(560, "st-b", "Black Bolt ETB", "restock", "jess.pulls", "under10", ids["PKM-BLK-ETB"]);
	const r6 = rep(75, "st-f", "151 Ultra-Premium Collection", "restock", "newacct22", "under10", ids["PKM-151-UPC"]);
	s = flagReport(s, r6, "mike412");
	s = flagReport(s, r6, "dana.r");
	const r7 = rep(95, "st-c", "Prismatic booster box", "restock", "hypeacct", "10plus");
	for (const h of [
		"mike412",
		"dana.r",
		"coachkev"
	]) s = flagReport(s, r7, h);
	s = addWatch(s, {
		handle: "mike412",
		query: "prismatic",
		radiusMi: 10
	}).state;
	s = addWatch(s, {
		handle: "dana.r",
		query: "mega",
		radiusMi: 15
	}).state;
	s = addNote(s, {
		by: "Sam (sample)",
		text: "Prismatic Evolutions ETBs are back at the counter. Limit 2 per person.",
		productId: ids["PKM-PRE-ETB"],
		at: ago(35)
	}).state;
	s = addNote(s, {
		by: "Riley (sample)",
		text: "Phantasmal Flames booster boxes ship from the distributor today. On the shelf when they land.",
		productId: ids["PKM-PFL-BB"],
		at: ago(300)
	}).state;
	s = addNote(s, {
		by: "Sam (sample)",
		text: "Next Mega Evolution set: our allocation is confirmed. Want list gets the first text on release day.",
		productId: ids["PKM-NEXT-ETB"],
		at: ago(1500)
	}).state;
	s = addIncoming(s, {
		productId: ids["PKM-PFL-BB"],
		qty: 6,
		unitCostCents: 15400,
		eta: inDays(2),
		supplier: "Distributor",
		at: ago(2e3)
	}).state;
	const pfl = Object.values(s.drops.incoming).find((i) => i.productId === ids["PKM-PFL-BB"]);
	s = markIncomingShipped(s, pfl.id, ago(300));
	s = addIncoming(s, {
		productId: ids["FB-26-TCHR-HOB"],
		qty: 4,
		unitCostCents: 22e3,
		eta: inDays(5),
		supplier: "Distributor",
		at: ago(3e3)
	}).state;
	s = addIncoming(s, {
		productId: ids["PKM-NEXT-ETB"],
		qty: 36,
		unitCostCents: 4300,
		eta: inDays(24),
		supplier: "Distributor",
		at: ago(5e3)
	}).state;
	return s;
}
// src/ledger/joinOnline.ts
var DUES_SEATS = 1e5;
/** Make the dues line for a plan, once. It is marked like an event seat so lists and stock counts skip it. */
function duesProduct(state, planId, at) {
	const p = state.membership.plans[planId];
	const sku = `DUES-${planId}`;
	const found = Object.values(state.products).find((x) => x.sku === sku);
	if (found) {
		if (found.shelfPriceCents === p.priceCents) return {
			state,
			productId: found.id
		};
		const s = structuredClone(state);
		s.products[found.id].shelfPriceCents = p.priceCents;
		return {
			state: s,
			productId: found.id
		};
	}
	const r = addProduct(state, {
		sku,
		name: `${p.name} dues`,
		category: "Membership",
		kind: "sealed",
		shelfPriceCents: p.priceCents,
		description: "Membership dues",
		at
	});
	let s = r.state;
	s.products[r.productId].ticketFor = `dues:${planId}`;
	s.products[r.productId].noTax = true;
	s = receiveBatch(s, {
		productId: r.productId,
		qty: DUES_SEATS,
		unitCostCents: 0,
		at,
		supplier: "Membership dues"
	}).state;
	return {
		state: s,
		productId: r.productId
	};
}
/** Start an online join. Returns the dues order waiting for North. */
function startJoin(state, input) {
	const plan = defaultPlan(state);
	if (!plan) throw new LedgerError("bad_state", "The shop has no plan open to join");
	if (plan.priceCents == null || plan.billing == null) throw new LedgerError("bad_state", "Online joining opens once the shop sets the plan's price and billing");
	if (!input.name.trim()) throw new LedgerError("invalid", "Add your name to join");
	const d = duesProduct(state, plan.id, input.at);
	const c = addCustomer(d.state, {
		name: input.name.trim(),
		contact: input.contact?.trim() || void 0,
		at: input.at
	});
	const o = createOrder(c.state, {
		channel: "web",
		at: input.at,
		memberId: c.customerId,
		customerName: input.name.trim(),
		lines: [{
			productId: d.productId,
			qty: 1
		}],
		note: `Joins ${plan.name}`
	});
	return {
		state: o.state,
		customerId: c.customerId,
		orderId: o.orderId
	};
}
/** North approved the dues: record the payment and turn the membership on. */
function finishJoin(state, input) {
	const plan = defaultPlan(state);
	if (!plan) throw new LedgerError("bad_state", "The shop has no plan open to join");
	let s = recordPayment(state, input.orderId, {
		processor: "north",
		transactionId: input.transactionId ?? `test_${input.orderId}`,
		amountCents: input.amountCents,
		tipCents: 0,
		at: input.at
	});
	s = setPaymentFee(s, input.orderId, input.feeCents, input.at);
	s = structuredClone(s);
	s.customers[input.customerId].member = true;
	return enroll(s, input.customerId, plan.id, input.at);
}
/** North declined: the order is cancelled and the customer stays on file as a guest. */
function cancelJoin(state, orderId, at) {
	return cancelOrder(state, orderId, at, "card declined");
}
// src/ledger/staff.ts
var clone = (v) => structuredClone(v);
/** Not real security, just enough for the demo to tell PINs apart without keeping them as typed. */
function hashPin$1(pin) {
	let h = 2166136261;
	for (const ch of `depot:${pin}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
	return h.toString(16);
}
/** Sample split of who may do what. The owner changes it to fit the shop. */
var ROLE_PERMS = {
	clerk: ["sell", "buy_cards"],
	manager: [
		"sell",
		"buy_cards",
		"reprice",
		"override_hold",
		"tax_exempt",
		"refund",
		"adjust_credit",
		"void_gift",
		"cancel_layaway",
		"pay_consignor",
		"close_day",
		"run_events",
		"send_marketing"
	],
	owner: Object.keys({
		sell: "Ring up sales",
		buy_cards: "Buy cards and collections",
		reprice: "Change shelf prices",
		override_hold: "Sell a box held for a show",
		tax_exempt: "Ring up a sale with no tax (certificate)",
		refund: "Refunds and returns",
		adjust_credit: "Add or take off store credit by hand",
		void_gift: "Void a gift card",
		cancel_layaway: "Cancel a layaway",
		pay_consignor: "Pay out consignors",
		set_rates: "Set buy rates",
		set_policies: "Set shop policies and membership",
		close_day: "Close out the day",
		run_events: "Set up, cancel and pay prizes for events",
		send_marketing: "Approve customer texts and emails",
		manage_staff: "Add staff and change roles"
	})
};
var ROLE_LABEL = {
	owner: "Owner",
	manager: "Manager",
	clerk: "Counter staff"
};
var onShift = (s) => s.staff.onShift ? s.staff.members[s.staff.onShift] : void 0;
/** With no staff set up yet, the demo lets everything through, the way a brand-new install would. */
function can(s, perm) {
	if (Object.keys(s.staff.members).length === 0) return true;
	const m = onShift(s);
	return !!m && ROLE_PERMS[m.role].includes(perm);
}
function addStaff(state, input) {
	if (Object.keys(state.staff.members).length > 0 && !can(state, "manage_staff")) throw new LedgerError("bad_state", "Only the owner can add staff");
	if (!input.name.trim()) throw new LedgerError("invalid", "Add a name");
	if (!/^\d{4}$/.test(input.pin)) throw new LedgerError("invalid", "The PIN is 4 digits");
	if (Object.values(state.staff.members).some((m) => m.active && m.pinHash === hashPin$1(input.pin))) throw new LedgerError("invalid", "Someone already uses that PIN. Pick another.");
	const s = clone(state);
	const id = nextId(s, "stf");
	const first = Object.keys(s.staff.members).length === 0;
	s.staff.members[id] = {
		id,
		name: input.name.trim(),
		role: first ? "owner" : input.role,
		pinHash: hashPin$1(input.pin),
		active: true
	};
	if (first) s.staff.onShift = id;
	log(s, input.at, `Added ${input.name.trim()} as ${ROLE_LABEL[first ? "owner" : input.role].toLowerCase()}`);
	return {
		state: s,
		staffId: id
	};
}
var onDay = (iso, date) => !!iso && iso.slice(0, 10) === date;
/** Everything that moved cash or ran on North on one day, so the drawer can be counted against it. */
function daySheet(s, date) {
	const cashIn = [];
	const cashOut = [];
	let northCents = 0;
	let northCount = 0;
	let northFeesKnown = 0;
	let northFeesMissing = 0;
	let salesCents = 0;
	let taxCents = 0;
	let orders = 0;
	for (const o of Object.values(s.orders)) {
		if (o.status !== "paid" || !onDay(o.paidAt, date) || !o.payment) continue;
		if (o.channel !== "whatnot") {
			orders += 1;
			salesCents += o.lines.reduce((n, l) => n + l.unitPriceCents * l.qty - l.discountCents, 0);
			taxCents += o.taxCents ?? 0;
		}
		const p = o.payment;
		if (p.processor === "cash" && p.amountCents) cashIn.push({
			what: `Sale ${o.number}`,
			cents: p.amountCents
		});
		if (p.processor === "north" || p.processor === "test") {
			northCents += p.amountCents;
			northCount += 1;
			if (p.feeCents === void 0) northFeesMissing += 1;
			else northFeesKnown += p.feeCents;
		}
	}
	for (const l of Object.values(s.layaways)) for (const p of l.payments) {
		if (!onDay(p.at, date)) continue;
		if (l.status === "completed" && p === l.payments[l.payments.length - 1]) continue;
		if (p.processor === "cash") cashIn.push({
			what: `Layaway ${l.number}`,
			cents: p.cents
		});
		if (p.processor === "north") {
			northCents += p.cents;
			northCount += 1;
		}
	}
	for (const l of Object.values(s.layaways)) if (l.status === "cancelled" && onDay(l.closedAt, date) && l.refund?.to === "cash" && l.refund.cents) cashOut.push({
		what: `Layaway ${l.number} refund`,
		cents: l.refund.cents
	});
	for (const g of Object.values(s.giftCards)) if (onDay(g.issuedAt, date)) {
		if (g.soldVia === "cash") cashIn.push({
			what: `Gift card ${g.code}`,
			cents: g.initialCents
		});
		if (g.soldVia === "north") {
			northCents += g.initialCents;
			northCount += 1;
		}
	}
	for (const l of Object.values(s.buyLots)) if (l.status === "received" && l.payout === "cash" && onDay(l.receivedAt, date)) cashOut.push({
		what: `Buy ${l.number}`,
		cents: l.paidCents ?? 0
	});
	for (const b of Object.values(s.batches)) if (b.reference === "cash" && b.supplier?.startsWith("Bought from") && onDay(b.receivedAt, date)) cashOut.push({
		what: `Card bought: ${s.products[b.productId]?.name ?? "card"}`,
		cents: b.unitCostCents * b.qtyReceived
	});
	for (const p of s.consignment.payouts) if (p.to === "cash" && onDay(p.at, date)) cashOut.push({
		what: `Consignor payout: ${s.customers[p.consignorId]?.name ?? ""}`,
		cents: p.cents
	});
	const sum = (xs) => xs.reduce((n, x) => n + x.cents, 0);
	const expected = s.staff.floatCents + sum(cashIn) - sum(cashOut);
	return {
		date,
		floatCents: s.staff.floatCents,
		cashIn,
		cashOut,
		cashInCents: sum(cashIn),
		cashOutCents: sum(cashOut),
		expectedCashCents: expected,
		northCents,
		northCount,
		northFeesKnown,
		northFeesMissing,
		salesCents,
		taxCents,
		orders,
		closed: s.staff.closes.find((c) => c.date === date)
	};
}
function closeDay(state, input) {
	if (!can(state, "close_day")) throw new LedgerError("bad_state", "A manager or the owner closes out the day");
	if (!Number.isInteger(input.countedCashCents) || input.countedCashCents < 0) throw new LedgerError("invalid", "Count the drawer in whole cents");
	if (state.staff.closes.some((c) => c.date === input.date)) throw new LedgerError("bad_state", `${input.date} is already closed`);
	const d = daySheet(state, input.date);
	const over = input.countedCashCents - d.expectedCashCents;
	if (over !== 0 && !input.note?.trim()) throw new LedgerError("invalid", `The drawer is ${over > 0 ? "over" : "short"} ${fmt(Math.abs(over))}. Add a note saying why.`);
	const s = clone(state);
	const c = {
		id: nextId(s, "cls"),
		date: input.date,
		at: input.at,
		by: onShift(s)?.name ?? "Staff",
		floatCents: d.floatCents,
		expectedCashCents: d.expectedCashCents,
		countedCashCents: input.countedCashCents,
		overShortCents: over,
		northCents: d.northCents,
		northCount: d.northCount,
		note: input.note?.trim() || void 0
	};
	s.staff.closes.unshift(c);
	log(s, input.at, `Closed ${input.date}: drawer ${fmt(input.countedCashCents)}, expected ${fmt(d.expectedCashCents)}${over ? ` (${over > 0 ? "over" : "short"} ${fmt(Math.abs(over))})` : ", even"}; North ${d.northCount} for ${fmt(d.northCents)}`);
	return s;
}
function setFloat(state, cents, at) {
	if (!can(state, "set_policies")) throw new LedgerError("bad_state", "Only the owner sets the drawer float");
	if (!Number.isInteger(cents) || cents < 0) throw new LedgerError("invalid", "The float is whole cents");
	const s = clone(state);
	s.staff.floatCents = cents;
	log(s, at, `Drawer float set to ${fmt(cents)}`);
	return s;
}
// src/catalog.ts
var CATALOG = [
	{
		sku: "PKM-ME01-BB",
		upc: "820650859991",
		name: "Mega Evolution Booster Box",
		category: "Pokémon",
		kind: "sealed",
		price: 22999,
		batches: [[
			6,
			16200,
			40
		]],
		description: "36 booster packs.",
		art: {
			shape: "booster-box",
			a: "#1f6feb",
			b: "#e8417a",
			label: "MEGA EVOLUTION",
			line: "POKÉMON TCG"
		}
	},
	{
		sku: "PKM-PFL-ETB",
		upc: "820650860119",
		name: "Phantasmal Flames Elite Trainer Box",
		category: "Pokémon",
		kind: "sealed",
		price: 6999,
		batches: [[
			12,
			4100,
			9
		]],
		description: "9 booster packs, 65 card sleeves, dice and a promo card.",
		art: {
			shape: "etb",
			a: "#6b2fbf",
			b: "#ff7a1a",
			label: "PHANTASMAL FLAMES",
			line: "POKÉMON TCG"
		}
	},
	{
		sku: "PKM-PFL-BB",
		upc: "820650860102",
		name: "Phantasmal Flames Booster Box",
		category: "Pokémon",
		kind: "sealed",
		price: 21999,
		batches: [[
			4,
			15800,
			9
		]],
		description: "36 booster packs.",
		art: {
			shape: "booster-box",
			a: "#3b1a6b",
			b: "#ff7a1a",
			label: "PHANTASMAL FLAMES",
			line: "POKÉMON TCG"
		}
	},
	{
		sku: "PKM-PRE-ETB",
		upc: "196214108929",
		name: "Prismatic Evolutions Elite Trainer Box",
		category: "Pokémon",
		kind: "sealed",
		price: 10999,
		batches: [[
			10,
			6200,
			40
		]],
		description: "9 booster packs, sleeves, dice and an Eevee promo.",
		art: {
			shape: "etb",
			a: "#ff6fb5",
			b: "#3fd0c9",
			label: "PRISMATIC EVOLUTIONS",
			line: "POKÉMON TCG"
		}
	},
	{
		sku: "PKM-PRE-BUN",
		upc: "196214109070",
		name: "Prismatic Evolutions Booster Bundle",
		category: "Pokémon",
		kind: "sealed",
		price: 5999,
		batches: [[
			14,
			3400,
			40
		]],
		description: "6 booster packs.",
		art: {
			shape: "bundle",
			a: "#ff6fb5",
			b: "#7a5cff",
			label: "PRISMATIC EVOLUTIONS",
			line: "POKÉMON TCG"
		}
	},
	{
		sku: "PKM-DRI-ETB",
		upc: "196214110434",
		name: "Destined Rivals Elite Trainer Box",
		category: "Pokémon",
		kind: "sealed",
		price: 8999,
		batches: [[
			6,
			5600,
			70
		]],
		description: "9 booster packs, sleeves, dice and a promo card.",
		art: {
			shape: "etb",
			a: "#c8102e",
			b: "#1c1c28",
			label: "DESTINED RIVALS",
			line: "POKÉMON TCG"
		}
	},
	{
		sku: "PKM-JTG-BB",
		upc: "196214109612",
		name: "Journey Together Booster Box",
		category: "Pokémon",
		kind: "sealed",
		price: 19999,
		batches: [[
			3,
			14e3,
			95
		]],
		description: "36 booster packs.",
		art: {
			shape: "booster-box",
			a: "#1aa36b",
			b: "#2a7bd6",
			label: "JOURNEY TOGETHER",
			line: "POKÉMON TCG"
		}
	},
	{
		sku: "PKM-BLK-ETB",
		upc: "196214111332",
		name: "Black Bolt Elite Trainer Box",
		category: "Pokémon",
		kind: "sealed",
		price: 7499,
		batches: [[
			8,
			4300,
			60
		]],
		description: "9 booster packs, sleeves, dice and a promo card.",
		art: {
			shape: "etb",
			a: "#15151d",
			b: "#ffd21a",
			label: "BLACK BOLT",
			line: "POKÉMON TCG"
		}
	},
	{
		sku: "PKM-151-BUN",
		upc: "196214105980",
		name: "Scarlet & Violet 151 Booster Bundle",
		category: "Pokémon",
		kind: "sealed",
		price: 4999,
		batches: [[
			12,
			2650,
			75
		], [
			18,
			2900,
			12
		]],
		description: "6 booster packs.",
		art: {
			shape: "bundle",
			a: "#e23b3b",
			b: "#2f5fd0",
			label: "151",
			line: "POKÉMON TCG"
		}
	},
	{
		sku: "PKM-151-UPC",
		upc: "196214106185",
		name: "Scarlet & Violet 151 Ultra-Premium Collection",
		category: "Pokémon",
		kind: "sealed",
		price: 17999,
		batches: [[
			2,
			12500,
			120
		]],
		description: "16 booster packs, metal Mew cards and a playmat.",
		art: {
			shape: "upc",
			a: "#11151f",
			b: "#e23b3b",
			label: "151 ULTRA-PREMIUM",
			line: "POKÉMON TCG"
		}
	},
	{
		sku: "PKM-SSP-BUN",
		upc: "196214109001",
		name: "Surging Sparks Booster Bundle",
		category: "Pokémon",
		kind: "sealed",
		price: 3499,
		batches: [[
			20,
			2150,
			50
		]],
		description: "6 booster packs.",
		art: {
			shape: "bundle",
			a: "#ffc21a",
			b: "#1d63d8",
			label: "SURGING SPARKS",
			line: "POKÉMON TCG"
		}
	},
	{
		sku: "PKM-ME-TIN",
		upc: "820650861055",
		name: "Mega Evolution Mini Tin",
		category: "Pokémon",
		kind: "sealed",
		price: 1499,
		batches: [[
			30,
			800,
			20
		]],
		description: "2 booster packs and an art card.",
		art: {
			shape: "tin",
			a: "#2a7bd6",
			b: "#e8417a",
			label: "MEGA EVOLUTION",
			line: "POKÉMON TCG"
		}
	},
	{
		sku: "PKM-NEXT-ETB",
		name: "Next Mega Evolution Expansion Elite Trainer Box",
		category: "Pokémon",
		kind: "sealed",
		price: 6999,
		batches: [],
		description: "Not out yet. Join the want list for a text on release day.",
		releaseInDays: 24,
		art: {
			shape: "etb",
			a: "#2b2f3a",
			b: "#c9a227",
			label: "COMING SOON",
			line: "POKÉMON TCG"
		}
	},
	{
		sku: "FB-26-TCHR-HOB",
		upc: "887521134018",
		name: "2026 Topps Chrome Football Hobby Box",
		category: "Football",
		kind: "sealed",
		price: 29999,
		batches: [[
			4,
			23500,
			6
		]],
		description: "12 packs of 20 cards, 2 autographs per box.",
		art: {
			shape: "hobby",
			a: "#0b2a5b",
			b: "#c9d3e0",
			label: "CHROME FOOTBALL",
			line: "2026 TOPPS"
		}
	},
	{
		sku: "BB-25-TCHR-HOB",
		upc: "887521123456",
		name: "2025 Topps Chrome Baseball Hobby Box",
		category: "Baseball",
		kind: "sealed",
		price: 27999,
		batches: [[
			3,
			22e3,
			33
		]],
		description: "12 packs of 20 cards, 2 autographs per box.",
		art: {
			shape: "hobby",
			a: "#7a0f1a",
			b: "#d9dee6",
			label: "CHROME BASEBALL",
			line: "2025 TOPPS"
		}
	},
	{
		sku: "HK-UD-S1-HOB",
		upc: "053334977001",
		name: "2025-26 Upper Deck Series 1 Hockey Hobby Box",
		category: "Hockey",
		kind: "sealed",
		price: 18999,
		batches: [[
			2,
			14800,
			15
		]],
		description: "24 packs of 8 cards. Young Guns rookies.",
		art: {
			shape: "hobby",
			a: "#0d0d12",
			b: "#f2b705",
			label: "SERIES ONE HOCKEY",
			line: "UPPER DECK"
		}
	},
	{
		sku: "BK-PRZ-BLST",
		upc: "613297711012",
		name: "2025-26 Panini Prizm Basketball Blaster Box",
		category: "Basketball",
		kind: "sealed",
		price: 4999,
		batches: [[
			10,
			3600,
			25
		]],
		description: "6 packs of 4 cards.",
		art: {
			shape: "blaster",
			a: "#1b1b1b",
			b: "#ff4d2e",
			label: "PRIZM BASKETBALL",
			line: "PANINI"
		}
	},
	{
		sku: "DBS-FW-BB",
		upc: "811039039991",
		name: "Dragon Ball Super Fusion World Booster Box",
		category: "Dragon Ball Super",
		kind: "sealed",
		price: 10999,
		batches: [[
			4,
			7800,
			35
		]],
		description: "24 booster packs.",
		art: {
			shape: "booster-box",
			a: "#ff8a00",
			b: "#1546c4",
			label: "FUSION WORLD",
			line: "DRAGON BALL SUPER"
		}
	},
	{
		sku: "LOR-ARC-BB",
		upc: "4050368983107",
		name: "Disney Lorcana: Archazia's Island Booster Box",
		category: "Disney Lorcana",
		kind: "sealed",
		price: 14999,
		batches: [[
			3,
			10500,
			45
		]],
		description: "24 booster packs.",
		art: {
			shape: "booster-box",
			a: "#0e5a6b",
			b: "#d4a64a",
			label: "ARCHAZIA'S ISLAND",
			line: "DISNEY LORCANA"
		}
	},
	{
		sku: "MRV-UD-ANN",
		upc: "053334980001",
		name: "Upper Deck Marvel Annual Hobby Box",
		category: "Marvel",
		kind: "sealed",
		price: 13999,
		batches: [[
			3,
			10400,
			110
		]],
		description: "16 packs. Inserts and autographs.",
		art: {
			shape: "hobby",
			a: "#b3121b",
			b: "#f2f2f2",
			label: "MARVEL ANNUAL",
			line: "UPPER DECK"
		}
	},
	{
		sku: "RAW-151-199",
		name: "Charizard ex 199/165 · 151 Special Illustration Rare (raw, NM)",
		category: "Pokémon singles",
		kind: "raw",
		price: 17999,
		batches: [[
			1,
			11e3,
			10
		]],
		description: "Near mint, pulled in store. Exact card shown in the case.",
		art: {
			shape: "single",
			a: "#ff6a2b",
			b: "#ffd36b",
			label: "CHARIZARD ex",
			line: "151 · 199/165"
		},
		card: {
			game: "Pokémon",
			set: "151",
			number: "199/165",
			name: "Charizard ex",
			condition: "NM"
		},
		comps: [
			17e3,
			26e3,
			46e3
		]
	},
	{
		sku: "RAW-SSP-238",
		name: "Pikachu ex 238/191 · Surging Sparks Special Illustration Rare (raw, NM)",
		category: "Pokémon singles",
		kind: "raw",
		price: 34999,
		batches: [[
			1,
			24e3,
			18
		]],
		description: "Near mint, centered front and back.",
		art: {
			shape: "single",
			a: "#ffd21a",
			b: "#3fb6ff",
			label: "PIKACHU ex",
			line: "SURGING SPARKS · 238/191"
		},
		card: {
			game: "Pokémon",
			set: "Surging Sparks",
			number: "238/191",
			name: "Pikachu ex",
			condition: "NM"
		},
		comps: [
			26e3,
			41e3,
			7e4
		]
	},
	{
		sku: "RAW-PRE-161",
		name: "Umbreon ex 161/131 · Prismatic Evolutions Special Illustration Rare (raw, NM)",
		category: "Pokémon singles",
		kind: "raw",
		price: 99999,
		batches: [[
			1,
			78e3,
			6
		]],
		description: "Near mint, fresh from a pack. Clean surface.",
		art: {
			shape: "single",
			a: "#1b2a5a",
			b: "#f2c94c",
			label: "UMBREON ex",
			line: "PRISMATIC · 161/131"
		},
		card: {
			game: "Pokémon",
			set: "Prismatic Evolutions",
			number: "161/131",
			name: "Umbreon ex",
			condition: "NM"
		},
		comps: [
			95e3,
			12e4,
			165e3
		]
	},
	{
		sku: "RAW-151-205",
		name: "Mew ex 205/165 · 151 Hyper Rare (raw, LP)",
		category: "Pokémon singles",
		kind: "raw",
		price: 7999,
		batches: [[
			1,
			4500,
			21
		]],
		description: "Lightly played: light edge wear on the back.",
		art: {
			shape: "single",
			a: "#f2a7d8",
			b: "#ffd36b",
			label: "MEW ex",
			line: "151 · 205/165"
		},
		card: {
			game: "Pokémon",
			set: "151",
			number: "205/165",
			name: "Mew ex",
			condition: "LP"
		},
		comps: [
			9e3,
			15e3,
			26e3
		]
	},
	{
		sku: "RAW-DRI-231",
		name: "Team Rocket's Mewtwo ex 231/182 · Destined Rivals (raw, NM)",
		category: "Pokémon singles",
		kind: "raw",
		price: 11999,
		batches: [[
			1,
			7200,
			14
		]],
		description: "Near mint.",
		art: {
			shape: "single",
			a: "#c8102e",
			b: "#9a7bd6",
			label: "MEWTWO ex",
			line: "DESTINED RIVALS · 231/182"
		},
		card: {
			game: "Pokémon",
			set: "Destined Rivals",
			number: "231/182",
			name: "Team Rocket's Mewtwo ex",
			condition: "NM"
		},
		comps: [
			12e3,
			19e3,
			32e3
		]
	},
	{
		sku: "RAW-SKENES-RC",
		name: "Paul Skenes 2024 Topps Chrome Rookie (raw, NM)",
		category: "Sports singles",
		kind: "raw",
		price: 4999,
		batches: [[
			2,
			2800,
			30
		]],
		description: "Pirates rookie, near mint.",
		art: {
			shape: "single",
			a: "#121212",
			b: "#f2b705",
			label: "PAUL SKENES",
			line: "2024 TOPPS CHROME RC"
		},
		card: {
			game: "Baseball",
			set: "2024 Topps Chrome",
			number: "RC",
			name: "Paul Skenes",
			condition: "NM"
		},
		comps: [
			5500,
			12e3,
			24e3
		]
	},
	{
		sku: "SLB-PSA10-151-199",
		name: "PSA 10 Charizard ex 199/165 · 151",
		category: "Graded",
		kind: "graded",
		price: 44999,
		batches: [[
			1,
			31e3,
			22
		]],
		description: "PSA 10 Gem Mint. Cert number on the slab label.",
		art: {
			shape: "slab",
			a: "#ff6a2b",
			b: "#ffd36b",
			label: "CHARIZARD ex",
			line: "151 · 199/165",
			grade: "PSA 10"
		},
		card: {
			game: "Pokémon",
			set: "151",
			number: "199/165",
			name: "Charizard ex",
			grader: "PSA",
			grade: "10",
			cert: "10000199"
		},
		comps: [
			17e3,
			26e3,
			46e3
		]
	},
	{
		sku: "SLB-PSA10-PRE-161",
		name: "PSA 10 Umbreon ex 161/131 · Prismatic Evolutions",
		category: "Graded",
		kind: "graded",
		price: 189999,
		batches: [[
			1,
			145e3,
			30
		]],
		description: "PSA 10 Gem Mint. Held in the display case.",
		art: {
			shape: "slab",
			a: "#1b2a5a",
			b: "#f2c94c",
			label: "UMBREON ex",
			line: "PRISMATIC · 161/131",
			grade: "PSA 10"
		},
		card: {
			game: "Pokémon",
			set: "Prismatic Evolutions",
			number: "161/131",
			name: "Umbreon ex",
			grader: "PSA",
			grade: "10",
			cert: "10000161"
		},
		comps: [
			95e3,
			12e4,
			165e3
		]
	},
	{
		sku: "SLB-PSA9-SKENES",
		name: "PSA 9 Paul Skenes 2024 Topps Chrome Rookie",
		category: "Graded",
		kind: "graded",
		price: 24999,
		batches: [[
			1,
			17500,
			40
		]],
		description: "PSA 9 Mint. Pirates rookie.",
		art: {
			shape: "slab",
			a: "#121212",
			b: "#f2b705",
			label: "PAUL SKENES",
			line: "2024 TOPPS CHROME RC",
			grade: "PSA 9"
		},
		card: {
			game: "Baseball",
			set: "2024 Topps Chrome",
			number: "RC",
			name: "Paul Skenes",
			grader: "PSA",
			grade: "9",
			cert: "10000024"
		},
		comps: [
			5500,
			23e3,
			24e3
		]
	},
	{
		sku: "SUP-PENNY",
		upc: "074427824123",
		name: "Ultra Pro Penny Sleeves (100)",
		category: "Supplies",
		kind: "sealed",
		price: 199,
		batches: [[
			200,
			45,
			60
		]],
		description: "Soft sleeves for raw cards.",
		art: {
			shape: "supply",
			a: "#9fb3c8",
			b: "#ffffff",
			label: "PENNY SLEEVES",
			line: "ULTRA PRO"
		}
	},
	{
		sku: "SUP-TOP-25",
		upc: "074427812014",
		name: "Ultra Pro Toploaders (25)",
		category: "Supplies",
		kind: "sealed",
		price: 499,
		batches: [[
			80,
			150,
			60
		]],
		description: "3\" x 4\" rigid holders.",
		art: {
			shape: "supply",
			a: "#c9d6e3",
			b: "#ffffff",
			label: "TOPLOADERS",
			line: "ULTRA PRO"
		}
	}
];
/** The case that the demo story receives and splits. */
var HOCKEY_CASE = {
	sku: "HK-UD-S1-CASE",
	upc: "053334977100",
	name: "2025-26 Upper Deck Series 1 Hockey Hobby Case (12 boxes)",
	category: "Hockey",
	kind: "sealed",
	price: 219999,
	batches: [],
	description: "Sealed case of 12 hobby boxes.",
	art: {
		shape: "case",
		a: "#a7835a",
		b: "#f2b705",
		label: "SERIES ONE · 12 HOBBY",
		line: "UPPER DECK"
	}
};
new Map([...CATALOG, HOCKEY_CASE].map((c) => [c.sku, c]));
// src/ledger/sample.ts
var day$1 = (offset, hour = 15) => {
	const d = /* @__PURE__ */ new Date();
	d.setUTCHours(hour, 0, 0, 0);
	d.setUTCDate(d.getUTCDate() + offset);
	return d.toISOString();
};
/** Made-up recent sales around each market price, so the comps panel has something to show. */
function sampleComps([raw, psa9, psa10], slabGrade) {
	const wiggle = [
		1.04,
		.97,
		1.01,
		.94,
		1.06
	];
	const sales = [];
	const add = (base, grade, venue) => {
		if (!base) return;
		wiggle.forEach((w, i) => sales.push({
			at: day$1(-(i * 3 + 1), 20),
			priceCents: Math.round(base * w / 100) * 100,
			venue: venue[i % venue.length],
			grade
		}));
	};
	if (slabGrade === "PSA 9") add(psa9, "PSA 9", [
		"eBay sold",
		"Whatnot",
		"eBay sold"
	]);
	else if (slabGrade) add(psa10, "PSA 10", [
		"eBay sold",
		"Whatnot",
		"eBay sold"
	]);
	else {
		add(raw, "Raw NM", [
			"TCGplayer",
			"eBay sold",
			"Whatnot"
		]);
		add(psa10, "PSA 10", ["eBay sold"]);
	}
	sales.sort((a, b) => b.at.localeCompare(a.at));
	return {
		rawCents: raw,
		psa9Cents: psa9,
		psa10Cents: psa10,
		sales,
		source: "Sample prices (demo)",
		updatedAt: day$1(0, 12)
	};
}
function sampleLedger() {
	let s = emptyLedger();
	s.policies.tax = {
		...defaultTax(),
		setUp: true,
		webOrders: false
	};
	const ids = {};
	for (const c of CATALOG) {
		const r = addProduct(s, {
			sku: c.sku,
			upc: c.upc,
			name: c.name,
			category: c.category,
			kind: c.kind,
			shelfPriceCents: c.price,
			description: c.description,
			releaseDate: c.releaseInDays ? day$1(c.releaseInDays).slice(0, 10) : void 0,
			card: c.card,
			at: day$1(-120)
		});
		s = r.state;
		ids[c.sku] = r.productId;
		if (c.comps) s.comps[r.productId] = sampleComps(c.comps, c.card?.grader ? `${c.card.grader} ${c.card.grade}` : void 0);
		for (const [qty, cost, ago] of c.batches) s = receiveBatch(s, {
			productId: r.productId,
			qty,
			unitCostCents: cost,
			at: day$1(-ago, 14),
			supplier: "Distributor"
		}).state;
	}
	const hcase = addProduct(s, {
		sku: HOCKEY_CASE.sku,
		upc: HOCKEY_CASE.upc,
		name: HOCKEY_CASE.name,
		category: HOCKEY_CASE.category,
		shelfPriceCents: HOCKEY_CASE.price,
		contains: {
			productId: ids["HK-UD-S1-HOB"],
			qty: 12
		},
		description: HOCKEY_CASE.description,
		at: day$1(-120)
	});
	s = hcase.state;
	ids[HOCKEY_CASE.sku] = hcase.productId;
	const people = [
		[
			"Marcus T.",
			true,
			4500,
			[
				0,
				2,
				6,
				9
			]
		],
		[
			"Dana R.",
			true,
			0,
			[1, 5]
		],
		[
			"Kev from the Sunday league",
			true,
			12e3,
			[
				0,
				3,
				7,
				10,
				14
			]
		],
		[
			"Priya S.",
			true,
			0,
			[4]
		],
		[
			"Tommy and his dad",
			false,
			0,
			[]
		],
		[
			"Jordan L.",
			false,
			2500,
			[]
		]
	];
	const cust = [];
	for (const [name, member, credit, visits] of people) {
		const r = addCustomer(s, {
			name,
			member,
			contact: "text on file",
			at: day$1(-90)
		});
		s = r.state;
		s.customers[r.customerId].creditCents = credit;
		for (const v of [...visits].reverse()) s = checkIn(s, r.customerId, day$1(-v, v === 0 ? 17 : 19));
		cust.push(r.customerId);
	}
	{
		const pl = s.membership.plans["pln-lounge"];
		s.membership.plans["pln-lounge"] = {
			...pl,
			priceCents: 2500,
			billing: "monthly",
			earlyAccessHours: 24,
			sampleFields: [.../* @__PURE__ */ new Set([
				...pl.sampleFields,
				"priceCents",
				"billing",
				"earlyAccessHours"
			])]
		};
	}
	for (const id of cust) if (s.customers[id].member) s = enroll(s, id, "pln-lounge", day$1(-90));
	cust.forEach((id, i) => {
		if (i > 1 && s.customers[id].member) s = setRenewal(s, id, day$1(18 + i).slice(0, 10), day$1(-1));
	});
	s = setRenewal(s, cust[0], day$1(5).slice(0, 10), day$1(-1));
	s = setRenewal(s, cust[1], day$1(-3).slice(0, 10), day$1(-1));
	const paid = (o, at, fee) => {
		const order = o.state.orders[o.orderId];
		const total = orderTotal(order);
		let st = recordPayment(o.state, o.orderId, {
			processor: order.channel === "whatnot" ? "whatnot" : "north",
			transactionId: order.channel === "whatnot" ? void 0 : `test_${o.orderId}`,
			amountCents: total,
			tipCents: 0,
			at
		});
		if (fee !== void 0) st = setPaymentFee(st, o.orderId, fee, at);
		return st;
	};
	const sales = [
		[
			"PKM-151-BUN",
			2,
			"counter",
			6,
			true
		],
		[
			"PKM-PRE-ETB",
			1,
			"counter",
			6
		],
		[
			"PKM-SSP-BUN",
			3,
			"counter",
			5
		],
		[
			"PKM-DRI-ETB",
			1,
			"web",
			5,
			false,
			[999, 1240]
		],
		[
			"SUP-PENNY",
			10,
			"counter",
			4
		],
		[
			"FB-26-TCHR-HOB",
			1,
			"counter",
			3,
			true
		],
		[
			"PKM-PFL-ETB",
			2,
			"web",
			2
		],
		[
			"PKM-ME-TIN",
			4,
			"counter",
			2
		],
		[
			"PKM-PRE-BUN",
			2,
			"counter",
			1,
			true
		],
		[
			"BB-25-TCHR-HOB",
			1,
			"counter",
			1
		],
		[
			"PKM-ME01-BB",
			1,
			"web",
			1
		],
		[
			"SUP-TOP-25",
			3,
			"counter",
			1
		]
	];
	const orderIds = [];
	for (const [i, [sku, qty, channel, ago, member, ship]] of sales.entries()) {
		const p = s.products[ids[sku]];
		const discount = member ? Math.round(p.shelfPriceCents * qty * .1) : 0;
		const o = createOrder(s, {
			channel,
			at: day$1(-ago),
			fulfillment: channel === "web" ? ship ? "ship" : "pickup" : "in_store",
			customerName: member ? s.customers[cust[i % 3]].name : channel === "web" ? [
				"Alex P.",
				"Bri K.",
				"Jordan L.",
				"Chris M."
			][i % 4] : void 0,
			memberId: member ? cust[i % 3] : void 0,
			lines: [{
				productId: p.id,
				qty,
				discountCents: discount
			}],
			shippingChargedCents: ship?.[0],
			shippingCostCents: ship?.[1]
		});
		const total = p.shelfPriceCents * qty - discount + (ship?.[0] ?? 0);
		s = paid(o, day$1(-ago), ago > 2 ? Math.round(total * .029) + 30 : void 0);
		orderIds.push(o.orderId);
	}
	const hoursAgo = (h) => new Date(Math.max(Date.now() - h * 36e5, (/* @__PURE__ */ new Date()).setHours(0, 5, 0, 0))).toISOString();
	for (const [sku, qty, h, m] of [
		[
			"PKM-ME-TIN",
			3,
			3.2
		],
		[
			"PKM-151-BUN",
			1,
			2.6,
			0
		],
		[
			"BK-PRZ-BLST",
			2,
			1.9
		],
		[
			"SUP-PENNY",
			4,
			1.4
		],
		[
			"PKM-SSP-BUN",
			1,
			.8,
			1
		],
		[
			"PKM-PFL-ETB",
			1,
			.3
		]
	]) {
		const p = s.products[ids[sku]];
		const mid = m === void 0 ? void 0 : cust[m];
		const discount = mid ? Math.round(p.shelfPriceCents * qty * .1) : 0;
		const o = createOrder(s, {
			channel: "counter",
			at: hoursAgo(h),
			fulfillment: "in_store",
			memberId: mid,
			customerName: mid ? s.customers[mid].name : void 0,
			lines: [{
				productId: p.id,
				qty,
				discountCents: discount
			}]
		});
		s = paid(o, hoursAgo(h), Math.round(orderTotal(o.state.orders[o.orderId]) * .029) + 30);
	}
	s = recordReturn(s, {
		orderId: orderIds[2],
		at: day$1(-3),
		lines: [{
			productId: ids["PKM-SSP-BUN"],
			qty: 1
		}],
		refundTransactionId: "test_refund_1",
		reason: "Customer changed mind"
	}).state;
	const last = createShow(s, "Pokémon box breaks", day$1(-4).slice(0, 10), day$1(-8), "@carddepot412");
	s = last.state;
	s = reserveForShow(s, last.showId, ids["PKM-151-BUN"], 6, day$1(-8));
	s = paid(createOrder(s, {
		channel: "whatnot",
		showId: last.showId,
		externalId: "whatnot-sample-1",
		at: day$1(-4, 23),
		lines: [{
			productId: ids["PKM-151-BUN"],
			qty: 4,
			unitPriceCents: 5600
		}],
		channelFeeCents: Math.round(2464),
		shippingChargedCents: 0,
		shippingCostCents: 1100
	}), day$1(-4, 23));
	const next = createShow(s, "Pokémon rip night", day$1(3).slice(0, 10), day$1(-1), "@carddepot412");
	s = next.state;
	s = reserveForShow(s, next.showId, ids["PKM-PRE-ETB"], 4, day$1(-1));
	const fiasco = createShow(s, "Slab night", day$1(4).slice(0, 10), day$1(-1), "@fiasco.cards");
	s = fiasco.state;
	s = reserveForShow(s, fiasco.showId, ids["SLB-PSA9-SKENES"], 1, day$1(-1));
	s = requestTrade(s, {
		name: "Priya S.",
		customerId: Object.values(s.customers).find((c) => c.name === "Priya S.")?.id,
		cards: [{
			card: {
				game: "Pokémon",
				set: "151",
				number: "199/165",
				name: "Charizard ex",
				condition: "LP"
			},
			qty: 1
		}, {
			card: {
				game: "Pokémon",
				set: "Surging Sparks",
				number: "238/191",
				name: "Pikachu ex",
				condition: "NM"
			},
			qty: 1
		}],
		bulk: [{
			tierId: "pkm-common",
			count: 2400
		}],
		at: day$1(0, 11)
	}).state;
	s = requestTrade(s, {
		name: "Walk-in, asked online",
		cards: [{
			card: {
				game: "Baseball",
				set: "2023 Bowman Chrome",
				number: "BCP-1",
				name: "Jackson Holliday",
				condition: "NM"
			},
			qty: 2
		}],
		at: day$1(-1, 18)
	}).state;
	const bought = (sku, paidCents, ago) => {
		const src = s.products[ids[sku]];
		const r = buyCard(s, {
			card: { ...src.card },
			kind: "raw",
			category: src.category ?? "Singles",
			shelfPriceCents: src.shelfPriceCents,
			paidCents,
			pay: "cash",
			comps: { ...s.comps[ids[sku]] },
			at: day$1(-ago, 16)
		});
		s = r.state;
		return r.productId;
	};
	const g1 = createSubmission(s, {
		grader: "PSA",
		tier: "Value",
		feePerCardCents: 3299,
		at: day$1(-52)
	});
	s = g1.state;
	for (const pid of [bought("RAW-DRI-231", 7e3, 55), bought("RAW-SKENES-RC", 2600, 54)]) s = addCardToSubmission(s, g1.submissionId, pid, day$1(-52));
	s = markSubmissionSent(s, g1.submissionId, {
		at: day$1(-51),
		shippingCents: 1800,
		insuranceCents: 600,
		tracking: "sample tracking"
	});
	s = recordGrades(s, g1.submissionId, {
		at: day$1(-5),
		shipBackCents: 2200,
		results: [{
			grade: "10",
			cert: "10000001"
		}, {
			grade: "9",
			cert: "10000002"
		}]
	});
	const ten = s.grading[g1.submissionId].cards[0].result?.slabProductId;
	if (ten) s = paid(createOrder(s, {
		channel: "counter",
		at: day$1(-2, 18),
		lines: [{
			productId: ten,
			qty: 1,
			unitPriceCents: 31e3
		}]
	}), day$1(-2, 18), Math.round(899) + 30);
	const g2 = createSubmission(s, {
		grader: "PSA",
		tier: "Value Plus",
		feePerCardCents: 4999,
		at: day$1(-12)
	});
	s = g2.state;
	for (const pid of [bought("RAW-SSP-238", 23e3, 14), bought("RAW-151-199", 10500, 13)]) s = addCardToSubmission(s, g2.submissionId, pid, day$1(-12));
	s = markSubmissionSent(s, g2.submissionId, {
		at: day$1(-10),
		shippingCents: 2400,
		insuranceCents: 1200
	});
	const g3 = createSubmission(s, {
		grader: "PSA",
		tier: "Value",
		feePerCardCents: 3299,
		at: day$1(-1)
	});
	s = g3.state;
	s = addCardToSubmission(s, g3.submissionId, ids["RAW-SKENES-RC"], day$1(-1));
	const lotA = createLot(s, {
		customerId: cust[5],
		payout: "credit",
		at: day$1(-6)
	});
	s = updateLot(lotA.state, lotA.lotId, {
		hits: [{
			name: "Umbreon ex",
			game: "Pokémon",
			set: "Prismatic Evolutions",
			number: "060",
			condition: "NM",
			qty: 1,
			marketCents: 4200,
			marketSource: "Staff"
		}, {
			name: "Gardevoir ex",
			game: "Pokémon",
			set: "Scarlet & Violet",
			number: "086",
			condition: "LP",
			qty: 2,
			marketCents: 650,
			marketSource: "Staff"
		}],
		bulk: [{
			tierId: "pkm-common",
			count: 1800
		}, {
			tierId: "pkm-holo",
			count: 140
		}]
	});
	s = receiveLot(s, lotA.lotId, day$1(-6));
	const lotB = createLot(s, {
		seller: "Walk-in with a binder",
		payout: "cash",
		at: day$1(0, 12)
	});
	s = updateLot(lotB.state, lotB.lotId, {
		hits: [{
			name: "Charizard ex",
			game: "Pokémon",
			set: "Obsidian Flames",
			number: "125",
			condition: "NM",
			qty: 1,
			marketCents: 2400,
			marketSource: "Staff"
		}],
		bulk: [{
			tierId: "pkm-common",
			count: 600
		}]
	});
	s = addStaff(addStaff(s, {
		name: "Owner (sample)",
		role: "owner",
		pin: "1111",
		at: day$1(-90)
	}).state, {
		name: "Sam (sample)",
		role: "manager",
		pin: "2222",
		at: day$1(-90)
	}).state;
	s = addStaff(s, {
		name: "Riley (sample)",
		role: "clerk",
		pin: "3333",
		at: day$1(-90)
	}).state;
	s = closeDay(s, {
		date: day$1(-1).slice(0, 10),
		countedCashCents: daySheet(s, day$1(-1).slice(0, 10)).expectedCashCents,
		at: day$1(-1, 21)
	});
	s = issueGiftCard(s, {
		amountCents: 5e3,
		soldVia: "cash",
		customerId: cust[2],
		at: day$1(-12)
	}).state;
	s = issueGiftCard(s, {
		amountCents: 2500,
		soldVia: "promo",
		at: day$1(-4)
	}).state;
	const lay = startLayaway(s, {
		customerId: cust[3],
		lines: [{
			productId: ids["PKM-PRE-ETB"],
			qty: 2
		}],
		deposit: {
			at: day$1(-20),
			cents: 5e3,
			processor: "cash"
		},
		at: day$1(-20)
	});
	s = payLayaway(lay.state, lay.layawayId, {
		at: day$1(-6),
		cents: 2500,
		processor: "cash"
	});
	const slab = (name, card, price, floor, ago) => consignItem(s, {
		consignorId: cust[2],
		sku: `CON-${1001 + Object.values(s.products).filter((p) => p.consignment).length}`,
		name,
		kind: "graded",
		category: "Consigned",
		card: {
			game: "Pokémon",
			grader: "PSA",
			...card
		},
		shelfPriceCents: price,
		floorCents: floor,
		qty: 1,
		at: day$1(-ago)
	});
	s = slab("Lugia V Alt Art 186/195 · Silver Tempest (PSA 10)", {
		set: "Silver Tempest",
		number: "186/195",
		name: "Lugia V",
		grade: "10"
	}, 44999, 4e4, 18).state;
	const c2 = slab("Umbreon VMAX Alt Art 215/203 · Evolving Skies (PSA 9)", {
		set: "Evolving Skies",
		number: "215/203",
		name: "Umbreon VMAX",
		grade: "9"
	}, 64999, 6e4, 25);
	s = c2.state;
	const sold = createOrder(s, {
		channel: "counter",
		at: day$1(-3),
		fulfillment: "in_store",
		lines: [{
			productId: c2.productId,
			qty: 1
		}]
	});
	s = payOrder(sold.state, {
		orderId: sold.orderId,
		rest: {
			processor: "north",
			transactionId: "sample_consign_1",
			feeCents: 1690
		},
		at: day$1(-3)
	});
	const seat = (eventId, name, customerId, at, how = "north", channel = "counter") => {
		const r = registerEntry(s, {
			eventId,
			name,
			customerId,
			channel,
			at
		});
		s = r.state;
		if (r.orderId && how !== "none" && s.orders[r.orderId].status !== "paid") s = paid({
			state: s,
			orderId: r.orderId
		}, at, how === "north" ? Math.round(orderTotal(s.orders[r.orderId]) * .029) + 30 : void 0);
		return r.entryId;
	};
	const extra = [];
	for (const name of ["Alex P.", "Bri K."]) {
		const r = addCustomer(s, {
			name,
			member: false,
			contact: "text on file",
			at: day$1(-30)
		});
		s = r.state;
		extra.push(r.customerId);
	}
	const op = createEvent(s, {
		name: "One Piece league night",
		game: "One Piece",
		format: "swiss",
		startsAt: day$1(-6, 23),
		seats: 16,
		feeCents: 1e3,
		memberFeeCents: 800,
		taxEntry: false,
		prizes: {
			poolCents: 4e3,
			splitPct: [
				50,
				30,
				20
			],
			perPlayerCents: 0
		},
		at: day$1(-13)
	});
	s = op.state;
	const opIds = [
		cust[0],
		cust[1],
		cust[2],
		cust[5],
		extra[0],
		extra[1]
	].map((c, i) => seat(op.eventId, "", c, day$1(-7 + i % 2, 18), i % 3 === 0 ? "cash" : "north"));
	for (const id of opIds) s = setCheckedIn(s, op.eventId, id, true, day$1(-6, 22));
	s = startEvent(s, op.eventId, day$1(-6, 23));
	for (let r = 1; r <= (s.events[op.eventId].roundsPlanned ?? 0); r++) {
		for (const pr of s.events[op.eventId].rounds[r - 1].pairings) if (pr.b) s = recordResult(s, op.eventId, r, pr.table, pr.table % 3 === 0 ? "draw" : opIds.indexOf(pr.a) < opIds.indexOf(pr.b) ? "a" : "b", day$1(-6, 23 + r));
		s = r < (s.events[op.eventId].roundsPlanned ?? 0) ? nextRound(s, op.eventId, day$1(-6, 23 + r)) : finishEvent(s, op.eventId, day$1(-5, 3));
	}
	s = payPrizes(s, op.eventId, day$1(-5, 15));
	const nextOn = (days, from) => {
		for (let o = from; o < from + 8; o++) if (days.includes(new Date(day$1(o, 18)).getUTCDay())) return o;
		return from;
	};
	const lorDay = nextOn([
		1,
		3,
		4,
		5
	], 0);
	const preDay = nextOn([6], 3);
	const lor = createEvent(s, {
		name: "Lorcana casual night",
		game: "Disney Lorcana",
		format: "casual",
		startsAt: day$1(lorDay, 23),
		seats: 16,
		feeCents: 500,
		taxEntry: false,
		note: "Bring a deck or borrow one of the shop decks.",
		at: day$1(-10)
	});
	s = lor.state;
	seat(lor.eventId, "", cust[3], day$1(-2, 19), "cash");
	seat(lor.eventId, "Sam W.", void 0, day$1(-1, 20));
	seat(lor.eventId, "", cust[4], day$1(0, 12));
	const kit = addProduct(s, {
		sku: "PKM-PRE-KIT",
		name: "Pokémon prerelease kit",
		category: "Pokémon",
		kind: "sealed",
		shelfPriceCents: 3999,
		description: "Kit each player opens at the prerelease. Kept for events.",
		at: day$1(-20)
	});
	s = kit.state;
	s = receiveBatch(s, {
		productId: kit.productId,
		qty: 36,
		unitCostCents: 2150,
		at: day$1(-9, 14),
		supplier: "Distributor"
	}).state;
	const pre = createEvent(s, {
		name: "Pokémon prerelease",
		game: "Pokémon",
		format: "swiss",
		startsAt: day$1(preDay, 17),
		seats: 32,
		feeCents: 3500,
		memberFeeCents: 3e3,
		kit: {
			productId: kit.productId,
			qty: 1
		},
		prizes: {
			poolCents: 0,
			splitPct: [
				40,
				30,
				20,
				10
			],
			perPlayerCents: 500
		},
		note: "Every player gets a prerelease kit and $5 store credit. Lounge members pay $30.",
		at: day$1(-9)
	});
	s = pre.state;
	[cust[0], cust[3]].forEach((c, i) => seat(pre.eventId, "", c, day$1(-8 + i, 18), i === 1 ? "cash" : "north"));
	[
		"Chris M.",
		"Taylor B.",
		"Jamie and Leo",
		"Riley N.",
		"Pat O."
	].forEach((n, i) => seat(pre.eventId, n, void 0, day$1(-6 + i, 17)));
	seat(pre.eventId, "Morgan F.", void 0, day$1(0, 13), "none", "web");
	const reach = [
		[
			cust[0],
			"412-555-0101",
			"marcus@example.com",
			true,
			true
		],
		[
			cust[1],
			"412-555-0102",
			void 0,
			true,
			false
		],
		[
			cust[2],
			"412-555-0103",
			"kev@example.com",
			true,
			true
		],
		[
			cust[3],
			void 0,
			"priya@example.com",
			false,
			true
		],
		[
			cust[4],
			"412-555-0105",
			void 0,
			false,
			false
		],
		[
			cust[5],
			"412-555-0106",
			void 0,
			true,
			false
		],
		[
			extra[0],
			"412-555-0107",
			void 0,
			true,
			false
		],
		[
			extra[1],
			void 0,
			"bri@example.com",
			false,
			false
		]
	];
	for (const [id, phone, email, t, e] of reach) {
		s = setContact(s, id, {
			phone,
			email
		}, day$1(-60));
		if (t) s = setConsent(s, id, "text", true, "Signed the sign-up form at the counter", day$1(-60));
		if (e) s = setConsent(s, id, "email", true, "Ticked the email box on the sign-up form", day$1(-60));
	}
	const league = draftCampaign(s, {
		name: "One Piece league this week",
		channel: "text",
		segment: { games: ["One Piece"] },
		body: "Hi {first}, One Piece league is back this week. $10 entry, $8 for lounge members, store credit for the top 3.",
		at: day$1(-9, 15)
	});
	s = approveCampaign(league.state, league.campaignId, day$1(-9, 16), "Owner (sample)");
	s = handleReply(s, {
		from: "412-555-0106",
		text: "STOP",
		at: day$1(-3, 20)
	}).state;
	const back = CATALOG.map((c) => ids[c.sku]).find((pid) => s.products[pid].kind === "sealed" && stockOf(s, pid).available > 0);
	if (back) {
		s = addWant(s, {
			contact: "412-555-0101",
			productId: back,
			at: day$1(-12)
		});
		s = addWant(s, {
			contact: "412-555-0109",
			productId: back,
			at: day$1(-10)
		});
	}
	s = callAction(s, {
		name: "draft_message",
		params: {
			kind: "event",
			ref: pre.eventId,
			channel: "text"
		},
		by: "Dot",
		at: day$1(0, 14)
	}).state;
	const byName = (n) => Object.values(s.customers).find((c) => c.name === n)?.id ?? "";
	s = addSlabWant(s, {
		customerId: byName("Marcus T."),
		card: "Umbreon",
		grader: "PSA",
		minGrade: 10,
		maxCents: 2e5,
		at: day$1(-20)
	}).state;
	s = addSlabWant(s, {
		customerId: byName("Kev from the Sunday league"),
		card: "Skenes",
		grader: "PSA",
		minGrade: 9,
		at: day$1(-15)
	}).state;
	s = addSlabWant(s, {
		customerId: byName("Priya S."),
		card: "Charizard",
		grader: "PSA",
		minGrade: 10,
		maxCents: 4e4,
		note: "Any Charizard slab under $400",
		at: day$1(-6)
	}).state;
	const skenes = Object.values(s.products).find((p) => p.kind === "graded" && p.card?.name === "Paul Skenes" && stockOf(s, p.id).available > 0);
	if (skenes) s = startFirstLook(s, skenes.id, day$1(0, 13));
	s = addDropSample(s, ids);
	s = callAction(s, {
		name: "day_summary",
		by: "Dot",
		at: day$1(0, 13)
	}).state;
	const gap = priceGaps(s)[0];
	if (gap) {
		const m = marketFor(s, gap.productId);
		if (m) s = callAction(s, {
			name: "set_price",
			params: {
				item: gap.productId,
				price_cents: Math.round(m / 100) * 100 - 1
			},
			by: "Dot",
			at: day$1(0, 13)
		}).state;
	}
	const regular = Object.values(s.customers).find((c) => c.contact);
	if (regular) s = callAction(s, {
		name: "message_customer",
		params: {
			customer: regular.id,
			text: `Hi ${regular.name.split(" ")[0]}, new slabs just went in the case. Want us to set one aside for you to look at?`
		},
		by: "Duet",
		at: day$1(0, 14)
	}).state;
	s.log.unshift({
		at: (/* @__PURE__ */ new Date()).toISOString(),
		text: "Loaded sample data. Nothing here is a real order or payment."
	});
	return s;
}
// src/ledger/commands.ts
var COMMAND_NAMES = [
	"product.add",
	"product.setPrice",
	"stock.receive",
	"order.create",
	"order.pay",
	"order.cancel",
	"trade.request",
	"lot.create",
	"lot.fromTrade",
	"lot.update",
	"lot.receive",
	"card.buy",
	"show.create",
	"show.reserve",
	"show.release",
	"lounge.startJoin",
	"lounge.finishJoin",
	"lounge.cancelJoin",
	"day.close",
	"day.setFloat",
	"staff.add"
];
/** What is left for card or cash on an order after the gift card and store credit in a payment. */
function restDue(s, pay) {
	const o = s.orders[pay.orderId];
	if (!o) throw new LedgerError("not_found", "No such order");
	return orderTotal(o) - (pay.gift?.cents ?? 0) - (pay.credit?.cents ?? 0);
}
function exec(s, cmd, at) {
	switch (cmd.name) {
		case "product.add": {
			const r = addProduct(s, {
				...cmd.input,
				at
			});
			return {
				state: r.state,
				result: { productId: r.productId }
			};
		}
		case "product.setPrice": return {
			state: setShelfPrice(s, cmd.input.productId, cmd.input.cents, at),
			result: {}
		};
		case "stock.receive": {
			const r = receiveBatch(s, {
				...cmd.input,
				at
			});
			return {
				state: r.state,
				result: { batchId: r.batchId }
			};
		}
		case "order.create": {
			const r = createOrder(s, {
				...cmd.input,
				at
			});
			return {
				state: r.state,
				result: {
					orderId: r.orderId,
					duplicate: r.duplicate
				}
			};
		}
		case "order.pay": {
			const { expectRestCents, ...pay } = cmd.input;
			if (expectRestCents !== void 0 && restDue(s, pay) !== expectRestCents) throw new LedgerError("bad_state", "The amount due changed while paying. Check the sale and try again.");
			return {
				state: payOrder(s, {
					...pay,
					at
				}),
				result: {}
			};
		}
		case "order.cancel": return {
			state: cancelOrder(s, cmd.input.orderId, at, cmd.input.reason),
			result: {}
		};
		case "trade.request": {
			const r = requestTrade(s, {
				...cmd.input,
				at
			});
			return {
				state: r.state,
				result: { tradeId: r.tradeId }
			};
		}
		case "lot.create": {
			const r = createLot(s, {
				...cmd.input,
				at
			});
			return {
				state: r.state,
				result: { lotId: r.lotId }
			};
		}
		case "lot.fromTrade": {
			const r = tradeToLot(s, cmd.input.tradeId, at);
			return {
				state: r.state,
				result: { lotId: r.lotId }
			};
		}
		case "lot.update": return {
			state: updateLot(s, cmd.input.lotId, cmd.input.patch),
			result: {}
		};
		case "lot.receive": return {
			state: receiveLot(s, cmd.input.lotId, at),
			result: {}
		};
		case "card.buy": {
			const r = buyCard(s, {
				...cmd.input,
				at
			});
			return {
				state: r.state,
				result: { productId: r.productId }
			};
		}
		case "show.create": {
			const r = createShow(s, cmd.input.name, cmd.input.date, at, cmd.input.account);
			return {
				state: r.state,
				result: { showId: r.showId }
			};
		}
		case "show.reserve": return {
			state: reserveForShow(s, cmd.input.showId, cmd.input.productId, cmd.input.qty, at),
			result: {}
		};
		case "show.release": return {
			state: releaseShow(s, cmd.input.showId, at, cmd.input.confirmedSealed),
			result: {}
		};
		case "lounge.startJoin": {
			const r = startJoin(s, {
				...cmd.input,
				at
			});
			return {
				state: r.state,
				result: {
					customerId: r.customerId,
					orderId: r.orderId
				}
			};
		}
		case "lounge.finishJoin": return {
			state: finishJoin(s, {
				...cmd.input,
				at
			}),
			result: {}
		};
		case "lounge.cancelJoin": return {
			state: cancelJoin(s, cmd.input.orderId, at),
			result: {}
		};
		case "day.close": return {
			state: closeDay(s, {
				...cmd.input,
				at
			}),
			result: {}
		};
		case "day.setFloat": return {
			state: setFloat(s, cmd.input.cents, at),
			result: {}
		};
		case "staff.add": {
			const r = addStaff(s, {
				...cmd.input,
				at
			});
			return {
				state: r.state,
				result: { staffId: r.staffId }
			};
		}
	}
}
/**
* Run one command. Pure: returns a new state and leaves the old one untouched.
* With ctx.by, that staff member is on shift for this command only, so the ledger's role checks apply to them.
*/
function runCommand(state, cmd, ctx) {
	if (!COMMAND_NAMES.includes(cmd.name)) throw new LedgerError("invalid", `Unknown command ${String(cmd.name)}`);
	if (ctx.by === void 0) return exec(state, cmd, ctx.at);
	const staff = state.staff.members[ctx.by];
	if (!staff || !staff.active) throw new LedgerError("bad_state", "That staff member is not on the staff list");
	const before = state.staff.onShift;
	const out = exec({
		...state,
		staff: {
			...state.staff,
			onShift: ctx.by
		}
	}, cmd, ctx.at);
	const staffBook = { ...out.state.staff };
	if (before === void 0) delete staffBook.onShift;
	else staffBook.onShift = before;
	return {
		state: {
			...out.state,
			staff: staffBook
		},
		result: out.result
	};
}
// src/ledger/payouts.ts
/** Every payout in the ledger, newest first. */
function payouts(s) {
	const out = [];
	const name = (id) => id ? s.customers[id]?.name : void 0;
	for (const p of s.consignment.payouts) out.push({
		id: `consign:${p.id}`,
		kind: "consignor",
		to: p.to,
		cents: p.cents,
		at: p.at,
		partyId: p.consignorId,
		party: name(p.consignorId) ?? "Consignor",
		ref: "Consignment payout"
	});
	for (const l of Object.values(s.buyLots)) {
		if (l.status !== "received" || !l.receivedAt) continue;
		out.push({
			id: `lot:${l.id}`,
			kind: "buy_lot",
			to: l.payout,
			cents: l.paidCents ?? 0,
			at: l.receivedAt,
			partyId: l.customerId,
			party: name(l.customerId) ?? l.seller,
			ref: `Buy ${l.number}`
		});
	}
	for (const b of Object.values(s.batches)) {
		if (!b.supplier?.startsWith("Bought from ") || b.reference !== "cash" && b.reference !== "store credit") continue;
		out.push({
			id: `card:${b.id}`,
			kind: "card_buy",
			to: b.reference === "cash" ? "cash" : "credit",
			cents: b.unitCostCents * b.qtyReceived,
			at: b.receivedAt,
			party: b.supplier.slice(12),
			ref: s.products[b.productId]?.name ?? "Card"
		});
	}
	for (const e of Object.values(s.events)) {
		if (!e.prizesPaid) continue;
		for (const l of e.prizesPaid.lines) out.push({
			id: `prize:${e.id}:${l.entryId}`,
			kind: "event_prize",
			to: "credit",
			cents: l.cents,
			at: e.prizesPaid.at,
			partyId: l.customerId,
			party: name(l.customerId) ?? "Player",
			ref: l.place ? `${e.name}, place ${l.place}` : e.name
		});
	}
	return out.sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id));
}
// server/auth.ts
var scrypt$1 = promisify(scrypt);
var COST = {
	N: 16384,
	r: 8,
	p: 1
};
var KEYLEN = 32;
var PIN_RE = /^\d{4,8}$/;
/** Stored as "scrypt:N:r:p:salt:hash", salt and hash in base64. */
async function hashPin(pin) {
	if (!PIN_RE.test(pin)) throw new Error("A PIN is 4 to 8 digits");
	const salt = randomBytes(16);
	const key = await scrypt$1(pin, salt, KEYLEN, COST);
	return [
		"scrypt",
		COST.N,
		COST.r,
		COST.p,
		salt.toString("base64"),
		key.toString("base64")
	].join(":");
}
async function verifyPin(pin, stored) {
	const [alg, n, r, p, salt, key] = stored.split(":");
	if (alg !== "scrypt" || !salt || !key) return false;
	const want = Buffer.from(key, "base64");
	const got = await scrypt$1(pin, Buffer.from(salt, "base64"), want.length, {
		N: Number(n),
		r: Number(r),
		p: Number(p)
	});
	return got.length === want.length && timingSafeEqual(got, want);
}
var tokenHash = (token) => createHash("sha256").update(token).digest("hex");
async function matchPin(pin, creds) {
	if (!PIN_RE.test(pin)) return null;
	let found = null;
	for (const c of creds) if (await verifyPin(pin, c.hash) && !found) found = c.staffId;
	return found;
}
var PgAuthStore = class {
	db;
	constructor(db) {
		this.db = db;
	}
	async creds() {
		return (await this.db.query("SELECT staff_id, pin_hash FROM staff_credentials")).rows.map((x) => ({
			staffId: x.staff_id,
			hash: x.pin_hash
		}));
	}
	async staffForPin(pin) {
		return matchPin(pin, await this.creds());
	}
	async setPin(staffId, pin) {
		const other = await this.staffForPin(pin);
		if (other && other !== staffId) throw new Error("Another staff member already uses that PIN");
		await this.db.query(`INSERT INTO staff_credentials (staff_id, pin_hash) VALUES ($1, $2)
       ON CONFLICT (staff_id) DO UPDATE SET pin_hash = EXCLUDED.pin_hash, updated_at = now()`, [staffId, await hashPin(pin)]);
	}
	async createSession(staffId, now) {
		const token = randomBytes(32).toString("base64url");
		await this.db.query("INSERT INTO staff_sessions (token_hash, staff_id, created_at, expires_at) VALUES ($1, $2, $3, $4)", [
			tokenHash(token),
			staffId,
			now,
			new Date(now.getTime() + 432e5)
		]);
		return token;
	}
	async staffForSession(token, now) {
		return (await this.db.query("SELECT staff_id FROM staff_sessions WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > $2", [tokenHash(token), now])).rows[0]?.staff_id ?? null;
	}
	async revokeSession(token, now) {
		await this.db.query("UPDATE staff_sessions SET revoked_at = $2 WHERE token_hash = $1 AND revoked_at IS NULL", [tokenHash(token), now]);
	}
};
var MemoryAuthStore = class {
	creds = /* @__PURE__ */ new Map();
	sessions = /* @__PURE__ */ new Map();
	async staffForPin(pin) {
		return matchPin(pin, [...this.creds].map(([staffId, hash]) => ({
			staffId,
			hash
		})));
	}
	async setPin(staffId, pin) {
		const other = await this.staffForPin(pin);
		if (other && other !== staffId) throw new Error("Another staff member already uses that PIN");
		this.creds.set(staffId, await hashPin(pin));
	}
	async createSession(staffId, now) {
		const token = randomBytes(32).toString("base64url");
		this.sessions.set(tokenHash(token), {
			staffId,
			expires: now.getTime() + 432e5
		});
		return token;
	}
	async staffForSession(token, now) {
		const s = this.sessions.get(tokenHash(token));
		return s && !s.revoked && s.expires > now.getTime() ? s.staffId : null;
	}
	async revokeSession(token) {
		const s = this.sessions.get(tokenHash(token));
		if (s) s.revoked = true;
	}
};
/** Counts failed PIN tries per address. After `max` in `windowMs`, sign-in from there waits. */
var FailureLimiter = class {
	max;
	windowMs;
	fails = /* @__PURE__ */ new Map();
	constructor(max = 10, windowMs = 9e5) {
		this.max = max;
		this.windowMs = windowMs;
	}
	blocked(key, now) {
		const recent = (this.fails.get(key) ?? []).filter((t) => now - t < this.windowMs);
		this.fails.set(key, recent);
		return recent.length >= this.max;
	}
	fail(key, now) {
		this.fails.set(key, [...this.fails.get(key) ?? [], now]);
	}
	clear(key) {
		this.fails.delete(key);
	}
};
/** Demo PINs for the sample shop only (README). Never used with SEED=empty. */
var SAMPLE_PINS = {
	owner: "1111",
	manager: "2222",
	clerk: "3333"
};
// server/db/migrate.ts
var FILE = /^(\d{4})_([a-z0-9_]+)\.sql$/;
/** Any fixed number: only one process migrates at a time. */
var LOCK_KEY = 4122026;
async function readMigrations(dir) {
	const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
	const out = [];
	for (const f of files) {
		const m = FILE.exec(f);
		if (!m) throw new Error(`Migration file ${f} must be named NNNN_name.sql`);
		const sql = await readFile(join(dir, f), "utf8");
		out.push({
			version: Number(m[1]),
			name: m[2],
			sql,
			checksum: createHash("sha256").update(sql).digest("hex")
		});
	}
	out.forEach((m, i) => {
		if (m.version !== i + 1) throw new Error(`Migrations must be numbered 1, 2, 3 with no gaps; found ${m.version} at position ${i + 1}`);
	});
	return out;
}
var ENSURE = `CREATE TABLE IF NOT EXISTS schema_migrations (
  version integer PRIMARY KEY,
  name text NOT NULL,
  checksum text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now()
)`;
async function applied(db) {
	const r = await db.query("SELECT version, checksum FROM schema_migrations ORDER BY version");
	return new Map(r.rows.map((x) => [x.version, x.checksum]));
}
function checkEdits(all, done) {
	for (const m of all) {
		const sum = done.get(m.version);
		if (sum && sum !== m.checksum) throw new Error(`Migration ${m.version}_${m.name} was changed after it ran. Put the change in a new migration.`);
	}
	for (const v of done.keys()) if (!all.some((m) => m.version === v)) throw new Error(`The database has migration ${v}, which this code doesn't know. Is this an older build?`);
}
/** Apply every pending migration. Returns the versions applied. */
async function migrate(db, dir, log = () => {}) {
	const all = await readMigrations(dir);
	return db.tx(async (q) => {
		await q.query("SELECT pg_advisory_xact_lock($1)", [LOCK_KEY]);
		await q.query(ENSURE);
		const r = await q.query("SELECT version, checksum FROM schema_migrations");
		const done = new Map(r.rows.map((x) => [x.version, x.checksum]));
		checkEdits(all, done);
		const ran = [];
		for (const m of all) {
			if (done.has(m.version)) continue;
			log(`Applying migration ${m.version}_${m.name}`);
			await q.query(m.sql);
			await q.query("INSERT INTO schema_migrations (version, name, checksum) VALUES ($1, $2, $3)", [
				m.version,
				m.name,
				m.checksum
			]);
			ran.push(m.version);
		}
		return ran;
	});
}
/** Whether the database is on the latest migration. Never throws. */
async function migrationState(db, dir) {
	try {
		if (!(await db.query("SELECT to_regclass('schema_migrations')::text AS t")).rows[0]?.t) return "pending";
		const all = await readMigrations(dir);
		const done = await applied(db);
		checkEdits(all, done);
		return all.every((m) => done.has(m.version)) ? "current" : "pending";
	} catch {
		return "unknown";
	}
}
// server/db/projection.ts
var day = (s) => s ? s.slice(0, 10) : null;
var sum = (xs, f) => xs.reduce((n, x) => n + f(x), 0);
/** Tables in the order they are filled (children after parents). */
var READ_TABLES = [
	"items",
	"lots",
	"sales",
	"sale_lines",
	"payments",
	"trade_ins",
	"customers",
	"members",
	"events",
	"shows",
	"payouts",
	"day_closes"
];
function projectRows(s) {
	const orders = Object.values(s.orders);
	return {
		items: Object.values(s.products).map((p) => ({
			id: p.id,
			sku: p.sku,
			upc: p.upc ?? null,
			name: p.name,
			kind: p.kind,
			category: p.category ?? null,
			shelf_price_cents: p.shelfPriceCents,
			active: p.active,
			game: p.card?.game ?? null,
			card_set: p.card?.set ?? null,
			card_number: p.card?.number ?? null,
			condition: p.card?.condition ?? null,
			grader: p.card?.grader ?? null,
			grade: p.card?.grade ?? null,
			cert: p.card?.cert ?? null,
			consignor_id: p.consignment?.consignorId ?? null,
			ticket_for: p.ticketFor ?? null,
			no_tax: !!p.noTax
		})),
		lots: Object.values(s.batches).map((b) => {
			const st = s.stock[b.id] ?? {
				available: 0,
				held: {},
				reserved: {},
				inspect: 0,
				damaged: 0
			};
			return {
				id: b.id,
				item_id: b.productId,
				received_at: b.receivedAt,
				qty_received: b.qtyReceived,
				unit_cost_cents: b.unitCostCents,
				supplier: b.supplier ?? null,
				reference: b.reference ?? null,
				source_lot_id: b.sourceBatchId ?? null,
				available: st.available,
				held: sum(Object.values(st.held), (n) => n),
				reserved: sum(Object.values(st.reserved), (n) => n),
				inspect: st.inspect,
				damaged: st.damaged
			};
		}),
		sales: orders.map((o) => ({
			id: o.id,
			number: o.number,
			channel: o.channel,
			status: o.status,
			created_at: o.createdAt,
			paid_at: o.paidAt ?? null,
			external_id: o.externalId ?? null,
			show_id: o.showId ?? null,
			member_id: o.memberId ?? null,
			fulfillment: o.fulfillment,
			fulfillment_status: o.fulfillmentStatus ?? null,
			subtotal_cents: sum(o.lines, (l) => l.unitPriceCents * l.qty),
			discount_cents: sum(o.lines, (l) => l.discountCents),
			tax_cents: o.taxCents ?? 0,
			shipping_charged_cents: o.shippingChargedCents,
			total_cents: orderTotal(o),
			cost_cents: sum(o.lines, (l) => sum(l.allocations, (a) => a.qty * a.unitCostCents)),
			channel_fee_cents: o.channelFeeCents,
			tax_bps: o.taxBps ?? null
		})),
		sale_lines: orders.flatMap((o) => o.lines.map((l, i) => ({
			sale_id: o.id,
			line_no: i + 1,
			item_id: l.productId,
			qty: l.qty,
			unit_price_cents: l.unitPriceCents,
			discount_cents: l.discountCents,
			cost_cents: sum(l.allocations, (a) => a.qty * a.unitCostCents)
		}))),
		payments: orders.filter((o) => o.payment).map((o) => {
			const p = o.payment;
			return {
				sale_id: o.id,
				processor: p.processor,
				transaction_id: p.transactionId ?? null,
				amount_cents: p.amountCents,
				tip_cents: p.tipCents,
				fee_cents: p.feeCents ?? null,
				tender_cents: sum(p.tenders ?? [], (t) => t.cents),
				at: p.at
			};
		}),
		trade_ins: Object.values(s.trades).map((t) => ({
			id: t.id,
			number: t.number,
			at: t.at,
			customer_id: t.customerId ?? null,
			status: t.status,
			card_count: sum(t.cards, (c) => c.qty),
			estimate_cash_cents: sum(t.cards, (c) => (c.estimate?.cashCents ?? 0) * c.qty),
			estimate_credit_cents: sum(t.cards, (c) => (c.estimate?.creditCents ?? 0) * c.qty),
			lot_id: t.lotId ?? null,
			file: t.file ?? null
		})),
		customers: Object.values(s.customers).map((c) => ({
			id: c.id,
			name: c.name,
			member: c.member,
			plan_id: c.planId ?? null,
			renews_on: c.renewsOn ?? null,
			credit_cents: c.creditCents,
			text_consent: !!c.consent?.text?.on,
			email_consent: !!c.consent?.email?.on
		})),
		members: Object.values(s.customers).filter((c) => c.member).map((c) => ({
			customer_id: c.id,
			plan_id: c.planId ?? null,
			since: day(c.memberSince),
			renews_on: c.renewsOn ?? null
		})),
		events: Object.values(s.events).map((e) => ({
			id: e.id,
			number: e.number,
			name: e.name,
			game: e.game,
			format: e.format,
			starts_at: e.startsAt,
			seats: e.seats,
			fee_cents: e.feeCents,
			status: e.status,
			entries: e.entries.filter((x) => !x.waitlist && !x.cancelled).length,
			checked_in: e.entries.filter((x) => x.checkedIn).length
		})),
		shows: Object.values(s.shows).map((sh) => ({
			id: sh.id,
			name: sh.name,
			date: day(sh.date),
			status: sh.status,
			account: sh.account ?? null,
			reserved_units: sum(Object.values(sh.reservations), (n) => n),
			ended_at: sh.endedAt ?? null
		})),
		payouts: payouts(s).map((p) => ({
			id: p.id,
			kind: p.kind,
			paid_to: p.to,
			cents: p.cents,
			at: p.at,
			party_id: p.partyId ?? null,
			ref: p.ref
		})),
		day_closes: s.staff.closes.map((c) => ({
			id: c.id,
			date: c.date,
			at: c.at,
			by_name: c.by,
			float_cents: c.floatCents,
			expected_cash_cents: c.expectedCashCents,
			counted_cash_cents: c.countedCashCents,
			over_short_cents: c.overShortCents,
			north_cents: c.northCents,
			north_count: c.northCount
		}))
	};
}
/**
* Replace every read table with rows from the snapshot. At this shop's size (thousands of rows) a full refresh
* per write is a few milliseconds; refreshing only touched rows is a later optimisation (ADR-0006).
*/
async function writeProjection(q, rows) {
	await q.query(`TRUNCATE ${[...READ_TABLES].reverse().join(", ")}`);
	for (const t of READ_TABLES) {
		if (rows[t].length === 0) continue;
		await q.query(`INSERT INTO ${t} SELECT * FROM jsonb_populate_recordset(NULL::${t}, $1::jsonb)`, [JSON.stringify(rows[t])]);
	}
}
// server/ledgerStore.ts
var ConflictError = class extends Error {
	constructor(message) {
		super(message);
		this.name = "ConflictError";
	}
};
var LOG_CAP = 500;
/**
* The pure step shared by every store. The snapshot's on-shift staff member is never trusted on the server:
* the actor comes from the session only. New log lines are captured exactly (rules only ever add to the log).
*/
function applyCommand(state, cmd, ctx) {
	const staff = { ...state.staff };
	delete staff.onShift;
	const out = runCommand({
		...state,
		staff,
		log: []
	}, cmd, ctx);
	const newLog = out.state.log;
	return {
		state: {
			...out.state,
			log: [...newLog, ...state.log].slice(0, LOG_CAP)
		},
		result: out.result,
		newLog
	};
}
function seedState(seed) {
	const s = seed === "sample" ? sampleLedger() : emptyLedger();
	delete s.staff.onShift;
	return s;
}
var PgLedgerStore = class {
	db;
	constructor(db) {
		this.db = db;
	}
	/** Create the ledger row if this is a new database. Safe to call on every start. */
	async ensureSeeded(seed) {
		const s = seedState(seed);
		return await this.db.tx(async (q) => {
			const ins = await q.query(`INSERT INTO ledger_head (shop, version, shape, state, genesis) VALUES ('main', 0, $1, $2::jsonb, $2::jsonb) ON CONFLICT (shop) DO NOTHING`, [s.version, JSON.stringify(s)]);
			if (ins.rowCount) await writeProjection(q, projectRows(s));
			return !!ins.rowCount;
		});
	}
	async read() {
		const r = await this.db.query(`SELECT version, state FROM ledger_head WHERE shop = 'main'`);
		if (!r.rows[0]) throw new ConflictError("The ledger has not been set up yet");
		return r.rows[0];
	}
	async execute(cmd, ctx, key) {
		return this.db.tx(async (q) => {
			const head = await q.query(`SELECT version, state FROM ledger_head WHERE shop = 'main' FOR UPDATE`);
			if (!head.rows[0]) throw new ConflictError("The ledger has not been set up yet");
			const seen = await q.query("SELECT name, result, version_after FROM command_journal WHERE idempotency_key = $1", [key]);
			if (seen.rows[0]) {
				if (seen.rows[0].name !== cmd.name) throw new ConflictError("That idempotency key was already used for a different command");
				return {
					version: seen.rows[0].version_after,
					result: seen.rows[0].result,
					replayed: true
				};
			}
			const { version, state } = head.rows[0];
			const out = applyCommand(state, cmd, ctx);
			const next = version + 1;
			await q.query(`UPDATE ledger_head SET version = $1, shape = $2, state = $3::jsonb, updated_at = now() WHERE shop = 'main'`, [
				next,
				out.state.version,
				JSON.stringify(out.state)
			]);
			await q.query(`INSERT INTO command_journal (idempotency_key, name, input, actor_staff_id, at, version_before, version_after, result)
         VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7, $8::jsonb)`, [
				key,
				cmd.name,
				JSON.stringify(cmd.input),
				ctx.by ?? null,
				ctx.at,
				version,
				next,
				JSON.stringify(out.result)
			]);
			for (const l of [...out.newLog].reverse()) await q.query("INSERT INTO ledger_log (version, at, text, by_name) VALUES ($1, $2, $3, $4)", [
				next,
				l.at,
				l.text,
				l.by ?? null
			]);
			await writeProjection(q, projectRows(out.state));
			return {
				version: next,
				result: out.result,
				replayed: false
			};
		});
	}
};
// server/config.ts
var Env = z.object({
	PORT: z.coerce.number().int().min(1).max(65535).default(3e3),
	/** Railway Postgres. Without it the server only serves the demo site. */
	DATABASE_URL: z.string().url().optional(),
	/** What a brand-new database starts with: an empty shop, or the demo's sample shop. */
	SEED: z.enum(["empty", "sample"]).default("empty"),
	PAYMENTS_PROVIDER: z.enum(["fake", "north"]).default("fake"),
	/** North runs in its sandbox only until Phase 3 is signed off (ADR-0007). */
	NORTH_ENV: z.literal("sandbox").optional(),
	ALLOW_INDEXING: z.enum(["0", "1"]).default("0"),
	STATIC_DIR: z.string().default("dist"),
	MIGRATIONS_DIR: z.string().default("server/migrations"),
	/** Set by Railway. Shown on /api/health. */
	RAILWAY_GIT_COMMIT_SHA: z.string().optional(),
	NODE_ENV: z.enum([
		"development",
		"test",
		"production"
	]).default("development")
});
function loadConfig(env = process.env) {
	const set = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== void 0 && v !== ""));
	const r = Env.safeParse(set);
	if (!r.success) {
		const lines = r.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n");
		throw new Error(`Server settings are wrong:\n${lines}`);
	}
	const e = r.data;
	if (e.PAYMENTS_PROVIDER === "north" && e.NORTH_ENV !== "sandbox") throw new Error("PAYMENTS_PROVIDER=north needs NORTH_ENV=sandbox. Live North is not allowed until Phase 3 is signed off (ADR-0007).");
	return {
		port: e.PORT,
		databaseUrl: e.DATABASE_URL,
		seed: e.SEED,
		payments: e.PAYMENTS_PROVIDER === "north" ? "north_sandbox" : "fake",
		allowIndexing: e.ALLOW_INDEXING === "1",
		staticDir: e.STATIC_DIR,
		migrationsDir: e.MIGRATIONS_DIR,
		version: e.RAILWAY_GIT_COMMIT_SHA?.slice(0, 12) ?? "dev",
		secureCookies: e.NODE_ENV === "production"
	};
}
// server/db/pool.ts
pg.types.setTypeParser(20, (v) => {
	const n = Number(v);
	if (!Number.isSafeInteger(n)) throw new Error(`Number too large for cents: ${v}`);
	return n;
});
function createDb(connectionString) {
	const pool = new pg.Pool({
		connectionString,
		max: 10,
		idleTimeoutMillis: 3e4,
		connectionTimeoutMillis: 5e3
	});
	pool.on("error", (e) => console.error("Postgres pool error:", e.message));
	return {
		query: (text, params) => pool.query(text, params),
		async tx(fn) {
			const client = await pool.connect();
			try {
				await client.query("BEGIN");
				const out = await fn({ query: (t, p) => client.query(t, p) });
				await client.query("COMMIT");
				return out;
			} catch (e) {
				await client.query("ROLLBACK").catch(() => {});
				throw e;
			} finally {
				client.release();
			}
		},
		close: () => pool.end()
	};
}
export { migrate as a, MemoryAuthStore as c, SAMPLE_PINS as d, restDue as f, PgLedgerStore as i, PIN_RE as l, LedgerError as m, loadConfig as n, migrationState as o, orderTotal as p, ConflictError as r, FailureLimiter as s, createDb as t, PgAuthStore as u };

//# sourceMappingURL=pool-DRsZaf96.js.map