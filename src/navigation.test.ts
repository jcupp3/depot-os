import { describe, expect, it } from 'vitest';
import { parseRoute, routeHash, type Route, type Section } from './navigation';
import type { ShopTab } from './shop/storeInfo';

describe('screen URLs', () => {
  it.each<ShopTab>(['home', 'sealed', 'singles', 'drops', 'sell', 'events', 'lounge'])(
    'reopens the %s shop screen',
    (tab) => {
      const route: Route = { mode: 'shelf', tab };
      expect(parseRoute(routeHash(route))).toEqual(route);
    },
  );

  it.each<Section>(['today', 'assist', 'sell', 'stock', 'singles', 'drops', 'orders', 'shows', 'people', 'events', 'holds', 'close', 'more'])(
    'reopens the %s back-office screen',
    (section) => {
      const route: Route = { mode: 'office', nav: { section } };
      expect(parseRoute(routeHash(route))).toEqual(route);
    },
  );

  it('opens the same Today screen through either office entry', () => {
    expect(parseRoute('#/office/today')).toEqual(parseRoute('#/office'));
    expect(parseRoute('#/office')).toEqual({ mode: 'office', nav: { section: 'today' } });
  });

  it.each(['close', 'books', 'tax', 'history', 'import', 'till', 'staff'])('reopens the %s staff tab', (sub) => {
    const route: Route = { mode: 'office', nav: { section: 'close', sub } };
    expect(parseRoute(routeHash(route))).toEqual(route);
  });

  it.each(['today', 'lounge', 'all', 'members', 'renew', 'messages', 'auto', 'program'])(
    'retains the %s customer tab in shared links',
    (sub) => {
      const route: Route = { mode: 'office', nav: { section: 'people', sub } };
      expect(parseRoute(routeHash(route))).toEqual(route);
    },
  );

  it('uses the short Trades link for both the Singles tab and the Today shortcut', () => {
    const route: Route = { mode: 'office', nav: { section: 'singles', sub: 'trades' } };
    expect(routeHash(route)).toBe('#/office/trades');
    expect(parseRoute('#/office/trades')).toEqual(route);
    expect(parseRoute('#/office/singles/trades')).toEqual(route);
  });

  it('keeps item, customer and show shortcuts across a refresh, including reserved characters in an ID', () => {
    for (const nav of [
      { section: 'stock', sub: 'receive', pid: 'set/a #1+&?' },
      { section: 'shows', pid: 'Friday show' },
      { section: 'people', sub: 'members', pid: 'sample/member+1' },
    ] as const) {
      const route: Route = { mode: 'office', nav };
      expect(parseRoute(routeHash(route))).toEqual(route);
    }
  });

  it('falls back to an existing screen for empty and unrecognized links', () => {
    for (const hash of ['', '#/unknown', '#/shop/missing', '#/shop/toString']) {
      expect(parseRoute(hash)).toEqual({ mode: 'shelf', tab: 'home' });
    }
    for (const hash of ['#/office/missing', '#/office/__proto__']) {
      expect(parseRoute(hash)).toEqual({ mode: 'office', nav: { section: 'today' } });
    }
    expect(parseRoute('#/office/singles/missing')).toEqual({ mode: 'office', nav: { section: 'singles' } });
  });
});
