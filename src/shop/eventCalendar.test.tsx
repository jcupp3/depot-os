import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createEvent, createShow, emptyLedger } from '../ledger';
import { Events } from './Events';
import { eventCalendar } from './eventCalendar';

const createdAt = '2026-06-01T12:00:00Z';
const winter = '2026-12-03T20:30:00-05:00';
const store = 'Card Depot 412';
const fixture = () => {
  const show = createShow(emptyLedger(), 'Sample stream', '2026-12-03', createdAt);
  return createEvent(show.state, {
    name: 'Winter league', game: 'Sample game', format: 'swiss', startsAt: winter, seats: 8, feeCents: 0, at: createdAt,
  });
};

afterEach(() => { vi.useRealTimers(); });

describe('in-store event calendar downloads', () => {
  it.each([
    [winter, '20261204T013000Z'],
    ['2026-07-15T20:30:00-04:00', '20260716T003000Z'],
    ['2026-11-01T01:30:00-04:00', '20261101T053000Z'],
    ['2026-11-01T01:30:00-05:00', '20261101T063000Z'],
  ])('keeps the start instant for %s', (startsAt, utc) => {
    const { state, eventId } = fixture();
    const file = eventCalendar({ ...state.events[eventId], startsAt }, store)!;
    expect(file).toContain(`DTSTART:${utc}\r\n`);
    expect(file).toContain('X-WR-TIMEZONE:America/New_York\r\n');
    expect(file).toContain('DTSTAMP:20260601T120000Z\r\n');
    expect(file).not.toMatch(/\r\n(?:DTEND|DURATION):/);
  });

  it('escapes and folds event text without splitting UTF-8 characters or introducing properties', () => {
    const { state, eventId } = fixture();
    const name = 'Café 夜 '.repeat(16) + 'A,B;C\\D';
    const event = { ...state.events[eventId], name, note: 'Bring a deck\r\nEND:VEVENT\rNew line\nLast line' };
    const file = eventCalendar(event, store)!;
    expect(file.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(file.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/);
    expect(file).toContain('\r\n ');
    for (const physical of file.split('\r\n')) {
      expect(new TextEncoder().encode(physical).length).toBeLessThanOrEqual(75);
      expect(new TextDecoder().decode(new TextEncoder().encode(physical))).toBe(physical);
    }
    const unfolded = file.replaceAll('\r\n ', '');
    expect(unfolded).toContain('SUMMARY:' + 'Café 夜 '.repeat(16) + 'A\\,B\\;C\\\\D\r\n');
    expect(unfolded).toContain('DESCRIPTION:Sample game\\nSwiss rounds\\nBring a deck\\nEND:VEVENT\\nNew line\\nLast line\r\n');
    expect(unfolded.split('\r\n').filter(line => line === 'END:VEVENT')).toHaveLength(1);
    const uid = unfolded.split('\r\n').find(line => line.startsWith('UID:'));
    expect(uid).toBeTruthy();
    expect(eventCalendar({ ...event, name: 'Updated name' }, store)).toContain(uid!);
  });

  it('omits the download when a record lacks a start instant', () => {
    const { state, eventId } = fixture();
    expect(eventCalendar({ ...state.events[eventId], startsAt: '2026-12-03' }, store)).toBeNull();
  });

  it('links only the in-store event and displays its full Pittsburgh date, format, seats and entry fee', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-03T18:00:00Z'));
    const { state, eventId } = fixture();
    const html = renderToStaticMarkup(<Events s={state} run={() => true} />);
    const links = [...html.matchAll(/href="data:text\/calendar;charset=utf-8,([^"]+)"/g)];
    expect(links).toHaveLength(1);
    expect(decodeURIComponent(links[0][1])).toBe(eventCalendar(state.events[eventId], store));
    expect(html).toContain(`download="depot-${state.events[eventId].number}.ics"`);
    expect(html).toContain('Add to calendar: Winter league');
    expect(html).toContain('Thursday, December 3, 2026 at 8:30 PM Pittsburgh time');
    expect(html).toContain('Swiss rounds');
    expect(html).toContain('8 seats left');
    expect(html).toContain('Save a free seat');
    expect(html).toContain('Sample stream');
  });
});
