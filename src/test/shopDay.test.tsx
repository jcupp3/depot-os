// The close screen at 8 pm in Pittsburgh: the UTC date is already tomorrow, the shop's day is not.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buttons, click, inputs, label, mount } from './harness';

afterEach(() => {
  vi.useRealTimers();
});

describe('close the day in the evening', () => {
  it('offers the shop day, not the UTC date, at 8 pm Eastern', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-03T01:00:00.000Z')); // 8:00 pm on Dec 2 in Pittsburgh
    mount({ fresh: true });
    click(buttons().find((b) => label(b) === 'Back office'));
    const inSide = (x: any) => {
      for (let n = x; n; n = n.parentNode) if (n.classList?.contains('side')) return true;
      return false;
    };
    click(buttons().find((b) => inSide(b) && label(b).startsWith('Close and staff')));
    const day = inputs().find((e: any) => e.localName === 'input' && e.type === 'date');
    expect(day.value).toBe('2026-12-02');
  });
});
