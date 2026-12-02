import { a as migrate, c as MemoryAuthStore, d as SAMPLE_PINS, f as restDue, i as PgLedgerStore, m as LedgerError, n as loadConfig, o as migrationState, p as orderTotal, r as ConflictError, s as FailureLimiter, t as createDb, u as PgAuthStore } from "./assets/pool-DRsZaf96.js";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve, sep } from "node:path";
// src/contract/primitives.ts
/** Integer cents. Can be negative (a refund, a reversal, over/short). */
var Cents = z.number().int();
/** Integer cents, zero or more. */
var NonNegCents = z.number().int().min(0);
var PosInt = z.number().int().min(1);
var NonNegInt = z.number().int().min(0);
/** An id made by the ledger, such as `ord_00a1`, or by an outside system. */
var Id = z.string().min(1).max(200);
/** A full ISO 8601 timestamp, such as 2026-12-02T18:05:00.000Z. */
var IsoDateTime = z.iso.datetime({ offset: true });
/** A calendar day, YYYY-MM-DD, in shop time. */
var IsoDate = z.iso.date();
/** A day or a full timestamp; some older fields hold either. */
var IsoDay = z.union([IsoDate, IsoDateTime]);
/** Percent, 0 to 100. */
var Pct = z.number().min(0).max(100);
/** Basis points: 700 = 7%. */
var Bps = z.number().int().min(0).max(1e4);
// src/contract/entities.ts
var Channel = z.enum([
	"counter",
	"web",
	"whatnot"
]);
var ProductKind = z.enum([
	"sealed",
	"raw",
	"graded"
]);
var Condition = z.enum([
	"NM",
	"LP",
	"MP",
	"HP",
	"DMG"
]);
var Grader = z.enum([
	"PSA",
	"BGS",
	"CGC",
	"SGC"
]);
var Role = z.enum([
	"owner",
	"manager",
	"clerk"
]);
var Billing = z.enum([
	"monthly",
	"yearly",
	"one_time"
]);
z.enum(["text", "email"]);
var CardInfo = z.object({
	game: z.string(),
	set: z.string(),
	number: z.string(),
	name: z.string(),
	condition: Condition.optional(),
	grader: Grader.optional(),
	grade: z.string().optional(),
	cert: z.string().optional()
});
/** Item: one row per thing on the price list (not per copy). */
var Item = z.object({
	id: Id,
	sku: z.string().min(1),
	upc: z.string().optional(),
	name: z.string().min(1),
	category: z.string().optional(),
	kind: ProductKind,
	shelfPriceCents: NonNegCents,
	active: z.boolean(),
	contains: z.object({
		productId: Id,
		qty: PosInt
	}).optional(),
	releaseDate: IsoDay.optional(),
	description: z.string().optional(),
	card: CardInfo.optional(),
	consignment: z.object({
		consignorId: Id,
		payoutPct: Pct,
		floorCents: NonNegCents.optional(),
		since: IsoDay
	}).optional(),
	ticketFor: z.string().optional(),
	noTax: z.boolean().optional()
});
Item.extend({
	kind: z.literal("raw"),
	card: CardInfo.extend({ condition: Condition })
});
Item.extend({
	kind: z.literal("graded"),
	card: CardInfo.extend({
		grader: Grader,
		grade: z.string().min(1)
	})
});
var CompSale = z.object({
	at: IsoDay,
	priceCents: NonNegCents,
	venue: z.string(),
	grade: z.string()
});
var Comps = z.object({
	rawCents: NonNegCents.optional(),
	psa9Cents: NonNegCents.optional(),
	psa10Cents: NonNegCents.optional(),
	sales: z.array(CompSale),
	source: z.string(),
	updatedAt: IsoDay
});
z.object({
	id: Id,
	productId: Id,
	receivedAt: IsoDateTime,
	qtyReceived: PosInt,
	unitCostCents: NonNegCents,
	supplier: z.string().optional(),
	reference: z.string().optional(),
	sourceBatchId: Id.optional()
});
z.object({
	available: NonNegInt,
	held: z.record(z.string(), NonNegInt),
	reserved: z.record(z.string(), NonNegInt),
	inspect: NonNegInt,
	damaged: NonNegInt
});
var Allocation = z.object({
	batchId: Id,
	qty: PosInt,
	unitCostCents: NonNegCents,
	from: z.enum(["available", "reserved"]),
	showId: Id.optional()
});
var SaleLine = z.object({
	productId: Id,
	qty: PosInt,
	unitPriceCents: NonNegCents,
	discountCents: NonNegCents,
	allocations: z.array(Allocation)
});
var Tender = z.object({
	kind: z.enum([
		"gift",
		"credit",
		"layaway"
	]),
	ref: z.string(),
	cents: NonNegCents
});
var Payment = z.object({
	processor: z.enum([
		"north",
		"whatnot",
		"cash",
		"test",
		"credit",
		"gift",
		"layaway"
	]),
	tenders: z.array(Tender).optional(),
	transactionId: z.string().optional(),
	amountCents: NonNegCents,
	tipCents: NonNegCents,
	feeCents: NonNegCents.optional(),
	at: IsoDateTime
});
z.object({
	id: Id,
	number: z.string(),
	channel: Channel,
	status: z.enum([
		"awaiting_payment",
		"paid",
		"cancelled"
	]),
	createdAt: IsoDateTime,
	paidAt: IsoDateTime.optional(),
	externalId: z.string().optional(),
	showId: Id.optional(),
	memberId: Id.optional(),
	customerName: z.string().optional(),
	fulfillment: z.enum([
		"in_store",
		"pickup",
		"ship"
	]),
	fulfillmentStatus: z.enum([
		"done",
		"preparing",
		"ready",
		"picked_up",
		"to_pack",
		"shipped"
	]).optional(),
	readyAt: IsoDateTime.optional(),
	lines: z.array(SaleLine),
	shippingChargedCents: NonNegCents,
	shippingCostCents: NonNegCents,
	payment: Payment.optional(),
	channelFeeCents: NonNegCents,
	override: z.object({ reason: z.string() }).optional(),
	note: z.string().optional(),
	layawayId: Id.optional(),
	taxCents: NonNegCents.optional(),
	taxBps: Bps.optional(),
	taxExempt: z.string().optional()
});
var ReturnLine = z.object({
	productId: Id,
	qty: PosInt,
	refundCents: NonNegCents,
	taxRefundCents: NonNegCents.optional(),
	allocations: z.array(Allocation)
});
z.object({
	id: Id,
	orderId: Id,
	at: IsoDateTime,
	externalId: z.string().optional(),
	lines: z.array(ReturnLine),
	refundTransactionId: z.string().optional(),
	feeRefundCents: NonNegCents,
	reason: z.string().optional()
});
var TradeCard = z.object({
	card: CardInfo,
	qty: PosInt,
	estimate: z.object({
		cashCents: NonNegCents,
		creditCents: NonNegCents,
		marketCents: NonNegCents
	}).optional()
});
z.object({
	id: Id,
	number: z.string(),
	at: IsoDateTime,
	name: z.string(),
	contact: z.string().optional(),
	customerId: Id.optional(),
	cards: z.array(TradeCard),
	status: z.enum([
		"new",
		"seen",
		"bought",
		"declined"
	]),
	closedAt: IsoDateTime.optional(),
	bulk: z.array(z.object({
		tierId: Id,
		count: NonNegInt
	})).optional(),
	lotId: Id.optional(),
	file: z.string().optional()
});
var CostMethod = z.enum([
	"market_value",
	"fixed_bulk",
	"zero_bulk"
]);
var LotHit = z.object({
	name: z.string(),
	game: z.string(),
	set: z.string(),
	number: z.string(),
	condition: Condition,
	qty: PosInt,
	marketCents: NonNegCents,
	marketSource: z.string(),
	productId: Id.optional(),
	costCents: NonNegCents.optional()
});
var LotBulk = z.object({
	tierId: Id,
	count: NonNegInt,
	productId: Id.optional(),
	costCents: NonNegCents.optional()
});
z.object({
	id: Id,
	number: z.string(),
	createdAt: IsoDateTime,
	seller: z.string(),
	customerId: Id.optional(),
	payout: z.enum(["cash", "credit"]),
	hits: z.array(LotHit),
	bulk: z.array(LotBulk),
	paidCents: NonNegCents.optional(),
	status: z.enum(["draft", "received"]),
	receivedAt: IsoDateTime.optional(),
	costMethod: CostMethod.optional(),
	note: z.string().optional()
});
var Consent = z.object({
	on: z.boolean(),
	at: IsoDateTime,
	how: z.string()
});
z.object({
	id: Id,
	name: z.string(),
	contact: z.string().optional(),
	member: z.boolean(),
	memberSince: IsoDay.optional(),
	visits: z.array(IsoDay),
	creditCents: Cents,
	note: z.string().optional(),
	planId: Id.optional(),
	renewsOn: IsoDate.optional(),
	pointsRedeemed: NonNegInt.optional(),
	phone: z.string().optional(),
	email: z.string().optional(),
	consent: z.object({
		text: Consent.optional(),
		email: Consent.optional()
	}).optional()
});
z.object({
	id: Id,
	name: z.string(),
	priceCents: NonNegCents.nullable(),
	billing: Billing.nullable(),
	sealedPct: Pct.nullable(),
	singlesPct: Pct.nullable(),
	pointsPerDollar: z.number().min(0).nullable(),
	earlyAccessHours: NonNegInt.nullable(),
	loungeAccess: z.boolean().nullable(),
	memberEvents: z.boolean().nullable(),
	perks: z.array(z.string()),
	active: z.boolean(),
	sampleFields: z.array(z.enum([
		"id",
		"name",
		"priceCents",
		"billing",
		"sealedPct",
		"singlesPct",
		"pointsPerDollar",
		"earlyAccessHours",
		"loungeAccess",
		"memberEvents",
		"perks",
		"active",
		"sampleFields"
	]))
});
z.object({
	customerId: Id,
	name: z.string(),
	planId: Id.optional(),
	since: IsoDay.optional(),
	renewsOn: IsoDate.optional()
});
var EventEntry = z.object({
	id: Id,
	name: z.string(),
	customerId: Id.optional(),
	orderId: Id.optional(),
	at: IsoDateTime,
	waitlist: z.boolean().optional(),
	checkedIn: z.boolean().optional(),
	dropped: z.boolean().optional(),
	cancelled: z.boolean().optional()
});
var Pairing = z.object({
	table: PosInt,
	a: Id,
	b: Id.optional(),
	result: z.enum([
		"a",
		"b",
		"draw"
	]).optional()
});
var EventRound = z.object({
	n: PosInt,
	pairings: z.array(Pairing)
});
z.object({
	id: Id,
	number: z.string(),
	name: z.string(),
	game: z.string(),
	format: z.enum(["swiss", "casual"]),
	startsAt: IsoDateTime,
	seats: NonNegInt,
	feeCents: NonNegCents,
	memberFeeCents: NonNegCents.optional(),
	ticketProductId: Id,
	kit: z.object({
		productId: Id,
		qty: PosInt
	}).optional(),
	taxEntry: z.boolean(),
	status: z.enum([
		"planned",
		"running",
		"done",
		"cancelled"
	]),
	entries: z.array(EventEntry),
	rounds: z.array(EventRound),
	roundsPlanned: PosInt.optional(),
	prizes: z.object({
		poolCents: NonNegCents,
		splitPct: z.array(Pct),
		perPlayerCents: NonNegCents
	}),
	prizesPaid: z.object({
		at: IsoDateTime,
		lines: z.array(z.object({
			entryId: Id,
			customerId: Id,
			cents: NonNegCents,
			place: PosInt.optional()
		}))
	}).optional(),
	kitsUsed: z.object({
		qty: NonNegInt,
		costCents: NonNegCents
	}).optional(),
	createdAt: IsoDateTime,
	note: z.string().optional()
});
z.object({
	id: Id,
	name: z.string(),
	date: IsoDay,
	status: z.enum(["planned", "ended"]),
	reservations: z.record(z.string(), NonNegInt),
	endedAt: IsoDateTime.optional(),
	account: z.string().optional()
});
z.object({
	id: z.string(),
	kind: z.enum([
		"consignor",
		"buy_lot",
		"card_buy",
		"event_prize"
	]),
	to: z.enum(["cash", "credit"]),
	cents: NonNegCents,
	at: IsoDateTime,
	partyId: Id.optional(),
	party: z.string(),
	ref: z.string()
});
z.object({
	id: Id,
	code: z.string(),
	issuedAt: IsoDateTime,
	initialCents: NonNegCents,
	balanceCents: NonNegCents,
	customerId: Id.optional(),
	soldVia: z.enum([
		"north",
		"cash",
		"promo"
	]),
	history: z.array(z.object({
		at: IsoDateTime,
		cents: Cents,
		ref: z.string()
	})),
	status: z.enum(["active", "void"])
});
z.object({
	id: Id,
	number: z.string(),
	customerId: Id,
	orderId: Id,
	createdAt: IsoDateTime,
	dueBy: IsoDateTime,
	payments: z.array(z.object({
		at: IsoDateTime,
		cents: NonNegCents,
		processor: z.enum([
			"north",
			"cash",
			"credit"
		]),
		transactionId: z.string().optional()
	})),
	status: z.enum([
		"open",
		"completed",
		"cancelled"
	]),
	closedAt: IsoDateTime.optional(),
	refund: z.object({
		cents: NonNegCents,
		to: z.enum([
			"credit",
			"north",
			"cash"
		]),
		feeCents: NonNegCents
	}).optional()
});
z.object({
	id: Id,
	consignorId: Id,
	orderId: Id,
	productId: Id,
	qty: z.number().int(),
	saleCents: Cents,
	owedCents: Cents,
	at: IsoDateTime,
	reversal: z.boolean().optional()
});
z.object({
	id: Id,
	name: z.string(),
	role: Role,
	active: z.boolean()
});
z.object({
	id: Id,
	date: IsoDate,
	at: IsoDateTime,
	by: z.string(),
	floatCents: NonNegCents,
	expectedCashCents: Cents,
	countedCashCents: NonNegCents,
	overShortCents: Cents,
	northCents: Cents,
	northCount: NonNegInt,
	note: z.string().optional()
});
z.object({
	at: IsoDateTime,
	text: z.string(),
	by: z.string().optional()
});
// src/contract/commands.ts
var LineInput = z.object({
	productId: Id,
	qty: PosInt,
	unitPriceCents: NonNegCents.optional(),
	discountCents: NonNegCents.optional()
});
var HitInput = z.object({
	name: z.string().min(1),
	game: z.string(),
	set: z.string(),
	number: z.string(),
	condition: Condition,
	qty: PosInt,
	marketCents: NonNegCents,
	marketSource: z.string()
});
/** What a client may send for each command. */
var clientCommandInputs = {
	"product.add": z.object({
		sku: z.string().min(1),
		upc: z.string().optional(),
		name: z.string().min(1),
		category: z.string().optional(),
		kind: ProductKind.optional(),
		shelfPriceCents: NonNegCents,
		contains: z.object({
			productId: Id,
			qty: PosInt
		}).optional(),
		releaseDate: IsoDay.optional(),
		description: z.string().optional(),
		card: CardInfo.optional()
	}).strict(),
	"product.setPrice": z.object({
		productId: Id,
		cents: NonNegCents
	}).strict(),
	"stock.receive": z.object({
		productId: Id,
		qty: PosInt,
		unitCostCents: NonNegCents,
		supplier: z.string().optional(),
		reference: z.string().optional()
	}).strict(),
	"order.create": z.object({
		channel: z.enum(["counter", "web"]),
		lines: z.array(LineInput).min(1),
		memberId: Id.optional(),
		customerName: z.string().optional(),
		fulfillment: z.enum([
			"in_store",
			"pickup",
			"ship"
		]).optional(),
		shippingChargedCents: NonNegCents.optional(),
		shippingCostCents: NonNegCents.optional(),
		override: z.object({ reason: z.string().min(1) }).optional(),
		note: z.string().optional(),
		taxExempt: z.string().optional()
	}).strict(),
	"order.pay": z.object({
		orderId: Id,
		gift: z.object({
			code: z.string().min(1),
			cents: NonNegCents
		}).optional(),
		credit: z.object({
			customerId: Id,
			cents: NonNegCents
		}).optional(),
		/** The rest goes on North (the server charges it through the adapter) or in cash. */
		rest: z.object({ processor: z.enum(["north", "cash"]) }).strict().optional()
	}).strict(),
	"order.cancel": z.object({
		orderId: Id,
		reason: z.string().optional()
	}).strict(),
	"trade.request": z.object({
		name: z.string().min(1),
		contact: z.string().optional(),
		customerId: Id.optional(),
		cards: z.array(z.object({
			card: CardInfo,
			qty: PosInt
		})),
		bulk: z.array(z.object({
			tierId: Id,
			count: NonNegInt
		})).optional(),
		file: z.string().optional()
	}).strict(),
	"lot.create": z.object({
		seller: z.string().optional(),
		customerId: Id.optional(),
		payout: z.enum(["cash", "credit"])
	}).strict(),
	"lot.fromTrade": z.object({ tradeId: Id }).strict(),
	"lot.update": z.object({
		lotId: Id,
		patch: z.object({
			hits: z.array(HitInput).optional(),
			bulk: z.array(z.object({
				tierId: Id,
				count: NonNegInt
			})).optional(),
			paidCents: NonNegCents.optional(),
			payout: z.enum(["cash", "credit"]).optional(),
			seller: z.string().optional(),
			customerId: Id.optional(),
			note: z.string().optional()
		}).strict()
	}).strict(),
	"lot.receive": z.object({ lotId: Id }).strict(),
	"card.buy": z.object({
		card: CardInfo,
		kind: z.enum(["raw", "graded"]),
		category: z.string(),
		shelfPriceCents: NonNegCents,
		paidCents: NonNegCents,
		pay: z.enum(["cash", "credit"]),
		customerId: Id.optional(),
		comps: Comps.optional()
	}).strict(),
	"show.create": z.object({
		name: z.string().min(1),
		date: IsoDate,
		account: z.string().optional()
	}).strict(),
	"show.reserve": z.object({
		showId: Id,
		productId: Id,
		qty: PosInt
	}).strict(),
	"show.release": z.object({
		showId: Id,
		confirmedSealed: z.record(z.string(), NonNegInt)
	}).strict(),
	"lounge.join": z.object({
		name: z.string().min(1),
		contact: z.string().optional()
	}).strict(),
	"day.close": z.object({
		date: IsoDate,
		countedCashCents: NonNegCents,
		note: z.string().optional()
	}).strict(),
	"day.setFloat": z.object({ cents: NonNegCents }).strict()
};
Object.keys(clientCommandInputs);
/** Commands that change who is paid or how much, so only a signed-in manager or owner may run them. */
var MANAGER_COMMANDS = [
	"day.close",
	"day.setFloat",
	"product.setPrice"
];
/** Commands a shopper on the public website may run without signing in. */
var PUBLIC_COMMANDS = ["trade.request", "lounge.join"];
function isClientCommand(name) {
	return Object.hasOwn(clientCommandInputs, name);
}
// src/contract/payments.ts
var ChargeRequest = z.object({
	amountCents: PosInt,
	/** The order number, sent to North as the invoice reference. */
	reference: z.string().min(1),
	/** Same key, same charge: a retry never charges twice. */
	idempotencyKey: z.string().min(8),
	channel: z.enum(["counter", "web"])
});
z.discriminatedUnion("status", [z.object({
	status: z.literal("approved"),
	transactionId: z.string().min(1),
	amountCents: PosInt,
	feeCents: NonNegCents.optional(),
	at: IsoDateTime
}), z.object({
	status: z.literal("declined"),
	reason: z.string()
})]);
var RefundRequest = z.object({
	transactionId: z.string().min(1),
	amountCents: PosInt,
	idempotencyKey: z.string().min(8)
});
z.discriminatedUnion("status", [z.object({
	status: z.literal("refunded"),
	refundId: z.string().min(1),
	amountCents: PosInt,
	at: IsoDateTime
}), z.object({
	status: z.literal("failed"),
	reason: z.string()
})]);
var SettlementTxn = z.object({
	transactionId: z.string(),
	kind: z.enum(["sale", "refund"]),
	/** Positive for a sale, negative for a refund. */
	amountCents: z.number().int(),
	feeCents: z.number().int(),
	at: IsoDateTime,
	reference: z.string().optional()
});
/** One deposit from North: the card sales of a business day, less fees. */
var SettlementBatch = z.object({
	batchId: Id,
	businessDate: IsoDate,
	depositDate: IsoDate.optional(),
	count: NonNegInt,
	grossCents: z.number().int(),
	feeCents: z.number().int(),
	netCents: z.number().int(),
	transactions: z.array(SettlementTxn)
});
z.object({
	businessDate: IsoDate,
	batches: z.array(SettlementBatch)
});
// src/contract/api.ts
var ApiErrorCode = z.enum([
	"invalid",
	"not_found",
	"oversell",
	"already_returned",
	"bad_state",
	"unauthorized",
	"forbidden",
	"conflict",
	"payment_declined",
	"unavailable",
	"internal"
]);
var ApiError = z.object({ error: z.object({
	code: ApiErrorCode,
	message: z.string(),
	issues: z.array(z.object({
		path: z.string(),
		message: z.string()
	})).optional()
}) });
var HealthResponse = z.object({
	status: z.literal("ok"),
	version: z.string(),
	database: z.enum([
		"ok",
		"down",
		"not_configured"
	]),
	migrations: z.enum([
		"current",
		"pending",
		"unknown"
	]),
	payments: z.enum(["fake", "north_sandbox"]),
	time: z.string()
});
var CommandRequest = z.object({
	/** A fresh random key per user action. Sending the same key again returns the first answer and changes nothing. */
	idempotencyKey: z.string().min(8).max(100),
	input: z.unknown()
});
var CommandResponse = z.object({
	version: NonNegInt,
	result: z.record(z.string(), z.union([z.string(), z.boolean()])),
	/** True when this key was seen before and the stored answer was returned. */
	replayed: z.boolean()
});
var StateResponse = z.object({
	version: NonNegInt,
	/** The ledger state, as src/ledger/types.ts describes it (PIN hashes removed). */
	state: z.record(z.string(), z.unknown())
});
var SignInRequest = z.object({ pin: z.string().regex(/^\d{4,8}$/) });
var SessionResponse = z.object({ staff: z.object({
	id: z.string(),
	name: z.string(),
	role: z.enum([
		"owner",
		"manager",
		"clerk"
	])
}).nullable() });
// server/commands.ts
var ApiFailure = class extends Error {
	code;
	status;
	issues;
	constructor(code, status, message, issues) {
		super(message);
		this.code = code;
		this.status = status;
		this.issues = issues;
		this.name = "ApiFailure";
	}
};
function parseInput(name, raw) {
	const r = clientCommandInputs[name].safeParse(raw);
	if (!r.success) throw new ApiFailure("invalid", 400, `That ${name} request isn't valid`, r.error.issues.map((i) => ({
		path: i.path.join("."),
		message: i.message
	})));
	return r.data;
}
/** Who may run what: shoppers only the public commands, managers and owners the money commands. */
function authorize(name, actor) {
	if (PUBLIC_COMMANDS.includes(name)) return;
	if (!actor) throw new ApiFailure("unauthorized", 401, "Sign in with your staff PIN first");
	if (MANAGER_COMMANDS.includes(name) && actor.role === "clerk") throw new ApiFailure("forbidden", 403, "A manager or the owner does that");
}
async function handleCommand(deps, rawName, rawInput, key, actor) {
	if (!isClientCommand(rawName)) throw new ApiFailure("not_found", 404, `No command called ${rawName}`);
	const name = rawName;
	authorize(name, actor);
	const input = parseInput(name, rawInput);
	const at = () => deps.clock().toISOString();
	const ctx = () => ({
		at: at(),
		by: PUBLIC_COMMANDS.includes(name) ? void 0 : actor?.staffId
	});
	const run = (cmd, k = key) => deps.store.execute(cmd, ctx(), k);
	if (name === "order.pay") return payOrder(deps, input, key, run);
	if (name === "lounge.join") return joinLounge(deps, input, key, run);
	return run({
		name,
		input
	});
}
async function payOrder(deps, input, key, run) {
	if (input.rest?.processor !== "north") return run({
		name: "order.pay",
		input: {
			...input,
			rest: input.rest && { processor: "cash" }
		}
	});
	const { state } = await deps.store.read();
	const order = state.orders[input.orderId];
	if (!order) throw new ApiFailure("not_found", 404, "No such order");
	const due = restDue(state, input);
	if (due <= 0) return run({
		name: "order.pay",
		input: {
			...input,
			rest: void 0
		}
	});
	const charged = await deps.payments.charge({
		amountCents: due,
		reference: order.number,
		idempotencyKey: key,
		channel: order.channel === "web" ? "web" : "counter"
	});
	if (charged.status === "declined") throw new ApiFailure("payment_declined", 402, charged.reason);
	try {
		return await run({
			name: "order.pay",
			input: {
				...input,
				rest: {
					processor: "north",
					transactionId: charged.transactionId,
					feeCents: charged.feeCents
				},
				expectRestCents: charged.amountCents
			}
		});
	} catch (e) {
		await deps.payments.void(charged.transactionId).catch((ve) => console.error(`Could not void ${charged.transactionId}:`, ve));
		throw e;
	}
}
async function joinLounge(deps, input, key, run) {
	const started = await run({
		name: "lounge.startJoin",
		input
	}, `${key}:start`);
	const orderId = String(started.result.orderId);
	const customerId = String(started.result.customerId);
	const { state } = await deps.store.read();
	const order = state.orders[orderId];
	if (!order) throw new ApiFailure("conflict", 409, "The join order is missing");
	if (order.status === "paid") return {
		...started,
		result: {
			orderId,
			customerId
		}
	};
	const charged = await deps.payments.charge({
		amountCents: orderTotal(order),
		reference: order.number,
		idempotencyKey: key,
		channel: "web"
	});
	if (charged.status === "declined") {
		await run({
			name: "lounge.cancelJoin",
			input: { orderId }
		}, `${key}:cancel`);
		throw new ApiFailure("payment_declined", 402, charged.reason);
	}
	try {
		return {
			...await run({
				name: "lounge.finishJoin",
				input: {
					orderId,
					customerId,
					amountCents: charged.amountCents,
					feeCents: charged.feeCents ?? 0,
					transactionId: charged.transactionId
				}
			}, `${key}:finish`),
			result: {
				orderId,
				customerId
			}
		};
	} catch (e) {
		await deps.payments.void(charged.transactionId).catch((ve) => console.error(`Could not void ${charged.transactionId}:`, ve));
		throw e;
	}
}
// server/openapi.ts
var json = (schema) => ({ "application/json": { schema: z.toJSONSchema(schema, {
	io: "input",
	unrepresentable: "any"
}) } });
var errors = { default: {
	description: "Error",
	content: json(ApiError)
} };
function openApiDocument(version) {
	const paths = {
		"/api/health": { get: {
			summary: "Server, database and payments status",
			responses: { 200: {
				description: "OK",
				content: json(HealthResponse)
			} }
		} },
		"/api/session": {
			get: {
				summary: "Who is signed in",
				responses: { 200: {
					description: "OK",
					content: json(SessionResponse)
				} }
			},
			post: {
				summary: "Sign in with a staff PIN",
				requestBody: { content: json(SignInRequest) },
				responses: {
					200: {
						description: "Signed in",
						content: json(SessionResponse)
					},
					...errors
				}
			},
			delete: {
				summary: "Sign out",
				responses: { 200: {
					description: "Signed out",
					content: json(SessionResponse)
				} }
			}
		},
		"/api/state": { get: {
			summary: "The ledger (staff only)",
			responses: {
				200: {
					description: "OK",
					content: json(StateResponse)
				},
				...errors
			}
		} }
	};
	for (const [name, schema] of Object.entries(clientCommandInputs)) paths[`/api/commands/${name}`] = { post: {
		summary: `Run ${name}`,
		requestBody: { content: json(CommandRequest.extend({ input: schema })) },
		responses: {
			200: {
				description: "Done",
				content: json(CommandResponse)
			},
			...errors
		}
	} };
	return {
		openapi: "3.1.0",
		info: {
			title: "Depot OS API",
			version
		},
		paths
	};
}
// server/static.ts
var TYPES = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".json": "application/json; charset=utf-8",
	".svg": "image/svg+xml",
	".png": "image/png",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".webp": "image/webp",
	".ico": "image/x-icon",
	".txt": "text/plain; charset=utf-8",
	".woff2": "font/woff2"
};
async function isFile(path) {
	try {
		return (await stat(path)).isFile();
	} catch {
		return false;
	}
}
function staticSite(dir, noindex) {
	const root = resolve(dir);
	return async (pathname, head) => {
		let rel;
		try {
			rel = normalize(decodeURIComponent(pathname)).replace(/^([/\\])+/, "");
		} catch {
			return new Response("Bad path", { status: 400 });
		}
		const asked = join(root, rel);
		const path = (asked === root || asked.startsWith(root + sep)) && await isFile(asked) ? asked : join(root, "index.html");
		let body;
		try {
			body = await readFile(path);
		} catch {
			return new Response("The site is not built yet. Run npm run build.", {
				status: 503,
				headers: { "content-type": "text/plain; charset=utf-8" }
			});
		}
		const headers = {
			"content-type": TYPES[extname(path)] ?? "application/octet-stream",
			"cache-control": path.includes(`${sep}assets${sep}`) ? "public, max-age=31536000, immutable" : "no-cache"
		};
		if (noindex) headers["x-robots-tag"] = "noindex, nofollow";
		return new Response(head ? null : new Uint8Array(body), {
			status: 200,
			headers
		});
	};
}
// server/app.ts
var COOKIE = "depot_session";
var LEDGER_STATUS = {
	invalid: 400,
	not_found: 404,
	oversell: 409,
	already_returned: 409,
	bad_state: 409
};
/** The ledger without anything that must stay on the server. */
function publicState(s) {
	const members = Object.fromEntries(Object.entries(s.staff.members).map(([id, m]) => [id, {
		...m,
		pinHash: ""
	}]));
	const staff = {
		...s.staff,
		members
	};
	delete staff.onShift;
	return {
		...s,
		staff
	};
}
function clientKey(c) {
	const fwd = c.req.header("x-forwarded-for");
	return fwd ? fwd.split(",").pop().trim() : "direct";
}
function createApp(deps) {
	const { config, clock, payments, store, auth, db } = deps;
	const limiter = deps.limiter ?? new FailureLimiter();
	const everyone = new FailureLimiter(50);
	const site = staticSite(config.staticDir, !config.allowIndexing);
	const app = new Hono();
	app.use("*", async (c, next) => {
		await next();
		c.header("x-content-type-options", "nosniff");
		c.header("referrer-policy", "strict-origin-when-cross-origin");
		c.header("x-frame-options", "DENY");
	});
	app.use("/api/*", async (c, next) => {
		if (c.req.method !== "GET" && c.req.method !== "HEAD") {
			const origin = c.req.header("origin");
			if (origin) {
				let host = "";
				try {
					host = new URL(origin).host;
				} catch {}
				if (host !== c.req.header("host")) throw new ApiFailure("forbidden", 403, "Requests must come from the Depot OS site");
			}
		}
		await next();
	});
	app.onError((e, c) => {
		if (e instanceof ApiFailure) return c.json({ error: {
			code: e.code,
			message: e.message,
			issues: e.issues
		} }, e.status);
		if (e instanceof LedgerError) return c.json({ error: {
			code: e.code,
			message: e.message
		} }, LEDGER_STATUS[e.code] ?? 400);
		if (e instanceof ConflictError) return c.json({ error: {
			code: "conflict",
			message: e.message
		} }, 409);
		if (e instanceof SyntaxError) return c.json({ error: {
			code: "invalid",
			message: "The request body is not valid JSON"
		} }, 400);
		console.error(e);
		return c.json({ error: {
			code: "internal",
			message: "Something went wrong on the server. It has been logged."
		} }, 500);
	});
	const need = (x) => {
		if (!x) throw new ApiFailure("unavailable", 503, "The server has no database yet, so only the demo site is running");
		return x;
	};
	async function actorOf(c) {
		if (!auth || !store) return null;
		const token = getCookie(c, COOKIE);
		if (!token) return null;
		const staffId = await auth.staffForSession(token, clock());
		if (!staffId) return null;
		const m = (await store.read()).state.staff.members[staffId];
		return m?.active ? {
			staffId,
			role: m.role
		} : null;
	}
	async function sessionBody(actor) {
		if (!actor || !store) return { staff: null };
		const m = (await store.read()).state.staff.members[actor.staffId];
		return { staff: {
			id: m.id,
			name: m.name,
			role: m.role
		} };
	}
	app.get("/healthz", (c) => c.text("ok"));
	async function databaseStatus() {
		if (!db) return {
			database: "not_configured",
			migrations: "unknown"
		};
		try {
			await db.query("SELECT 1");
		} catch {
			return {
				database: "down",
				migrations: "unknown"
			};
		}
		return {
			database: "ok",
			migrations: await migrationState(db, config.migrationsDir)
		};
	}
	app.get("/readyz", async (c) => {
		const s = await databaseStatus();
		const ready = s.database === "ok" && s.migrations === "current";
		return c.json({
			ready,
			...s
		}, ready ? 200 : 503);
	});
	app.get("/api/health", async (c) => {
		const body = {
			status: "ok",
			version: config.version,
			...await databaseStatus(),
			payments: payments.provider,
			time: clock().toISOString()
		};
		return c.json(body);
	});
	app.get("/api/openapi.json", (c) => c.json(openApiDocument(config.version)));
	app.get("/api/session", async (c) => c.json(await sessionBody(await actorOf(c))));
	app.post("/api/session", async (c) => {
		const a = need(auth);
		const key = clientKey(c);
		const now = clock().getTime();
		if (limiter.blocked(key, now) || everyone.blocked("all", now)) throw new ApiFailure("forbidden", 403, "Too many wrong PINs. Wait 15 minutes and try again.");
		const body = SignInRequest.safeParse(await c.req.json());
		const staffId = body.success ? await a.staffForPin(body.data.pin) : null;
		const m = staffId ? (await need(store).read()).state.staff.members[staffId] : void 0;
		if (!m?.active) {
			limiter.fail(key, now);
			everyone.fail("all", now);
			throw new ApiFailure("unauthorized", 401, "That PIN is not on the staff list");
		}
		limiter.clear(key);
		const token = await a.createSession(m.id, clock());
		setCookie(c, COOKIE, token, {
			httpOnly: true,
			sameSite: "Strict",
			secure: config.secureCookies,
			path: "/",
			maxAge: 43200
		});
		return c.json(await sessionBody({
			staffId: m.id,
			role: m.role
		}));
	});
	app.delete("/api/session", async (c) => {
		const token = getCookie(c, COOKIE);
		if (token && auth) await auth.revokeSession(token, clock());
		deleteCookie(c, COOKIE, { path: "/" });
		return c.json({ staff: null });
	});
	app.get("/api/state", async (c) => {
		const s = need(store);
		if (!await actorOf(c)) throw new ApiFailure("unauthorized", 401, "Sign in with your staff PIN first");
		const snap = await s.read();
		return c.json({
			version: snap.version,
			state: publicState(snap.state)
		});
	});
	app.post("/api/commands/:name", async (c) => {
		const s = need(store);
		const body = CommandRequest.safeParse(await c.req.json());
		if (!body.success) throw new ApiFailure("invalid", 400, "A command needs an idempotencyKey and an input", body.error.issues.map((i) => ({
			path: i.path.join("."),
			message: i.message
		})));
		const out = await handleCommand({
			store: s,
			payments,
			clock
		}, c.req.param("name"), body.data.input, body.data.idempotencyKey, await actorOf(c));
		return c.json(out);
	});
	app.all("/api/*", () => {
		throw new ApiFailure("not_found", 404, "No such API address");
	});
	app.on(["GET", "HEAD"], "*", (c) => site(c.req.path, c.req.method === "HEAD"));
	app.all("*", (c) => c.body(null, 405));
	return app;
}
// server/payments/fake.ts
/** North's published card-present rate is not known yet; this is a made-up 2.6% + 10¢ for tests only. */
var FAKE_FEE = (cents) => Math.round(cents * .026) + 10;
var FakePayments = class {
	clock;
	provider = "fake";
	byKey = /* @__PURE__ */ new Map();
	byId = /* @__PURE__ */ new Map();
	refundKeys = /* @__PURE__ */ new Map();
	n = 0;
	constructor(clock = () => /* @__PURE__ */ new Date()) {
		this.clock = clock;
	}
	async charge(input) {
		const req = ChargeRequest.parse(input);
		const seen = this.byKey.get(req.idempotencyKey);
		if (seen) return {
			status: "approved",
			transactionId: seen.transactionId,
			amountCents: seen.amountCents,
			feeCents: seen.feeCents,
			at: seen.at
		};
		if (req.amountCents % 100 === 13) return {
			status: "declined",
			reason: "Card declined (test amount ending in 13 cents)"
		};
		this.n += 1;
		const t = {
			transactionId: `fake_${this.n.toString().padStart(6, "0")}`,
			amountCents: req.amountCents,
			feeCents: FAKE_FEE(req.amountCents),
			at: this.clock().toISOString(),
			reference: req.reference,
			refunds: []
		};
		this.byKey.set(req.idempotencyKey, t);
		this.byId.set(t.transactionId, t);
		return {
			status: "approved",
			transactionId: t.transactionId,
			amountCents: t.amountCents,
			feeCents: t.feeCents,
			at: t.at
		};
	}
	async refund(input) {
		const req = RefundRequest.parse(input);
		const seen = this.refundKeys.get(req.idempotencyKey);
		if (seen) return seen;
		const t = this.byId.get(req.transactionId);
		let out;
		if (!t || t.voided) out = {
			status: "failed",
			reason: "No such payment"
		};
		else {
			const left = t.amountCents - t.refunds.reduce((n, r) => n + r.amountCents, 0);
			if (req.amountCents > left) out = {
				status: "failed",
				reason: "More than is left on the payment"
			};
			else {
				const r = {
					refundId: `${t.transactionId}_r${t.refunds.length + 1}`,
					amountCents: req.amountCents,
					at: this.clock().toISOString()
				};
				t.refunds.push(r);
				out = {
					status: "refunded",
					...r
				};
			}
		}
		this.refundKeys.set(req.idempotencyKey, out);
		return out;
	}
	async void(transactionId) {
		const t = this.byId.get(transactionId);
		if (t) t.voided = true;
	}
	/** Every approved, unvoided payment and refund on that UTC day, as one batch. */
	async getSettlement(businessDate) {
		const txns = [];
		for (const t of this.byId.values()) {
			if (t.voided) continue;
			if (t.at.slice(0, 10) === businessDate) txns.push({
				transactionId: t.transactionId,
				kind: "sale",
				amountCents: t.amountCents,
				feeCents: t.feeCents,
				at: t.at,
				reference: t.reference
			});
			for (const r of t.refunds) if (r.at.slice(0, 10) === businessDate) txns.push({
				transactionId: r.refundId,
				kind: "refund",
				amountCents: -r.amountCents,
				feeCents: 0,
				at: r.at,
				reference: t.reference
			});
		}
		if (txns.length === 0) return {
			businessDate,
			batches: []
		};
		const gross = txns.reduce((n, t) => n + t.amountCents, 0);
		const fees = txns.reduce((n, t) => n + t.feeCents, 0);
		return {
			businessDate,
			batches: [{
				batchId: `fake_batch_${businessDate}`,
				businessDate,
				count: txns.length,
				grossCents: gross,
				feeCents: fees,
				netCents: gross - fees,
				transactions: txns
			}]
		};
	}
};
// server/payments/north.ts
var NorthPayments = class {
	provider = "north_sandbox";
	constructor(env = process.env) {
		if (env.NORTH_ENV !== "sandbox") throw new Error("North runs in its sandbox only (NORTH_ENV=sandbox). See docs/adr/0007-payments-adapter.md.");
	}
	waiting() {
		throw new Error("North sandbox calls are not built yet: waiting on North API docs and sandbox keys (see docs/mailbox/to-jeff.md). Use PAYMENTS_PROVIDER=fake.");
	}
	async charge() {
		return this.waiting();
	}
	async refund() {
		return this.waiting();
	}
	async void() {
		return this.waiting();
	}
	async getSettlement() {
		return this.waiting();
	}
};
// server/main.ts
/** Give the sample shop's staff their demo PINs (README). Only ever with SEED=sample. */
async function seedSamplePins(store, auth) {
	const { state } = await store.read();
	for (const m of Object.values(state.staff.members)) if (!await auth.staffForPin(SAMPLE_PINS[m.role])) await auth.setPin(m.id, SAMPLE_PINS[m.role]);
}
async function main() {
	const config = loadConfig();
	const clock = () => /* @__PURE__ */ new Date();
	const payments = config.payments === "north_sandbox" ? new NorthPayments() : new FakePayments(clock);
	let db;
	let store;
	let auth;
	if (config.databaseUrl) {
		db = createDb(config.databaseUrl);
		const ran = await migrate(db, config.migrationsDir, console.log);
		if (ran.length) console.log(`Migrations applied: ${ran.join(", ")}`);
		store = new PgLedgerStore(db);
		auth = new PgAuthStore(db);
		if (await store.ensureSeeded(config.seed)) console.log(`New ledger started (${config.seed})`);
		if (config.seed === "sample") await seedSamplePins(store, auth);
	} else {
		console.log("No DATABASE_URL: serving the demo site only. The API answers 503.");
		auth = new MemoryAuthStore();
	}
	const app = createApp({
		config,
		clock,
		payments,
		store,
		auth,
		db
	});
	const server = serve({
		fetch: app.fetch,
		port: config.port,
		hostname: "0.0.0.0"
	}, (i) => console.log(`Depot OS on port ${i.port} (payments: ${payments.provider})`));
	const stop = () => {
		server.close();
		db?.close();
	};
	process.on("SIGTERM", stop);
	process.on("SIGINT", stop);
}
if (process.env.VITEST === void 0) main().catch((e) => {
	console.error(e instanceof Error ? e.message : e);
	process.exit(1);
});
export { seedSamplePins };

//# sourceMappingURL=main.js.map