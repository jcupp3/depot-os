import type { BooksState } from './books';
// Core types for the Depot OS ledger.
// All money is integer cents. All quantities are whole units.
// Depot OS is the system of record for orders and stock; the payment
// processor (North) only confirms money, tips, fees and deposits.

export type Channel = 'counter' | 'web' | 'whatnot';
export type ProductKind = 'sealed' | 'raw' | 'graded';

export interface Product {
  id: string;
  sku: string;
  upc?: string;
  name: string;
  category?: string;
  kind: ProductKind;
  shelfPriceCents: number;
  active: boolean;
  /** A case or display that is split into smaller sellable units. */
  contains?: { productId: string; qty: number };
  /** For New & Upcoming: the street date, if it isn't out yet. */
  releaseDate?: string;
  description?: string;
  /** For singles and slabs: which card it is, and its condition or grade. */
  card?: CardInfo;
  /** Owned by a consignor: the shop sells it and pays them their share. */
  consignment?: { consignorId: string; payoutPct: number; floorCents?: number; since: string };
  /** A seat at a store event. Each unit in stock is one open seat. */
  ticketFor?: string;
  /** No sales tax on this item. */
  noTax?: boolean;
}

export type Condition = 'NM' | 'LP' | 'MP' | 'HP' | 'DMG';
export type Grader = 'PSA' | 'BGS' | 'CGC' | 'SGC';

export interface CardInfo {
  game: string;
  set: string;
  number: string;
  name: string;
  /** Raw cards only. */
  condition?: Condition;
  /** Slabs only. */
  grader?: Grader;
  grade?: string;
  cert?: string;
}

/** One recent sale of the same card, from a price source. */
export interface CompSale {
  at: string;
  priceCents: number;
  venue: string;
  /** "Raw NM", "PSA 10" and so on. */
  grade: string;
}

/** What the market says a card is worth. Filled by a price source (sample data in the demo). */
export interface Comps {
  rawCents?: number;
  psa9Cents?: number;
  psa10Cents?: number;
  sales: CompSale[];
  source: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  name: string;
  contact?: string;
  member: boolean;
  memberSince?: string;
  /** Lounge check-ins. */
  visits: string[];
  /** Store credit from trade-ins, in cents. */
  creditCents: number;
  note?: string;
  /** Which membership plan they're on, when the shop runs more than one. */
  planId?: string;
  /** When the membership is due to renew (YYYY-MM-DD). Undefined for one-time or not-yet-set plans. */
  renewsOn?: string;
  /** Points already turned into rewards. */
  pointsRedeemed?: number;
  /** Where marketing goes. Separate from the free-text contact note. */
  phone?: string;
  email?: string;
  /** Yes or no to marketing on each channel, with when and how they said it. */
  consent?: Partial<Record<MsgChannel, Consent>>;
  /** When the account was opened. Older records fall back to their first activity. */
  createdAt?: string;
  /** Every yes and no they've given, oldest first. Never edited, only added to. */
  consentLog?: ConsentChange[];
  /** Staff notes. Pinned ones show first on their card. */
  notes?: CustomerNote[];
  /** Shop's own labels, like "Breaks" or "Vintage". */
  tags?: string[];
  /** How they found the shop. */
  source?: CustomerSource;
  /** Customer id of whoever sent them. */
  referredBy?: string;
  /** Month and day only, as MM-DD. No year is kept. */
  birthday?: string;
  /** Handles, so staff can match Whatnot buyers and Instagram DMs to the account. */
  whatnot?: string;
  instagram?: string;
  /** Set when an email to them bounced or was marked as spam. Email stops until staff clear it. */
  emailBouncedAt?: string;
}

export interface ConsentChange {
  at: string;
  channel: MsgChannel;
  on: boolean;
  how: string;
}

export interface CustomerNote {
  id: string;
  at: string;
  by?: string;
  text: string;
  pinned?: boolean;
}

export type CustomerSource = 'walk_in' | 'instagram' | 'whatnot' | 'event' | 'website' | 'referral' | 'other';

/** Where a customer stands, worked out from what they do. Staff never set it by hand. */
export type Stage = 'prospect' | 'new' | 'regular' | 'vip' | 'slipping' | 'lapsed';

export type MsgChannel = 'text' | 'email';

export interface Consent {
  on: boolean;
  at: string;
  /** How they said it: "Signed the form at the counter", "Replied STOP". */
  how: string;
}

/** Who a message goes to. Every part that's set must match. */
export interface Segment {
  members?: 'members' | 'non_members';
  /** Games they buy or play, from their orders and events. */
  games?: string[];
  /** Not seen in the shop or online for at least this many days. */
  lapsedDays?: number;
  minSpendCents?: number;
  hasCredit?: boolean;
  /** Leave out people who already have a seat at this event. */
  notAtEventId?: string;
  /** Customer stages to include. */
  stages?: Stage[];
  /** Has at least one of these tags. */
  tags?: string[];
  sources?: CustomerSource[];
  /** Birthday falls in the next this-many days. */
  birthdayWithinDays?: number;
  /** Waiting on a slab from the slab buyer list. */
  hasSlabWant?: boolean;
  /** Has sold cards to the shop. */
  soldToUs?: boolean;
  minOrders?: number;
}

export interface Recipient {
  customerId?: string;
  name: string;
  to: string;
  text: string;
}

export interface Campaign {
  id: string;
  number: string;
  name: string;
  kind: 'event' | 'show' | 'arrivals' | 'want' | 'custom' | 'flow';
  channel: MsgChannel;
  segment: Segment;
  subject?: string;
  /** With {first}, {shop} and the draft's own fields filled in per person. */
  body: string;
  /** Values for the draft's fields, such as {event} or {date}. */
  fields: Record<string, string>;
  status: 'draft' | 'approved' | 'cancelled';
  createdAt: string;
  createdBy?: string;
  approvedAt?: string;
  approvedBy?: string;
  /** Texts wait for the shop's sending hours. */
  sendAfter?: string;
  /** Frozen when approved. */
  recipients?: Recipient[];
  skipped?: { name: string; reason: string }[];
  /** The event, show or wants it's about. */
  refId?: string;
  wantIds?: string[];
  /** Want alerts carry their own message per person. */
  perPerson?: Recipient[];
  /** Items shown in an email, by product id. */
  featured?: string[];
  /** The automation and step this came from. */
  flowId?: string;
  flowStep?: number;
}

export interface MarketingPolicy {
  /** No more than one marketing message per person in this many days. */
  capDays: number;
  /** Texts go out between these hours, shop time. */
  sendFrom: number;
  sendUntil: number;
  textFooter: string;
  emailFooter: string;
}

/** A customer who wants a kind of slab and gets first look when one comes in. */
export interface SlabWant {
  id: string;
  customerId: string;
  /** Card name to look for, like "Charizard" or "Skenes". */
  card: string;
  set?: string;
  grader?: Grader;
  /** Lowest grade they'd take, like 9. */
  minGrade: number;
  /** Most they'd pay, if they said. */
  maxCents?: number;
  at: string;
  active: boolean;
  note?: string;
}

export interface FirstLook {
  productId: string;
  at: string;
  until: string;
  /** Customers who matched when it started. */
  customerIds: string[];
  endedAt?: string;
  endedWhy?: string;
}

export interface SlabBuyerState {
  wants: Record<string, SlabWant>;
  firstLooks: Record<string, FirstLook>;
  /** How long buyers on the list get before the slab goes on the website. */
  hours: number;
}

/** A saved list of customers, by rule. Who's on it changes as customers change. */
export interface SavedAudience {
  id: string;
  name: string;
  segment: Segment;
  createdAt: string;
}

export type FlowTrigger = 'welcome' | 'win_back' | 'credit' | 'birthday' | 'renewal';

export interface FlowStep {
  /** Days after they join the automation. */
  day: number;
  channel: MsgChannel;
  subject?: string;
  /** With {first}, {shop}, {credit}, {perk} and {renews} filled in per person. */
  body: string;
}

/** An automation: a few messages over time, each one still approved by staff before it counts. */
export interface Flow {
  id: string;
  trigger: FlowTrigger;
  name: string;
  on: boolean;
  /** Only people who qualify after this time join, so turning one on doesn't message the whole list. */
  since?: string;
  steps: FlowStep[];
  /** Birthday perk or other value used in the copy. */
  perk?: string;
}

export interface FlowEnrollment {
  id: string;
  flowId: string;
  customerId: string;
  startedAt: string;
  /** The next step due. Equal to the step count once finished. */
  step: number;
  /** One run per key, like the birthday year, so nobody joins twice for the same reason. */
  key: string;
  doneAt?: string;
  exitedAt?: string;
  exitWhy?: string;
}

export interface CrmSettings {
  /** Spend in the last 12 months that makes someone VIP. */
  vipCents: number;
  /** Days without a visit or order before someone counts as slipping. */
  slippingDays: number;
  /** Days before someone counts as lapsed. */
  lapsedDays: number;
  /** How long a new customer stays new. */
  newDays: number;
}

export interface CrmState {
  settings: CrmSettings;
  audiences: Record<string, SavedAudience>;
  flows: Record<string, Flow>;
  enrollments: Record<string, FlowEnrollment>;
}

export interface MarketingState {
  campaigns: Record<string, Campaign>;
  policy: MarketingPolicy;
  /** Replies that turned someone's messages off, kept as proof. */
  optOuts: { at: string; from: string; text: string; customerId?: string }[];
}

export type Billing = 'monthly' | 'yearly' | 'one_time';

/** A membership plan. A null field means the shop hasn't told us yet; the app shows it as "Shop to fill in" and doesn't use it. */
export interface MemberPlan {
  id: string;
  name: string;
  priceCents: number | null;
  billing: Billing | null;
  /** Percent off sealed boxes, bundles and tins. */
  sealedPct: number | null;
  /** Percent off raw singles and slabs. */
  singlesPct: number | null;
  pointsPerDollar: number | null;
  /** Hours members see a new drop or event before everyone else. */
  earlyAccessHours: number | null;
  loungeAccess: boolean | null;
  memberEvents: boolean | null;
  /** Anything else the shop offers, in the shop's words. */
  perks: string[];
  active: boolean;
  /** Fields that hold a sample value for the demo, not the shop's policy. */
  sampleFields: (keyof MemberPlan)[];
}

export interface MembershipProgram {
  /** The program's name as the shop calls it. Null until the shop confirms it. */
  name: string | null;
  /** How people join, in the shop's words. */
  howToJoin: string | null;
  /** Points needed for one reward, and what the reward is worth in store credit. */
  rewardPoints: number | null;
  rewardCents: number | null;
  plans: Record<string, MemberPlan>;
  /** True once the shop has checked the settings. */
  confirmedByShop: boolean;
  /** Where each finding came from, so staff can see what's sourced. */
  sources: { field: string; text: string; source: string; checkedAt: string }[];
  updatedAt?: string;
}

export interface Batch {
  id: string;
  productId: string;
  receivedAt: string; // ISO timestamp
  qtyReceived: number;
  unitCostCents: number;
  supplier?: string;
  reference?: string; // invoice or PO number from the distributor
  /** Set when this batch was made by splitting a case batch. */
  sourceBatchId?: string;
}

/** Where a unit sits right now. Every unit has exactly one home. */
export interface BatchStock {
  available: number;
  /** Units on an open order waiting for payment, keyed by order id. */
  held: Record<string, number>;
  /** Units set aside for a named Whatnot show, keyed by show id. */
  reserved: Record<string, number>;
  /** Returned units waiting for a staff check. */
  inspect: number;
  damaged: number;
}

export interface Show {
  id: string;
  name: string;
  date: string;
  status: 'planned' | 'ended';
  /** Units set aside for the show, by product (running total, for the settle report). */
  reservations: Record<string, number>;
  endedAt?: string;
  /** Which Whatnot account runs the show, e.g. @carddepot412. */
  account?: string;
}

export interface Allocation {
  batchId: string;
  qty: number;
  unitCostCents: number;
  from: 'available' | 'reserved';
  showId?: string;
}

export interface OrderLine {
  productId: string;
  qty: number;
  unitPriceCents: number;
  discountCents: number; // total discount on this line
  allocations: Allocation[];
}

export type OrderStatus = 'awaiting_payment' | 'paid' | 'cancelled';
export type Fulfillment = 'in_store' | 'pickup' | 'ship';
export type FulfillmentStatus = 'done' | 'preparing' | 'ready' | 'picked_up' | 'to_pack' | 'shipped';

/** A payment confirmed by the processor for an order. */
/** Part of a payment that isn't a card or cash: a gift card, store credit or layaway payments already taken. */
export interface Tender {
  kind: 'gift' | 'credit' | 'layaway';
  ref: string;
  cents: number;
}

export interface Payment {
  processor: 'north' | 'whatnot' | 'cash' | 'test' | 'credit' | 'gift' | 'layaway';
  /** Other tenders on the same sale. amountCents is what the processor took; the tenders cover the rest. */
  tenders?: Tender[];
  transactionId?: string;
  amountCents: number;
  tipCents: number;
  /** Processing fee, usually filled in later from North reporting or a deposit match. */
  feeCents?: number;
  at: string;
}

export interface Order {
  id: string;
  number: string; // human order number sent to North as the invoice/reference
  channel: Channel;
  status: OrderStatus;
  createdAt: string;
  paidAt?: string;
  /** Id from an outside channel (a Whatnot order id), used to ignore repeats. */
  externalId?: string;
  showId?: string;
  memberId?: string;
  customerName?: string;
  fulfillment: Fulfillment;
  fulfillmentStatus?: FulfillmentStatus;
  readyAt?: string;
  lines: OrderLine[];
  shippingChargedCents: number;
  shippingCostCents: number;
  payment?: Payment;
  /** Channel fee for marketplaces such as Whatnot (commission, not card processing). */
  channelFeeCents: number;
  override?: { reason: string };
  note?: string;
  /** Set while the order is held on layaway. */
  layawayId?: string;
  /** Sales tax added to this order, worked out when it was opened. */
  taxCents?: number;
  /** The rate used, in basis points (700 = 7%). */
  taxBps?: number;
  /** Why no tax was charged, such as a resale certificate. */
  taxExempt?: string;
}

export interface ReturnLine {
  productId: string;
  qty: number;
  refundCents: number;
  /** Sales tax given back with this line, on top of refundCents. */
  taxRefundCents?: number;
  allocations: Allocation[]; // the batch units coming back, at their original cost
}

export interface Return {
  id: string;
  orderId: string;
  at: string;
  externalId?: string;
  lines: ReturnLine[];
  refundTransactionId?: string;
  feeRefundCents: number;
  reason?: string;
}

export interface Adjustment {
  id: string;
  at: string;
  batchId: string;
  qty: number;
  kind: 'inspect_to_available' | 'inspect_to_damaged' | 'count_found' | 'count_missing' | 'split_out' | 'show_to_inspect' | 'to_grading' | 'from_grading' | 'event_kit';
  note?: string;
}

export interface LogEntry {
  at: string;
  text: string;
  /** Who was signed in at the counter when it happened. */
  by?: string;
}

export interface ChannelHealth {
  status: 'ok' | 'paused';
  reason?: string;
  since?: string;
}

export interface Want {
  id: string;
  at: string;
  contact: string;
  productId?: string;
  text?: string;
  notifiedAt?: string;
}

export interface LedgerState {
  version: 1;
  seq: number;
  products: Record<string, Product>;
  batches: Record<string, Batch>;
  stock: Record<string, BatchStock>;
  shows: Record<string, Show>;
  orders: Record<string, Order>;
  returns: Record<string, Return>;
  adjustments: Adjustment[];
  /** externalId -> order or return id, so repeated events do nothing. */
  seenExternalIds: Record<string, string>;
  channelHealth: Record<Channel, ChannelHealth>;
  wants: Want[];
  marketing: MarketingState;
  slabBuyers: SlabBuyerState;
  log: LogEntry[];
  /** Market prices for singles and slabs, by product id. */
  comps: Record<string, Comps>;
  customers: Record<string, Customer>;
  /** Customer stages, saved lists and automations. Older saved demos may not have it yet. */
  crm?: CrmState;
  /** Trade-in requests customers send from the website before they bring cards in. */
  trades: Record<string, TradeRequest>;
  /** Grading submissions to PSA, BGS, CGC or SGC. */
  grading: Record<string, Submission>;
  /** What staff assistants asked for, what staff approved, and every call they made. */
  assist: AssistState;
  /** The shop's membership program: plans, perks, renewals, points. */
  membership: MembershipProgram;
  /** Buy rates for collections and bulk. Sample settings until the shop sets its own. */
  buyRates: BuyRates;
  /** Collections and bulk bought over the counter, with the cost split onto what came in. */
  buyLots: Record<string, BuyLot>;
  /** Gift cards: money the shop holds for whoever has the card. */
  giftCards: Record<string, GiftCard>;
  /** Layaways: items held while a customer pays over time. */
  layaways: Record<string, Layaway>;
  /** Consignment: what each consigned sale owes its consignor, and payouts made. */
  consignment: ConsignmentBook;
  /** Shop policies for gift cards, layaway and consignment. Samples until the shop sets them. */
  policies: ShopPolicies;
  /** Staff, who's on the till, and each day's close. */
  staff: StaffBook;
  /** Prereleases, leagues and tournaments in the shop. */
  events: Record<string, StoreEvent>;
  /** Restock reports, staff drop notes and Depot's incoming stock. */
  drops: DropDeskState;
  /** The shop's books: bank lines, how they're sorted, bills and closed months. */
  books?: BooksState;
  /** Every change to a customer's store credit, so the books can tie out. Older saved demos start without it. */
  creditLog?: CreditMove[];
}

export type CreditKind = 'spend' | 'layaway' | 'consign' | 'buy' | 'prize' | 'reward' | 'manual';

export interface CreditMove {
  at: string;
  customerId: string;
  /** Positive adds credit, negative uses it. */
  cents: number;
  reason: string;
  kind: CreditKind;
}

export interface EventEntry {
  id: string;
  name: string;
  customerId?: string;
  /** The order that paid for the seat. None while on the waitlist. */
  orderId?: string;
  at: string;
  waitlist?: boolean;
  checkedIn?: boolean;
  dropped?: boolean;
  /** Seat given up and refunded, or the card declined. */
  cancelled?: boolean;
}

export interface Pairing {
  table: number;
  a: string;
  /** No opponent: a bye, scored as a win. */
  b?: string;
  result?: 'a' | 'b' | 'draw';
}

export interface EventRound {
  n: number;
  pairings: Pairing[];
}

export interface StoreEvent {
  id: string;
  number: string;
  name: string;
  game: string;
  /** Swiss rounds with standings, or a casual night with no pairings. */
  format: 'swiss' | 'casual';
  startsAt: string;
  seats: number;
  feeCents: number;
  /** Members pay this instead, when set. */
  memberFeeCents?: number;
  ticketProductId: string;
  /** A kit each player gets, such as a prerelease box, taken from stock when the event starts. */
  kit?: { productId: string; qty: number };
  taxEntry: boolean;
  status: 'planned' | 'running' | 'done' | 'cancelled';
  entries: EventEntry[];
  rounds: EventRound[];
  roundsPlanned?: number;
  /** Store credit prizes: a pool split by place, plus an amount for everyone who played. */
  prizes: { poolCents: number; splitPct: number[]; perPlayerCents: number };
  prizesPaid?: { at: string; lines: { entryId: string; customerId: string; cents: number; place?: number }[] };
  kitsUsed?: { qty: number; costCents: number };
  createdAt: string;
  note?: string;
}

export type Role = 'owner' | 'manager' | 'clerk';

export interface StaffMember {
  id: string;
  name: string;
  role: Role;
  /** Demo only: a hashed 4-digit till PIN. A real build checks PINs on the server, never in the browser. */
  pinHash: string;
  active: boolean;
}

export interface DayClose {
  id: string;
  date: string;
  at: string;
  by: string;
  floatCents: number;
  expectedCashCents: number;
  countedCashCents: number;
  overShortCents: number;
  northCents: number;
  northCount: number;
  note?: string;
}

export interface StaffBook {
  members: Record<string, StaffMember>;
  onShift?: string;
  closes: DayClose[];
  /** Cash left in the drawer to start the day. */
  floatCents: number;
}

export interface GiftCard {
  id: string;
  /** What staff scan or type, printed on the card. */
  code: string;
  issuedAt: string;
  initialCents: number;
  balanceCents: number;
  customerId?: string;
  /** How the card was paid for when it was sold. 'carried' is a card brought over from the old system: money already owed. */
  soldVia: 'north' | 'cash' | 'promo' | 'carried';
  history: { at: string; cents: number; ref: string }[];
  status: 'active' | 'void';
}

export interface Layaway {
  id: string;
  number: string;
  customerId: string;
  orderId: string;
  createdAt: string;
  dueBy: string;
  payments: { at: string; cents: number; processor: 'north' | 'cash' | 'credit'; transactionId?: string }[];
  status: 'open' | 'completed' | 'cancelled';
  closedAt?: string;
  /** On a cancel: what went back to the customer, and how. */
  refund?: { cents: number; to: 'credit' | 'north' | 'cash'; feeCents: number };
}

export interface ConsignmentSale {
  id: string;
  consignorId: string;
  orderId: string;
  productId: string;
  qty: number;
  saleCents: number;
  owedCents: number;
  at: string;
  /** Negative entries reverse a sale after a return. */
  reversal?: boolean;
}

export interface ConsignmentBook {
  sales: ConsignmentSale[];
  payouts: { id: string; consignorId: string; cents: number; to: 'cash' | 'credit'; at: string }[];
}

export interface ShopPolicies {
  sample: boolean;
  layawayDepositPct: number;
  layawayDays: number;
  layawayMinCents: number;
  /** Kept from payments when a layaway is cancelled. */
  layawayCancelFeeCents: number;
  consignPayoutPct: number;
  /** Days a consigned item stays before it goes back to its owner. */
  consignDays: number;
  giftCardMaxCents: number;
  tax: TaxPolicy;
  updatedAt?: string;
}

/** One part of the sales tax rate, such as the state's 6%. */
export interface TaxPart {
  name: string;
  bps: number;
}

export interface TaxPolicy {
  /** False until the shop has checked the rate. Until then no tax is added. */
  setUp: boolean;
  parts: TaxPart[];
  /** Tax delivery charges on taxable items. */
  onShipping: boolean;
  /** Add tax to website orders (pickup and shipped in state). */
  webOrders: boolean;
}

/** One bulk tier, such as Pokémon commons and uncommons. Rates are per 1,000 cards or per card. */
export interface BulkTier {
  id: string;
  game: string;
  label: string;
  unit: 'per_1000' | 'per_card';
  cashCents: number;
  creditCents: number;
  /** What one card from this tier sells for, from its bin. Used to value bulk when splitting cost. */
  binPriceCents: number;
  active: boolean;
}

export type CostMethod = 'market_value' | 'fixed_bulk' | 'zero_bulk';

export interface BuyRates {
  tiers: Record<string, BulkTier>;
  /** A card at or above this market value is a hit and is bought at a percent of market. */
  hitLineCents: number;
  hitCashPct: number;
  hitCreditPct: number;
  /** How a lot's price is split between hits and bulk. Pick one with the shop's accountant and keep it. */
  costMethod: CostMethod;
  /** True until the shop sets its own numbers. */
  sample: boolean;
  updatedAt?: string;
}

export interface LotHit {
  name: string;
  game: string;
  set: string;
  number: string;
  condition: Condition;
  qty: number;
  /** Market value per card, entered by staff or read from a scanner file. */
  marketCents: number;
  /** Where the market value came from: "Staff", or the scanner file's name. */
  marketSource: string;
  /** Set once the lot is received. */
  productId?: string;
  costCents?: number;
}

export interface LotBulk {
  tierId: string;
  count: number;
  productId?: string;
  costCents?: number;
}

export interface BuyLot {
  id: string;
  number: string;
  createdAt: string;
  seller: string;
  customerId?: string;
  payout: 'cash' | 'credit';
  hits: LotHit[];
  bulk: LotBulk[];
  /** What the shop paid for the whole lot. Defaults to the offer, staff can change it. */
  paidCents?: number;
  status: 'draft' | 'received';
  receivedAt?: string;
  costMethod?: CostMethod;
  note?: string;
}

export interface SubmissionCard {
  /** The raw card that went in. */
  productId: string;
  batchId: string;
  rawCostCents: number;
  result?: {
    /** Undefined when it came back without a grade. */
    grade?: string;
    cert?: string;
    /** The new one-of-one slab item. */
    slabProductId?: string;
    /** Fee and shipping spent on a card that came back without a grade. */
    lostCents?: number;
  };
}

export interface Submission {
  id: string;
  number: string;
  grader: Grader;
  tier: string;
  feePerCardCents: number;
  createdAt: string;
  status: 'building' | 'sent' | 'returned';
  cards: SubmissionCard[];
  sentAt?: string;
  expectedBy?: string;
  returnedAt?: string;
  shipToCents?: number;
  insuranceCents?: number;
  shipBackCents?: number;
  tracking?: string;
  note?: string;
}

/** How careful an assistant action is. read: looks only. log: small change, done at once and logged. approve: moves money or stock, or contacts a customer, so a staff member taps Approve first. */
export type ActionRisk = 'read' | 'log' | 'approve';

export interface Proposal {
  id: string;
  at: string;
  /** The assistant that asked, e.g. Dot, Duet or Muse. */
  by: string;
  action: string;
  params: Record<string, unknown>;
  /** Plain words for the staff member deciding. */
  summary: string;
  status: 'waiting' | 'approved' | 'declined' | 'failed';
  decidedAt?: string;
  decidedBy?: string;
  /** Why it failed when a staff member approved it. */
  error?: string;
}

export interface AuditEntry {
  at: string;
  by: string;
  action: string;
  outcome: 'read' | 'done' | 'asked' | 'approved' | 'declined' | 'refused' | 'failed';
  text: string;
  proposalId?: string;
}

/** A customer message an assistant drafted and staff approved. The demo never sends it. */
export interface OutboxMessage {
  id: string;
  at: string;
  customerId: string;
  text: string;
  status: 'approved, not sent (demo)';
}

export interface AssistState {
  proposals: Record<string, Proposal>;
  audit: AuditEntry[];
  outbox: OutboxMessage[];
}

export interface TradeCard {
  card: CardInfo;
  qty: number;
  /** Cash and credit estimate from prices on file when the request came in. */
  estimate?: { cashCents: number; creditCents: number; marketCents: number };
}

export interface TradeRequest {
  id: string;
  number: string;
  at: string;
  name: string;
  contact?: string;
  customerId?: string;
  cards: TradeCard[];
  status: 'new' | 'seen' | 'bought' | 'declined';
  closedAt?: string;
  /** Rough bulk counts the customer gave, per bulk tier. */
  bulk?: { tierId: string; count: number }[];
  /** The buy opened at the counter from this request. */
  lotId?: string;
  /** The spreadsheet the customer uploaded, if the list came from one. */
  file?: string;
}

/** Stock brought in by an import from the old system starts with this reference. It is opening stock, not a supplier bill. */
export const OPENING_STOCK_REF = 'Opening stock: ';

export class LedgerError extends Error {
  constructor(
    public code:
      | 'not_found'
      | 'invalid'
      | 'oversell'
      | 'already_returned'
      | 'bad_state',
    message: string,
  ) {
    super(message);
    this.name = 'LedgerError';
  }
}

// ---------------------------------------------------------------- Drop Desk

/** How many a reporter saw on the shelf. */
export type ShelfCount = 'under10' | '10plus';
/** restock: product seen on the shelf. truck: a delivery came in. shelf_stocked: staff were putting product out. */
export type ReportKind = 'restock' | 'truck' | 'shelf_stocked';

/** A store on the restock map. Sample spots on a drawn map, in miles from Card Depot 412. Not real store data. */
export interface StoreSpot {
  id: string;
  name: string;
  area: string;
  /** Miles east (+) or west (-) of Card Depot 412 on the drawn map. */
  x: number;
  /** Miles north (+) or south (-) of Card Depot 412 on the drawn map. */
  y: number;
  /** Card Depot 412 itself. */
  depot?: boolean;
}

/** A collector's report of what they saw at a store. Unverified until other collectors confirm it. */
export interface RestockReport {
  id: string;
  at: string;
  storeId: string;
  /** What they saw, in their words. */
  product: string;
  /** The Depot catalog item it matches, when it does. */
  productId?: string;
  shelf?: ShelfCount;
  kind: ReportKind;
  /** Reporter's handle. */
  by: string;
  /** Handles that said they saw it too. */
  confirms: string[];
  /** Handles that flagged it as wrong. */
  flags: string[];
  /** Hidden by flags or by staff. */
  hidden?: 'flags' | 'staff';
}

/** A short note staff post on the drop feed. */
export interface DropNote {
  id: string;
  at: string;
  by: string;
  text: string;
  productId?: string;
}

/** Stock Depot has ordered and not yet received. */
export interface IncomingShipment {
  id: string;
  productId: string;
  qty: number;
  unitCostCents: number;
  /** YYYY-MM-DD the distributor gave. */
  eta: string;
  supplier: string;
  status: 'ordered' | 'shipped' | 'received';
  batchId?: string;
}

/** A collector watching for restocks near them. */
export interface RestockWatch {
  id: string;
  handle: string;
  /** Words to match in reports, like "prismatic". */
  query: string;
  /** Alert radius in miles from Card Depot 412. */
  radiusMi: number;
}

export interface DropDeskState {
  stores: Record<string, StoreSpot>;
  reports: Record<string, RestockReport>;
  notes: Record<string, DropNote>;
  incoming: Record<string, IncomingShipment>;
  watches: Record<string, RestockWatch>;
  /** A report is hidden once this many people flag it. */
  flagLimit: number;
  /** An official retailer feed, only if a retailer offers one under its terms. None is connected. */
  officialFeed: null | { name: string; terms: string };
}
