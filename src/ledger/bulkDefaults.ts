// Sample buy rates for collections and bulk. The shop replaces these with its own buylist.
// Numbers are in the range of buylists other shops publish (Nov 2026); they are not Card Depot 412's policy.
import type { BuyRates } from './types';

export function sampleBuyRates(): BuyRates {
  return {
    sample: true,
    hitLineCents: 200,
    hitCashPct: 60,
    hitCreditPct: 70,
    costMethod: 'market_value',
    tiers: {
      'pkm-common': { id: 'pkm-common', game: 'Pokémon', label: 'Commons and uncommons', unit: 'per_1000', cashCents: 800, creditCents: 1200, binPriceCents: 10, active: true },
      'pkm-holo': { id: 'pkm-holo', game: 'Pokémon', label: 'Holos and reverse holos', unit: 'per_card', cashCents: 2, creditCents: 3, binPriceCents: 25, active: true },
      'pkm-ultra': { id: 'pkm-ultra', game: 'Pokémon', label: 'ex, V, GX and full art under the hit line', unit: 'per_card', cashCents: 10, creditCents: 15, binPriceCents: 100, active: true },
      'mtg-common': { id: 'mtg-common', game: 'Magic', label: 'Commons and uncommons', unit: 'per_1000', cashCents: 500, creditCents: 700, binPriceCents: 10, active: true },
      'sports-base': { id: 'sports-base', game: 'Sports', label: 'Base cards', unit: 'per_1000', cashCents: 300, creditCents: 500, binPriceCents: 10, active: true },
    },
  };
}
