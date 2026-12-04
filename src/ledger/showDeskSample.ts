// Made-up release news for the demo's Show Desk. Nothing here was read from a real site.
// A real feed (Dot's drop radar) would pass the same shape in.
import type { Release } from './showDesk';
import { shopDay } from './shopTime';

const ago = (hours: number, from = Date.now()) => new Date(from - hours * 3_600_000).toISOString();
const inDays = (days: number, from = Date.now()) => {
  const date = new Date(`${shopDay(new Date(from).toISOString())}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

export function sampleReleases(from = Date.now()): Release[] {
  return [
    { title: 'Next Mega Evolution expansion: distributor allocation (sample)', date: inDays(24, from), fetchedAt: ago(6, from), kind: 'distributor', sku: 'PKM-NEXT-ETB' },
    { title: 'Prismatic Evolutions ETB restock at a big-box store (sample)', date: inDays(2, from), fetchedAt: ago(3, from), kind: 'retail_restock', sku: 'PKM-PRE-ETB' },
    { title: 'Phantasmal Flames reprint wave (sample)', date: inDays(10, from), fetchedAt: ago(80, from), kind: 'distributor', sku: 'PKM-PFL-BB' },
    { title: 'Holiday collection box announced (sample)', date: inDays(30, from), fetchedAt: ago(12, from), kind: 'announcement' },
  ];
}
