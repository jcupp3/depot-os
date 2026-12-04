// Bring the shop's own records in from CSV (BACKLOG 43): items with cost and quantity, and customers.
// Read into a preview first (what will be added, every bad row by row number, nothing dropped silently),
// then import all or nothing. Pure: file text in, preview or new state out.
//
// Column names cover common exports (Square, spreadsheets). Add more names to the alias lists as real files arrive.
import { findColumns, parseCents, readCsv } from './csv';
import { findBySkuOrUpc, fmt, log, nextId } from './ledger';
import { LedgerError, OPENING_STOCK_REF, type CardInfo, type Condition, type Customer, type Grader, type LedgerState, type ProductKind } from './types';
import { clone } from './clone';

type Problem = { row: number; reason: string };

// ---------------------------------------------------------------- items

export const ITEM_COLUMNS = {
  sku: ['sku', 'item sku', 'product sku', 'variation sku', 'code'],
  upc: ['upc', 'barcode', 'gtin', 'ean'],
  name: ['name', 'item name', 'product name', 'title', 'item'],
  category: ['category', 'reporting category', 'type'],
  kind: ['kind', 'item kind', 'product kind'],
  price: ['price', 'shelf price', 'retail price', 'sell price', 'unit price'],
  cost: ['cost', 'unit cost', 'default unit cost', 'cost each', 'buy price'],
  qty: ['quantity', 'qty', 'on hand', 'stock', 'current quantity', 'in stock'],
  supplier: ['supplier', 'vendor', 'distributor', 'default vendor name'],
  game: ['game'],
  set: ['set', 'set name', 'expansion'],
  number: ['number', 'card number', 'collector number', 'no'],
  condition: ['condition'],
  grader: ['grader', 'grading company'],
  grade: ['grade'],
  cert: ['cert', 'cert number', 'certification number'],
} as const;

export interface ItemRow {
  row: number;
  sku: string;
  upc?: string;
  name: string;
  category?: string;
  kind: ProductKind;
  priceCents: number;
  qty: number;
  costCents?: number;
  supplier?: string;
  card?: CardInfo;
}

export interface ItemPreview {
  fileName: string;
  /** New items, each with its opening stock if it has a quantity. */
  add: ItemRow[];
  /** Items already in Depot (same SKU): their quantity comes in as a new lot at the file's cost. Price is not changed. */
  restock: (ItemRow & { productId: string; priceDiffers: boolean })[];
  problems: Problem[];
  totals: { items: number; units: number; costCents: number };
}

const CONDITIONS: Record<string, Condition> = { nm: 'NM', 'near mint': 'NM', lp: 'LP', 'lightly played': 'LP', mp: 'MP', 'moderately played': 'MP', hp: 'HP', 'heavily played': 'HP', dmg: 'DMG', damaged: 'DMG' };
const GRADERS: Grader[] = ['PSA', 'BGS', 'CGC', 'SGC'];

function wholeNumber(text: string): number | null {
  const t = text.replace(/,/g, '').trim();
  if (t === '') return 0;
  return /^\d+$/.test(t) ? Number(t) : null;
}

export function previewItems(state: LedgerState, text: string, fileName: string): ItemPreview {
  const out: ItemPreview = { fileName, add: [], restock: [], problems: [], totals: { items: 0, units: 0, costCents: 0 } };
  const rows = readCsv(text);
  if (rows.length < 2) return { ...out, problems: [{ row: 1, reason: 'The file has no items in it' }] };
  const { cols, missing } = findColumns<keyof typeof ITEM_COLUMNS>(rows[0], ITEM_COLUMNS, ['sku', 'name', 'price']);
  if (missing.length) return { ...out, problems: [{ row: 1, reason: `Missing columns: ${missing.join(', ')}` }] };
  const cell = (r: string[], f: keyof typeof ITEM_COLUMNS) => (cols[f] === undefined ? '' : (r[cols[f]!] ?? '').trim());
  const seen = new Map<string, number>();

  rows.slice(1).forEach((r, i) => {
    const row = i + 2;
    const bad = (reason: string) => void out.problems.push({ row, reason });
    const sku = cell(r, 'sku');
    const name = cell(r, 'name');
    if (!sku) return bad('No SKU');
    if (!name) return bad(`${sku}: no name`);
    const key = sku.toLowerCase();
    if (seen.has(key)) return bad(`SKU ${sku} is also on row ${seen.get(key)}`);
    seen.set(key, row);
    const price = parseCents(cell(r, 'price'));
    if (price === null || price < 0) return bad(`${sku}: price "${cell(r, 'price')}" is not an amount`);
    const qty = wholeNumber(cell(r, 'qty'));
    if (qty === null) return bad(`${sku}: quantity "${cell(r, 'qty')}" must be a whole number, 0 or more`);
    const costText = cell(r, 'cost');
    const cost = costText === '' ? undefined : parseCents(costText);
    if (cost === null || (cost !== undefined && cost < 0)) return bad(`${sku}: cost "${costText}" is not an amount`);
    if (qty > 0 && cost === undefined) return bad(`${sku}: has ${qty} on hand but no cost. Stock needs a cost so profit is right`);

    let kind: ProductKind = 'sealed';
    const kindText = cell(r, 'kind').toLowerCase();
    if (kindText) {
      if (kindText === 'sealed' || kindText === 'raw' || kindText === 'graded') kind = kindText;
      else if (/single/.test(kindText)) kind = 'raw';
      else if (/slab|graded/.test(kindText)) kind = 'graded';
      else return bad(`${sku}: kind "${cell(r, 'kind')}" should be sealed, raw or graded`);
    }
    const graderText = cell(r, 'grader').toUpperCase();
    const condText = cell(r, 'condition').toLowerCase();
    if (!kindText && graderText) kind = 'graded';
    else if (!kindText && condText) kind = 'raw';
    let card: CardInfo | undefined;
    if (kind !== 'sealed') {
      const grader = graderText ? GRADERS.find((g) => g === graderText) : undefined;
      if (graderText && !grader) return bad(`${sku}: grader "${cell(r, 'grader')}" should be PSA, BGS, CGC or SGC`);
      const condition = condText ? CONDITIONS[condText] : undefined;
      if (condText && !condition) return bad(`${sku}: condition "${cell(r, 'condition')}" should be NM, LP, MP, HP or DMG`);
      if (kind === 'graded' && (!grader || !cell(r, 'grade'))) return bad(`${sku}: a slab needs a grader and a grade`);
      card = { game: cell(r, 'game'), set: cell(r, 'set'), number: cell(r, 'number'), name, condition: kind === 'raw' ? (condition ?? 'NM') : undefined, grader, grade: cell(r, 'grade') || undefined, cert: cell(r, 'cert') || undefined };
    }
    const item: ItemRow = { row, sku, upc: cell(r, 'upc') || undefined, name, category: cell(r, 'category') || undefined, kind, priceCents: price, qty, costCents: cost, supplier: cell(r, 'supplier') || undefined, card };
    const existing = findBySkuOrUpc(state, sku);
    if (existing) {
      if (existing.sku.toLowerCase() !== key) return bad(`${sku}: already used as a barcode on ${existing.name}`);
      out.restock.push({ ...item, productId: existing.id, priceDiffers: existing.shelfPriceCents !== price });
    } else {
      if (item.upc && findBySkuOrUpc(state, item.upc)) return bad(`${sku}: barcode ${item.upc} is already on another item`);
      out.add.push(item);
    }
  });
  for (const it of [...out.add, ...out.restock]) {
    out.totals.items += 1;
    out.totals.units += it.qty;
    out.totals.costCents += it.qty * (it.costCents ?? 0);
  }
  return out;
}

/** Import a previewed item file. All or nothing; refused while it lists any problem. One log line for the whole file. */
export function importItems(state: LedgerState, preview: ItemPreview, at: string): { state: LedgerState; added: number; restocked: number } {
  if (preview.problems.length) throw new LedgerError('invalid', `Fix the ${preview.problems.length} problem${preview.problems.length === 1 ? '' : 's'} in the file first`);
  const s = clone(state);
  const receive = (productId: string, it: ItemRow) => {
    if (it.qty === 0) return;
    const id = nextId(s, 'bat');
    s.batches[id] = { id, productId, receivedAt: at, qtyReceived: it.qty, unitCostCents: it.costCents!, supplier: it.supplier, reference: `${OPENING_STOCK_REF}${preview.fileName}` };
    s.stock[id] = { available: it.qty, held: {}, reserved: {}, inspect: 0, damaged: 0 };
  };
  for (const it of preview.add) {
    if (findBySkuOrUpc(s, it.sku)) throw new LedgerError('bad_state', `${it.sku} was added since the preview. Preview the file again.`);
    const id = nextId(s, 'prd');
    s.products[id] = { id, sku: it.sku, upc: it.upc, name: it.name, category: it.category, kind: it.kind, shelfPriceCents: it.priceCents, active: true, card: it.card };
    receive(id, it);
  }
  for (const it of preview.restock) {
    if (!s.products[it.productId]) throw new LedgerError('bad_state', `${it.sku} is gone since the preview. Preview the file again.`);
    receive(it.productId, it);
  }
  const t = preview.totals;
  log(s, at, `Imported ${preview.fileName}: ${preview.add.length} new item${preview.add.length === 1 ? '' : 's'}, ${preview.restock.length} restocked, ${t.units} units at ${fmt(t.costCents)} cost`);
  return { state: s, added: preview.add.length, restocked: preview.restock.length };
}

// ---------------------------------------------------------------- customers

export const CUSTOMER_COLUMNS = {
  name: ['name', 'full name', 'customer name'],
  first: ['first name', 'given name'],
  last: ['last name', 'family name', 'surname'],
  phone: ['phone', 'phone number', 'mobile', 'cell'],
  email: ['email', 'email address', 'e mail'],
  credit: ['store credit', 'credit', 'balance'],
  member: ['member', 'lounge member', 'membership'],
  note: ['note', 'notes', 'memo'],
  textOk: ['text ok', 'sms opt in', 'texts', 'text consent', 'sms consent'],
  emailOk: ['email ok', 'email subscription status', 'email opt in', 'email consent', 'marketing email'],
} as const;

export interface CustomerRow {
  row: number;
  name: string;
  phone?: string;
  email?: string;
  creditCents: number;
  member: boolean;
  note?: string;
  textOk: boolean;
  emailOk: boolean;
}

export interface CustomerPreview {
  fileName: string;
  add: CustomerRow[];
  problems: Problem[];
  totals: { customers: number; creditCents: number; members: number; textOk: number; emailOk: number };
}

const yes = (t: string) => /^(y|yes|true|1|x|subscribed|opted in|member|active)$/i.test(t.trim());
const phoneDigits = (p: string) => {
  const d = p.replace(/\D/g, '');
  return d.length === 11 && d.startsWith('1') ? d.slice(1) : d;
};

export function previewCustomers(state: LedgerState, text: string, fileName: string): CustomerPreview {
  const out: CustomerPreview = { fileName, add: [], problems: [], totals: { customers: 0, creditCents: 0, members: 0, textOk: 0, emailOk: 0 } };
  const rows = readCsv(text);
  if (rows.length < 2) return { ...out, problems: [{ row: 1, reason: 'The file has no customers in it' }] };
  const { cols } = findColumns<keyof typeof CUSTOMER_COLUMNS>(rows[0], CUSTOMER_COLUMNS, []);
  if (cols.name === undefined && cols.first === undefined) return { ...out, problems: [{ row: 1, reason: 'Missing columns: name (or first name)' }] };
  const cell = (r: string[], f: keyof typeof CUSTOMER_COLUMNS) => (cols[f] === undefined ? '' : (r[cols[f]!] ?? '').trim());
  // Phones and emails already on file, or earlier in this file, so nobody is added twice.
  const phones = new Map<string, string>();
  const emails = new Map<string, string>();
  for (const c of Object.values(state.customers)) {
    if (c.phone) phones.set(phoneDigits(c.phone), `${c.name} (already in Depot)`);
    if (c.email) emails.set(c.email.toLowerCase(), `${c.name} (already in Depot)`);
  }

  rows.slice(1).forEach((r, i) => {
    const row = i + 2;
    const bad = (reason: string) => void out.problems.push({ row, reason });
    const name = cell(r, 'name') || [cell(r, 'first'), cell(r, 'last')].filter(Boolean).join(' ');
    if (!name) return bad('No name');
    const phone = cell(r, 'phone');
    if (phone && phoneDigits(phone).length !== 10) return bad(`${name}: phone "${phone}" needs 10 digits`);
    const email = cell(r, 'email');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return bad(`${name}: email "${email}" doesn't look like an email`);
    if (phone && phones.has(phoneDigits(phone))) return bad(`${name}: same phone as ${phones.get(phoneDigits(phone))}`);
    if (email && emails.has(email.toLowerCase())) return bad(`${name}: same email as ${emails.get(email.toLowerCase())}`);
    const creditText = cell(r, 'credit');
    const credit = creditText === '' ? 0 : parseCents(creditText);
    if (credit === null || credit < 0) return bad(`${name}: store credit "${creditText}" is not an amount`);
    // Consent comes in only where the file says yes and there's something to send to.
    const textOk = yes(cell(r, 'textOk'));
    const emailOk = yes(cell(r, 'emailOk'));
    if (textOk && !phone) return bad(`${name}: says yes to texts but has no phone`);
    if (emailOk && !email) return bad(`${name}: says yes to email but has no email`);
    if (phone) phones.set(phoneDigits(phone), `row ${row}`);
    if (email) emails.set(email.toLowerCase(), `row ${row}`);
    out.add.push({ row, name, phone: phone || undefined, email: email || undefined, creditCents: credit, member: yes(cell(r, 'member')), note: cell(r, 'note') || undefined, textOk, emailOk });
  });
  const t = out.totals;
  for (const c of out.add) {
    t.customers += 1;
    t.creditCents += c.creditCents;
    if (c.member) t.members += 1;
    if (c.textOk) t.textOk += 1;
    if (c.emailOk) t.emailOk += 1;
  }
  return out;
}

/**
 * Import a previewed customer file. All or nothing. Store credit carried over is money the shop already owes,
 * so it is added as a balance, not as a sale. Consent records where it came from.
 */
export function importCustomers(state: LedgerState, preview: CustomerPreview, at: string): { state: LedgerState; added: number } {
  if (preview.problems.length) throw new LedgerError('invalid', `Fix the ${preview.problems.length} problem${preview.problems.length === 1 ? '' : 's'} in the file first`);
  const s = clone(state);
  const how = `Said yes before Depot; imported from ${preview.fileName}`;
  for (const c of preview.add) {
    const id = nextId(s, 'cus');
    const rec: Customer = { id, name: c.name, member: c.member, memberSince: c.member ? at : undefined, visits: [], creditCents: c.creditCents, note: c.note, phone: c.phone, email: c.email };
    if (c.textOk || c.emailOk) rec.consent = { ...(c.textOk ? { text: { on: true, at, how } } : {}), ...(c.emailOk ? { email: { on: true, at, how } } : {}) };
    s.customers[id] = rec;
  }
  const t = preview.totals;
  log(s, at, `Imported ${preview.fileName}: ${t.customers} customer${t.customers === 1 ? '' : 's'}, ${fmt(t.creditCents)} store credit carried over, ${t.members} member${t.members === 1 ? '' : 's'}`);
  return { state: s, added: preview.add.length };
}

// ---------------------------------------------------------------- gift cards

export const GIFT_COLUMNS = {
  number: ['gift card number', 'card number', 'gan', 'gift card', 'code', 'number'],
  balance: ['balance', 'current balance', 'remaining balance', 'amount'],
  status: ['status', 'state'],
  email: ['customer email', 'email', 'buyer email'],
  phone: ['customer phone', 'phone', 'buyer phone'],
} as const;

export interface GiftRow {
  row: number;
  code: string;
  balanceCents: number;
  /** The customer it belongs to, when the file's email or phone matches one already in Depot. */
  customerId?: string;
}

export interface GiftPreview {
  fileName: string;
  add: GiftRow[];
  /** Rows left out on purpose, with why: empty cards and cards the old system turned off. */
  skipped: Problem[];
  problems: Problem[];
  totals: { cards: number; owedCents: number; linked: number };
}

const normGift = (c: string) => c.replace(/[\s-]/g, '').toUpperCase();

/**
 * Read a gift card balance export (Square or a spreadsheet). Each card keeps its old number, so the plastic in a
 * customer's wallet still works at Depot's counter. Cards with nothing left, or turned off in the old system, are
 * skipped and listed; anything unreadable is a problem.
 */
export function previewGiftCards(state: LedgerState, text: string, fileName: string): GiftPreview {
  const out: GiftPreview = { fileName, add: [], skipped: [], problems: [], totals: { cards: 0, owedCents: 0, linked: 0 } };
  const rows = readCsv(text);
  if (rows.length < 2) return { ...out, problems: [{ row: 1, reason: 'The file has no gift cards in it' }] };
  const { cols, missing } = findColumns<keyof typeof GIFT_COLUMNS>(rows[0], GIFT_COLUMNS, ['number', 'balance']);
  if (missing.length) return { ...out, problems: [{ row: 1, reason: `Missing columns: ${missing.join(', ')}` }] };
  const cell = (r: string[], f: keyof typeof GIFT_COLUMNS) => (cols[f] === undefined ? '' : (r[cols[f]!] ?? '').trim());
  const seen = new Map<string, string>();
  for (const g of Object.values(state.giftCards)) seen.set(normGift(g.code), 'a card already in Depot');
  const byEmail = new Map<string, string>();
  const byPhone = new Map<string, string>();
  for (const c of Object.values(state.customers)) {
    if (c.email) byEmail.set(c.email.toLowerCase(), c.id);
    if (c.phone) byPhone.set(phoneDigits(c.phone), c.id);
  }

  rows.slice(1).forEach((r, i) => {
    const row = i + 2;
    if (r.every((x) => !x.trim())) return;
    const code = cell(r, 'number');
    if (!code) return void out.problems.push({ row, reason: 'No gift card number' });
    if (!/^[A-Za-z0-9 -]{4,32}$/.test(code)) return void out.problems.push({ row, reason: `Gift card number "${code}" has characters a scanner can't read` });
    const balText = cell(r, 'balance');
    const bal = parseCents(balText);
    if (bal === null || bal < 0) return void out.problems.push({ row, reason: `${code}: balance "${balText}" is not an amount` });
    const status = cell(r, 'status').toLowerCase();
    if (status && !/^(active|activated|enabled|live|)$/.test(status)) return void out.skipped.push({ row, reason: `${code}: ${cell(r, 'status')} in the old system` });
    if (bal === 0) return void out.skipped.push({ row, reason: `${code}: nothing left on it` });
    if (seen.has(normGift(code))) return void out.problems.push({ row, reason: `${code}: same number as ${seen.get(normGift(code))}` });
    seen.set(normGift(code), `row ${row}`);
    const email = cell(r, 'email').toLowerCase();
    const phone = phoneDigits(cell(r, 'phone'));
    const customerId = (email && byEmail.get(email)) || (phone && byPhone.get(phone)) || undefined;
    out.add.push({ row, code, balanceCents: bal, customerId });
  });
  for (const g of out.add) {
    out.totals.cards += 1;
    out.totals.owedCents += g.balanceCents;
    if (g.customerId) out.totals.linked += 1;
  }
  return out;
}

/**
 * Import a previewed gift card file. All or nothing. The balance is money the shop already owes, so it goes on the
 * books against opening balances, not as a sale, and isn't held to the shop's top amount for new cards.
 */
export function importGiftCards(state: LedgerState, preview: GiftPreview, at: string): { state: LedgerState; added: number } {
  if (preview.problems.length) throw new LedgerError('invalid', `Fix the ${preview.problems.length} problem${preview.problems.length === 1 ? '' : 's'} in the file first`);
  const s = clone(state);
  const taken = new Set(Object.values(s.giftCards).map((g) => normGift(g.code)));
  for (const g of preview.add) {
    if (taken.has(normGift(g.code))) throw new LedgerError('bad_state', `${g.code} was added since the preview. Preview the file again.`);
    if (g.customerId && !s.customers[g.customerId]) throw new LedgerError('bad_state', `The customer for ${g.code} is gone since the preview. Preview the file again.`);
    const id = nextId(s, 'gft');
    s.giftCards[id] = { id, code: g.code, issuedAt: at, initialCents: g.balanceCents, balanceCents: g.balanceCents, customerId: g.customerId, soldVia: 'carried', history: [{ at, cents: g.balanceCents, ref: `carried over from ${preview.fileName}` }], status: 'active' };
  }
  const t = preview.totals;
  log(s, at, `Imported ${preview.fileName}: ${t.cards} gift card${t.cards === 1 ? '' : 's'} carrying ${fmt(t.owedCents)}`);
  return { state: s, added: preview.add.length };
}
