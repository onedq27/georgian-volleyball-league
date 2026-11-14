import { describe, expect, it } from 'vitest';
import { parseHubScores } from '../src';
import { fx } from './fx';

describe('parseHubScores', () => {
  const payload = JSON.parse(fx('hub-386-387-394.json'));

  it('reads finished matches with every set played', () => {
    const [a, b] = parseHubScores(payload);
    expect(a).toEqual({
      matchId: 386, status: 'finished', homeSets: 3, awaySets: 1, currentSet: null,
      sets: [{ home: 25, away: 16 }, { home: 25, away: 20 }, { home: 19, away: 25 }, { home: 25, away: 14 }],
    });
    expect(b).toMatchObject({ matchId: 387, status: 'finished', homeSets: 1, awaySets: 3 });
    expect(b.sets).toHaveLength(4);
  });

  it('reads a match that has not started as scheduled without sets', () => {
    expect(parseHubScores(payload)[2]).toEqual({
      matchId: 394, status: 'scheduled', homeSets: 0, awaySets: 0, sets: [], currentSet: null,
    });
  });

  it('reads a match in progress with the running set', () => {
    const row = { ...payload.R[2], Status: 1, WonSetHome: 1, WonSetGuest: 0, Set1Home: 25, Set1Guest: 22, Set2Home: 7, Set2Guest: 9 };
    expect(parseHubScores({ R: [row] })).toEqual([
      {
        matchId: 394, status: 'live', homeSets: 1, awaySets: 0, currentSet: 2,
        sets: [{ home: 25, away: 22 }, { home: 7, away: 9 }],
      },
    ]);
  });

  it('treats a started match at 0:0 as live in its first set', () => {
    const row = { ...payload.R[2], Status: 1 };
    expect(parseHubScores({ R: [row] })[0]).toMatchObject({ status: 'live', currentSet: 1, sets: [] });
  });

  it('includes a played golden set', () => {
    const row = { ...payload.R[0], GoldenSetPlayed: true, GoldenSetHome: 15, GoldenSetGuest: 13 };
    expect(parseHubScores({ R: [row] })[0].sets).toHaveLength(5);
  });

  it('ignores the empty placeholder row and malformed payloads', () => {
    expect(parseHubScores({ R: [{ ChampionshipMatchID: 0, Status: 0 }] })).toEqual([]);
    expect(parseHubScores({ E: 'There was an error invoking Hub method' })).toEqual([]);
    expect(parseHubScores(null)).toEqual([]);
    expect(parseHubScores({ R: [null] })).toEqual([]);
  });
});
