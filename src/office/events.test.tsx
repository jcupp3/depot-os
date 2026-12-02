import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { sampleLedger } from '../ledger/sample';
import { emptyLedger } from '../ledger/ledger';
import { eventMoney, prizeLines, seatsLeft } from '../ledger/events';
import { EventDesk } from './EventDesk';

const s = sampleLedger();
const ev = (name: string) => Object.values(s.events).find((e) => e.name.startsWith(name))!;

describe('event desk', () => {
  it('the sample has a finished league with prizes paid and a prerelease selling seats', () => {
    const op = ev('One Piece');
    expect(op.status).toBe('done');
    expect(op.prizesPaid?.lines.reduce((n, l) => n + l.cents, 0)).toBe(4000);
    const pre = ev('Pokémon prerelease');
    expect(pre.status).toBe('planned');
    expect(seatsLeft(s, pre)).toBe(24);
    expect(prizeLines(s, pre)).toEqual([]);
    expect(eventMoney(s, op).entriesCents).toBeGreaterThan(0);
  });
  it('lists coming and past events', () => {
    const html = renderToString(<EventDesk s={s} run={() => true} />);
    expect(html).toContain('Coming up');
    expect(html).toContain('Pokémon prerelease');
    expect(html).toContain('Past events');
    expect(html).toContain('One Piece league night');
  });
  it('a finished league shows final standings and paid prizes', () => {
    const html = renderToString(<EventDesk s={s} run={() => true} sub={ev('One Piece').id} />);
    expect(html).toContain('Final standings');
    expect(html).toContain('Prizes in store credit');
    expect(html).toContain('Paid ');
    expect(html).toContain('Event kept');
  });
  it('a prerelease page sells seats and shows a web seat waiting on payment', () => {
    const html = renderToString(<EventDesk s={s} run={() => true} sub={ev('Pokémon prerelease').id} />);
    expect(html).toContain('Sell a seat');
    expect(html).toContain('Waiting on payment');
    expect(html).toContain('Members pay');
    expect(html).toContain('Start and pair round 1');
  });
  it('an empty shop says how to set one up', () => {
    expect(renderToString(<EventDesk s={emptyLedger()} run={() => true} />)).toContain('No events on the calendar');
  });
});
