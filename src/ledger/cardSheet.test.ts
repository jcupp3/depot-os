import { describe, expect, it } from 'vitest';
import { cardsFromRows, parseCsv, readCardFile, readXlsx } from './cardSheet';
import { sampleLedger } from './sample';
import { requestTrade } from './trades';

// A tiny .xlsx built by hand: stored (uncompressed) zip entries, shared strings and one sheet.
function zip(files: Record<string, string>): Uint8Array {
  const enc = new TextEncoder();
  const parts: number[] = [];
  const central: number[] = [];
  const u16 = (a: number[], v: number) => a.push(v & 255, (v >> 8) & 255);
  const u32 = (a: number[], v: number) => a.push(v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255);
  let n = 0;
  for (const [name, text] of Object.entries(files)) {
    const nb = [...enc.encode(name)];
    const data = [...enc.encode(text)];
    const off = parts.length;
    u32(parts, 0x04034b50); u16(parts, 20); u16(parts, 0); u16(parts, 0); u32(parts, 0); u32(parts, 0);
    u32(parts, data.length); u32(parts, data.length); u16(parts, nb.length); u16(parts, 0);
    parts.push(...nb, ...data);
    u32(central, 0x02014b50); u16(central, 20); u16(central, 20); u16(central, 0); u16(central, 0); u32(central, 0); u32(central, 0);
    u32(central, data.length); u32(central, data.length); u16(central, nb.length); u16(central, 0); u16(central, 0); u16(central, 0); u16(central, 0); u32(central, 0); u32(central, off);
    central.push(...nb);
    n++;
  }
  const cdOff = parts.length;
  const out = [...parts, ...central];
  u32(out, 0x06054b50); u16(out, 0); u16(out, 0); u16(out, n); u16(out, n); u32(out, central.length); u32(out, cdOff); u16(out, 0);
  return new Uint8Array(out);
}

const XLSX = zip({
  'xl/sharedStrings.xml': '<sst><si><t>Card Name</t></si><si><t>Set</t></si><si><t>Number</t></si><si><t>Qty</t></si><si><t>Grade</t></si><si><t>Charizard ex</t></si><si><t>151</t></si><si><t>199/165</t></si><si><t>Umbreon ex</t></si><si><t>Prismatic Evolutions</t></si><si><t>PSA 10</t></si><si><t>Pikachu &amp; Friends</t></si></sst>',
  'xl/worksheets/sheet1.xml':
    '<worksheet><sheetData>' +
    '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c><c r="E1" t="s"><v>4</v></c></row>' +
    '<row r="2"><c r="A2" t="s"><v>5</v></c><c r="B2" t="s"><v>6</v></c><c r="C2" t="s"><v>7</v></c><c r="D2"><v>2</v></c></row>' +
    '<row r="3"><c r="A3" t="s"><v>8</v></c><c r="B3" t="s"><v>9</v></c><c r="C3" t="inlineStr"><is><t>161/131</t></is></c><c r="E3" t="s"><v>10</v></c></row>' +
    '<row r="4"><c r="B4" t="s"><v>6</v></c></row>' +
    '<row r="5"><c r="A5" t="s"><v>11</v></c></row>' +
    '</sheetData></worksheet>',
});

describe('card list spreadsheets', () => {
  it('reads CSV with quotes, headers in any order and conditions in words', () => {
    const t = parseCsv('Qty,Card,Set,No,Condition\r\n3,"Mew ex, alt",151,205/165,Lightly played\n1,Gardevoir ex,Scarlet & Violet,086,\n,,,,\n');
    const r = cardsFromRows(t);
    expect(r.cards).toHaveLength(2);
    expect(r.cards[0]).toEqual({ card: { game: 'Pokémon', name: 'Mew ex, alt', set: '151', number: '205/165', condition: 'LP' }, qty: 3 });
    expect(r.cards[1].card.condition).toBe('NM');
  });

  it('reads a list with no header as name, set, number, quantity', () => {
    const r = cardsFromRows(parseCsv('Charizard ex;151;199/165;2'));
    expect(r.cards[0]).toMatchObject({ card: { name: 'Charizard ex', set: '151', number: '199/165' }, qty: 2 });
  });

  it('reads an Excel file: shared and inline text, a graded card, and skips rows with no name', async () => {
    const rows = await readXlsx(XLSX);
    expect(rows[0]).toEqual(['Card Name', 'Set', 'Number', 'Qty', 'Grade']);
    const r = await readCardFile({ name: 'my cards.xlsx', arrayBuffer: async () => XLSX.slice().buffer });
    expect(r.cards.map((c) => c.card.name)).toEqual(['Charizard ex', 'Umbreon ex', 'Pikachu & Friends']);
    expect(r.cards[0].qty).toBe(2);
    expect(r.cards[1].card).toMatchObject({ grader: 'PSA', grade: '10', number: '161/131' });
    expect(r.skipped).toBe(1);
  });

  it('turns an old .xls away with a plain message', async () => {
    await expect(readCardFile({ name: 'old.xls', arrayBuffer: async () => new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]).buffer })).rejects.toThrow(/Save it as .xlsx or CSV/);
  });

  it('sends the uploaded list to the counter as a trade-in request, with the file name', async () => {
    const r = await readCardFile({ name: 'my cards.xlsx', arrayBuffer: async () => XLSX.slice().buffer });
    const out = requestTrade(sampleLedger(), { name: 'Sam Demo', cards: r.cards, file: 'my cards.xlsx', at: new Date().toISOString() });
    const t = out.state.trades[out.tradeId];
    expect(t.file).toBe('my cards.xlsx');
    expect(t.cards).toHaveLength(3);
    expect(t.cards[0].estimate).toBeTruthy();
  });
});
