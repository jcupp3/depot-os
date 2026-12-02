import { describe, expect, it } from 'vitest';
import { sampleLedger } from './sample';
import { emptyLedger, stockOf } from './ledger';
import { ACTIONS, approveProposal, callAction, dailyList, daySummary, declineProposal, toolManifest, waitingProposals } from './assist';

const at = '2026-11-24T15:00:00.000Z';
const firstSealed = (s: ReturnType<typeof sampleLedger>) =>
  Object.values(s.products).find((p) => p.kind === 'sealed' && !p.contains && stockOf(s, p.id).available >= 3)!;

describe('assistant actions', () => {
  it('reads without changing anything but the audit log', () => {
    const s = sampleLedger();
    const p = firstSealed(s);
    const r = callAction(s, { name: 'stock_check', params: { item: p.sku }, by: 'Dot', at });
    expect(r.outcome).toBe('read');
    expect((r.result as { available: number }).available).toBe(stockOf(s, p.id).available);
    expect(r.state.products).toEqual(s.products);
    expect(r.state.stock).toEqual(s.stock);
    expect(r.state.assist.audit[0]).toMatchObject({ by: 'Dot', action: 'stock_check', outcome: 'read' });
  });

  it('turns a price change into a request and changes nothing until staff approve', () => {
    const s = sampleLedger();
    const p = firstSealed(s);
    const r = callAction(s, { name: 'set_price', params: { item: p.id, price_cents: 1234 }, by: 'Dot', at });
    expect(r.outcome).toBe('asked');
    expect(r.state.products[p.id].shelfPriceCents).toBe(p.shelfPriceCents);
    expect(waitingProposals(r.state).map((x) => x.id)).toContain(r.proposalId);
    const after = approveProposal(r.state, r.proposalId!, 'Mike', at);
    expect(after.products[p.id].shelfPriceCents).toBe(1234);
    expect(after.assist.proposals[r.proposalId!]).toMatchObject({ status: 'approved', decidedBy: 'Mike' });
    expect(after.assist.audit[0]).toMatchObject({ outcome: 'approved', by: 'Mike' });
    expect(() => approveProposal(after, r.proposalId!, 'Mike', at)).toThrow(/already approved/);
  });

  it('holds stock for a show only after approval, and a decline changes nothing', () => {
    const s = sampleLedger();
    const p = firstSealed(s);
    const show = Object.values(s.shows).find((x) => x.status === 'planned')!;
    const before = stockOf(s, p.id);
    const r = callAction(s, { name: 'hold_for_show', params: { show: show.id, item: p.id, qty: 2 }, by: 'Duet', at });
    expect(stockOf(r.state, p.id)).toEqual(before);
    const ok = approveProposal(r.state, r.proposalId!, 'Mike', at);
    expect(stockOf(ok, p.id).available).toBe(before.available - 2);
    expect(stockOf(ok, p.id).reserved).toBe(before.reserved + 2);
    const no = declineProposal(r.state, r.proposalId!, 'Mike', at);
    expect(stockOf(no, p.id)).toEqual(before);
    expect(no.assist.proposals[r.proposalId!].status).toBe('declined');
  });

  it('refuses bad calls with a reason instead of crashing', () => {
    const s = sampleLedger();
    expect(callAction(s, { name: 'delete_everything', by: 'Dot', at }).outcome).toBe('refused');
    expect(callAction(s, { name: 'stock_check', params: {}, by: 'Dot', at }).text).toMatch(/Missing item/);
    expect(callAction(s, { name: 'stock_check', params: { item: 'nope' }, by: 'Dot', at }).text).toMatch(/No item matches/);
    const p = firstSealed(s);
    const big = callAction(s, { name: 'hold_for_show', params: { show: Object.keys(s.shows)[0], item: p.id, qty: 9999 }, by: 'Dot', at });
    expect(big.outcome).toBe('refused');
    expect(Object.keys(big.state.assist.proposals).length).toBe(Object.keys(s.assist.proposals).length);
    expect(big.state.assist.audit[0].outcome).toBe('refused');
  });

  it('keeps an approved customer message in the outbox and never sends it', () => {
    const s = sampleLedger();
    const c = Object.values(s.customers).find((x) => x.contact)!;
    const r = callAction(s, { name: 'message_customer', params: { customer: c.id, text: 'Your order is in' }, by: 'Muse', at });
    expect(r.outcome).toBe('asked');
    const ok = approveProposal(r.state, r.proposalId!, 'Mike', at);
    expect(ok.assist.outbox[0]).toMatchObject({ customerId: c.id, text: 'Your order is in', status: 'approved, not sent (demo)' });
  });

  it('marks a trade-in seen at once, as a logged small change', () => {
    const s = sampleLedger();
    const t = Object.values(s.trades).find((x) => x.status === 'new')!;
    const r = callAction(s, { name: 'mark_trade_seen', params: { trade: t.id }, by: 'Dot', at });
    expect(r.outcome).toBe('done');
    expect(r.state.trades[t.id].status).toBe('seen');
  });

  it('builds the daily list and a read-aloud summary', () => {
    const s = sampleLedger();
    const list = dailyList(s, at);
    expect(list.find((x) => x.key === 'approvals')?.n).toBe(waitingProposals(s).length);
    expect(daySummary(s, at)).toMatch(/\d/);
    expect(daySummary(emptyLedger(), at)).toMatch(/turn on sales tax/);
    const ready = emptyLedger();
    ready.policies.tax.setUp = true;
    expect(daySummary(ready, at)).toBe('Nothing needs you right now.');
  });

  it('serves a tool list with a schema for every action', () => {
    const m = toolManifest();
    expect(m.length).toBe(ACTIONS.length);
    for (const t of m) {
      expect(t.inputSchema.type).toBe('object');
      expect(t.name).toMatch(/^[a-z_]+$/);
    }
    expect(m.find((t) => t.name === 'set_price')!.annotations.needsStaffApproval).toBe(true);
    expect(m.find((t) => t.name === 'price_check')!.annotations.readOnlyHint).toBe(true);
  });

  it('starts the sample with assistant requests waiting', () => {
    const s = sampleLedger();
    expect(waitingProposals(s).length).toBeGreaterThanOrEqual(1);
  });
});
