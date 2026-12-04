// What the public site is showing that staff should fix: sold-out cards on the shelf, singles with no market price, items with no description.
import { stockOf } from './ledger';
import { shopDay } from './shopTime';
import { marketFor } from './singles';
import type { LedgerState } from './types';

export function siteCheck(s: LedgerState, today = shopDay(new Date().toISOString())) {
  const live = Object.values(s.products).filter((p) => p.active && !p.ticketFor);
  const soldOutSealed = live.filter(
    (p) => p.kind === 'sealed' && !p.contains && stockOf(s, p.id).available === 0 && !(p.releaseDate && p.releaseDate > today),
  );
  const noMarket = live.filter((p) => p.kind !== 'sealed' && stockOf(s, p.id).available > 0 && !marketFor(s, p.id));
  const noDescription = live.filter((p) => p.kind === 'sealed' && !p.contains && stockOf(s, p.id).available > 0 && !p.description?.trim());
  return { soldOutSealed, noMarket, noDescription };
}
