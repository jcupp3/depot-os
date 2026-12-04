import '../test/setupDom';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addCustomer, createShow, emptyLedger, type LedgerState } from '../ledger';
import { Events } from './Events';
import { Lounge } from './Lounge';

const earlyEvening = '2026-12-02T18:30:00-05:00';
const lateEvening = '2026-12-02T20:30:00-05:00';
const nextDay = '2026-12-03T00:05:00-05:00';

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

describe('the public shop day in Pittsburgh', () => {
  it.each([
    { visit: earlyEvening, returnAt: lateEvening, checkedIn: true },
    { visit: lateEvening, returnAt: nextDay, checkedIn: false },
  ])('shows the correct Lounge check-in on returning at $returnAt', ({ visit, returnAt, checkedIn }) => {
    const member = addCustomer(emptyLedger(), { name: 'Sample member', member: true, at: visit });
    let state = member.state;
    const run = (change: (s: LedgerState) => LedgerState) => {
      state = change(state);
      return true;
    };
    const visitLounge = (at: string) => {
      vi.setSystemTime(new Date(at));
      act(() => root.render(<Lounge s={state} run={run} shopperId={member.customerId} setShopper={() => {}} />));
      const control = Array.from(host.querySelectorAll('button')).find((button) => /check(ed)? in/i.test(button.textContent ?? ''));
      if (!control) throw new Error('Missing Lounge check-in button');
      return control;
    };

    const firstVisit = visitLounge(visit);
    expect(firstVisit.disabled).toBe(false);
    act(() => firstVisit.click());
    expect(state.customers[member.customerId].visits).toEqual([new Date(visit).toISOString()]);

    const returnVisit = visitLounge(returnAt);
    expect(returnVisit.disabled).toBe(checkedIn);
    expect(returnVisit.textContent).toBe(checkedIn ? 'Checked in today' : "I'm here: check in");
    if (!checkedIn) {
      act(() => returnVisit.click());
      expect(state.customers[member.customerId].visits).toHaveLength(2);
    }
  });

  it('lists a planned show through the end of its shop day', () => {
    const tonight = createShow(emptyLedger(), 'Wednesday sample show', '2026-12-02', earlyEvening);
    const tomorrow = createShow(tonight.state, 'Thursday sample show', '2026-12-03', earlyEvening);
    const visitEvents = (at: string) => {
      vi.setSystemTime(new Date(at));
      act(() => root.render(<Events s={tomorrow.state} />));
      return host.textContent;
    };

    expect(visitEvents(earlyEvening)).toContain('Wednesday sample show');
    expect(visitEvents(lateEvening)).toContain('Wednesday sample show');
    expect(visitEvents(nextDay)).not.toContain('Wednesday sample show');
    expect(host.textContent).toContain('Thursday sample show');
  });
});
