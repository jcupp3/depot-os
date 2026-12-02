import { describe, expect, test } from 'vitest';
import { sampleLedger } from './sample';
import { addSlabWant, buyersFor, draftFirstLookAlerts, endFirstLook, fits, onFirstLook, removeSlabWant, slabBoard, startFirstLook } from './slabBuyers';
import { callAction, dailyList } from './assist';
import { shopCatalog } from './reports';

const at = new Date().toISOString();
const cid = (s: ReturnType<typeof sampleLedger>, n: string) => Object.values(s.customers).find((c) => c.name === n)!.id;
const slab = (s: ReturnType<typeof sampleLedger>, name: string) => Object.values(s.products).find((p) => p.kind === 'graded' && p.card?.name === name && p.active)!;

describe('slab buyer list', () => {
  test('sample: Marcus fits the Umbreon 10, Kev has first look on the Skenes, Priya is still waiting', () => {
    const s = sampleLedger();
    const b = slabBoard(s, at);
    expect(b.wants).toHaveLength(3);
    const priya = b.wants.find((w) => w.name === 'Priya S.')!;
    expect(priya.inStock).toHaveLength(0);
    const umbreon = b.slabs.find((x) => x.product.card?.name === 'Umbreon ex')!;
    expect(umbreon.buyers.map((w) => w.customerId)).toEqual([cid(s, 'Marcus T.')]);
    const skenes = b.slabs.find((x) => x.product.card?.name === 'Paul Skenes')!;
    expect(skenes.firstLook).toBeDefined();
    expect(dailyList(s, at).find((x) => x.key === 'slabs')?.n).toBe(1);
  });

  test('a first-look slab is off the website and back once it ends', () => {
    const s = sampleLedger();
    const sk = Object.values(s.products).find((p) => onFirstLook(s, p.id, at))!;
    expect(JSON.stringify(shopCatalog(s))).not.toContain(sk.id);
    const after = endFirstLook(s, sk.id, at);
    expect(onFirstLook(after, sk.id, at)).toBe(false);
  });

  test('matching respects grade, grader and top price', () => {
    let s = sampleLedger();
    const char = slab(s, 'Charizard ex');
    const r = addSlabWant(s, { customerId: cid(s, 'Dana R.'), card: 'charizard', grader: 'PSA', minGrade: 9, maxCents: 50000, at });
    s = r.state;
    expect(fits(char, s.slabBuyers.wants[r.wantId])).toBe(true);
    expect(buyersFor(s, char.id).map((w) => w.customerId)).toContain(cid(s, 'Dana R.'));
    s = removeSlabWant(s, r.wantId, at);
    expect(buyersFor(s, char.id)).toHaveLength(0);
    expect(() => addSlabWant(s, { customerId: cid(s, 'Dana R.'), card: 'x', minGrade: 9, at })).toThrow();
    expect(() => addSlabWant(s, { customerId: cid(s, 'Dana R.'), card: 'Mew', minGrade: 11, at })).toThrow();
  });

  test('first look needs a buyer, and the heads-up is a draft per person', () => {
    let s = sampleLedger();
    const char = slab(s, 'Charizard ex');
    expect(() => startFirstLook(s, char.id, at)).toThrow(/Nobody/);
    const um = slab(s, 'Umbreon ex');
    s = startFirstLook(s, um.id, at, 12);
    expect(() => startFirstLook(s, um.id, at)).toThrow(/already/);
    const d = draftFirstLookAlerts(s, um.id, at, 'Dot');
    const c = d.state.marketing.campaigns[d.campaignId];
    expect(c.status).toBe('draft');
    expect(c.kind).toBe('want');
    expect(c.perPerson?.length ?? 0).toBe(1 - d.noContact.length);
  });

  test('assistants can read the slab list without changing anything', () => {
    const s = sampleLedger();
    const r = callAction(s, { name: 'slab_list', by: 'Dot', at });
    expect(r.state.slabBuyers).toEqual(s.slabBuyers);
    expect((r.result as { wants: unknown[] }).wants).toHaveLength(3);
  });
});
