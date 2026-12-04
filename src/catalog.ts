// The demo catalog: what a South Hills card shop actually stocks.
// Mostly Pokémon sealed, plus sports wax, Magic, One Piece and other TCGs, a few raw singles and slabs.
// Prices and costs are sample numbers for the demo, not quotes.

import type { CardInfo, ProductKind } from './ledger';

export type ArtShape =
  | 'booster-box'
  | 'etb'
  | 'bundle'
  | 'tin'
  | 'upc'
  | 'hobby'
  | 'blaster'
  | 'deck'
  | 'case'
  | 'single'
  | 'slab'
  | 'supply';

export interface Art {
  shape: ArtShape;
  /** Two colors that carry the set's look. */
  a: string;
  b: string;
  /** Short set name printed on the box. */
  label: string;
  /** Small line above the label: the game or league. */
  line: string;
  /** Grade for slabs, e.g. "PSA 10". */
  grade?: string;
}

export interface CatalogItem {
  sku: string;
  upc?: string;
  name: string;
  category: string;
  kind: ProductKind;
  price: number;
  /** [qty, unit cost in cents, days ago received] */
  batches: [number, number, number][];
  description: string;
  art: Art;
  releaseInDays?: number;
  /** Singles and slabs: the card and its condition or grade. */
  card?: CardInfo;
  /** Sample market prices in cents: [raw NM, PSA 9, PSA 10]. */
  comps?: [number | undefined, number | undefined, number | undefined];
}

export const CATALOG: CatalogItem[] = [
  // Pokémon sealed
  {
    sku: 'PKM-ME01-BB', upc: '820650859991', name: 'Mega Evolution Booster Box', category: 'Pokémon', kind: 'sealed', price: 22999,
    batches: [[6, 16200, 40]], description: '36 booster packs.',
    art: { shape: 'booster-box', a: '#1f6feb', b: '#e8417a', label: 'MEGA EVOLUTION', line: 'POKÉMON TCG' },
  },
  {
    sku: 'PKM-PFL-ETB', upc: '820650860119', name: 'Phantasmal Flames Elite Trainer Box', category: 'Pokémon', kind: 'sealed', price: 6999,
    batches: [[12, 4100, 9]], description: '9 booster packs, 65 card sleeves, dice and a promo card.',
    art: { shape: 'etb', a: '#6b2fbf', b: '#ff7a1a', label: 'PHANTASMAL FLAMES', line: 'POKÉMON TCG' },
  },
  {
    sku: 'PKM-PFL-BB', upc: '820650860102', name: 'Phantasmal Flames Booster Box', category: 'Pokémon', kind: 'sealed', price: 21999,
    batches: [[4, 15800, 9]], description: '36 booster packs.',
    art: { shape: 'booster-box', a: '#3b1a6b', b: '#ff7a1a', label: 'PHANTASMAL FLAMES', line: 'POKÉMON TCG' },
  },
  {
    sku: 'PKM-PRE-ETB', upc: '196214108929', name: 'Prismatic Evolutions Elite Trainer Box', category: 'Pokémon', kind: 'sealed', price: 10999,
    batches: [[10, 6200, 40]], description: '9 booster packs, sleeves, dice and an Eevee promo.',
    art: { shape: 'etb', a: '#ff6fb5', b: '#3fd0c9', label: 'PRISMATIC EVOLUTIONS', line: 'POKÉMON TCG' },
  },
  {
    sku: 'PKM-PRE-BUN', upc: '196214109070', name: 'Prismatic Evolutions Booster Bundle', category: 'Pokémon', kind: 'sealed', price: 5999,
    batches: [[14, 3400, 40]], description: '6 booster packs.',
    art: { shape: 'bundle', a: '#ff6fb5', b: '#7a5cff', label: 'PRISMATIC EVOLUTIONS', line: 'POKÉMON TCG' },
  },
  {
    sku: 'PKM-DRI-ETB', upc: '196214110434', name: 'Destined Rivals Elite Trainer Box', category: 'Pokémon', kind: 'sealed', price: 8999,
    batches: [[6, 5600, 70]], description: '9 booster packs, sleeves, dice and a promo card.',
    art: { shape: 'etb', a: '#c8102e', b: '#1c1c28', label: 'DESTINED RIVALS', line: 'POKÉMON TCG' },
  },
  {
    sku: 'PKM-JTG-BB', upc: '196214109612', name: 'Journey Together Booster Box', category: 'Pokémon', kind: 'sealed', price: 19999,
    batches: [[3, 14000, 95]], description: '36 booster packs.',
    art: { shape: 'booster-box', a: '#1aa36b', b: '#2a7bd6', label: 'JOURNEY TOGETHER', line: 'POKÉMON TCG' },
  },
  {
    sku: 'PKM-BLK-ETB', upc: '196214111332', name: 'Black Bolt Elite Trainer Box', category: 'Pokémon', kind: 'sealed', price: 7499,
    batches: [[8, 4300, 60]], description: '9 booster packs, sleeves, dice and a promo card.',
    art: { shape: 'etb', a: '#15151d', b: '#ffd21a', label: 'BLACK BOLT', line: 'POKÉMON TCG' },
  },
  {
    sku: 'PKM-151-BUN', upc: '196214105980', name: 'Scarlet & Violet 151 Booster Bundle', category: 'Pokémon', kind: 'sealed', price: 4999,
    batches: [[12, 2650, 75], [18, 2900, 12]], description: '6 booster packs.',
    art: { shape: 'bundle', a: '#e23b3b', b: '#2f5fd0', label: '151', line: 'POKÉMON TCG' },
  },
  {
    sku: 'PKM-151-UPC', upc: '196214106185', name: 'Scarlet & Violet 151 Ultra-Premium Collection', category: 'Pokémon', kind: 'sealed', price: 17999,
    batches: [[2, 12500, 120]], description: '16 booster packs, metal Mew cards and a playmat.',
    art: { shape: 'upc', a: '#11151f', b: '#e23b3b', label: '151 ULTRA-PREMIUM', line: 'POKÉMON TCG' },
  },
  {
    sku: 'PKM-SSP-BUN', upc: '196214109001', name: 'Surging Sparks Booster Bundle', category: 'Pokémon', kind: 'sealed', price: 3499,
    batches: [[20, 2150, 50]], description: '6 booster packs.',
    art: { shape: 'bundle', a: '#ffc21a', b: '#1d63d8', label: 'SURGING SPARKS', line: 'POKÉMON TCG' },
  },
  {
    sku: 'PKM-ME-TIN', upc: '820650861055', name: 'Mega Evolution Mini Tin', category: 'Pokémon', kind: 'sealed', price: 1499,
    batches: [[30, 800, 20]], description: '2 booster packs and an art card.',
    art: { shape: 'tin', a: '#2a7bd6', b: '#e8417a', label: 'MEGA EVOLUTION', line: 'POKÉMON TCG' },
  },
  {
    sku: 'PKM-NEXT-ETB', name: 'Next Mega Evolution Expansion Elite Trainer Box', category: 'Pokémon', kind: 'sealed', price: 6999,
    batches: [], description: 'Not out yet. Join the want list for a text on release day.', releaseInDays: 24,
    art: { shape: 'etb', a: '#2b2f3a', b: '#c9a227', label: 'COMING SOON', line: 'POKÉMON TCG' },
  },

  // Sports wax
  {
    sku: 'FB-26-TCHR-HOB', upc: '887521134018', name: '2026 Topps Chrome Football Hobby Box', category: 'Football', kind: 'sealed', price: 29999,
    batches: [[4, 23500, 6]], description: '12 packs of 20 cards, 2 autographs per box.',
    art: { shape: 'hobby', a: '#0b2a5b', b: '#c9d3e0', label: 'CHROME FOOTBALL', line: '2026 TOPPS' },
  },
  {
    sku: 'BB-25-TCHR-HOB', upc: '887521123456', name: '2025 Topps Chrome Baseball Hobby Box', category: 'Baseball', kind: 'sealed', price: 27999,
    batches: [[3, 22000, 33]], description: '12 packs of 20 cards, 2 autographs per box.',
    art: { shape: 'hobby', a: '#7a0f1a', b: '#d9dee6', label: 'CHROME BASEBALL', line: '2025 TOPPS' },
  },
  {
    sku: 'HK-UD-S1-HOB', upc: '053334977001', name: '2025-26 Upper Deck Series 1 Hockey Hobby Box', category: 'Hockey', kind: 'sealed', price: 18999,
    batches: [[2, 14800, 15]], description: '24 packs of 8 cards. Young Guns rookies.',
    art: { shape: 'hobby', a: '#0d0d12', b: '#f2b705', label: 'SERIES ONE HOCKEY', line: 'UPPER DECK' },
  },
  {
    sku: 'BK-PRZ-BLST', upc: '613297711012', name: '2025-26 Panini Prizm Basketball Blaster Box', category: 'Basketball', kind: 'sealed', price: 4999,
    batches: [[10, 3600, 25]], description: '6 packs of 4 cards.',
    art: { shape: 'blaster', a: '#1b1b1b', b: '#ff4d2e', label: 'PRIZM BASKETBALL', line: 'PANINI' },
  },

  // Other TCGs
  {
    sku: 'DBS-FW-BB', upc: '811039039991', name: 'Dragon Ball Super Fusion World Booster Box', category: 'Dragon Ball Super', kind: 'sealed', price: 10999,
    batches: [[4, 7800, 35]], description: '24 booster packs.',
    art: { shape: 'booster-box', a: '#ff8a00', b: '#1546c4', label: 'FUSION WORLD', line: 'DRAGON BALL SUPER' },
  },
  {
    sku: 'LOR-ARC-BB', upc: '4050368983107', name: "Disney Lorcana: Archazia's Island Booster Box", category: 'Disney Lorcana', kind: 'sealed', price: 14999,
    batches: [[3, 10500, 45]], description: '24 booster packs.',
    art: { shape: 'booster-box', a: '#0e5a6b', b: '#d4a64a', label: "ARCHAZIA'S ISLAND", line: 'DISNEY LORCANA' },
  },
  {
    sku: 'MRV-UD-ANN', upc: '053334980001', name: 'Upper Deck Marvel Annual Hobby Box', category: 'Marvel', kind: 'sealed', price: 13999,
    batches: [[3, 10400, 110]], description: '16 packs. Inserts and autographs.',
    art: { shape: 'hobby', a: '#b3121b', b: '#f2f2f2', label: 'MARVEL ANNUAL', line: 'UPPER DECK' },
  },

  // Magic: The Gathering (sample prices and costs)
  {
    sku: 'MTG-FDN-PBB', name: 'Magic: The Gathering Foundations Play Booster Box', category: 'Magic: The Gathering', kind: 'sealed', price: 14999,
    batches: [[4, 10500, 15]], description: '36 Play Boosters.',
    art: { shape: 'booster-box', a: '#7a4b1f', b: '#e6c27a', label: 'FOUNDATIONS', line: 'MAGIC: THE GATHERING' },
  },
  {
    sku: 'MTG-DSK-CBB', name: 'Duskmourn: House of Horror Collector Booster Box', category: 'Magic: The Gathering', kind: 'sealed', price: 27999,
    batches: [[2, 21000, 33]], description: '12 Collector Boosters.',
    art: { shape: 'booster-box', a: '#2b1d3a', b: '#c0392b', label: 'DUSKMOURN', line: 'MAGIC · COLLECTOR' },
  },
  {
    sku: 'MTG-BLB-BUN', name: 'Bloomburrow Bundle', category: 'Magic: The Gathering', kind: 'sealed', price: 4999,
    batches: [[6, 3400, 24]], description: '9 Play Boosters, 30 basic lands and a spindown die.',
    art: { shape: 'bundle', a: '#3f7d3a', b: '#f2d16b', label: 'BLOOMBURROW', line: 'MAGIC: THE GATHERING' },
  },
  // One Piece Card Game (sample prices and costs)
  {
    sku: 'OPC-OP05-BB', name: 'One Piece Card Game Awakening of the New Era (OP-05) Booster Box', category: 'One Piece', kind: 'sealed', price: 19999,
    batches: [[2, 14500, 20]], description: '24 booster packs.',
    art: { shape: 'booster-box', a: '#b3121b', b: '#f5c518', label: 'OP-05 NEW ERA', line: 'ONE PIECE CARD GAME' },
  },
  {
    sku: 'OPC-OP01-BB', name: 'One Piece Card Game Romance Dawn (OP-01) Booster Box', category: 'One Piece', kind: 'sealed', price: 16999,
    batches: [[2, 12000, 45]], description: '24 booster packs.',
    art: { shape: 'booster-box', a: '#1d4e89', b: '#f5c518', label: 'OP-01 ROMANCE DAWN', line: 'ONE PIECE CARD GAME' },
  },
  {
    sku: 'OPC-ST01', name: 'One Piece Card Game Starter Deck Straw Hat Crew (ST-01)', category: 'One Piece', kind: 'sealed', price: 1499,
    batches: [[10, 900, 12]], description: 'A ready-to-play 51-card deck.',
    art: { shape: 'deck', a: '#d62828', b: '#fcbf49', label: 'STRAW HAT CREW', line: 'ONE PIECE · ST-01' },
  },

  // Singles and slabs
  {
    sku: 'RAW-151-199', name: 'Charizard ex 199/165 · 151 Special Illustration Rare (raw, NM)', category: 'Pokémon singles', kind: 'raw', price: 17999,
    batches: [[1, 11000, 10]], description: 'Near mint, pulled in store. Exact card shown in the case.',
    art: { shape: 'single', a: '#ff6a2b', b: '#ffd36b', label: 'CHARIZARD ex', line: '151 · 199/165' },
    card: { game: 'Pokémon', set: '151', number: '199/165', name: 'Charizard ex', condition: 'NM' },
    comps: [17000, 26000, 46000],
  },
  {
    sku: 'RAW-SSP-238', name: 'Pikachu ex 238/191 · Surging Sparks Special Illustration Rare (raw, NM)', category: 'Pokémon singles', kind: 'raw', price: 34999,
    batches: [[1, 24000, 18]], description: 'Near mint, centered front and back.',
    art: { shape: 'single', a: '#ffd21a', b: '#3fb6ff', label: 'PIKACHU ex', line: 'SURGING SPARKS · 238/191' },
    card: { game: 'Pokémon', set: 'Surging Sparks', number: '238/191', name: 'Pikachu ex', condition: 'NM' },
    comps: [26000, 41000, 70000],
  },
  {
    sku: 'RAW-PRE-161', name: 'Umbreon ex 161/131 · Prismatic Evolutions Special Illustration Rare (raw, NM)', category: 'Pokémon singles', kind: 'raw', price: 99999,
    batches: [[1, 78000, 6]], description: 'Near mint, fresh from a pack. Clean surface.',
    art: { shape: 'single', a: '#1b2a5a', b: '#f2c94c', label: 'UMBREON ex', line: 'PRISMATIC · 161/131' },
    card: { game: 'Pokémon', set: 'Prismatic Evolutions', number: '161/131', name: 'Umbreon ex', condition: 'NM' },
    comps: [95000, 120000, 165000],
  },
  {
    sku: 'RAW-151-205', name: 'Mew ex 205/165 · 151 Hyper Rare (raw, LP)', category: 'Pokémon singles', kind: 'raw', price: 7999,
    batches: [[1, 4500, 21]], description: 'Lightly played: light edge wear on the back.',
    art: { shape: 'single', a: '#f2a7d8', b: '#ffd36b', label: 'MEW ex', line: '151 · 205/165' },
    card: { game: 'Pokémon', set: '151', number: '205/165', name: 'Mew ex', condition: 'LP' },
    comps: [9000, 15000, 26000],
  },
  {
    sku: 'RAW-DRI-231', name: "Team Rocket's Mewtwo ex 231/182 · Destined Rivals (raw, NM)", category: 'Pokémon singles', kind: 'raw', price: 11999,
    batches: [[1, 7200, 14]], description: 'Near mint.',
    art: { shape: 'single', a: '#c8102e', b: '#9a7bd6', label: 'MEWTWO ex', line: 'DESTINED RIVALS · 231/182' },
    card: { game: 'Pokémon', set: 'Destined Rivals', number: '231/182', name: "Team Rocket's Mewtwo ex", condition: 'NM' },
    comps: [12000, 19000, 32000],
  },
  {
    sku: 'RAW-SKENES-RC', name: 'Paul Skenes 2024 Topps Chrome Rookie (raw, NM)', category: 'Sports singles', kind: 'raw', price: 4999,
    batches: [[2, 2800, 30]], description: 'Pirates rookie, near mint.',
    art: { shape: 'single', a: '#121212', b: '#f2b705', label: 'PAUL SKENES', line: '2024 TOPPS CHROME RC' },
    card: { game: 'Baseball', set: '2024 Topps Chrome', number: 'RC', name: 'Paul Skenes', condition: 'NM' },
    comps: [5500, 12000, 24000],
  },
  {
    sku: 'SLB-PSA10-151-199', name: 'PSA 10 Charizard ex 199/165 · 151', category: 'Graded', kind: 'graded', price: 44999,
    batches: [[1, 31000, 22]], description: 'PSA 10 Gem Mint. Cert number on the slab label.',
    art: { shape: 'slab', a: '#ff6a2b', b: '#ffd36b', label: 'CHARIZARD ex', line: '151 · 199/165', grade: 'PSA 10' },
    card: { game: 'Pokémon', set: '151', number: '199/165', name: 'Charizard ex', grader: 'PSA', grade: '10', cert: '10000199' },
    comps: [17000, 26000, 46000],
  },
  {
    sku: 'SLB-PSA10-PRE-161', name: 'PSA 10 Umbreon ex 161/131 · Prismatic Evolutions', category: 'Graded', kind: 'graded', price: 189999,
    batches: [[1, 145000, 30]], description: 'PSA 10 Gem Mint. Held in the display case.',
    art: { shape: 'slab', a: '#1b2a5a', b: '#f2c94c', label: 'UMBREON ex', line: 'PRISMATIC · 161/131', grade: 'PSA 10' },
    card: { game: 'Pokémon', set: 'Prismatic Evolutions', number: '161/131', name: 'Umbreon ex', grader: 'PSA', grade: '10', cert: '10000161' },
    comps: [95000, 120000, 165000],
  },
  {
    sku: 'SLB-PSA9-SKENES', name: 'PSA 9 Paul Skenes 2024 Topps Chrome Rookie', category: 'Graded', kind: 'graded', price: 24999,
    batches: [[1, 17500, 40]], description: 'PSA 9 Mint. Pirates rookie.',
    art: { shape: 'slab', a: '#121212', b: '#f2b705', label: 'PAUL SKENES', line: '2024 TOPPS CHROME RC', grade: 'PSA 9' },
    card: { game: 'Baseball', set: '2024 Topps Chrome', number: 'RC', name: 'Paul Skenes', grader: 'PSA', grade: '9', cert: '10000024' },
    comps: [5500, 23000, 24000],
  },

  {
    sku: 'RAW-DMU-107', name: 'Sheoldred, the Apocalypse 107 · Dominaria United (raw, NM)', category: 'Magic singles', kind: 'raw', price: 7999,
    batches: [[1, 5000, 14]], description: 'Near mint, non-foil. Exact card shown in the case.',
    art: { shape: 'single', a: '#2d2d2d', b: '#c9a227', label: 'SHEOLDRED', line: 'DOMINARIA UNITED · 107' },
    card: { game: 'Magic', set: 'Dominaria United', number: '107', name: 'Sheoldred, the Apocalypse', condition: 'NM' },
    comps: [7500, undefined, undefined],
  },
  {
    sku: 'RAW-OP05-119', name: 'Monkey.D.Luffy OP05-119 · Awakening of the New Era (raw, NM)', category: 'One Piece singles', kind: 'raw', price: 6999,
    batches: [[1, 4200, 9]], description: 'Near mint, secret rare. Exact card shown in the case.',
    art: { shape: 'single', a: '#b3121b', b: '#f5c518', label: 'MONKEY.D.LUFFY', line: 'OP-05 · OP05-119' },
    card: { game: 'One Piece', set: 'Awakening of the New Era', number: 'OP05-119', name: 'Monkey.D.Luffy', condition: 'NM' },
    comps: [6500, undefined, undefined],
  },

  // Supplies
  {
    sku: 'SUP-PENNY', upc: '074427824123', name: 'Ultra Pro Penny Sleeves (100)', category: 'Supplies', kind: 'sealed', price: 199,
    batches: [[200, 45, 60]], description: 'Soft sleeves for raw cards.',
    art: { shape: 'supply', a: '#9fb3c8', b: '#ffffff', label: 'PENNY SLEEVES', line: 'ULTRA PRO' },
  },
  {
    sku: 'SUP-TOP-25', upc: '074427812014', name: 'Ultra Pro Toploaders (25)', category: 'Supplies', kind: 'sealed', price: 499,
    batches: [[80, 150, 60]], description: '3" x 4" rigid holders.',
    art: { shape: 'supply', a: '#c9d6e3', b: '#ffffff', label: 'TOPLOADERS', line: 'ULTRA PRO' },
  },
];

/** The case that the demo story receives and splits. */
export const HOCKEY_CASE: CatalogItem = {
  sku: 'HK-UD-S1-CASE', upc: '053334977100', name: '2025-26 Upper Deck Series 1 Hockey Hobby Case (12 boxes)', category: 'Hockey', kind: 'sealed', price: 219999,
  batches: [], description: 'Sealed case of 12 hobby boxes.',
  art: { shape: 'case', a: '#a7835a', b: '#f2b705', label: 'SERIES ONE · 12 HOBBY', line: 'UPPER DECK' },
};

const BY_SKU = new Map([...CATALOG, HOCKEY_CASE].map((c) => [c.sku, c]));

const CATEGORY_ART: Record<string, Partial<Art>> = {
  'Pokémon': { shape: 'booster-box', a: '#2a7bd6', b: '#ffcb05', line: 'POKÉMON TCG' },
  Football: { shape: 'hobby', a: '#0b2a5b', b: '#c9d3e0' },
  Baseball: { shape: 'hobby', a: '#7a0f1a', b: '#d9dee6' },
  Hockey: { shape: 'hobby', a: '#0d0d12', b: '#f2b705' },
  Basketball: { shape: 'blaster', a: '#1b1b1b', b: '#ff4d2e' },
  Graded: { shape: 'slab', a: '#333', b: '#f2b705', grade: 'GRADED' },
  'Pokémon singles': { shape: 'single', a: '#2a7bd6', b: '#ffcb05', line: 'POKÉMON TCG' },
  'Sports singles': { shape: 'single', a: '#1b1b1b', b: '#c9d3e0', line: 'SPORTS' },
  'Magic singles': { shape: 'single', a: '#3a2a1a', b: '#d9b26a', line: 'MAGIC' },
  'Other singles': { shape: 'single', a: '#3a4250', b: '#f2b705', line: 'SINGLE' },
  Supplies: { shape: 'supply', a: '#9fb3c8', b: '#fff' },
};

/** Art for any product, including ones staff add in the demo. */
/** Cut text to fit the card art at a word break, never mid-word. */
function fit(t: string, n: number): string {
  if (t.length <= n) return t;
  const cut = t.slice(0, n + 1).replace(/\s+\S*$/, '');
  return cut.length >= 4 ? cut : t.slice(0, n);
}
/** Set and number for the art: the set's first word when the whole name won't fit. */
function setLine(set: string, number: string, n = 24): string {
  const full = `${set} · ${number}`.toUpperCase();
  return full.length <= n ? full : fit(`${set.split(' ')[0]} · ${number}`.toUpperCase(), n);
}

export function artFor(sku: string, name: string, category?: string, extra?: { kind?: ProductKind; card?: { game: string; set: string; number: string; name: string; grader?: string; grade?: string; condition?: string } }): Art {
  const c = BY_SKU.get(sku);
  if (c) return c.art;
  // Singles and slabs staff add: draw a card or a slab from the card's own details, never a box.
  if (extra?.kind && extra.kind !== 'sealed') {
    const k = extra.card;
    const sports = !!k && !/pok|magic|lorcana|one piece|yu-gi|dragon/i.test(k.game);
    const colors = sports ? { a: '#1b1b1b', b: '#c9d3e0' } : /magic/i.test(k?.game ?? '') ? { a: '#3a2a1a', b: '#d9b26a' } : { a: '#2a7bd6', b: '#ffcb05' };
    const bulk = /^bulk/i.test(name);
    if (extra.kind === 'graded') {
      return { shape: 'slab', ...colors, label: fit((k?.name ?? name).toUpperCase(), 18), line: k ? setLine(k.set, k.number) : 'GRADED', grade: k?.grader && k.grade ? `${k.grader} ${k.grade}` : 'GRADED' };
    }
    return {
      shape: 'single',
      ...colors,
      label: bulk ? 'BULK' : fit((k?.name ?? name.split(/ \d| ·/)[0]).toUpperCase(), 16),
      line: bulk ? fit(name.replace(/^bulk:\s*/i, '').replace(/ and /g, ' & ').toUpperCase(), 24) : k ? setLine(k.set, k.number) : (category ?? 'SINGLE').toUpperCase(),
    };
  }
  const base = CATEGORY_ART[category ?? ''] ?? { shape: 'booster-box', a: '#3a4250', b: '#f2b705' };
  return {
    shape: base.shape ?? 'booster-box',
    a: base.a ?? '#3a4250',
    b: base.b ?? '#f2b705',
    label: name.toUpperCase().slice(0, 22),
    line: base.line ?? (category ?? 'SEALED').toUpperCase(),
    grade: base.grade,
  };
}
