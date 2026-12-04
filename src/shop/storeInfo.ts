// Card Depot 412's public facts, in one place so the site, SEO tags and footer agree.
import { HOURS, h12 } from '../ui';
import { shopClock } from '../ledger';

export const STORE = {
  name: 'Card Depot 412',
  instagram: 'carddepot412',
  whatnot: ['@carddepot412', '@fiasco.cards'],
  /** Not confirmed yet. Fill these in only once the shop gives its real street, zip and phone. */
  address: null as null | { street: string; city: string; region: string; zip: string },
  phone: null as null | string,
  /** Hours come from the shop's Instagram until the shop confirms them. */
  hoursConfirmed: false,
};

export const ADDRESS_TEXT = 'Address coming soon';
export const PHONE_TEXT = 'Phone coming soon';
export const addressLine = () => (STORE.address ? `${STORE.address.street}, ${STORE.address.city}, ${STORE.address.region} ${STORE.address.zip}` : ADDRESS_TEXT);

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Hours as rows, Monday first, for the Visit us panel. */
export function hoursRows(at = new Date()): { day: string; hours: string; today: boolean }[] {
  const today = shopClock(at).weekday;
  return [1, 2, 3, 4, 5, 6, 0].map((d) => {
    const h = HOURS[d];
    return { day: DAYS[d], hours: h ? `${h12(h[0])} to ${h12(h[1])}` : 'Closed', today: d === today };
  });
}

/** schema.org Store data for search engines. Address, phone and hours go in only once the shop confirms them. */
export function storeJsonLd() {
  const pad = (h: number) => `${String(h).padStart(2, '0')}:00`;
  const out: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Store',
    name: STORE.name,
    description: 'Pokémon, sports and TCG sealed product, singles and graded slabs, with online pickup and a members lounge.',
  };
  if (STORE.address) {
    const a = STORE.address;
    out.address = { '@type': 'PostalAddress', streetAddress: a.street, addressLocality: a.city, addressRegion: a.region, postalCode: a.zip, addressCountry: 'US' };
  }
  if (STORE.phone) out.telephone = STORE.phone;
  if (STORE.hoursConfirmed) {
    out.openingHoursSpecification = Object.entries(HOURS)
      .filter(([, h]) => h)
      .map(([d, h]) => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: DAYS[Number(d)], opens: pad(h![0]), closes: pad(h![1]) }));
  }
  return out;
}

export type ShopTab = 'home' | 'sealed' | 'singles' | 'drops' | 'sell' | 'events' | 'lounge';

export const TAB_TITLES: Record<ShopTab, string> = {
  home: 'Card Depot 412 | Pokémon, sports cards and graded slabs',
  sealed: 'Sealed boxes and packs for pickup | Card Depot 412',
  singles: 'Singles and graded slabs | Card Depot 412',
  drops: 'Drops, restocks and release dates | Card Depot 412',
  sell: 'Sell or trade your cards | Card Depot 412',
  events: 'Live shows and events | Card Depot 412',
  lounge: 'Members lounge | Card Depot 412',
};

/** In-store nights. A sample schedule until the shop sets its own. */
export const WEEKLY = [
  { day: 'Wednesday', time: '6 PM', name: 'Trade night', note: 'Bring your binder. Staff can price any card on the spot.' },
  { day: 'Friday', time: '6 PM', name: 'Pack battle Friday', note: 'Everyone opens a pack. The best card wins the table. Members get first seats.' },
  { day: 'Sunday', time: '2 PM', name: 'Pokémon league', note: 'Casual play for all ages. Decks to borrow at the counter.' },
];
