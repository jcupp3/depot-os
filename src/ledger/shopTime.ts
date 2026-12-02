// The shop's clock. Card Depot 412 is in Pittsburgh, so a "day" is a day in America/New_York, not in UTC.
// A sale at 8 pm in winter is 01:00 UTC the next day; slicing the ISO string would file it under tomorrow.
export const SHOP_TZ = 'America/New_York';

const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: SHOP_TZ, year: 'numeric', month: '2-digit', day: '2-digit' });

/** The shop day (YYYY-MM-DD) a timestamp falls on. A bare YYYY-MM-DD is already a shop day and comes back as is. */
export function shopDay(iso: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso.slice(0, 10);
  return dayFmt.format(new Date(ms));
}

const wallFmt = new Intl.DateTimeFormat('en-US', { timeZone: SHOP_TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** Wall-clock time in the shop to a UTC timestamp, daylight saving included. */
export function shopTimeToIso(y: number, mo: number, d: number, h: number, mi: number, se = 0): string {
  const wall = Date.UTC(y, mo - 1, d, h, mi, se);
  const asShop = (ms: number) => {
    const p = Object.fromEntries(wallFmt.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  };
  let guess = wall;
  for (let i = 0; i < 2; i++) guess = wall - (asShop(guess) - guess);
  return new Date(guess).toISOString();
}
