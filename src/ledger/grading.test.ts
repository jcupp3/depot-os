import { describe, expect, it } from 'vitest';
import { sampleLedger } from './sample';
import { emptyLedger, addProduct, receiveBatch, stockOf, createOrder, recordPayment } from './ledger';
import { addBusinessDays, addCardToSubmission, cardCost, createSubmission, gradingReport, lateSubmissions, markSubmissionSent, recordGrades, removeCardFromSubmission, slabLines } from './grading';
import { marketFor } from './singles';
import { salesSummary } from './reports';

const at = '2026-11-24T15:00:00.000Z';
function shop() {
  let s = emptyLedger();
  const a = addProduct(s, { sku: 'RAW-A', name: 'Card A (raw)', kind: 'raw', shelfPriceCents: 10000, card: { game: 'Pokémon', set: 'S', number: '1', name: 'Card A', condition: 'NM' }, at });
  s = receiveBatch(a.state, { productId: a.productId, qty: 2, unitCostCents: 6000, at }).state;
  s.comps[a.productId] = { rawCents: 10000, psa9Cents: 15000, psa10Cents: 30000, sales: [], source: 'Sample', updatedAt: at };
  const b = addProduct(s, { sku: 'RAW-B', name: 'Card B (raw)', kind: 'raw', shelfPriceCents: 5000, card: { game: 'Pokémon', set: 'S', number: '2', name: 'Card B', condition: 'NM' }, at });
  s = receiveBatch(b.state, { productId: b.productId, qty: 1, unitCostCents: 2000, at }).state;
  return { s, a: a.productId, b: b.productId };
}

describe('grading pipeline', () => {
  it('takes cards off the shelf into a submission and can put them back', () => {
    const { s: s0, a } = shop();
    const g = createSubmission(s0, { grader: 'PSA', tier: 'Value', feePerCardCents: 3299, at });
    let s = addCardToSubmission(g.state, g.submissionId, a, at);
    expect(stockOf(s, a).available).toBe(1);
    expect(s.grading[g.submissionId].cards[0].rawCostCents).toBe(6000);
    s = removeCardFromSubmission(s, g.submissionId, 0, at);
    expect(stockOf(s, a).available).toBe(2);
    expect(s.grading[g.submissionId].cards.length).toBe(0);
  });

  it('refuses sealed product, empty shelves and sending an empty box', () => {
    const { s: s0, b } = shop();
    const sealed = addProduct(s0, { sku: 'BOX', name: 'Box', shelfPriceCents: 100, at });
    const g = createSubmission(sealed.state, { grader: 'PSA', tier: 'Value', feePerCardCents: 3299, at });
    expect(() => addCardToSubmission(g.state, g.submissionId, sealed.productId, at)).toThrow(/raw cards/);
    const one = addCardToSubmission(g.state, g.submissionId, b, at);
    expect(() => addCardToSubmission(one, g.submissionId, b, at)).toThrow(/none on the shelf/);
    expect(() => markSubmissionSent(g.state, g.submissionId, { at, shippingCents: 1000 })).toThrow(/at least one card/);
    expect(() => createSubmission(s0, { grader: 'BGS', tier: 'Standard', feePerCardCents: 0, at })).toThrow(/fee/);
  });

  it('turns graded cards into slabs at their true cost, and puts an ungraded card back', () => {
    const { s: s0, a, b } = shop();
    const g = createSubmission(s0, { grader: 'PSA', tier: 'Value Plus', feePerCardCents: 5000, at });
    let s = addCardToSubmission(g.state, g.submissionId, a, at);
    s = addCardToSubmission(s, g.submissionId, b, at);
    s = markSubmissionSent(s, g.submissionId, { at, shippingCents: 1500, insuranceCents: 501 });
    expect(s.grading[g.submissionId].expectedBy).toBe(addBusinessDays(at, 45));
    expect(() => recordGrades(s, g.submissionId, { at, shipBackCents: 2000, results: [{ grade: '10' }] })).toThrow(/every card/);
    expect(() => recordGrades(s, g.submissionId, { at, shipBackCents: 2000, results: [{ grade: '11' }, {}] })).toThrow(/isn't a grade/);
    s = recordGrades(s, g.submissionId, { at, shipBackCents: 2000, results: [{ grade: '10', cert: '123' }, {}] });
    const x = s.grading[g.submissionId];
    expect(x.status).toBe('returned');
    // Shipping 1500 + 501 + 2000 = 4001 over 2 cards: 2001 and 2000.
    expect(cardCost(x, x.cards[0])).toEqual({ rawCents: 6000, feeCents: 5000, shippingCents: 2001, totalCents: 13001 });
    const slab = s.products[x.cards[0].result!.slabProductId!];
    expect(slab.kind).toBe('graded');
    expect(slab.card).toMatchObject({ grader: 'PSA', grade: '10', cert: '123' });
    expect(stockOf(s, slab.id).available).toBe(1);
    expect(Object.values(s.batches).find((bt) => bt.productId === slab.id)!.unitCostCents).toBe(13001);
    expect(marketFor(s, slab.id)).toBe(30000);
    expect(slab.shelfPriceCents).toBe(29999);
    // Card B came back without a grade: on the shelf again, fee and shipping counted as lost.
    expect(stockOf(s, b).available).toBe(1);
    expect(x.cards[1].result).toEqual({ grade: undefined, lostCents: 7000 });
    const lines = slabLines(s);
    expect(lines[0].expectedMarginCents).toBe(30000 - 13001);
    expect(() => recordGrades(s, g.submissionId, { at, shipBackCents: 0, results: [{}, {}] })).toThrow(/already back/);
  });

  it('a sold slab shows exact profit, and sales reports use its true cost', () => {
    const { s: s0, a } = shop();
    const g = createSubmission(s0, { grader: 'PSA', tier: 'Value', feePerCardCents: 3000, at });
    let s = addCardToSubmission(g.state, g.submissionId, a, at);
    s = markSubmissionSent(s, g.submissionId, { at, shippingCents: 1000 });
    s = recordGrades(s, g.submissionId, { at, shipBackCents: 1000, results: [{ grade: '10' }] });
    const slab = s.grading[g.submissionId].cards[0].result!.slabProductId!;
    const o = createOrder(s, { channel: 'counter', at, lines: [{ productId: slab, qty: 1, unitPriceCents: 28000 }] });
    s = recordPayment(o.state, o.orderId, { processor: 'test', amountCents: 28000, tipCents: 0, at });
    const line = slabLines(s)[0];
    expect(line.soldCents).toBe(28000);
    expect(line.keptCents).toBe(28000 - 11000);
    expect(line.expectedMarginCents).toBeUndefined();
    const r = gradingReport(s);
    expect(r).toMatchObject({ graded: 1, tens: 1, tenRatePct: 100, sold: 1, keptCents: 17000, avgSlabCostCents: 11000 });
    const sum = salesSummary(s, '2026-01-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z');
    expect(sum.total.salesCents).toBe(28000);
  });

  it('flags a submission past its expected date', () => {
    const { s: s0, a } = shop();
    const g = createSubmission(s0, { grader: 'PSA', tier: 'Regular', feePerCardCents: 7999, at: '2026-09-01T12:00:00.000Z' });
    let s = addCardToSubmission(g.state, g.submissionId, a, at);
    s = markSubmissionSent(s, g.submissionId, { at: '2026-09-01T12:00:00.000Z', shippingCents: 0 });
    expect(lateSubmissions(s, '2026-11-24').length).toBe(1);
    expect(lateSubmissions(s, '2026-09-02').length).toBe(0);
  });

  it('sample data has one submission back, one out and one being built', () => {
    const s = sampleLedger();
    const r = gradingReport(s);
    expect(r).toMatchObject({ building: 1, sent: 1, atGrader: 2, graded: 2, tens: 1, sold: 1 });
    expect(r.keptCents).toBeGreaterThan(0);
  });
});
