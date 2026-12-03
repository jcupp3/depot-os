// Reading outside exports (Whatnot, Square, North): CSV with quotes, commas and line breaks inside fields,
// money as exact cents, and columns found by any of their known names. Pure: text in, values out.

/** Rows of a CSV file. Handles quoted fields with commas, quotes and line breaks, CRLF, and a leading BOM. */
export function readCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let q = false;
  const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"' && s[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') {
      row.push(cur);
      cur = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(cur);
      rows.push(row);
      row = [];
      cur = '';
    } else cur += ch;
  }
  if (cur !== '' || row.length) {
    row.push(cur);
    rows.push(row);
  }
  return rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some((x) => x !== ''));
}

/**
 * Money text to exact integer cents, without going through a float: "$1,234.56" → 123456, "(4.50)" and "-4.50" → -450,
 * "12" → 1200. Returns null for anything that isn't money (blank, words, more than two decimals).
 */
export function parseCents(text: string | undefined): number | null {
  if (text === undefined) return null;
  let t = text.trim().replace(/^USD\s*/i, '').replace(/\s*USD$/i, '');
  let neg = false;
  if (/^\(.*\)$/.test(t)) {
    neg = true;
    t = t.slice(1, -1).trim();
  }
  if (t.startsWith('-')) {
    neg = !neg;
    t = t.slice(1).trim();
  }
  t = t.replace(/^\$/, '').replace(/,/g, '');
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(t);
  if (!m) return null;
  const cents = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) return null;
  return neg ? -cents : cents;
}

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Find each field's column by any of its known names (case and punctuation ignored).
 * Returns the column index per field, and the fields that are required but missing.
 */
export function findColumns<F extends string>(header: string[], aliases: Record<F, readonly string[]>, required: readonly F[]): { cols: Partial<Record<F, number>>; missing: F[] } {
  const h = header.map(norm);
  const cols: Partial<Record<F, number>> = {};
  for (const f of Object.keys(aliases) as F[]) {
    const i = h.findIndex((x) => aliases[f].some((a) => norm(a) === x));
    if (i >= 0) cols[f] = i;
  }
  return { cols, missing: required.filter((f) => cols[f] === undefined) };
}
