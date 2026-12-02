// The starting membership program. Only what we know is filled in; the rest waits for the shop.
import type { MembershipProgram } from './types';

/** Sample discount and points used until the shop gives its real numbers. Marked as samples everywhere they show. */
export const SAMPLE_SEALED_PCT = 10;
export const SAMPLE_POINTS_PER_DOLLAR = 1;

export function startingProgram(): MembershipProgram {
  return {
    name: null,
    howToJoin: null,
    rewardPoints: null,
    rewardCents: null,
    confirmedByShop: false,
    plans: {
      'pln-lounge': {
        id: 'pln-lounge',
        name: 'Lounge member',
        priceCents: null,
        billing: null,
        sealedPct: SAMPLE_SEALED_PCT,
        singlesPct: null,
        pointsPerDollar: SAMPLE_POINTS_PER_DOLLAR,
        earlyAccessHours: null,
        loungeAccess: true,
        memberEvents: null,
        perks: [],
        active: true,
        sampleFields: ['sealedPct', 'pointsPerDollar'],
      },
    },
    sources: [
      { field: 'Program', text: 'The shop already runs a membership of some kind.', source: 'Jeff, Nov 24', checkedAt: '2026-11-24' },
      { field: 'Lounge', text: 'The shop has a members lounge.', source: "Jeff's notes on the shop, Nov 23", checkedAt: '2026-11-23' },
      { field: 'Events', text: 'Whatnot profile says "Weekly breaks & singles shows". Nothing about members there.', source: 'whatnot.com/user/carddepot412', checkedAt: '2026-11-24' },
      { field: 'Instagram', text: 'Not checked: Instagram asks for a sign-in to see the profile.', source: 'instagram.com/carddepot412', checkedAt: '2026-11-24' },
    ],
  };
}
