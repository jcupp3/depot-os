// The must-pass checks, run live in the demo against a fresh ledger.
import {
  addProduct,
  createOrder,
  emptyLedger,
  receiveBatch,
  recordPayment,
  recordReturn,
  resolveInspect,
  setChannelHealth,
  splitCase,
  stockOf,
  batchesFor,
} from './ledger/ledger';
import { shopCatalog } from './ledger/reports';
import { LedgerError, LedgerState } from './ledger/types';

export interface Check {
  name: string;
  pass: boolean;
  detail: string;
}

const T = '2026-11-20T18:00:00.000Z';
const T2 = '2026-11-21T18:00:00.000Z';

function refused(fn: () => unknown): string | null {
  try {
    fn();
    return null;
  } catch (e) {
    return e instanceof LedgerError ? e.message : String(e);
  }
}

function oneBox(): { s: LedgerState; pid: string } {
  let s = emptyLedger();
  const p = addProduct(s, { sku: 'TEST-ETB', name: 'Test Elite Trainer Box', shelfPriceCents: 6999, at: T });
  s = receiveBatch(p.state, { productId: p.productId, qty: 1, unitCostCents: 4100, at: T }).state;
  return { s, pid: p.productId };
}

export function runChecks(): Check[] {
  const out: Check[] = [];

  // 1. Last box at the register and on the web at the same moment.
  {
    const { s, pid } = oneBox();
    const counter = createOrder(s, { channel: 'counter', at: T, lines: [{ productId: pid, qty: 1 }] });
    const why = refused(() => createOrder(counter.state, { channel: 'web', at: T, lines: [{ productId: pid, qty: 1 }] }));
    out.push({
      name: 'Last box: register and web at once',
      pass: why !== null,
      detail: why ? `Register holds it; web refused before any card: "${why}"` : 'Both sales went through',
    });
  }

  // 2. The same notification twice.
  {
    const { s, pid } = oneBox();
    const o = createOrder(s, { channel: 'counter', at: T, lines: [{ productId: pid, qty: 1 }] });
    const pay = { processor: 'north' as const, transactionId: 'txn_1', amountCents: 6999, tipCents: 0, at: T };
    const a = recordPayment(o.state, o.orderId, pay);
    const b = recordPayment(a, o.orderId, pay);
    let w = emptyLedger();
    const wp = addProduct(w, { sku: 'W', name: 'W', shelfPriceCents: 5000, at: T });
    w = receiveBatch(wp.state, { productId: wp.productId, qty: 3, unitCostCents: 3000, at: T }).state;
    const w1 = createOrder(w, { channel: 'whatnot', externalId: 'wn-1', at: T, lines: [{ productId: wp.productId, qty: 1 }] });
    const w2 = createOrder(w1.state, { channel: 'whatnot', externalId: 'wn-1', at: T, lines: [{ productId: wp.productId, qty: 1 }] });
    const left = stockOf(w2.state, wp.productId);
    const ok = a === b && w2.duplicate && left.available === 2 && left.held === 1;
    out.push({
      name: 'Repeated North approval and Whatnot order',
      pass: ok,
      detail: ok ? 'Second copy of each changed nothing: one sale, one stock reduction' : 'A repeat was counted twice',
    });
  }

  // 3 and 4. A return goes to Inspect; a damaged box never reaches the shelf.
  {
    const { s, pid } = oneBox();
    const o = createOrder(s, { channel: 'counter', at: T, lines: [{ productId: pid, qty: 1 }] });
    const paid = recordPayment(o.state, o.orderId, { processor: 'north', transactionId: 't', amountCents: 6999, tipCents: 0, at: T });
    const r = recordReturn(paid, { orderId: o.orderId, at: T2, lines: [{ productId: pid, qty: 1 }], refundTransactionId: 'r' });
    const st = stockOf(r.state, pid);
    out.push({
      name: 'Return waits in Inspect',
      pass: st.available === 0 && st.inspect === 1,
      detail: `After the return: ${st.available} on sale, ${st.inspect} in Inspect at its original $41.00 cost`,
    });
    const batch = batchesFor(r.state, pid)[0];
    const damaged = resolveInspect(r.state, batch.id, 1, 'damaged', T2);
    const why = refused(() => createOrder(damaged, { channel: 'web', at: T2, lines: [{ productId: pid, qty: 1 }] }));
    const st2 = stockOf(damaged, pid);
    out.push({
      name: 'Damaged box is never restocked',
      pass: st2.available === 0 && st2.damaged === 1 && why !== null,
      detail: why ? `Marked damaged; trying to sell it is refused: "${why}"` : 'The damaged box sold',
    });
  }

  // 5. A channel that stops syncing pauses its listings; the counter keeps selling.
  {
    let { s, pid } = oneBox();
    s = receiveBatch(s, { productId: pid, qty: 4, unitCostCents: 4100, at: T }).state;
    const paused = setChannelHealth(s, 'web', 'paused', T, 'web sync stopped');
    const why = refused(() => createOrder(paused, { channel: 'web', at: T, lines: [{ productId: pid, qty: 1 }] }));
    const shelf = shopCatalog(paused, T).find((i) => i.productId === pid);
    const counterOk = refused(() => createOrder(paused, { channel: 'counter', at: T, lines: [{ productId: pid, qty: 1 }] })) === null;
    out.push({
      name: 'Web sync stops: listings pause',
      pass: why !== null && shelf?.availability === 'paused' && counterOk,
      detail: 'The Shelf shows "paused", web orders are refused, and the counter still rings up',
    });
  }

  // 6. A case split keeps every cent of cost.
  {
    let s = emptyLedger();
    const box = addProduct(s, { sku: 'BOX', name: 'Hobby Box', shelfPriceCents: 18999, at: T });
    const cs = addProduct(box.state, { sku: 'CASE', name: 'Hobby Case', shelfPriceCents: 219999, contains: { productId: box.productId, qty: 12 }, at: T });
    s = receiveBatch(cs.state, { productId: cs.productId, qty: 1, unitCostCents: 178000, at: T }).state;
    s = splitCase(s, cs.productId, 1, T);
    const total = batchesFor(s, box.productId).reduce((n, b) => n + b.qtyReceived * b.unitCostCents, 0);
    out.push({
      name: 'Case split keeps the cost',
      pass: total === 178000 && stockOf(s, box.productId).available === 12,
      detail: `$1,780.00 case became 12 boxes worth $${(total / 100).toFixed(2)} in total`,
    });
  }

  return out;
}
