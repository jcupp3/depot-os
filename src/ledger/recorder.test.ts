// The shared ledger (ADR-0010): what a screen does in the browser is recorded, and the server's replay of
// the recording lands on exactly the same ledger.
import { describe, expect, it } from 'vitest';
import * as L from './index';
import { WRITES } from './recorded';

const AT = '2026-12-03T15:00:00.000Z';
const sealed = (s: L.LedgerState) => Object.values(s.products).find((p) => p.kind === 'sealed' && !p.ticketFor && L.stockOf(s, p.id).available > 3)!;
const staffOf = (s: L.LedgerState, role: L.Role) => Object.values(s.staff.members).find((m) => m.role === role)!.id;

/** What the server does: put the actor on shift, replay the calls, take them off shift. */
function serverReplay(s: L.LedgerState, rec: L.Recording, by: string) {
  return L.runCommand(s, { name: 'ledger.apply', input: { baseVersion: 0, calls: rec.calls, perms: rec.perms } }, { at: AT, by }).state;
}
/** The browser's copy with someone signed in, the way the shared screens run. */
const asStaff = (s: L.LedgerState, id: string): L.LedgerState => ({ ...s, staff: { ...s.staff, onShift: id } });
const plain = (s: L.LedgerState) => {
  const { onShift: _onShift, ...staff } = s.staff;
  return JSON.parse(JSON.stringify({ ...s, staff }));
};

describe('recorded write functions', () => {
  it('screens get the recording version of every write function', () => {
    const exported = L as unknown as Record<string, { recorded?: boolean }>;
    for (const name of Object.keys(WRITES)) expect(exported[name]?.recorded, name).toBe(true);
  });

  it('a function outside a recording behaves exactly as before', () => {
    const s = L.sampleLedger();
    const p = sealed(s);
    expect(L.setShelfPrice(s, p.id, 999, AT).products[p.id].shelfPriceCents).toBe(999);
  });
});

describe('record and replay', () => {
  it('a sale rung up and paid in cash replays to the same ledger', () => {
    const s0 = L.sampleLedger();
    const clerk = staffOf(s0, 'clerk');
    const local = asStaff(s0, clerk);
    const p = sealed(local);
    let orderId = '';
    const rec = L.record(local, (x) => {
      const r = L.createOrder(x, { channel: 'counter', at: AT, lines: [{ productId: p.id, qty: 2 }] });
      orderId = r.orderId;
      return L.payOrder(r.state, { orderId, rest: { processor: 'cash' }, at: AT });
    });
    expect(rec.unsaved).toBeUndefined();
    expect(rec.calls.map((c) => c.fn)).toEqual(['createOrder', 'payOrder']);
    const server = serverReplay(s0, rec, clerk);
    expect(server.orders[orderId].status).toBe('paid');
    expect(plain(server)).toEqual(plain(rec.state));
  });

  it('answers that carry a state, and undefined arguments, travel intact', () => {
    const s0 = L.sampleLedger();
    const owner = staffOf(s0, 'owner');
    const p = sealed(s0);
    const rec = L.record(asStaff(s0, owner), (x) => L.recordCount(L.receiveBatch(x, { productId: p.id, qty: 3, unitCostCents: 1200, at: AT }).state, p.id, 1, AT, undefined));
    expect(rec.calls[1].undef).toEqual([3]);
    expect(plain(serverReplay(s0, rec, owner))).toEqual(plain(rec.state));
  });

  it('a change made by hand is flagged as not saved', () => {
    const s = L.sampleLedger();
    const rec = L.record(s, (x) => ({ ...x, seq: x.seq + 1 }));
    expect(rec.unsaved).toMatch(/without a named step/);
  });

  it('a step given something that is not plain data is flagged', () => {
    const s = L.sampleLedger();
    const p = sealed(s);
    const rec = L.record(s, (x) => L.setShelfPrice(x, p.id, 500, new Date(AT) as unknown as string));
    expect(rec.unsaved).toMatch(/can't be sent/);
  });

  it('nothing changed means nothing to send', () => {
    const s = L.sampleLedger();
    expect(L.record(s, (x) => x).calls).toEqual([]);
  });

  it('guarded checks are written down and checked again on the server', () => {
    const s0 = L.sampleLedger();
    const owner = staffOf(s0, 'owner');
    const clerk = staffOf(s0, 'clerk');
    const p = sealed(s0);
    const rec = L.record(asStaff(s0, owner), L.guarded('reprice', (x) => L.setShelfPrice(x, p.id, 4242, AT)));
    expect(rec.perms).toEqual(['reprice']);
    expect(serverReplay(s0, rec, owner).products[p.id].shelfPriceCents).toBe(4242);
    expect(() => serverReplay(s0, rec, clerk)).toThrow(/change shelf prices/i);
  });
});

describe('the server side refuses what it should', () => {
  const s0 = L.sampleLedger();
  const owner = staffOf(s0, 'owner');
  const clerk = staffOf(s0, 'clerk');
  const apply = (calls: L.RecordedCall[], by = owner, perms: L.Perm[] = []) => L.runCommand(s0, { name: 'ledger.apply', input: { baseVersion: 0, calls, perms } }, { at: AT, by });

  it('a clerk cannot reprice even without the screen asking', () => {
    const p = sealed(s0);
    expect(() => apply([{ fn: 'setShelfPrice', args: [p.id, 1, AT] }], clerk)).toThrow(/change shelf prices/i);
  });

  it('a clerk cannot sell a held box or ring up with no tax through it', () => {
    const lines = [{ productId: sealed(s0).id, qty: 1 }];
    expect(() => apply([{ fn: 'createOrder', args: [{ channel: 'counter', at: AT, lines, override: { reason: 'x' } }] }], clerk)).toThrow(/held for a show/i);
    expect(() => apply([{ fn: 'createOrder', args: [{ channel: 'counter', at: AT, lines, taxExempt: 'cert' }] }], clerk)).toThrow(/no tax/i);
    expect(() => apply([{ fn: 'createOrder', args: [{ channel: 'counter', at: AT, lines, taxExempt: 'cert' }] }], owner)).not.toThrow();
  });

  it('card money recorded by hand is refused', () => {
    const order = L.createOrder(s0, { channel: 'counter', at: AT, lines: [{ productId: sealed(s0).id, qty: 1 }] });
    const calls = [
      { fn: 'createOrder', args: [{ channel: 'counter', at: AT, lines: [{ productId: sealed(s0).id, qty: 1 }] }] },
      { fn: 'payOrder', args: [{ orderId: order.orderId, rest: { processor: 'north', transactionId: 'made_up' }, at: AT }] },
    ];
    expect(() => apply(calls)).toThrow(/go through North/);
    expect(() => apply([{ fn: 'payOrder', args: [{ orderId: order.orderId, rest: { processor: 'test' }, at: AT }] }])).toThrow(/go through North/);
  });

  it('PIN sign-in, staff with PINs and unknown steps are refused', () => {
    expect(() => apply([{ fn: 'signIn', args: ['1111', AT] }])).toThrow(/sign-in screen/);
    expect(() => apply([{ fn: 'addStaff', args: [{ name: 'X', role: 'owner', pin: '9999', at: AT }] }])).toThrow(/add-staff/);
    expect(() => apply([{ fn: 'constructor', args: [] }])).toThrow(/not a ledger step/);
    expect(() => apply([{ fn: 'stockOf', args: [] }])).toThrow(/not a ledger step/);
  });

  it('a ledger rule refusal stops the whole change', () => {
    const p = sealed(s0);
    expect(() => apply([{ fn: 'setShelfPrice', args: [p.id, 100, AT] }, { fn: 'setShelfPrice', args: [p.id, -5, AT] }])).toThrow();
  });
});
