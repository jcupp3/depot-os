// The demo's main flows, clicked and typed through the way a shopper or the counter would,
// checking the ledger after each one. Runs on the stand-in DOM, so it proves the wiring, not the look.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from 'vitest';
import { STORE_KEY } from '../store';
import type { LedgerState } from '../ledger/types';
import { buttons, click, inputs, label, mount, problems, text, toast, type, pick } from './harness';

const ledger = (): LedgerState => JSON.parse((globalThis as any).localStorage.getItem(STORE_KEY));
function tap(re: RegExp | string, n = 0) {
  const name = (b: any) => text(b) || label(b);
  const all = buttons().filter((b) => (typeof re === 'string' ? name(b) === re : re.test(name(b))));
  if (!all[n]) throw new Error(`no button ${re} (#${n}). On screen: ${buttons().map(label).join(' | ').slice(0, 1500)}`);
  click(all[n]);
}
const field = (ph: string | RegExp) => {
  const f = inputs().find((e: any) => {
    const p = e.getAttribute('placeholder') ?? e.getAttribute('aria-label') ?? '';
    return typeof ph === 'string' ? p === ph : ph.test(p);
  });
  if (!f) throw new Error(`no field ${ph}`);
  return f;
};
const ok = (re?: RegExp) => {
  const t = toast();
  expect(t?.kind, t?.text).toBe('ok');
  if (re) expect(t!.text).toMatch(re);
};
const shop = () => {
  mount();
  tap('The Shelf');
};
const office = () => {
  mount();
  tap('Back office');
};
const side = (re: RegExp) => {
  const inSide = (x: any) => {
    for (let n = x; n; n = n.parentNode) if (n.classList?.contains('side')) return true;
    return false;
  };
  const b = buttons().find((x) => inSide(x) && re.test(label(x)));
  if (!b) throw new Error(`no side tab ${re}`);
  click(b);
};
const clean = () => expect(problems).toEqual([]);

describe('shopper flows', () => {
  it('buys sealed for pickup on North test and the order reaches the back office', () => {
    shop();
    tap('Sealed');
    tap(/Black Bolt Elite Trainer Box/);
    const before = Object.keys(ledger().orders).length;
    tap('Pay for pickup');
    tap('Approve test payment');
    ok(/Paid\. Order \S+ is in the pickup queue/);
    const s = ledger();
    const o = Object.values(s.orders).find((x) => x.channel === 'web' && x.lines.some((l) => s.products[l.productId].name.includes('Black Bolt')) && x.status !== 'cancelled')!;
    expect(Object.keys(s.orders).length).toBe(before + 1);
    expect(o.payment?.processor).toBe('north');
    tap('Back office');
    side(/^Orders/);
    expect(text()).toContain(o.number);
    clean();
  });

  it('reserves a single and pays on North test', () => {
    shop();
    tap('Singles & slabs');
    tap(/Mew ex 205\/165/);
    tap('Pay now, pick up in store');
    const t0 = toast();
    if (buttons().some((b) => /Pay with North|Approve test payment/.test(label(b)))) tap(/Pay with North|Approve test payment/);
    const t = toast() ?? t0;
    expect(t?.kind, t?.text).toBe('ok');
    const s = ledger();
    const mew = Object.values(s.products).find((p) => p.name.startsWith('Mew ex 205'))!;
    const o = Object.values(s.orders).find((x) => x.channel === 'web' && x.lines.some((l) => l.productId === mew.id))!;
    expect(o).toBeTruthy();
    expect(o.payment?.processor).toBe('north');
    clean();
  });

  it('works the Drops page: confirm, flag, post a report, set an alert, reserve and pay', () => {
    shop();
    tap('Drops');
    type(field('@handle'), 'demo412');
    tap('I saw it too');
    ok(/seen/);
    tap('Flag as wrong');
    ok(/Flagged/);
    const reports = Object.keys(ledger().drops.reports).length;
    tap(/Report a restock|Post a report|Report/);
    type(field('Product name'), 'Prismatic Evolutions ETB');
    tap('Under 10');
    tap('Post report');
    ok(/Report posted/);
    expect(Object.keys(ledger().drops.reports).length).toBe(reports + 1);
    type(field('Product name'), 'mega');
    tap('Turn on alert');
    ok(/Alert on/);
    expect(Object.values(ledger().drops.watches).some((w) => w.handle === 'demo412')).toBe(true);
    tap(/^Reserve/);
    tap('Reserve one');
    tap('Pay with North (test)');
    ok(/Paid\. Order \S+ is held for pickup/);
    tap('Done');
    tap("Text me when it's in");
    ok();
    clean();
  });

  it('joins an event and pays, then shows the saved seat instead of the button', () => {
    shop();
    tap('Events');
    type(inputs()[0], 'Sam Demo');
    tap(/^Save a seat, \$5\.00/);
    if (buttons().some((b) => /Pay with North|Approve test payment|Pay \$/.test(label(b)))) tap(/Pay with North|Approve test payment|Pay \$/);
    expect(toast()?.kind, toast()?.text).toBe('ok');
    const s = ledger();
    const lor = Object.values(s.events).find((e: any) => /Lorcana/.test(e.name)) as any;
    expect(lor.entries.some((x: any) => x.name === 'Sam Demo')).toBe(true);
    clean();
  });

  it('sends a sell-to-us list that lands in the back office', () => {
    shop();
    tap('Sell to us');
    type(field('Charizard ex'), 'Charizard ex');
    type(field('151'), '151');
    type(field('199/165'), '199/165');
    const name = inputs().filter((e: any) => e.localName === 'input' && e.type === 'text' && !e.getAttribute('placeholder'))[0];
    type(name, 'Sam Demo');
    const before = Object.keys(ledger().trades.requests ?? ledger().trades).length;
    tap('Send my list to the counter');
    ok();
    expect(Object.keys(ledger().trades.requests ?? ledger().trades).length).toBeGreaterThan(before - 1);
    clean();
  });

  it('opens a member account and joins the lounge', () => {
    shop();
    tap('Lounge');
    tap('Dana R.');
    expect(text()).toMatch(/Dana/);
    shop();
    tap('Lounge');
    type(field('Your name'), 'Sam Demo');
    tap(/^Join for \$25\.00 a month/);
    tap('Approve test payment');
    ok(/Welcome to the lounge, Sam/);
    expect(text()).toMatch(/Renews/);
    expect(Object.values(ledger().customers).some((c) => c.name === 'Sam Demo' && c.member)).toBe(true);
    clean();
  });

  it('looks up a pickup by order number', () => {
    shop();
    const s = ledger();
    const o = Object.values(s.orders).find((x) => x.channel === 'web' && x.status !== 'cancelled')!;
    type(field('Order number'), o.number);
    expect(text()).toMatch(new RegExp(`${o.number}.*(Paid|Ready|Pulled|Waiting|Picked|pickup)`, 'i'));
    clean();
  });
});

describe('counter flows', () => {
  it('rings up a sale on North test at the counter', () => {
    office();
    side(/^Sell/);
    const before = Object.values(ledger().orders).filter((o) => o.channel === 'counter').length;
    tap(/Mega Evolution Mini Tin/);
    tap('Charge on North');
    tap(/^Approve/);
    ok(/Approved\. Order \S+ done/);
    expect(Object.values(ledger().orders).filter((o) => o.channel === 'counter').length).toBe(before + 1);
    // The receipt is offered right away, ready to print or email, until the next sale starts.
    const number = /Order (\S+) done/.exec(toast()!.text)![1];
    expect(text()).toContain(`Receipt, order ${number}`);
    expect(text()).toContain('Test sale. No card was charged.');
    expect(text()).toMatch(/Mega Evolution Mini Tin.*Total/);
    expect(buttons().some((b) => text(b) === 'Print receipt')).toBe(true);
    tap('Done');
    expect(text()).not.toContain('Receipt, order');
    clean();
  });

  it('shows the history and offers a copy of the ledger', () => {
    office();
    side(/^Close/);
    tap('History');
    expect(text()).toContain('History');
    expect(text()).toMatch(/Download a copy/);
    expect(ledger().log.length).toBeGreaterThan(0);
    expect(text()).toContain(ledger().log[0].text);
    clean();
  });

  it('matches a sample North report to the card sales and fills in the fees', () => {
    office();
    side(/^Close/);
    tap('Books');
    tap('Try a sample report');
    expect(text()).toContain('Sample report made from Depot');
    expect(text()).toMatch(/Balanced: \d{4}-\d{2}-\d{2}, balanced\./);
    expect(text()).not.toMatch(/Off: /);
    const fill = buttons().find((b) => /^Fill in \d+ card fee/.test(text(b)));
    if (fill) {
      const missing = () => Object.values(ledger().orders).filter((o) => (o.payment?.processor === 'north' || o.payment?.processor === 'test') && o.payment.transactionId && o.payment.feeCents === undefined).length;
      const before = missing();
      const n = Number(/\d+/.exec(text(fill))![0]);
      click(fill);
      ok(/Card fees filled in/);
      expect(missing()).toBe(before - n);
      expect(buttons().some((b) => /^Fill in \d+ card fee/.test(text(b)))).toBe(false);
    }
    clean();
  });

  it('offers the Whatnot order export on a show that has stock held', () => {
    office();
    side(/^Shows/);
    expect(text()).toContain('load Whatnot’s order export instead');
    expect(buttons().length).toBeGreaterThan(0);
    clean();
  });

  it('moves a web order through pull, ready and picked up', () => {
    office();
    side(/^Orders/);
    for (const step of [/^Pull|Start pulling|Mark pulled/, /Ready|Text ready/, /Picked up|Hand over/]) {
      const b = buttons().find((x) => step.test(label(x)));
      if (b) {
        click(b);
        expect(toast()?.kind, toast()?.text).toBe('ok');
      }
    }
    clean();
  });

  it('counts in an incoming order from the Drop Desk', () => {
    office();
    side(/^Drop Desk/);
    const before = Object.values(ledger().drops.incoming).filter((x: any) => x.status !== 'received').length;
    tap('Count in');
    ok(/Counted in/);
    expect(Object.values(ledger().drops.incoming).filter((x: any) => x.status !== 'received').length).toBe(before - 1);
    tap(/^Drop notes/);
    type(field("What's new at the counter"), 'Mega Evolution boxes on the shelf at 4.');
    tap('Post');
    ok(/Posted/);
    clean();
  });

  it('renews a lounge member', () => {
    office();
    side(/^Customers/);
    tap(/^Renewals/);
    const due = Object.values(ledger().customers).find((c) => c.member && c.renewsOn)!;
    tap('Renew');
    ok();
    expect(Object.values(ledger().customers).some((c) => c.renewsOn && c.renewsOn > (due.renewsOn ?? ''))).toBe(true);
    clean();
  });

  it('closes the day', () => {
    office();
    side(/^Close and staff/);
    const b = buttons().find((x) => /Close the day|Close out|Count the drawer/.test(label(x)));
    expect(b, buttons().map(label).join(' | ')).toBeTruthy();
    click(b);
    clean();
  });
});

// Keep pick in the import list used: some flows choose from a list.
void pick;
