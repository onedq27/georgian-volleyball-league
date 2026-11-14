import type { Match } from './types';

const DAY = 86_400_000;
const day = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);

/**
 * A competition is current while it still has fixtures to play, and for 30 days after its
 * last dated match. Fixtures still unplayed two weeks after their date are treated as abandoned,
 * and so are undated fixtures of a competition whose dated matches are all old.
 */
export function classifyStatus(matches: Match[], today: string): 'current' | 'archive' {
  const now = day(today);
  let undatedFixture = false;
  let dated = false;
  for (const m of matches) {
    if (m.status === 'live') return 'current';
    if (m.dateTime === null) {
      if (m.status === 'scheduled') undatedFixture = true;
      continue;
    }
    dated = true;
    const age = now - day(m.dateTime);
    if (m.status === 'scheduled' ? age <= 14 * DAY : age <= 30 * DAY) return 'current';
  }
  // Fixtures without a date only count for a competition that has not started yet.
  return undatedFixture && !dated ? 'current' : 'archive';
}

/** Season label from the earliest dated match: August onwards starts a new season. */
export function seasonFromMatches(matches: Match[]): string | null {
  const dates = matches.map((m) => m.dateTime).filter((d): d is string => d !== null).sort();
  if (dates.length === 0) return null;
  const year = Number(dates[0].slice(0, 4));
  const month = Number(dates[0].slice(5, 7));
  const start = month >= 8 ? year : year - 1;
  return `${start}/${String((start + 1) % 100).padStart(2, '0')}`;
}

/**
 * A partial score on a match from two or more days ago is not a match in progress: the
 * federation simply never completed the entry. Such matches are shown as finished with the
 * score that was entered.
 */
export function settleStaleLive(matches: Match[], today: string): Match[] {
  const now = day(today);
  return matches.map((m) =>
    m.status === 'live' && m.dateTime !== null && now - day(m.dateTime) >= 2 * DAY ? { ...m, status: 'finished' } : m,
  );
}
