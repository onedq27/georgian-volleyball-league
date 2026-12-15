import type { LiveMatch, MatchStatus, SetScore } from './types';

type Row = Record<string, unknown>;
const n = (row: Row, key: string): number => (typeof row[key] === 'number' ? (row[key] as number) : 0);

/**
 * Reads the answer of the upstream live hub method `getLiveScoreListData_From_ES`
 * (`{ R: [...] }`). Hub status: 0 = not started, 1 = in progress, 2 = finished.
 */
export function parseHubScores(payload: unknown): LiveMatch[] {
  const rows = (payload as { R?: unknown } | null)?.R;
  if (!Array.isArray(rows)) return [];
  const out: LiveMatch[] = [];
  for (const raw of rows) {
    if (raw === null || typeof raw !== 'object') continue;
    const row = raw as Row;
    const matchId = n(row, 'ChampionshipMatchID');
    if (matchId <= 0) continue; // the hub answers unknown ids with an all-zero placeholder

    const sets: SetScore[] = [];
    for (let i = 1; i <= 5; i++) {
      const home = n(row, `Set${i}Home`);
      const away = n(row, `Set${i}Guest`);
      if (home + away > 0) sets.push({ home, away });
    }
    if (row.GoldenSetPlayed === true) sets.push({ home: n(row, 'GoldenSetHome'), away: n(row, 'GoldenSetGuest') });

    const homeSets = n(row, 'WonSetHome');
    const awaySets = n(row, 'WonSetGuest');
    const hub = n(row, 'Status');
    const status: MatchStatus =
      hub === 2 ? 'finished' : hub === 1 || sets.length > 0 || homeSets + awaySets > 0 ? 'live' : 'scheduled';

    out.push({
      matchId,
      status,
      homeSets,
      awaySets,
      sets,
      currentSet: status === 'live' ? Math.max(sets.length, 1) : null,
    });
  }
  return out;
}

/**
 * Reads the answer of the hub method `getPlayByPlayData` for one set: the score after every
 * rally, in order. Rows that do not change the score (time-outs, substitutions) are dropped.
 */
export function parseHubPoints(payload: unknown): SetScore[] {
  const rows = (payload as { R?: unknown } | null)?.R;
  if (!Array.isArray(rows)) return [];
  const out: SetScore[] = [];
  let home = 0;
  let away = 0;
  for (const raw of rows) {
    if (raw === null || typeof raw !== 'object') continue;
    const h = n(raw as Row, 'HP');
    const a = n(raw as Row, 'GP');
    if (h === home && a === away) continue;
    if (h < home || a < away) continue; // out-of-order row: never step the score back
    home = h;
    away = a;
    out.push({ home, away });
  }
  return out;
}
