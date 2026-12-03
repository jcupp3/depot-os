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

/** The shop's wall clock at a moment: its day, weekday (0 is Sunday) and hour (0 to 23), wherever the viewer is. */
export function shopClock(d: Date): { day: string; weekday: number; hour: number } {
  const p = Object.fromEntries(wallFmt.formatToParts(d).map((x) => [x.type, x.value]));
  const day = `${p.year}-${p.month}-${p.day}`;
  return { day, weekday: new Date(Date.UTC(+p.year, +p.month - 1, +p.day)).getUTCDay(), hour: +p.hour };
}

/** A real calendar day: no Feb 30, no month 13. */
export function isCalendarDay(y: number, mo: number, d: number): boolean {
  const t = new Date(Date.UTC(y, mo - 1, d));
  return Number.isInteger(y) && t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

/** A YYYY-MM-DD string that is a real calendar day. */
export const isDayString = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && isCalendarDay(+s.slice(0, 4), +s.slice(5, 7), +s.slice(8, 10));

/**
 * Wall-clock time in the shop to a UTC timestamp, daylight saving included. Null for a time that never happened:
 * an impossible date, or the hour skipped when clocks spring forward (2:30 am on the second Sunday of March).
 * In the hour that repeats when clocks fall back, the earlier one (daylight time) is taken, because that is the
 * one a till printing local time without a zone shows first.
 */
export function shopTimeToIso(y: number, mo: number, d: number, h: number, mi: number, se = 0): string | null {
  if (!isCalendarDay(y, mo, d) || h < 0 || h > 23 || mi < 0 || mi > 59 || se < 0 || se > 59) return null;
  const wall = Date.UTC(y, mo - 1, d, h, mi, se);
  const asShop = (ms: number) => {
    const p = Object.fromEntries(wallFmt.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  };
  // The zone's offset half a day either side covers both offsets around any change.
  const offsets = new Set([-12, 12].map((hrs) => asShop(wall + hrs * 3600_000) - (wall + hrs * 3600_000)));
  const hits = [...offsets].map((off) => wall - off).filter((ms) => asShop(ms) === wall);
  return hits.length ? new Date(Math.min(...hits)).toISOString() : null;
}
