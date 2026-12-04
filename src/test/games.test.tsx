// Magic and One Piece in the sample shop: stocked in the ledger, and findable where a shopper and the counter look.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from 'vitest';
import { OTHER_TCG_CATEGORIES, SEALED_CATEGORIES, marketFor, sampleLedger, stockOf } from '../ledger';
import { buttons, click, inputs, label, mount, text, type } from './harness';

const tap = (re: RegExp | string) => {
  const b = buttons().find((x) => (typeof re === 'string' ? label(x) === re : re.test(label(x))));
  if (!b) throw new Error(`no button ${re}: ${buttons().map(label).slice(0, 40).join(' | ')}`);
  click(b);
};
const inSide = (x: any) => {
  for (let n = x; n; n = n.parentNode) if (n.classList?.contains('side')) return true;
  return false;
};
const search = (ph: RegExp) => inputs().find((e: any) => e.localName === 'input' && ph.test(e.getAttribute('placeholder') ?? ''));

describe('Magic and One Piece in the sample shop', () => {
  const s = sampleLedger();
  const byCat = (c: string) => Object.values(s.products).filter((p) => p.category === c);

  it('has sealed Magic and One Piece on the shelf, with cost and stock', () => {
    for (const cat of ['Magic: The Gathering', 'One Piece']) {
      const items = byCat(cat);
      expect(items.length, cat).toBeGreaterThanOrEqual(3);
      for (const p of items) {
        expect(p.kind).toBe('sealed');
        expect(stockOf(s, p.id).available, p.name).toBeGreaterThan(0);
        const lots = Object.values(s.batches).filter((b) => b.productId === p.id);
        expect(lots.every((b) => b.unitCostCents > 0 && b.unitCostCents < p.shelfPriceCents), p.name).toBe(true);
      }
    }
  });

  it('has a Magic single and a One Piece single in the case, with market prices', () => {
    const magic = Object.values(s.products).find((p) => p.card?.game === 'Magic')!;
    const op = Object.values(s.products).find((p) => p.card?.game === 'One Piece')!;
    for (const p of [magic, op]) {
      expect(p.kind).toBe('raw');
      expect(stockOf(s, p.id).available).toBe(1);
      expect(marketFor(s, p.id)).toBeGreaterThan(0);
    }
  });

  it('keeps one list of games that every picker uses', () => {
    expect(OTHER_TCG_CATEGORIES).toContain('Magic: The Gathering');
    expect(OTHER_TCG_CATEGORIES).toContain('One Piece');
    for (const p of Object.values(s.products)) if (p.kind === 'sealed' && !p.ticketFor && p.category !== 'Membership' && p.category !== 'Event entry') expect(SEALED_CATEGORIES as readonly string[], p.name).toContain(p.category);
  });
});

describe('finding them in the app', () => {
  it('the counter finds them by search and under Other TCG', () => {
    mount({ fresh: true });
    tap('Back office');
    click(buttons().find((b) => inSide(b) && label(b).startsWith('Sell')));
    tap('Other TCG');
    expect(text()).toMatch(/Foundations Play Booster Box/);
    expect(text()).toMatch(/Romance Dawn \(OP-01\) Booster Box/);
    tap('All');
    type(search(/barcode|Umbreon|Topps/i), 'One Piece');
    expect(text()).toMatch(/Straw Hat Crew/);
    tap(/ONE PIECE · ST-01/);
    expect(text()).toMatch(/1 in sale/);
  });

  it('the Sealed page shows them under "Magic, One Piece and more"', () => {
    mount();
    tap('The Shelf');
    tap('Sealed');
    tap('Magic, One Piece and more');
    expect(text()).toMatch(/Duskmourn: House of Horror Collector Booster Box/);
    expect(text()).toMatch(/Awakening of the New Era \(OP-05\) Booster Box/);
    expect(text()).not.toMatch(/Mega Evolution Booster Box/);
  });

  it('the Singles page finds Luffy and Sheoldred by search', () => {
    mount();
    tap('The Shelf');
    tap('Singles & slabs');
    type(search(/Charizard|Umbreon/i), 'Luffy');
    expect(text()).toMatch(/Monkey\.D\.Luffy/);
    type(search(/Charizard|Umbreon/i), 'Sheoldred');
    expect(text()).toMatch(/Sheoldred, the Apocalypse/);
  });
});
