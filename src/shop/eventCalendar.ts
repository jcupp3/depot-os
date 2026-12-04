import { SHOP_TZ, type StoreEvent } from '../ledger';

const utf8 = new TextEncoder();

export const eventFormat = (format: StoreEvent['format']) => format === 'swiss' ? 'Swiss rounds' : 'Casual play';

/** A StoreEvent has a start instant. Date-only shows and weekly schedules have no such instant. */
export function eventInstant(value: string): Date | null {
  if (!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function stamp(date: Date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function escapeText(value: string) {
  // RFC 5545 §3.3.11. A physical newline would start another property.
  const printable = value.replace(/[\p{Cc}\p{Cs}]/gu, (character) => '\r\n\t'.includes(character) ? character : '\uFFFD');
  return printable.replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/[,;]/g, '\\$&');
}

function foldLine(line: string) {
  // RFC 5545 §3.1. The continuation space counts toward the next line's 75 octets.
  let folded = '';
  let bytes = 0;
  for (const character of line) {
    const size = utf8.encode(character).length;
    if (bytes + size > 75) {
      folded += '\r\n ';
      bytes = 1;
    }
    folded += character;
    bytes += size;
  }
  return folded;
}

export function eventCalendar(event: StoreEvent, shopName: string): string | null {
  const start = eventInstant(event.startsAt);
  const created = eventInstant(event.createdAt);
  if (!start || !created) return null;

  const description = [event.game, eventFormat(event.format), event.note].filter(Boolean).join('\n');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Depot OS//Shop events//EN',
    `X-WR-TIMEZONE:${SHOP_TZ}`,
    'BEGIN:VEVENT',
    `UID:${stamp(created)}-${escapeText(event.id)}@depot-os.invalid`,
    `DTSTAMP:${stamp(created)}`,
    `DTSTART:${stamp(start)}`,
    `SUMMARY:${escapeText(event.name)}`,
    `DESCRIPTION:${escapeText(description)}`,
    `LOCATION:${escapeText(shopName)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
