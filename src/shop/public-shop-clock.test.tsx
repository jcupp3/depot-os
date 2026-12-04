import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { createEvent, createShow, emptyLedger } from '../ledger';
import { calFor, EventCard } from './Polish';
import { Home } from './Home';
import { hoursRows } from './storeInfo';

afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

function utcViewer() {
  vi.stubEnv('TZ', 'UTC');
  expect(new Date('2026-12-03T04:30:00Z').getTimezoneOffset()).toBe(0);
}

it.each([
  ['2026-12-03T04:30:00Z', 'Dec', '2', 'Wed', 'Wed Dec 2, 11:30 PM'],
  ['2026-07-16T03:30:00Z', 'Jul', '15', 'Wed', 'Wed Jul 15, 11:30 PM'],
])('renders event badges and visible times on the Pittsburgh day for %s', (startsAt, band, big, small, label) => {
  utcViewer();
  const { state, eventId } = createEvent(emptyLedger(), {
    name: 'Sample late league', game: 'Pokémon', format: 'casual', startsAt,
    seats: 8, feeCents: 0, at: '2026-01-01T12:00:00Z',
  });
  expect(calFor(startsAt)).toEqual({ band, big, small });
  const html = renderToStaticMarkup(<EventCard s={state} e={state.events[eventId]} onSeat={() => {}} />);
  expect(html).toContain(label);
  expect(html).toContain('8 of 8 seats left');
  expect(html).toContain('Save a seat');
});

it('preserves a release date without shifting it into the previous Pittsburgh day', () => {
  utcViewer();
  expect(calFor('2026-12-03')).toEqual({ band: 'Dec', big: '3', small: 'Thu' });
});

it.each([
  ['2026-12-03T04:59:59Z', 'Wednesday'],
  ['2026-12-03T05:00:00Z', 'Thursday'],
  ['2026-07-16T03:59:59Z', 'Wednesday'],
  ['2026-07-16T04:00:00Z', 'Thursday'],
])('highlights shop hours at the Pittsburgh midnight boundary for %s', (at, expected) => {
  utcViewer();
  const rows = hoursRows(new Date(at));
  expect(rows.filter(row => row.today).map(row => row.day)).toEqual([expected]);
  expect(rows.map(row => row.day)).toEqual(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
  expect(rows.every(row => row.hours.length > 0)).toBe(true);
});

it('keeps tonight’s planned show on Home until the next Pittsburgh day', () => {
  utcViewer();
  vi.useFakeTimers({ toFake: ['Date'] });
  const { state } = createShow(emptyLedger(), 'Sample Wednesday stream', '2026-12-02', '2026-12-01T12:00:00Z');
  const render = () => renderToStaticMarkup(<Home s={state} go={() => {}} openSealed={() => {}} openSingle={() => {}} />);
  vi.setSystemTime(new Date('2026-12-03T04:59:59Z'));
  expect(render()).toContain('Sample Wednesday stream');
  vi.setSystemTime(new Date('2026-12-03T05:00:00Z'));
  expect(render()).not.toContain('Sample Wednesday stream');
});
