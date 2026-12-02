// Slab buyer list: regulars say which slabs they're after. When one comes in, they get first look
// for a set time before it goes on the website. Staff still sell it at the counter as they see fit.
// The heads-up is a draft staff approve, like every other customer message.
import { fmt, log, nextId, stockOf } from './ledger';
import { draftCampaign, messageFor } from './marketing';
import { gradeLabel } from './singles';
import { LedgerError, type Grader, type LedgerState, type Product, type Recipient, type SlabWant } from './types';

const clone = <T>(v: T): T => structuredClone(v);

export function addSlabWant(
  state: LedgerState,
  input: { customerId: string; card: string; set?: string; grader?: Grader; minGrade: number; maxCents?: number; note?: string; at: string },
): { state: LedgerState; wantId: string } {
  const c = state.customers[input.customerId];
  if (!c) throw new LedgerError('not_found', 'Pick the customer first');
  if (input.card.trim().length < 3) throw new LedgerError('invalid', 'Say which card, like "Charizard" or "Skenes"');
  if (!(input.minGrade >= 1 && input.minGrade <= 10)) throw new LedgerError('invalid', 'Grade should be 1 to 10');
  if (input.maxCents !== undefined && (!Number.isInteger(input.maxCents) || input.maxCents <= 0)) throw new LedgerError('invalid', 'Top price should be more than $0');
  const s = clone(state);
  const id = nextId(s, 'swt');
  s.slabBuyers.wants[id] = {
    id,
    customerId: c.id,
    card: input.card.trim(),
    set: input.set?.trim() || undefined,
    grader: input.grader,
    minGrade: input.minGrade,
    maxCents: input.maxCents,
    note: input.note?.trim() || undefined,
    at: input.at,
    active: true,
  };
  log(s, input.at, `${c.name} is on the slab list for ${input.card.trim()} ${input.grader ?? 'any grader'} ${input.minGrade}+${input.maxCents ? ` up to ${fmt(input.maxCents)}` : ''}`);
  return { state: s, wantId: id };
}

export function removeSlabWant(state: LedgerState, id: string, at: string): LedgerState {
  const s = clone(state);
  const w = s.slabBuyers.wants[id];
  if (!w) throw new LedgerError('not_found', 'No such slab want');
  w.active = false;
  log(s, at, `${s.customers[w.customerId]?.name ?? 'A customer'} came off the slab list for ${w.card}`);
  return s;
}

const words = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/).filter((x) => x.length > 1);

/** Does this slab fit what they asked for? Name words must all appear; grade, grader and price must fit. */
export function fits(p: Product, w: SlabWant): boolean {
  if (p.kind !== 'graded' || !p.card?.grader || !w.active) return false;
  const have = new Set([...words(p.card.name), ...words(p.name)]);
  if (!words(w.card).every((x) => have.has(x))) return false;
  if (w.set && !words(w.set).every((x) => words(`${p.card!.set} ${p.name}`).includes(x))) return false;
  if (w.grader && p.card.grader !== w.grader) return false;
  if (Number(p.card.grade) < w.minGrade) return false;
  if (w.maxCents !== undefined && p.shelfPriceCents > w.maxCents) return false;
  return true;
}

export function buyersFor(s: LedgerState, productId: string): SlabWant[] {
  const p = s.products[productId];
  if (!p) return [];
  return Object.values(s.slabBuyers.wants).filter((w) => fits(p, w)).sort((a, b) => a.at.localeCompare(b.at));
}

/** Slabs in stock that someone on the list would want. */
export function slabsFor(s: LedgerState, wantId: string): Product[] {
  const w = s.slabBuyers.wants[wantId];
  if (!w) return [];
  return Object.values(s.products).filter((p) => p.active && fits(p, w) && stockOf(s, p.id).available > 0);
}

export function onFirstLook(s: LedgerState, productId: string, at: string): boolean {
  const f = s.slabBuyers?.firstLooks[productId];
  return !!f && !f.endedAt && f.until > at;
}

/** Hold a new slab off the website while the people who asked get first look. */
export function startFirstLook(state: LedgerState, productId: string, at: string, hours?: number): LedgerState {
  const p = state.products[productId];
  if (!p || p.kind !== 'graded') throw new LedgerError('invalid', 'First look is for slabs');
  if (stockOf(state, productId).available === 0) throw new LedgerError('invalid', `${p.name} isn't on hand`);
  if (onFirstLook(state, productId, at)) throw new LedgerError('bad_state', `${p.name} is already on first look`);
  const buyers = buyersFor(state, productId);
  if (buyers.length === 0) throw new LedgerError('invalid', `Nobody on the slab list wants ${p.name}`);
  const h = hours ?? state.slabBuyers.hours;
  if (!(h >= 1 && h <= 168)) throw new LedgerError('invalid', 'First look should last 1 hour to 7 days');
  const s = clone(state);
  s.slabBuyers.firstLooks[productId] = { productId, at, until: new Date(Date.parse(at) + h * 3_600_000).toISOString(), customerIds: [...new Set(buyers.map((b) => b.customerId))] };
  log(s, at, `${p.name} on first look for ${buyers.length} on the slab list, ${h} hours, off the website until then`);
  return s;
}

export function endFirstLook(state: LedgerState, productId: string, at: string, why = 'Ended early by staff'): LedgerState {
  const s = clone(state);
  const f = s.slabBuyers.firstLooks[productId];
  if (!f || f.endedAt) throw new LedgerError('bad_state', 'Not on first look');
  f.endedAt = at;
  f.endedWhy = why;
  log(s, at, `${s.products[productId]?.name ?? 'Slab'} first look ended: ${why}`);
  return s;
}

/** A heads-up to each matched buyer, as a draft staff approve. Goes by text where there's a number, else email. */
export function draftFirstLookAlerts(state: LedgerState, productId: string, at: string, by?: string): { state: LedgerState; campaignId: string; noContact: string[] } {
  const p = state.products[productId];
  if (!p) throw new LedgerError('not_found', 'No such slab');
  const f = state.slabBuyers.firstLooks[productId];
  const ids = f && !f.endedAt ? f.customerIds : [...new Set(buyersFor(state, productId).map((w) => w.customerId))];
  if (ids.length === 0) throw new LedgerError('invalid', `Nobody on the slab list wants ${p.name}`);
  const reach = ids.map((id) => state.customers[id]).filter((c) => c && (c.phone || c.email));
  const noContact = ids.filter((id) => !reach.some((c) => c.id === id)).map((id) => state.customers[id]?.name ?? '');
  if (reach.length === 0) throw new LedgerError('invalid', 'Nobody it matched has a phone or email on file');
  const channel = reach.some((c) => c.phone) ? 'text' : 'email';
  const until = f && !f.endedAt ? new Date(f.until).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : '';
  const r = draftCampaign(state, {
    name: `First look: ${p.name}`,
    kind: 'want',
    channel,
    subject: `First look: ${p.name}`,
    body: `Hi {first}, a ${gradeLabel(p.card)} {item} just came in at {price}. You're on our slab list, so you get first look${until ? ' until {until}' : ''}. Reply to reserve it.`,
    fields: { item: p.card?.name ?? p.name, price: fmt(p.shelfPriceCents), until },
    by,
    at,
  });
  const s = r.state;
  const c = s.marketing.campaigns[r.campaignId];
  c.refId = productId;
  c.perPerson = reach.map((x): Recipient => {
    const ch = x.phone ? 'text' : 'email';
    return { customerId: x.id, name: x.name, to: (ch === 'text' ? x.phone : x.email)!, text: messageFor(s, { ...c, channel: ch }, x.name) };
  });
  return { state: s, campaignId: r.campaignId, noContact };
}

/** The list for the screen: each want with what's in stock that fits. */
export function slabBoard(s: LedgerState, at: string) {
  const wants = Object.values(s.slabBuyers.wants)
    .filter((w) => w.active)
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((w) => ({ want: w, name: s.customers[w.customerId]?.name ?? 'Customer', inStock: slabsFor(s, w.id) }));
  const slabs = Object.values(s.products)
    .filter((p) => p.kind === 'graded' && p.active && stockOf(s, p.id).available > 0)
    .map((p) => ({ product: p, buyers: buyersFor(s, p.id), firstLook: onFirstLook(s, p.id, at) ? s.slabBuyers.firstLooks[p.id] : undefined }))
    .filter((x) => x.buyers.length > 0 || x.firstLook)
    .sort((a, b) => b.buyers.length - a.buyers.length || b.product.shelfPriceCents - a.product.shelfPriceCents);
  return { wants, slabs };
}
