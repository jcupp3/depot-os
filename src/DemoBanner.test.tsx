import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import { DemoBanner, DEMO_NOTICE_KEY } from './DemoBanner';

afterEach(() => vi.unstubAllGlobals());
describe('demo notice', () => {
  it('explains sample data on a first visit', () => {
    vi.stubGlobal('localStorage', { getItem: () => null });
    const html = renderToString(<DemoBanner />);
    expect(html).toContain('Demo with sample data. Nothing is charged.');
    expect(html).toContain('aria-label="Dismiss demo notice"');
  });
  it('respects the saved dismissal preference', () => {
    const getItem = vi.fn((key: string) => key === DEMO_NOTICE_KEY ? '1' : null);
    vi.stubGlobal('localStorage', { getItem });
    expect(renderToString(<DemoBanner />)).toBe('');
    expect(getItem).toHaveBeenCalledWith(DEMO_NOTICE_KEY);
  });
  it('renders safely when storage is blocked', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('Storage blocked'); } });
    expect(renderToString(<DemoBanner />)).toContain('Nothing is charged.');
  });
  it('renders without browser storage', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(renderToString(<DemoBanner />)).toContain('Nothing is charged.');
  });
});
