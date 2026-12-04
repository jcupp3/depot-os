import { TAB_TITLES, type ShopTab } from './shop/storeInfo';

const officeTabs = {
  today: [], assist: [], sell: [],
  stock: ['onhand', 'receive', 'inspect'],
  singles: ['case', 'reprice', 'buy', 'lots', 'trades', 'grade', 'slabs', 'deals'],
  drops: ['incoming', 'notes', 'reports', 'alerts'],
  orders: ['pull', 'ready', 'pack', 'all'],
  shows: ['new'],
  people: ['today', 'lounge', 'all', 'members', 'renew', 'messages', 'auto', 'program'],
  events: ['new'], holds: ['gift', 'layaway', 'consign', 'policy'],
  close: ['close', 'books', 'tax', 'history', 'import', 'till', 'staff'], more: ['tour', 'proof', 'history', 'photos'],
} satisfies Record<string, string[]>;

export type Section = keyof typeof officeTabs;
export interface Nav {
  section: Section;
  sub?: string;
  pid?: string;
}
export type Route = { mode: 'shelf'; tab: ShopTab } | { mode: 'office'; nav: Nav };

function hasKey<T extends object>(table: T, key: string): key is Extract<keyof T, string> {
  return Object.prototype.hasOwnProperty.call(table, key);
}

export function parseRoute(hash: string): Route {
  const [path, query] = hash.replace(/^#/, '').split('?');
  const [, area, page = '', sub, ...extra] = path.replace(/\/+$/, '').split('/');
  if (area !== 'office') {
    const tab = area === 'shop' && !sub && hasKey(TAB_TITLES, page) ? page : 'home';
    return { mode: 'shelf', tab };
  }
  const nav: Nav = { section: 'today' };
  if (page === 'trades' && !sub) {
    return { mode: 'office', nav: { section: 'singles', sub: 'trades' } };
  }
  if (hasKey(officeTabs, page) && !extra.length) {
    nav.section = page;
    const tabs: readonly string[] = officeTabs[page];
    if (sub && tabs.includes(sub)) nav.sub = sub;
    const pid = new URLSearchParams(query).get('pid');
    if (pid && (page === 'stock' || page === 'shows' || page === 'singles' || page === 'people')) nav.pid = pid;
  }
  return { mode: 'office', nav };
}

export function routeHash(route: Route): string {
  if (route.mode === 'shelf') return route.tab === 'home' ? '#/shop' : `#/shop/${route.tab}`;
  const { section, sub, pid } = route.nav;
  if (section === 'singles' && sub === 'trades' && !pid) return '#/office/trades';
  const path = section === 'today' ? '#/office' : `#/office/${section}`;
  const query = pid ? `?${new URLSearchParams({ pid })}` : '';
  return path + (sub ? `/${sub}` : '') + query;
}
