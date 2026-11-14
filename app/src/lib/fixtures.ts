// Test data builders (used by tests only).
import type { Competition, Match, MatchStatus, StandingRow, TeamRef } from '@gnvf/parser';

export const team = (id: number, name: string): TeamRef => ({ id, name, logoUrl: `https://img.test/${id}.jpg` });

let seq = 1000;
export function match(over: Partial<Match> & { status?: MatchStatus } = {}): Match {
  const id = over.id === undefined ? ++seq : over.id;
  const status = over.status ?? 'scheduled';
  return {
    id,
    key: id === null ? `s-${++seq}` : `m${id}`,
    competitionId: 15, cid: 22, pid: 23, round: 'Round 1', dateTime: '2026-11-15T14:00', venue: 'Arena 2',
    home: team(66, 'Batumi M'), away: team(71, 'Kvareli M'),
    homeSets: status === 'scheduled' ? null : 3, awaySets: status === 'scheduled' ? null : 1,
    sets: [], status,
    ...over,
  };
}

export function competition(over: Partial<Competition> = {}): Competition {
  return {
    id: 15, name: 'High League Men 2026/27', season: '2026/27', gender: 'men',
    phases: [{ pid: 23, name: null }], teamIds: [66, 71], status: 'current',
    ...over,
  };
}

export function standing(rank: number, t: TeamRef, over: Partial<StandingRow> = {}): StandingRow {
  return {
    rank, team: t, points: 6, played: 2, won: 2, lost: 0, setsWon: 6, setsLost: 2, pointsWon: 189, pointsLost: 161,
    breakdown: { w30: 0, w31: 2, w32: 0, l23: 0, l13: 0, l03: 0 }, setRatio: 3, pointRatio: 1.174, penalty: null,
    ...over,
  };
}
