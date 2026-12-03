// Read a customer's card list from a spreadsheet (.xlsx or .csv) into trade-in rows.
// Runs in the browser with no library: .xlsx is a zip of XML files, unzipped with DecompressionStream.
import type { CardInfo, Condition, Grader } from './types';

export interface SheetCard {
  card: CardInfo;
  qty: number;
}
export interface SheetResult {
  cards: SheetCard[];
  /** Rows with no card name, left out. */
  skipped: number;
}

const MAX_ROWS = 2000;
const GRADERS: Grader[] = ['PSA', 'BGS', 'CGC', 'SGC'];

/** Split CSV text into rows, with quoted fields. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let f = '';
  let q = false;
  const t = text.replace(/^﻿/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"' && t[i + 1] === '"') {
        f += '"';
        i++;
      } else if (c === '"') q = false;
      else f += c;
    } else if (c === '"') q = true;
    else if (c === ',' || c === '\t' || c === ';') {
      row.push(f);
      f = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      row.push(f);
      rows.push(row);
      row = [];
      f = '';
    } else f += c;
  }
  if (f || row.length) {
    row.push(f);
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => x.trim()));
}

const pick = (h: string): keyof typeof COLS | undefined => {
  const k = h.toLowerCase().replace(/[^a-z#]/g, '');
  for (const [col, names] of Object.entries(COLS)) if ((names as string[]).includes(k)) return col as keyof typeof COLS;
  return undefined;
};
const COLS = {
  name: ['name', 'card', 'cardname', 'player', 'pokemon', 'title', 'item', 'description'],
  set: ['set', 'setname', 'series', 'expansion', 'product', 'year'],
  number: ['number', 'no', '#', 'cardnumber', 'num', 'collectornumber'],
  qty: ['qty', 'quantity', 'count', 'copies', 'amount', 'howmany'],
  condition: ['condition', 'cond'],
  grader: ['grader', 'company', 'gradingcompany'],
  grade: ['grade'],
  game: ['game', 'category', 'sport', 'tcg'],
  cert: ['cert', 'certnumber', 'certificate'],
};

function condition(v: string): Condition | undefined {
  const x = v.toLowerCase().replace(/[^a-z]/g, '');
  if (!x) return undefined;
  if (['nm', 'nearmint', 'mint', 'm', 'nmm'].includes(x)) return 'NM';
  if (['lp', 'lightlyplayed', 'excellent', 'ex'].includes(x)) return 'LP';
  if (['mp', 'moderatelyplayed', 'played', 'good'].includes(x)) return 'MP';
  if (['hp', 'heavilyplayed', 'poor'].includes(x)) return 'HP';
  if (['dmg', 'damaged'].includes(x)) return 'DMG';
  return undefined;
}

/** Turn table rows (first row is the header) into card rows. A list with no header is read as name, set, number, qty. */
export function cardsFromRows(table: string[][]): SheetResult {
  if (table.length === 0) return { cards: [], skipped: 0 };
  const head = table[0].map((h) => pick(h ?? ''));
  const hasHead = head.includes('name');
  const map = hasHead ? head : (['name', 'set', 'number', 'qty'] as (keyof typeof COLS | undefined)[]);
  const body = (hasHead ? table.slice(1) : table).slice(0, MAX_ROWS);
  const cards: SheetCard[] = [];
  let skipped = 0;
  for (const r of body) {
    const v: Partial<Record<keyof typeof COLS, string>> = {};
    map.forEach((k, i) => {
      if (k && r[i] != null && v[k] == null) v[k] = String(r[i]).trim();
    });
    if (!v.name) {
      skipped++;
      continue;
    }
    const grader = GRADERS.find((g) => g === (v.grader ?? '').toUpperCase()) ?? GRADERS.find((g) => new RegExp(`^${g}\\b`, 'i').test(v.grade ?? ''));
    const grade = grader ? (v.grade ?? '').replace(new RegExp(`^${grader}\\s*`, 'i'), '').trim() || undefined : undefined;
    const qty = Math.max(1, Math.min(999, Math.round(Number(String(v.qty ?? '1').replace(/[^0-9.]/g, '')) || 1)));
    const card: CardInfo = {
      game: v.game || 'Pokémon',
      name: v.name.slice(0, 120),
      set: (v.set ?? '').slice(0, 80),
      number: (v.number ?? '').slice(0, 20),
      ...(grader ? { grader, grade, cert: v.cert || undefined } : { condition: condition(v.condition ?? '') ?? 'NM' }),
    };
    cards.push({ card, qty });
  }
  return { cards, skipped };
}

// ---- .xlsx ----

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const out = new Blob([new Uint8Array(data)]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

/** The files inside a zip, by name. Only the ones asked for are unpacked. */
async function unzip(buf: Uint8Array, want: (name: string) => boolean): Promise<Map<string, string>> {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--)
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  if (eocd < 0) throw new Error('not a zip');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const out = new Map<string, string>();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true);
    const size = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extra = dv.getUint16(p + 30, true);
    const comment = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extra + comment;
    if (!want(name)) continue;
    const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    const raw = buf.subarray(start, start + size);
    out.set(name, dec.decode(method === 8 ? await inflate(raw) : raw));
  }
  return out;
}

const unxml = (t: string) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d))).replace(/&amp;/g, '&');
const colIndex = (ref: string) => [...ref.replace(/\d+/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

/** The first sheet of an .xlsx as rows of text. */
export async function readXlsx(buf: Uint8Array): Promise<string[][]> {
  const files = await unzip(buf, (n) => n === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  const sheetName = [...files.keys()].filter((n) => n.startsWith('xl/worksheets/')).sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]))[0];
  if (!sheetName) throw new Error('no sheet');
  const shared = [...(files.get('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => unxml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')));
  const rows: string[][] = [];
  for (const rm of files.get(sheetName)!.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const row: string[] = [];
    for (const cm of rm[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1];
      const ref = attrs.match(/r="([A-Z]+\d+)"/)?.[1];
      const type = attrs.match(/t="(\w+)"/)?.[1];
      const inner = cm[2] ?? '';
      const v = inner.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      let val = '';
      if (type === 's' && v != null) val = shared[Number(v)] ?? '';
      else if (type === 'inlineStr') val = unxml([...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join(''));
      else if (v != null) val = unxml(v);
      row[ref ? colIndex(ref) : row.length] = val;
    }
    rows.push(Array.from(row, (x) => x ?? ''));
  }
  return rows.filter((r) => r.some((x) => x.trim()));
}

/** Read an uploaded file: .xlsx, .csv or .txt. */
export async function readCardFile(file: { name: string; arrayBuffer(): Promise<ArrayBuffer> }): Promise<SheetResult> {
  const buf = new Uint8Array(await file.arrayBuffer());
  if (buf.length > 5_000_000) throw new Error('That file is over 5 MB. Split it or save it as CSV.');
  const isZip = buf[0] === 0x50 && buf[1] === 0x4b;
  if (/\.xls$/i.test(file.name) && !isZip) throw new Error('Old .xls files aren’t supported. Save it as .xlsx or CSV and try again.');
  let table: string[][];
  try {
    table = isZip ? await readXlsx(buf) : parseCsv(new TextDecoder().decode(buf));
  } catch {
    throw new Error('Couldn’t read that file. Save it as .xlsx or CSV and try again.');
  }
  return cardsFromRows(table);
}
