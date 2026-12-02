import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { sampleLedger } from './sample';
import {
  addIncoming, addNote, addReport, addWatch, ageBucket, alertsFor, confirmReport, depotLine, depotLineText, dropCalendar, flagReport, incomingBoard,
  mapPins, matchProduct, moderateReport, receiveIncoming, reviewQueue,
} from './dropDesk';
import { stockOf } from './ledger';
import { sampleReleases } from './showDeskSample';
import { Drops } from '../shop/Drops';
import { DropDesk } from '../office/DropDesk';

const at = new Date().toISOString();
const sku = (s: ReturnType<typeof sampleLedger>, k: string) => Object.values(s.products).find((p) => p.sku === k)!;

describe('Drop Desk', () => {
  it('buckets reports by age and drops them after a day', () => {
    const t = Date.parse(at);
    expect(ageBucket(new Date(t - 30 * 60_000).toISOString(), at)).toBe('hour');
    expect(ageBucket(new Date(t - 3 * 3_600_000).toISOString(), at)).toBe('six');
    expect(ageBucket(new Date(t - 9 * 3_600_000).toISOString(), at)).toBe('older');
    const s = sampleLedger();
    const old = addReport(s, { storeId: 'st-a', product: 'Black Bolt ETB', kind: 'restock', shelf: 'under10', by: 'x', at: new Date(t - 30 * 3_600_000).toISOString() });
    expect(mapPins(old.state, at).some((p) => p.report.id === old.reportId)).toBe(false);
  });

  it('keeps reports unverified, lets others confirm and hides one after enough flags', () => {
    let s = sampleLedger();
    const r = addReport(s, { storeId: 'st-b', product: 'Surging Sparks bundle', kind: 'restock', shelf: '10plus', by: '@Ann', at });
    s = r.state;
    expect(s.drops.reports[r.reportId].by).toBe('ann');
    expect(() => confirmReport(s, r.reportId, 'ann')).toThrow();
    expect(() => flagReport(s, r.reportId, 'ann')).toThrow();
    s = confirmReport(s, r.reportId, 'bo');
    for (const h of ['c1', 'c2']) s = flagReport(s, r.reportId, h);
    expect(s.drops.reports[r.reportId].hidden).toBeUndefined();
    s = flagReport(s, r.reportId, 'c3');
    expect(s.drops.reports[r.reportId].hidden).toBe('flags');
    expect(mapPins(s, at).some((p) => p.report.id === r.reportId)).toBe(false);
    expect(reviewQueue(s).some((x) => x.id === r.reportId)).toBe(true);
    s = moderateReport(s, r.reportId, false, at, 'Sam');
    expect(s.drops.reports[r.reportId].flags).toEqual([]);
    expect(mapPins(s, at).some((p) => p.report.id === r.reportId)).toBe(true);
  });

  it('refuses reports about Card Depot 412 itself and restocks with no shelf count', () => {
    const s = sampleLedger();
    expect(() => addReport(s, { storeId: 'st-depot', product: 'x', kind: 'truck', by: 'a', at })).toThrow();
    expect(() => addReport(s, { storeId: 'st-a', product: 'x', kind: 'restock', by: 'a', at })).toThrow();
  });

  it('matches collector words to the catalog', () => {
    const s = sampleLedger();
    expect(matchProduct(s, 'prismatic evolutions etb')?.sku).toBe('PKM-PRE-ETB');
    expect(matchProduct(s, 'random stuff')).toBeUndefined();
  });

  it('shows the in-stock line only when the shop has the item', () => {
    let s = sampleLedger();
    const pre = sku(s, 'PKM-PRE-ETB');
    const d = depotLine(s, pre.id);
    expect(d && d.available).toBeGreaterThan(0);
    expect(depotLineText(d!)).toMatch(/^In stock at Card Depot 412 · \$\d+\.\d\d · Reserve for pickup$/);
    expect(depotLine(s, sku(s, 'PKM-NEXT-ETB').id)).toBeUndefined();
    s.products[pre.id].active = false;
    expect(depotLine(s, pre.id)).toBeUndefined();
  });

  it('alerts watchers within their radius for fresh reports only', () => {
    let s = sampleLedger();
    const a = alertsFor(s, at);
    expect(a.length).toBeGreaterThan(0);
    for (const x of a) {
      const w = s.drops.watches[x.watchId];
      expect(x.pin.miles).toBeLessThanOrEqual(w.radiusMi);
      expect(x.pin.bucket).not.toBe('older');
      expect(x.text).toContain('Unverified.');
    }
    s = addWatch(s, { handle: 'z', query: 'black bolt', radiusMi: 25 }).state;
    expect(alertsFor(s, at).some((x) => x.handle === 'z')).toBe(false); // that report is 9 hours old
    expect(() => addWatch(s, { handle: 'z', query: 'x', radiusMi: 0 })).toThrow();
  });

  it('tracks incoming stock and counts it in through the ledger', () => {
    let s = sampleLedger();
    const pfl = sku(s, 'PKM-PFL-BB');
    const before = stockOf(s, pfl.id).available;
    const row = incomingBoard(s, at).find((r) => r.product.id === pfl.id)!;
    expect(row.shipment.status).toBe('shipped');
    s = receiveIncoming(s, row.shipment.id, at);
    expect(stockOf(s, pfl.id).available).toBe(before + 6);
    expect(incomingBoard(s, at).some((r) => r.product.id === pfl.id)).toBe(false);
    expect(() => receiveIncoming(s, row.shipment.id, at)).toThrow();
    expect(() => addIncoming(s, { productId: pfl.id, qty: 0, unitCostCents: 100, eta: '2026-12-01', supplier: 'D', at })).toThrow();
  });

  it('puts releases and arrivals on one calendar without doubles', () => {
    const s = sampleLedger();
    const cal = dropCalendar(s, sampleReleases(), at);
    const next = cal.filter((e) => e.productId === sku(s, 'PKM-NEXT-ETB').id);
    expect(next.length).toBe(1);
    expect(next[0].kind).toBe('incoming');
    expect(cal.some((e) => e.kind === 'restock_elsewhere')).toBe(true);
    expect([...cal].map((e) => e.date)).toEqual([...cal].map((e) => e.date).sort());
  });

  it('posts drop notes with limits', () => {
    const s = sampleLedger();
    expect(() => addNote(s, { by: 'Sam', text: ' ', at })).toThrow();
    expect(() => addNote(s, { by: 'Sam', text: 'x'.repeat(281), at })).toThrow();
    expect(Object.keys(addNote(s, { by: 'Sam', text: 'In today.', at }).state.drops.notes).length).toBe(Object.keys(s.drops.notes).length + 1);
  });

  it('renders the shop page and back office with plain copy', () => {
    const s = sampleLedger();
    const html = renderToString(<Drops s={s} run={() => true} />);
    for (const t of ['Drops and restocks', 'Release calendar', 'Restock map', 'Arriving at Card Depot 412', 'Unverified', 'We have it', 'Reserve', 'Restock alerts']) expect(html).toContain(t);
    expect(html).not.toMatch(/Depot has it|hold one/i);
    expect(html.replace(/<!--.*?-->/g, '')).not.toContain('!');
    const office = renderToString(<DropDesk s={s} run={() => true} />);
    for (const t of ['Drop Desk', 'On order', 'Official retailer feeds', 'None connected.']) expect(office).toContain(t);
  });
});
