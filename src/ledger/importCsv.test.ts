import { describe, expect, it } from 'vitest';
import { buildBooks, booksChecks, supplierBills, trialBalance } from './books';
import { importCustomers, importGiftCards, importItems, previewCustomers, previewGiftCards, previewItems } from './importCsv';
import { findGiftCard } from './storeMoney';
import { addProduct, emptyLedger, stockOf } from './ledger';
import { inventoryValue } from './reports';

const at = '2026-12-02T15:00:00.000Z';
const HEAD = 'SKU,Barcode,Item Name,Category,Price,Unit Cost,Quantity,Vendor';

/** A made-up 500-row stock file: sealed boxes, packs and supplies. */
function file500(): string {
  const rows = [HEAD];
  for (let i = 1; i <= 500; i++) {
    const price = 299 + (i % 50) * 100;
    rows.push(`SMP-${String(i).padStart(4, '0')},${100000000000 + i},"Sample item ${i}, made up",${i % 3 ? 'Sealed' : 'Supplies'},$${(price / 100).toFixed(2)},$${((price * 0.6) / 100).toFixed(2)},${i % 7},Sample Distributor`);
  }
  return rows.join('\n');
}

describe('item import (BACKLOG 43)', () => {
  it('imports a made-up 500-row file with cost and quantity', () => {
    const p = previewItems(emptyLedger(), file500(), 'stock.csv');
    expect(p.problems).toEqual([]);
    expect(p.add).toHaveLength(500);
    const units = Array.from({ length: 500 }, (_, k) => (k + 1) % 7).reduce((a, b) => a + b, 0);
    expect(p.totals.units).toBe(units);
    const started = Date.now();
    const { state, added } = importItems(emptyLedger(), p, at);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(added).toBe(500);
    expect(Object.keys(state.products)).toHaveLength(500);
    // Items with 0 on hand are added with no lot.
    expect(Object.keys(state.batches)).toHaveLength(Array.from({ length: 500 }, (_, k) => (k + 1) % 7).filter((n) => n > 0).length);
    const p7 = Object.values(state.products).find((x) => x.sku === 'SMP-0006')!;
    expect(p7).toMatchObject({ name: 'Sample item 6, made up', upc: '100000000006', shelfPriceCents: 899, kind: 'sealed' });
    expect(stockOf(state, p7.id).available).toBe(6);
    expect(inventoryValue(state, at).costCents).toBe(p.totals.costCents);
    expect(state.log[0].text).toMatch(/^Imported stock\.csv: 500 new items, 0 restocked/);
  });

  it('lists every bad row by number and imports nothing until they are fixed', () => {
    const text = [
      HEAD,
      'SMP-1,,Good item,Sealed,$10.00,$6.00,3,',
      ',,No sku,Sealed,$10.00,$6.00,3,',
      'SMP-2,,,Sealed,$10.00,$6.00,3,',
      'SMP-1,,Same sku again,Sealed,$10.00,$6.00,1,',
      'SMP-3,,Bad price,Sealed,ten,$6.00,1,',
      'SMP-4,,Half a box,Sealed,$10.00,$6.00,1.5,',
      'SMP-5,,No cost,Sealed,$10.00,,4,',
      'SMP-6,,No cost but no stock,Sealed,$10.00,,0,',
    ].join('\n');
    const p = previewItems(emptyLedger(), text, 'bad.csv');
    expect(p.problems).toEqual([
      { row: 3, reason: 'No SKU' },
      { row: 4, reason: 'SMP-2: no name' },
      { row: 5, reason: 'SKU SMP-1 is also on row 2' },
      { row: 6, reason: 'SMP-3: price "ten" is not an amount' },
      { row: 7, reason: 'SMP-4: quantity "1.5" must be a whole number, 0 or more' },
      { row: 8, reason: 'SMP-5: has 4 on hand but no cost. Stock needs a cost so profit is right' },
    ]);
    expect(p.add.map((x) => x.sku)).toEqual(['SMP-1', 'SMP-6']);
    expect(() => importItems(emptyLedger(), p, at)).toThrow(/Fix the 6 problems/);
  });

  it('restocks an item already in Depot as a new lot, without changing its price', () => {
    const s0 = addProduct(emptyLedger(), { sku: 'SMP-1', name: 'Sample box', shelfPriceCents: 12000, at }).state;
    const p = previewItems(s0, `${HEAD}\nSMP-1,,Sample box,Sealed,$129.99,$80.00,4,`, 'restock.csv');
    expect(p.add).toEqual([]);
    expect(p.restock).toHaveLength(1);
    expect(p.restock[0].priceDiffers).toBe(true);
    const { state } = importItems(s0, p, at);
    const prod = Object.values(state.products)[0];
    expect(prod.shelfPriceCents).toBe(12000);
    expect(stockOf(state, prod.id).available).toBe(4);
    expect(Object.values(state.batches)[0]).toMatchObject({ unitCostCents: 8000, reference: 'Opening stock: restock.csv' });
  });

  it('reads singles and slabs, and refuses a slab with no grade', () => {
    const head = 'SKU,Name,Price,Cost,Qty,Game,Set,Number,Condition,Grader,Grade,Cert';
    const ok = previewItems(emptyLedger(), `${head}\nS-1,Sample Dragon,$40.00,$20.00,1,Pokémon,Sample Set,4/102,LP,,,\nG-1,Sample Dragon,$900.00,$500.00,1,Pokémon,Sample Set,4/102,,PSA,9,00000001`, 'cards.csv');
    expect(ok.problems).toEqual([]);
    expect(ok.add[0]).toMatchObject({ kind: 'raw', card: { condition: 'LP', set: 'Sample Set', number: '4/102' } });
    expect(ok.add[1]).toMatchObject({ kind: 'graded', card: { grader: 'PSA', grade: '9', cert: '00000001' } });
    const bad = previewItems(emptyLedger(), `${head}\nG-2,Sample Dragon,$900.00,$500.00,1,Pokémon,Sample Set,4/102,,PSA,,`, 'cards.csv');
    expect(bad.problems).toEqual([{ row: 2, reason: 'G-2: a slab needs a grader and a grade' }]);
  });

  it('names a file that is not a stock list', () => {
    expect(previewItems(emptyLedger(), 'Order ID,Total\n1,2\n', 'x.csv').problems[0].reason).toBe('Missing columns: sku, name, price');
  });
});

describe('customer import (BACKLOG 43)', () => {
  const HEADC = 'First Name,Last Name,Phone Number,Email Address,Store Credit,Member,Email Subscription Status,Notes';

  it('adds customers with carried-over credit and consent that says where it came from', () => {
    const text = [HEADC, 'Sam,Sample,(412) 555-0101,sam@example.com,$25.00,yes,subscribed,Likes Lorcana', 'Riley,Sample,,riley@example.com,,,,'].join('\n');
    const p = previewCustomers(emptyLedger(), text, 'customers.csv');
    expect(p.problems).toEqual([]);
    expect(p.totals).toEqual({ customers: 2, creditCents: 2500, members: 1, textOk: 0, emailOk: 1 });
    const { state } = importCustomers(emptyLedger(), p, at);
    const sam = Object.values(state.customers).find((c) => c.name === 'Sam Sample')!;
    expect(sam).toMatchObject({ phone: '(412) 555-0101', email: 'sam@example.com', creditCents: 2500, member: true, note: 'Likes Lorcana' });
    expect(sam.consent?.email).toEqual({ on: true, at, how: 'Said yes before Depot; imported from customers.csv' });
    expect(sam.consent?.text).toBeUndefined();
    const riley = Object.values(state.customers).find((c) => c.name === 'Riley Sample')!;
    expect(riley.consent).toBeUndefined();
    expect(riley.creditCents).toBe(0);
  });

  it('lists duplicates and bad contact details instead of dropping them', () => {
    const text = [
      HEADC,
      'Sam,Sample,412-555-0101,sam@example.com,,,,',
      'Sam,Again,+1 412 555 0101,,,,,',
      'Pat,Sample,,SAM@example.com,,,,',
      'Lee,Sample,555-01,,,,,',
      'Kim,Sample,,not-an-email,,,,',
      ',,,,,,,',
      'Ash,Sample,,,$-5.00,,,',
      'Jo,Sample,,,,,subscribed,',
    ].join('\n');
    const p = previewCustomers(emptyLedger(), text, 'c.csv');
    expect(p.problems).toEqual([
      { row: 3, reason: 'Sam Again: same phone as row 2' },
      { row: 4, reason: 'Pat Sample: same email as row 2' },
      { row: 5, reason: 'Lee Sample: phone "555-01" needs 10 digits' },
      { row: 6, reason: 'Kim Sample: email "not-an-email" doesn\'t look like an email' },
      { row: 7, reason: 'Ash Sample: store credit "$-5.00" is not an amount' },
      { row: 8, reason: 'Jo Sample: says yes to email but has no email' },
    ]);
    expect(p.add.map((c) => c.name)).toEqual(['Sam Sample']);
    expect(() => importCustomers(emptyLedger(), p, at)).toThrow(/Fix the 6 problems/);
  });

  it('notices a customer already in Depot', () => {
    const first = importCustomers(emptyLedger(), previewCustomers(emptyLedger(), `${HEADC}\nSam,Sample,412-555-0101,,,,,`, 'a.csv'), at).state;
    const again = previewCustomers(first, `${HEADC}\nSam,Sample,4125550101,,,,,`, 'b.csv');
    expect(again.problems).toEqual([{ row: 2, reason: 'Sam Sample: same phone as Sam Sample (already in Depot)' }]);
  });
});

describe('gift card import (Square move)', () => {
  const HEADG = 'Gift Card Number,Balance,Status,Customer Email';

  it('keeps each card number, skips empty and turned-off cards, and links the owner by email', () => {
    const cust = importCustomers(emptyLedger(), previewCustomers(emptyLedger(), 'Name,Email\nSam Sample,sam@example.com', 'c.csv'), at).state;
    const text = [HEADG, '7783 3200 0000 0001,$40.00,Active,sam@example.com', '7783320000000002,$0.00,Active,', '7783320000000003,$15.00,Deactivated,', '7783320000000004,12.50,,'].join('\n');
    const p = previewGiftCards(cust, text, 'gift-cards.csv');
    expect(p.problems).toEqual([]);
    expect(p.skipped).toEqual([
      { row: 3, reason: '7783320000000002: nothing left on it' },
      { row: 4, reason: '7783320000000003: Deactivated in the old system' },
    ]);
    expect(p.totals).toEqual({ cards: 2, owedCents: 5250, linked: 1 });
    const { state } = importGiftCards(cust, p, at);
    const g = findGiftCard(state, '7783-3200-0000-0001')!;
    expect(g).toMatchObject({ balanceCents: 4000, soldVia: 'carried', status: 'active' });
    expect(state.customers[g.customerId!].name).toBe('Sam Sample');
    expect(state.log[0].text).toBe('Imported gift-cards.csv: 2 gift cards carrying $52.50');
  });

  it('lists a bad balance or a repeated number and imports nothing', () => {
    const text = [HEADG, '7783320000000001,forty,Active,', '7783320000000005,$5.00,Active,', '7783-3200-0000-0005,$6.00,Active,'].join('\n');
    const p = previewGiftCards(emptyLedger(), text, 'g.csv');
    expect(p.problems).toEqual([
      { row: 2, reason: '7783320000000001: balance "forty" is not an amount' },
      { row: 4, reason: '7783-3200-0000-0005: same number as row 3' },
    ]);
    expect(() => importGiftCards(emptyLedger(), p, at)).toThrow('Fix the 2 problems in the file first');
    expect(previewGiftCards(emptyLedger(), 'Balance\n5', 'g.csv').problems).toEqual([{ row: 1, reason: 'Missing columns: number' }]);
  });
});

describe('the whole move from Square lands in balanced books', () => {
  it('books opening stock, carried credit and carried gift cards against opening balances, not as bills or sales', () => {
    let s = emptyLedger();
    s = importItems(s, previewItems(s, file500(), 'square-items.csv'), at).state;
    s = importCustomers(s, previewCustomers(s, 'Name,Phone,Store Credit\nSam Sample,412-555-0101,$25.00\nRiley Sample,412-555-0102,$10.00', 'square-customers.csv'), at).state;
    s = importGiftCards(s, previewGiftCards(s, 'Gift Card Number,Balance\n7783320000000001,$40.00\n7783320000000002,$12.50', 'square-gift-cards.csv'), at).state;
    const books = buildBooks(s);
    const failed = booksChecks(s, books, at).filter((c) => !c.ok && c.id !== 'bank');
    expect(failed).toEqual([]);
    // Nothing imported shows up as a bill to pay.
    expect(supplierBills(s)).toEqual([]);
    const tb = trialBalance(books);
    expect(tb.debit).toBe(tb.credit);
    const row = (code: string) => tb.rows.find((r) => r.code === code);
    const stock = inventoryValue(s, at).costCents;
    expect(row('1200')?.debit).toBe(stock);
    expect(row('2200')?.credit).toBe(3500);
    expect(row('2210')?.credit).toBe(5250);
    expect(row('3900')?.credit).toBe(stock - 3500 - 5250 + s.staff.floatCents);
    expect(row('2000')).toBeUndefined();
  });
});
