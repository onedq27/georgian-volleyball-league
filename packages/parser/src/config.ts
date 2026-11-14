import type { Competition } from './types';

export interface DiscoveryConfig {
  /** Competition ids known to hold data. New ones are found by probing above the highest. */
  knownIds: number[];
  /** How many ids above the highest known one are checked for a newly created competition. */
  probeAhead: number;
  /** Manual corrections for when a page title does not say the season or gender. */
  overrides: Record<number, Partial<Pick<Competition, 'name' | 'season' | 'gender'>>>;
}

export const DISCOVERY: DiscoveryConfig = {
  // Id 1 is the federation's "TEST Competition" and is left out on purpose.
  knownIds: [15, 16, 13, 12, 11, 9, 6, 5],
  probeAhead: 4,
  overrides: {},
};

const GENDER_ORDER = { men: 0, women: 1, unknown: 2 } as const;

/** Newest season first, men before women, newer id first; competitions without a season last. */
export function sortCompetitions<T extends Pick<Competition, 'id' | 'season' | 'gender'>>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    if (a.season !== b.season) {
      if (a.season === null) return 1;
      if (b.season === null) return -1;
      return a.season < b.season ? 1 : -1;
    }
    if (a.gender !== b.gender) return GENDER_ORDER[a.gender] - GENDER_ORDER[b.gender];
    return b.id - a.id;
  });
}
