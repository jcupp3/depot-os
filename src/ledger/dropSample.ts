// Sample Drop Desk data for the demo. The stores are made-up spots on a drawn map, the reports and
// handles are invented, and no store's real stock was read. Card Depot 412's numbers come from its ledger.
import { addIncoming, addNote, addReport, addWatch, confirmReport, flagReport, markIncomingShipped } from './dropDesk';
import type { LedgerState, StoreSpot } from './types';
import { shopDay } from './shopTime';
import { clone } from './clone';

const STORES: StoreSpot[] = [
  { id: 'st-depot', name: 'Card Depot 412', area: 'Our shop', x: 0, y: 0, depot: true },
  { id: 'st-a', name: 'Big-box store A', area: 'Route 19 South', x: -1.8, y: -3.4 },
  { id: 'st-b', name: 'Big-box store B', area: 'North Hills', x: 1.2, y: 6.8 },
  { id: 'st-c', name: 'Pharmacy', area: 'Banksville', x: 1.6, y: 2.1 },
  { id: 'st-d', name: 'Grocery store', area: 'Robinson', x: -6.2, y: 1.4 },
  { id: 'st-e', name: 'Big-box store C', area: 'Monroeville', x: 11.5, y: 2.6 },
  { id: 'st-f', name: 'Bookstore', area: 'South Hills', x: 0.8, y: -6.1 },
];

export function addDropSample(state: LedgerState, ids: Record<string, string>, from = Date.now()): LedgerState {
  let s = clone(state);
  for (const st of STORES) s.drops.stores[st.id] = st;
  const ago = (min: number) => new Date(from - min * 60_000).toISOString();
  const inDays = (d: number) => {
    const date = new Date(`${shopDay(new Date(from).toISOString())}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + d);
    return date.toISOString().slice(0, 10);
  };

  const rep = (min: number, storeId: string, product: string, kind: 'restock' | 'truck' | 'shelf_stocked', by: string, shelf?: 'under10' | '10plus', productId?: string) => {
    const r = addReport(s, { storeId, product, productId, kind, shelf, by, at: ago(min) });
    s = r.state;
    return r.reportId;
  };
  const r1 = rep(22, 'st-a', 'Prismatic Evolutions ETB', 'restock', 'mike412', 'under10', ids['PKM-PRE-ETB']);
  s = confirmReport(s, r1, 'jess.pulls');
  s = confirmReport(s, r1, 'yinzerbinder');
  rep(48, 'st-e', 'Pokémon product on pallets', 'truck', 'nightshiftnate');
  const r3 = rep(130, 'st-c', 'Mega Evolution mini tins', 'restock', 'dana.r', '10plus', ids['PKM-ME-TIN']);
  s = confirmReport(s, r3, 'mike412');
  rep(250, 'st-d', 'Surging Sparks booster bundles', 'shelf_stocked', 'coachkev');
  rep(560, 'st-b', 'Black Bolt ETB', 'restock', 'jess.pulls', 'under10', ids['PKM-BLK-ETB']);
  // One with flags still under the limit, and one the flags took down.
  const r6 = rep(75, 'st-f', '151 Ultra-Premium Collection', 'restock', 'newacct22', 'under10', ids['PKM-151-UPC']);
  s = flagReport(s, r6, 'mike412');
  s = flagReport(s, r6, 'dana.r');
  const r7 = rep(95, 'st-c', 'Prismatic booster box', 'restock', 'hypeacct', '10plus');
  for (const h of ['mike412', 'dana.r', 'coachkev']) s = flagReport(s, r7, h);

  s = addWatch(s, { handle: 'mike412', query: 'prismatic', radiusMi: 10 }).state;
  s = addWatch(s, { handle: 'dana.r', query: 'mega', radiusMi: 15 }).state;

  s = addNote(s, { by: 'Sam (sample)', text: 'Prismatic Evolutions ETBs are back at the counter. Limit 2 per person.', productId: ids['PKM-PRE-ETB'], at: ago(35) }).state;
  s = addNote(s, { by: 'Riley (sample)', text: 'Phantasmal Flames booster boxes ship from the distributor today. On the shelf when they land.', productId: ids['PKM-PFL-BB'], at: ago(300) }).state;
  s = addNote(s, { by: 'Sam (sample)', text: 'Next Mega Evolution set: our allocation is confirmed. Want list gets the first text on release day.', productId: ids['PKM-NEXT-ETB'], at: ago(1500) }).state;

  s = addIncoming(s, { productId: ids['PKM-PFL-BB'], qty: 6, unitCostCents: 15400, eta: inDays(2), supplier: 'Distributor', at: ago(2000) }).state;
  const pfl = Object.values(s.drops.incoming).find((i) => i.productId === ids['PKM-PFL-BB'])!;
  s = markIncomingShipped(s, pfl.id, ago(300));
  s = addIncoming(s, { productId: ids['FB-26-TCHR-HOB'], qty: 4, unitCostCents: 22000, eta: inDays(5), supplier: 'Distributor', at: ago(3000) }).state;
  s = addIncoming(s, { productId: ids['PKM-NEXT-ETB'], qty: 36, unitCostCents: 4300, eta: inDays(24), supplier: 'Distributor', at: ago(5000) }).state;
  return s;
}
