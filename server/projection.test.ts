// The read tables match the ledger: a show's reserved units are what is still set aside.
import { describe, expect, it } from 'vitest';
import { createOrder, createShow, recordPayment, releaseShow, reserveForShow, stockOf } from '../src/ledger';
import { projectRows } from './db/projection';
import { seedState } from './ledgerStore';

const AT = '2026-11-20T15:00:00.000Z';

describe('projection', () => {
  it('shows the units still held for a show: reserve 4, sell 3, release 1', () => {
    const s0 = seedState('sample');
    const p = Object.values(s0.products).find((x) => x.kind === 'sealed' && !x.ticketFor && stockOf(s0, x.id).available >= 4)!;
    const sh = createShow(s0, 'Test show', '2026-11-27', AT);
    let s = reserveForShow(sh.state, sh.showId, p.id, 4, AT);
    const units = () => projectRows(s).shows.find((r) => r.id === sh.showId)!.reserved_units;
    expect(units()).toBe(4);
    const w = createOrder(s, { channel: 'whatnot', showId: sh.showId, externalId: 'wn-test', at: AT, lines: [{ productId: p.id, qty: 3, unitPriceCents: 5000 }] });
    s = recordPayment(w.state, w.orderId, { processor: 'whatnot', amountCents: 15000, tipCents: 0, at: AT });
    expect(units()).toBe(1);
    s = releaseShow(s, sh.showId, AT, { [p.id]: 1 });
    expect(units()).toBe(0);
  });
});
