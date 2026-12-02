// Free card prices. No paid feed: Jeff's call ("I can google a card and the # and figure out its value free").
//  - Pokémon: TCGdex (api.tcgdex.net, open, no key). Carries the TCGplayer market price in USD. Same source the family binder uses.
//  - Magic: Scryfall (api.scryfall.com, free, no key). Carries a USD price per printing.
//  - PSA 9 and 10, and recent sold prices: no free feed exists, so staff tap a search, look, and save what they saw.
// Prices are cached on the card with the time they were read and refreshed after a day.

import type { CardInfo, Comps, CompSale, LedgerState } from './ledger/types';

export const TCGDEX_BASE = 'https://api.tcgdex.net/v2/en';
export const SCRYFALL_BASE = 'https://api.scryfall.com';
export const STALE_MS = 24 * 60 * 60 * 1000;

type Fetch = (url: string, init?: { headers?: Record<string, string> }) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

export interface Quote {
  /** Market price for a near-mint raw copy, in cents. */
  rawCents: number;
  source: string;
  /** What we matched, so staff can see it's the right printing. */
  matched: string;
  asOf: string;
}

const norm = (v: unknown) => String(v ?? '').toLowerCase().replace(/^([a-z]*)0+(\d)/, '$1$2');
const setKey = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

interface TcgdexBrief { id: string; localId: string; name: string }
interface TcgdexCard {
  id: string;
  localId: string;
  name: string;
  set?: { name?: string; cardCount?: { official?: number } };
  pricing?: { tcgplayer?: Record<string, unknown> & { updated?: string } };
}

const VARIANT_ORDER = ['holofoil', 'holo', 'normal', 'reverse', 'reverseHolofoil', '1stEditionHolofoil', '1stEditionNormal'];

export function quoteFromTcgdex(c: TcgdexCard): Quote | null {
  const tp = c.pricing?.tcgplayer ?? {};
  const variants: Record<string, number> = {};
  for (const [k, v] of Object.entries(tp)) {
    const m = v && typeof v === 'object' ? (v as { marketPrice?: number }).marketPrice : undefined;
    if (typeof m === 'number') variants[k] = m;
  }
  const pick = VARIANT_ORDER.find((k) => variants[k] !== undefined) ?? Object.keys(variants)[0];
  if (!pick) return null;
  return {
    rawCents: Math.round(variants[pick] * 100),
    source: 'TCGplayer market via TCGdex',
    matched: `${c.name} ${c.localId}${c.set?.cardCount?.official ? '/' + c.set.cardCount.official : ''} · ${c.set?.name ?? ''}`.trim(),
    asOf: typeof tp.updated === 'string' ? tp.updated : new Date().toISOString(),
  };
}

/** Pokémon: find the printing by name and collector number, prefer the same set, read its TCGplayer market price. */
export async function tcgdexQuote(card: CardInfo, f: Fetch = globalThis.fetch as unknown as Fetch): Promise<Quote | null> {
  const get = async <T,>(path: string): Promise<T | null> => {
    const r = await f(TCGDEX_BASE + path, { headers: { accept: 'application/json' } });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`TCGdex ${r.status}`);
    return (await r.json()) as T;
  };
  const [num, total] = card.number.split('/');
  const want = norm(num);
  const list = (await get<TcgdexBrief[]>(`/cards?name=${encodeURIComponent(card.name)}`)) ?? [];
  const hits = list.filter((c) => !want || norm(c.localId) === want).slice(0, 6);
  const details = (await Promise.all(hits.map((h) => get<TcgdexCard>(`/cards/${encodeURIComponent(h.id)}`)))).filter((d): d is TcgdexCard => !!d);
  const score = (d: TcgdexCard) =>
    (card.set && d.set?.name && setKey(d.set.name) === setKey(card.set) ? 2 : 0) +
    (total && String(d.set?.cardCount?.official ?? '') === total.replace(/^0+/, '') ? 1 : 0) +
    (quoteFromTcgdex(d) ? 0.5 : 0);
  const best = details.sort((a, b) => score(b) - score(a))[0];
  // Without a collector number, only trust a match from the same set.
  if (!best || (!want && score(best) < 2)) return null;
  return quoteFromTcgdex(best);
}

interface ScryfallCard { name: string; set_name: string; collector_number: string; prices?: { usd?: string | null; usd_foil?: string | null } }

/** Magic: Scryfall search by name, set and number. Uses the foil price only when there is no regular one. */
export async function scryfallQuote(card: CardInfo, f: Fetch = globalThis.fetch as unknown as Fetch): Promise<Quote | null> {
  const parts = [`!"${card.name}"`];
  if (card.number) parts.push(`cn:${card.number.split('/')[0]}`);
  const r = await f(`${SCRYFALL_BASE}/cards/search?unique=prints&q=${encodeURIComponent(parts.join(' '))}`, { headers: { accept: 'application/json' } });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Scryfall ${r.status}`);
  const data = ((await r.json()) as { data?: ScryfallCard[] }).data ?? [];
  const best = data.find((c) => card.set && setKey(c.set_name) === setKey(card.set)) ?? (card.number ? data[0] : undefined);
  const usd = best?.prices?.usd ?? best?.prices?.usd_foil;
  if (!best || !usd) return null;
  return { rawCents: Math.round(Number(usd) * 100), source: 'Scryfall', matched: `${best.name} ${best.collector_number} · ${best.set_name}`, asOf: new Date().toISOString() };
}

export function hasFreeSource(card: CardInfo | undefined): boolean {
  return !!card && (card.game === 'Pokémon' || card.game === 'Magic');
}

export async function freeQuote(card: CardInfo, f?: Fetch): Promise<Quote | null> {
  if (card.game === 'Pokémon') return tcgdexQuote(card, f);
  if (card.game === 'Magic') return scryfallQuote(card, f);
  return null;
}

/** Fold a fresh raw quote into a card's comps. Staff-entered PSA prices and sold listings stay as they were. */
export function withQuote(prev: Comps | undefined, q: Quote): Comps {
  return {
    ...(prev ?? { sales: [] }),
    rawCents: q.rawCents,
    source: `${q.source} (${q.matched})`,
    updatedAt: q.asOf,
    sales: prev?.sales ?? [],
  };
}

export function isStale(c: Comps | undefined, now = Date.now()): boolean {
  if (!c) return true;
  if (c.source.startsWith('Sample')) return true;
  return now - Date.parse(c.updatedAt) > STALE_MS;
}

/** Save a price staff looked up themselves: a PSA 9/10 or raw value, or a sold listing they opened. */
export function withEntered(prev: Comps | undefined, e: { kind: 'raw' | 'psa9' | 'psa10'; cents: number } | { kind: 'sale'; sale: CompSale }, at: string): Comps {
  const c: Comps = prev ? { ...prev, sales: [...prev.sales] } : { sales: [], source: 'Entered by staff', updatedAt: at };
  if (e.kind === 'sale') c.sales = [e.sale, ...c.sales].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 12);
  else if (e.kind === 'raw') c.rawCents = e.cents;
  else if (e.kind === 'psa9') c.psa9Cents = e.cents;
  else c.psa10Cents = e.cents;
  if (c.source.startsWith('Sample')) c.source = 'Entered by staff';
  c.updatedAt = at;
  return c;
}

// ---------------------------------------------------------------- one-tap searches

export interface SearchLink {
  label: string;
  href: string;
}

const q = (s: string) => encodeURIComponent(s.replace(/\s+/g, ' ').trim());

export function searchLinks(card: CardInfo): SearchLink[] {
  const base = `${card.name} ${card.number} ${card.set}`.trim();
  const grade = card.grader ? `${card.grader} ${card.grade ?? ''}`.trim() : '';
  const ebay = (extra: string) => `https://www.ebay.com/sch/i.html?_nkw=${q(`${base} ${extra}`)}&LH_Sold=1&LH_Complete=1`;
  const links: SearchLink[] = [
    { label: grade ? `eBay sold, ${grade}` : 'eBay sold, raw', href: ebay(grade) },
    ...(grade === 'PSA 10' ? [] : [{ label: 'eBay sold, PSA 10', href: ebay('PSA 10') }]),
    { label: 'PSA auction prices', href: `https://www.google.com/search?q=${q(`site:psacard.com/auctionprices ${card.name} ${card.number} ${card.set}`)}` },
    { label: 'Google the price', href: `https://www.google.com/search?q=${q(`${base} ${grade} price`)}` },
  ];
  if (card.game === 'Pokémon') links.splice(1, 0, { label: 'TCGplayer', href: `https://www.tcgplayer.com/search/pokemon/product?productLineName=pokemon&q=${q(`${card.name} ${card.number.split('/')[0]}`)}` });
  return links;
}

/** Refresh every stale Pokémon or Magic card in stock, one at a time. Returns the new comps and how many failed. */
export async function refreshStale(s: LedgerState, ids: string[], f?: Fetch): Promise<{ updated: Record<string, Comps>; failed: number; unmatched: number }> {
  const updated: Record<string, Comps> = {};
  let failed = 0;
  let unmatched = 0;
  for (const id of ids) {
    const p = s.products[id];
    if (!p?.card || !hasFreeSource(p.card) || !isStale(s.comps[id])) continue;
    try {
      const qt = await freeQuote({ ...p.card }, f);
      if (qt) updated[id] = withQuote(s.comps[id], qt);
      else unmatched += 1;
    } catch {
      failed += 1;
    }
  }
  return { updated, failed, unmatched };
}
