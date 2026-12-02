// Grading pipeline: build a submission to PSA, BGS, CGC or SGC, send it, enter the grades that come back.
// Each slab that comes back becomes its own one-of-one item whose cost is the true cost:
// the raw card, the grading fee, and its share of shipping and insurance both ways.
// So the margin on every slab is known before it sells, and exact once it does.
import { addProduct, batchesFor, log, nextId, receiveBatch } from './ledger';
import { gradeLabel, marketFor } from './singles';
import { CardInfo, Grader, LedgerError, LedgerState, Submission, SubmissionCard } from './types';

const clone = <T>(v: T): T => structuredClone(v);

export interface GradingTier {
  grader: Grader;
  name: string;
  /** Per card, in cents. Undefined when the shop has to enter it. */
  feeCents?: number;
  /** Business days, when the grader publishes it. */
  days?: number;
  note?: string;
}

/** PSA prices as listed on psacard.com/pricing from Feb 10, 2026 (checked Nov 24, 2026). Other graders: the shop enters its own fee. */
export const GRADING_TIERS: GradingTier[] = [
  { grader: 'PSA', name: 'Value Bulk', feeCents: 2499, note: 'Collectors Club members only' },
  { grader: 'PSA', name: 'Value', feeCents: 3299 },
  { grader: 'PSA', name: 'Value Plus', feeCents: 4999, days: 45 },
  { grader: 'PSA', name: 'Value Max', feeCents: 6499, days: 35 },
  { grader: 'PSA', name: 'Regular', feeCents: 7999, days: 25 },
  { grader: 'BGS', name: 'Standard', note: 'Enter your fee' },
  { grader: 'CGC', name: 'Standard', note: 'Enter your fee' },
  { grader: 'SGC', name: 'Standard', note: 'Enter your fee' },
];

const int = (n: number | undefined, what: string) => {
  if (n === undefined) return 0;
  if (!Number.isInteger(n) || n < 0) throw new LedgerError('invalid', `${what} must be whole cents, $0 or more`);
  return n;
};

export function addBusinessDays(iso: string, days: number): string {
  const d = new Date(iso);
  let left = days;
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) left -= 1;
  }
  return d.toISOString().slice(0, 10);
}

function sub(s: LedgerState, id: string): Submission {
  const x = s.grading[id];
  if (!x) throw new LedgerError('not_found', 'No such grading submission');
  return x;
}

export function createSubmission(
  state: LedgerState,
  input: { grader: Grader; tier: string; feePerCardCents: number; at: string; note?: string },
): { state: LedgerState; submissionId: string } {
  const fee = int(input.feePerCardCents, 'Grading fee');
  if (fee === 0) throw new LedgerError('invalid', 'Enter the grading fee per card');
  const s = clone(state);
  const id = nextId(s, 'gsb');
  const number = `GS-${1000 + Object.keys(s.grading).length + 1}`;
  s.grading[id] = { id, number, grader: input.grader, tier: input.tier.trim() || 'Standard', feePerCardCents: fee, createdAt: input.at, status: 'building', cards: [], note: input.note };
  log(s, input.at, `Started ${input.grader} submission ${number} (${input.tier}, ${(fee / 100).toFixed(2)} a card)`);
  return { state: s, submissionId: id };
}

/** Takes one copy of a raw card off the shelf and into a submission that's still being built. */
export function addCardToSubmission(state: LedgerState, submissionId: string, productId: string, at: string): LedgerState {
  const s = clone(state);
  const x = sub(s, submissionId);
  if (x.status !== 'building') throw new LedgerError('bad_state', `${x.number} has already been sent`);
  const p = s.products[productId];
  if (!p) throw new LedgerError('not_found', 'No such item');
  if (p.kind !== 'raw') throw new LedgerError('invalid', 'Only raw cards can go in a grading submission');
  const b = batchesFor(s, productId).find((y) => s.stock[y.id].available > 0);
  if (!b) throw new LedgerError('oversell', `${p.name} has none on the shelf to send`);
  s.stock[b.id].available -= 1;
  s.adjustments.push({ id: nextId(s, 'adj'), at, batchId: b.id, qty: 1, kind: 'to_grading', note: `Into ${x.number}` });
  x.cards.push({ productId, batchId: b.id, rawCostCents: b.unitCostCents });
  log(s, at, `Added ${p.name} to ${x.number}`);
  return s;
}

/** Puts a card back on the shelf, while the submission is still being built. */
export function removeCardFromSubmission(state: LedgerState, submissionId: string, index: number, at: string): LedgerState {
  const s = clone(state);
  const x = sub(s, submissionId);
  if (x.status !== 'building') throw new LedgerError('bad_state', `${x.number} has already been sent`);
  const c = x.cards[index];
  if (!c) throw new LedgerError('not_found', 'No such card in the submission');
  s.stock[c.batchId].available += 1;
  s.adjustments.push({ id: nextId(s, 'adj'), at, batchId: c.batchId, qty: 1, kind: 'from_grading', note: `Out of ${x.number}` });
  x.cards.splice(index, 1);
  log(s, at, `Took ${s.products[c.productId]?.name ?? 'a card'} back out of ${x.number}`);
  return s;
}

export function markSubmissionSent(
  state: LedgerState,
  submissionId: string,
  input: { at: string; shippingCents: number; insuranceCents?: number; tracking?: string },
): LedgerState {
  const s = clone(state);
  const x = sub(s, submissionId);
  if (x.status !== 'building') throw new LedgerError('bad_state', `${x.number} has already been sent`);
  if (x.cards.length === 0) throw new LedgerError('invalid', 'Add at least one card before sending');
  x.status = 'sent';
  x.sentAt = input.at;
  x.shipToCents = int(input.shippingCents, 'Shipping');
  x.insuranceCents = int(input.insuranceCents, 'Insurance');
  x.tracking = input.tracking?.trim() || undefined;
  const tier = GRADING_TIERS.find((t) => t.grader === x.grader && t.name === x.tier);
  x.expectedBy = tier?.days ? addBusinessDays(input.at, tier.days) : undefined;
  log(s, input.at, `Sent ${x.number} to ${x.grader}: ${x.cards.length} card${x.cards.length === 1 ? '' : 's'}`);
  return s;
}

export interface GradeResult {
  /** "10", "9.5", "9" and so on. Leave out when the card came back without a grade. */
  grade?: string;
  cert?: string;
  /** Shelf price for the slab. Defaults to the market price for that grade, or the raw price. */
  priceCents?: number;
}

/** What one card in a submission really costs: the raw card, the fee, and its share of shipping and insurance both ways. */
export function cardCost(x: Submission, c: SubmissionCard) {
  const n = Math.max(1, x.cards.length);
  const shared = (x.shipToCents ?? 0) + (x.insuranceCents ?? 0) + (x.shipBackCents ?? 0);
  const share = Math.floor(shared / n) + (x.cards.indexOf(c) < shared % n ? 1 : 0);
  return { rawCents: c.rawCostCents, feeCents: x.feePerCardCents, shippingCents: share, totalCents: c.rawCostCents + x.feePerCardCents + share };
}

/** Enter what came back. Every graded card becomes its own slab at its true cost; a card that came back without a grade goes back on the shelf. */
export function recordGrades(
  state: LedgerState,
  submissionId: string,
  input: { at: string; shipBackCents: number; results: GradeResult[] },
): LedgerState {
  const x0 = sub(state, submissionId);
  if (x0.status !== 'sent') throw new LedgerError('bad_state', x0.status === 'returned' ? `${x0.number} is already back` : `${x0.number} hasn't been sent yet`);
  if (input.results.length !== x0.cards.length) throw new LedgerError('invalid', 'Enter a result for every card');
  for (const r of input.results) {
    if (r.grade && !/^(10|[1-9](\.5)?)$/.test(r.grade.trim())) throw new LedgerError('invalid', `"${r.grade}" isn't a grade`);
    if (r.priceCents !== undefined) int(r.priceCents, 'Price');
  }
  let s = clone(state);
  const x = s.grading[submissionId];
  x.shipBackCents = int(input.shipBackCents, 'Return shipping');
  for (let i = 0; i < x0.cards.length; i++) {
    const cur = s.grading[submissionId];
    const c = cur.cards[i];
    const r = input.results[i];
    const raw = s.products[c.productId];
    const cost = cardCost(cur, c);
    if (!r.grade?.trim()) {
      // Came back without a grade: back on the shelf at the raw cost, fee and shipping logged as the cost of trying.
      s.stock[c.batchId].available += 1;
      s.adjustments.push({ id: nextId(s, 'adj'), at: input.at, batchId: c.batchId, qty: 1, kind: 'from_grading', note: `${x.number}: no grade` });
      c.result = { grade: undefined, lostCents: cost.feeCents + cost.shippingCents };
      continue;
    }
    const grade = r.grade.trim();
    const card: CardInfo = { ...(raw.card as CardInfo), condition: undefined, grader: x.grader, grade, cert: r.cert?.trim() || undefined };
    const comps = s.comps[c.productId];
    const market = x.grader === 'PSA' && comps ? (grade === '10' ? comps.psa10Cents : grade === '9' ? comps.psa9Cents : undefined) : undefined;
    const price = r.priceCents ?? (market ? Math.round(market / 100) * 100 - 1 : raw.shelfPriceCents);
    const sku = `SLB-${(s.seq + 1).toString(36).toUpperCase().padStart(4, '0')}`;
    const added = addProduct(s, {
      sku,
      name: `${x.grader} ${grade} ${card.name} ${card.number} · ${card.set}`,
      category: 'Graded',
      kind: 'graded',
      shelfPriceCents: price,
      card,
      description: `Graded by ${x.grader} through the shop (${x.number}). Exact slab shown.`,
      at: input.at,
    });
    s = added.state;
    s = receiveBatch(s, {
      productId: added.productId,
      qty: 1,
      unitCostCents: cost.totalCents,
      at: input.at,
      supplier: `Graded by ${x.grader} (${x.number})`,
      reference: card.cert ? `cert ${card.cert}` : x.number,
    }).state;
    s = clone(s);
    if (comps) s.comps[added.productId] = { ...comps };
    s.grading[submissionId].cards[i].result = { grade, cert: card.cert, slabProductId: added.productId };
  }
  const y = s.grading[submissionId];
  y.status = 'returned';
  y.returnedAt = input.at;
  const graded = y.cards.filter((c) => c.result?.grade);
  log(s, input.at, `${y.number} back from ${y.grader}: ${graded.length} graded${graded.length ? ` (${graded.map((c) => c.result!.grade).join(', ')})` : ''}`);
  return s;
}

// ---------------------------------------------------------------- reports

export interface SlabLine {
  submission: string;
  name: string;
  grade?: string;
  cert?: string;
  costCents: number;
  marketCents?: number;
  /** Market minus true cost, while it's unsold. */
  expectedMarginCents?: number;
  soldCents?: number;
  /** Sale price minus true cost, once it sold. */
  keptCents?: number;
  slabProductId?: string;
}

function soldFor(s: LedgerState, productId: string): number | undefined {
  let total: number | undefined;
  for (const o of Object.values(s.orders)) {
    if (o.status !== 'paid') continue;
    for (const l of o.lines) if (l.productId === productId) total = (total ?? 0) + l.unitPriceCents * l.qty - l.discountCents;
  }
  return total;
}

export function slabLines(s: LedgerState): SlabLine[] {
  const out: SlabLine[] = [];
  for (const x of Object.values(s.grading)) {
    if (x.status !== 'returned') continue;
    for (const c of x.cards) {
      const cost = cardCost(x, c).totalCents;
      const raw = s.products[c.productId];
      if (!c.result?.slabProductId) {
        out.push({ submission: x.number, name: raw?.name ?? 'Card', costCents: c.result?.lostCents ?? 0 });
        continue;
      }
      const slab = s.products[c.result.slabProductId];
      const m = marketFor(s, slab.id);
      const sold = soldFor(s, slab.id);
      out.push({
        submission: x.number,
        name: `${slab.card?.name ?? slab.name} (${gradeLabel(slab.card)})`,
        grade: c.result.grade,
        cert: c.result.cert,
        costCents: cost,
        marketCents: m,
        expectedMarginCents: sold === undefined && m !== undefined ? m - cost : undefined,
        soldCents: sold,
        keptCents: sold !== undefined ? sold - cost : undefined,
        slabProductId: slab.id,
      });
    }
  }
  return out;
}

export function gradingReport(s: LedgerState) {
  const subs = Object.values(s.grading);
  const out = subs.filter((x) => x.status === 'sent');
  const atGrader = out.reduce((n, x) => n + x.cards.length, 0);
  const atGraderCostCents = out.reduce((n, x) => n + x.cards.reduce((a, c) => a + c.rawCostCents + x.feePerCardCents, 0), 0);
  const lines = slabLines(s);
  const graded = lines.filter((l) => l.grade);
  const tens = graded.filter((l) => l.grade === '10').length;
  const avgSlabCostCents = graded.length ? Math.round(graded.reduce((n, l) => n + l.costCents, 0) / graded.length) : 0;
  const expectedMarginCents = graded.reduce((n, l) => n + (l.expectedMarginCents ?? 0), 0);
  const keptCents = graded.reduce((n, l) => n + (l.keptCents ?? 0), 0);
  const sold = graded.filter((l) => l.soldCents !== undefined).length;
  const noGradeLostCents = lines.filter((l) => !l.grade).reduce((n, l) => n + l.costCents, 0);
  return {
    building: subs.filter((x) => x.status === 'building').length,
    sent: out.length,
    atGrader,
    atGraderCostCents,
    returnedCards: lines.length,
    graded: graded.length,
    tens,
    tenRatePct: graded.length ? Math.round((tens / graded.length) * 100) : 0,
    avgSlabCostCents,
    expectedMarginCents,
    sold,
    keptCents,
    noGradeLostCents,
  };
}

/** Sent submissions past their expected date. */
export function lateSubmissions(s: LedgerState, today: string) {
  return Object.values(s.grading).filter((x) => x.status === 'sent' && x.expectedBy && x.expectedBy < today);
}
