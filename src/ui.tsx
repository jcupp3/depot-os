import type { ReactNode } from 'react';
import { artFor } from './catalog';
import { ProductArt } from './art';
import { fmt, SHOP_TZ, shopClock } from './ledger';
import type { Channel, LedgerState, Order, Product } from './ledger';

export type Run = (fn: (s: LedgerState) => LedgerState, ok?: string) => boolean;

export interface ViewProps {
  s: LedgerState;
  run: Run;
}

export const money = fmt;
export const now = () => new Date().toISOString();

export const CH_LABEL: Record<Channel, string> = { counter: 'Counter', web: 'The Shelf', whatnot: 'Whatnot' };

export const MEMBER_PCT = 10;
export const memberPrice = (cents: number) => Math.round(cents * (1 - MEMBER_PCT / 100));
/** Card fee used in the demo until North's report says otherwise: 2.9% + 30¢. */
export const testFee = (cents: number) => Math.round(cents * 0.029) + 30;

export function Art({ p, size = 160 }: { p: Product; size?: number }) {
  return <ProductArt art={artFor(p.sku, p.name, p.category, { kind: p.kind, card: p.card })} size={size} />;
}

export function bySku(s: LedgerState, sku: string): Product | undefined {
  return Object.values(s.products).find((p) => p.sku === sku);
}

export function Money({ c, strong }: { c: number; strong?: boolean }) {
  return <span className="num" style={strong ? { fontWeight: 700 } : undefined}>{fmt(c)}</span>;
}

export function Pill({ tone, children }: { tone?: 'good' | 'warn' | 'bad' | 'info' | 'gold'; children: ReactNode }) {
  return <span className={`pill ${tone ?? ''}`}>{children}</span>;
}

// Dates and times show on the shop's clock in Pittsburgh, whoever is looking and wherever their device is set.
export function fmtDate(iso: string) {
  if (iso.length === 10) return new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
  return new Date(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: SHOP_TZ });
}
export function fmtTime(iso: string) {
  return new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: SHOP_TZ });
}

export function fmtClock(iso: string) {
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: SHOP_TZ });
}

/** Card Depot 412 hours from its Instagram: closed Tuesday. */
export const HOURS: Record<number, [number, number] | null> = {
  0: [13, 19],
  1: [16, 21],
  2: null,
  3: [16, 21],
  4: [16, 21],
  5: [16, 21],
  6: [12, 18],
};
export const h12 = (h: number) => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'AM' : 'PM'}`;

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function pickupLine(d = new Date()): string {
  const { weekday, hour } = shopClock(d);
  const today = HOURS[weekday];
  if (today && hour < today[1]) {
    return hour < today[0] ? `Pickup opens today at ${h12(today[0])}` : `Open now until ${h12(today[1])}`;
  }
  for (let i = 1; i <= 7; i++) {
    const wd = (weekday + i) % 7;
    const h = HOURS[wd];
    if (h) return `Next pickup ${WEEKDAYS[wd]} from ${h12(h[0])}`;
  }
  return '';
}

export const orderLabel = (o: Order) => {
  if (o.status === 'cancelled') return <Pill tone="bad">Cancelled</Pill>;
  if (o.status === 'awaiting_payment') return o.layawayId ? <Pill tone="info">On layaway</Pill> : <Pill tone="warn">Waiting for card</Pill>;
  switch (o.fulfillmentStatus) {
    case 'preparing':
      return <Pill tone="warn">Pull for pickup</Pill>;
    case 'ready':
      return <Pill tone="info">Ready for pickup</Pill>;
    case 'picked_up':
      return <Pill tone="good">Picked up</Pill>;
    case 'to_pack':
      return <Pill tone="warn">To pack</Pill>;
    case 'shipped':
      return <Pill tone="good">Shipped</Pill>;
    default:
      return <Pill tone="good">Paid</Pill>;
  }
};
