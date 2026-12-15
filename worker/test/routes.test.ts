import { describe, expect, it } from 'vitest';
import { APP_ORIGIN, fixtureFor, harness } from './helpers';

describe('data routes', () => {
  it('serves the competition', async () => {
    const { get } = harness();
    const res = await get('/api/c/15');
    expect(res.data).toMatchObject({ id: 15, gender: 'men', season: '2026/27', status: 'current' });
    expect(res.stale).toBe(false);
  });

  it('serves standings, matches and teams', async () => {
    const { get } = harness();
    expect((await get('/api/c/15/standings')).data.rows).toHaveLength(10);
    expect((await get('/api/c/15/matches')).data).toHaveLength(23);
    const teams = (await get('/api/c/15/teams')).data;
    expect(teams).toHaveLength(10);
    expect(teams[0]).toMatchObject({ id: 66, name: 'Batumi M' });
  });

  it('uses the first phase when no pid is given and the given pid otherwise', async () => {
    const { get, calls } = harness();
    await get('/api/c/15/matches');
    expect(calls.some((u) => u.includes('CompetitionMatches.aspx?ID=15&PID=23'))).toBe(true);
    await get('/api/c/15/matches?pid=23');
    expect(calls.filter((u) => u.includes('CompetitionMatches.aspx?ID=15&PID=23'))).toHaveLength(1);
  });

  it('serves a team, a player and a match', async () => {
    const { get } = harness();
    expect((await get('/api/c/15/team/66')).data.roster).toHaveLength(14);
    expect((await get('/api/c/15/player/66/1008')).data.name).toBe('Abuseridze Abuser');
    const match = (await get('/api/c/15/match/386?cid=22&pid=23')).data;
    expect(match).toMatchObject({ id: 386, homeSets: 3, awaySets: 1 });
    expect(match.sets).toHaveLength(4);
  });

  it('builds the player list from every team roster, tagged with the team', async () => {
    const { get } = harness();
    const players = (await get('/api/c/15/players')).data;
    expect(players).toHaveLength(140); // fixture serves the same 14-player roster for all 10 teams
    expect(players[0]).toMatchObject({ teamId: 66, teamName: 'Batumi M', name: 'Abuseridze Abuser' });
    expect(players[139].teamId).toBe(75);
  });

  it('reports no live matches when none is in progress', async () => {
    const { get } = harness();
    expect((await get('/api/c/15/live')).data).toEqual([]);
  });

  it('follows a match that should be under way and reports its score from the match page', async () => {
    const { get, advance, calls } = harness();
    advance(21.5 * 3600_000); // 2026-11-15 13:30 in Tbilisi: match 394 was due at 13:00
    const live = (await get('/api/c/15/live')).data;
    expect(live).toEqual([
      {
        matchId: 394, status: 'finished', homeSets: 3, awaySets: 1, currentSet: null,
        sets: [{ home: 25, away: 16 }, { home: 25, away: 20 }, { home: 19, away: 25 }, { home: 25, away: 14 }],
      },
    ]);
    expect(calls.filter((u) => u.includes('MatchStatistics.aspx'))).toHaveLength(1);
  });

  it('prefers the live hub: one hub call for all matches under way, no match pages', async () => {
    const asked: number[][] = [];
    const { get, advance, calls } = harness({
      liveScores: async (ids) => {
        asked.push(ids);
        return [
          { matchId: 394, status: 'live', homeSets: 1, awaySets: 0, sets: [{ home: 25, away: 22 }, { home: 7, away: 9 }], currentSet: 2 },
        ];
      },
    });
    advance(21.5 * 3600_000);
    const first = await get('/api/c/15/live');
    expect(first.data).toEqual([
      { matchId: 394, status: 'live', homeSets: 1, awaySets: 0, sets: [{ home: 25, away: 22 }, { home: 7, away: 9 }], currentSet: 2 },
    ]);
    expect(asked).toEqual([[394]]);
    expect(calls.some((u) => u.includes('MatchStatistics.aspx'))).toBe(false);
    advance(10_000);
    await get('/api/c/15/live');
    expect(asked).toHaveLength(1); // within 20 s the hub is not asked again
    advance(15_000);
    await get('/api/c/15/live');
    expect(asked).toHaveLength(2);
  });

  it('leaves out matches the hub still reports as not started', async () => {
    const { get, advance } = harness({
      liveScores: async () => [{ matchId: 394, status: 'scheduled', homeSets: 0, awaySets: 0, sets: [], currentSet: null }],
    });
    advance(21.5 * 3600_000);
    expect((await get('/api/c/15/live')).data).toEqual([]);
  });

  it('falls back to the match pages when the hub is unavailable', async () => {
    const { get, advance, calls } = harness({
      liveScores: async () => {
        throw new Error('hub down');
      },
    });
    advance(21.5 * 3600_000);
    const live = (await get('/api/c/15/live')).data;
    expect(live).toHaveLength(1);
    expect(live[0]).toMatchObject({ matchId: 394, status: 'finished' });
    expect(calls.filter((u) => u.includes('MatchStatistics.aspx'))).toHaveLength(1);
  });

  it('does not ask the hub when no match is due', async () => {
    let asked = 0;
    const { get } = harness({ liveScores: async () => (asked++, []) });
    expect((await get('/api/c/15/live')).data).toEqual([]);
    expect(asked).toBe(0);
  });

  it('does not refetch upstream within the ttl, whatever the number of requests', async () => {
    const { get, calls } = harness();
    await get('/api/c/15/standings');
    const before = calls.length;
    await Promise.all([get('/api/c/15/standings'), get('/api/c/15/standings'), get('/api/c/15/standings')]);
    expect(calls.length).toBe(before);
  });
});

describe('set scores in match lists', () => {
  const hub = (log: number[][]) => async (ids: number[]) => {
    log.push(ids);
    return ids.map((matchId) => ({
      matchId, status: 'finished' as const, homeSets: 3, awaySets: 0, currentSet: null,
      sets: [{ home: 25, away: 20 }, { home: 25, away: 21 }, { home: 25, away: 22 }],
    }));
  };

  it('adds the set scores of finished matches from the hub, in one call', async () => {
    const log: number[][] = [];
    const { get } = harness({ liveScores: hub(log) });
    const list = (await get('/api/c/15/matches')).data;
    expect(list.find((m: any) => m.id === 386).sets).toHaveLength(3);
    expect(list.filter((m: any) => m.sets.length > 0)).toHaveLength(8);
    expect(list.find((m: any) => m.id === 408).sets).toEqual([]);
    expect(log).toHaveLength(1);
    expect(log[0]).toHaveLength(8);
  });

  it('remembers finished set scores instead of asking the hub on every refresh', async () => {
    const log: number[][] = [];
    const { get, advance } = harness({ liveScores: hub(log) });
    await get('/api/c/15/matches');
    advance(3600_000);
    const list = (await get('/api/c/15/matches')).data;
    expect(list.find((m: any) => m.id === 386).sets).toHaveLength(3);
    expect(log).toHaveLength(1);
  });

  it('still serves the list, without set scores, when the hub is down', async () => {
    const { get } = harness({
      liveScores: async () => {
        throw new Error('hub down');
      },
    });
    const res = await get('/api/c/15/matches');
    expect(res.data).toHaveLength(23);
    expect(res.data.find((m: any) => m.id === 386)).toMatchObject({ homeSets: 3, awaySets: 1, sets: [] });
  });

  it('retries matches the hub did not know only every six hours', async () => {
    const log: number[][] = [];
    const { get, advance } = harness({
      liveScores: async (ids) => {
        log.push(ids);
        return [];
      },
    });
    await get('/api/c/15/matches');
    advance(60_000);
    await get('/api/c/15/matches');
    expect(log).toHaveLength(1);
    advance(5 * 60_000);
    await get('/api/c/15/matches');
    expect(log).toHaveLength(1);
    advance(6 * 3600_000);
    await get('/api/c/15/matches');
    expect(log).toHaveLength(2);
  });
});

describe('stale partial scores', () => {
  it('does not show a long-past match with a partial score as live', async () => {
    const { get } = harness({
      fetchPage: async (url) =>
        fixtureFor(url)!
          .replace(/(ctrl0_HF_WonSetHome" value=")3/, '$11')
          .replace(/(ctrl0_HF_WonSetGuest" value=")1/, '$10'),
    });
    const m = (await get('/api/c/15/matches')).data.find((x: any) => x.id === 386);
    expect(m).toMatchObject({ status: 'finished', homeSets: 1, awaySets: 0 }); // played 2026-11-07, today is 11-14
    expect((await get('/api/c/15/live')).data).toEqual([]);
  });
});

describe('ids that do not belong to the competition', () => {
  it.each([
    '/api/c/15/team/999',
    '/api/c/15/player/999/1008',
    '/api/c/15/matches?pid=99',
    '/api/c/15/standings?pid=99',
    '/api/c/15/match/999999',
  ])('answers 404 for %s without fetching that page', async (path) => {
    const { raw, calls } = harness();
    const res = await raw(path);
    expect(res.status).toBe(404);
    expect(calls.some((u) => /TeamID=999|PlayerDetails|PID=99|mID=999999/.test(u))).toBe(false);
  });
});

describe('a match that has just ended', () => {
  it('stays in the live answer as finished so open screens get the final score', async () => {
    const asked: number[][] = [];
    const { get } = harness({
      start: '2026-11-07T11:30:00Z', // 15:30 in Tbilisi; match 386 started at 14:00 and is finished upstream
      liveScores: async (ids) => {
        asked.push(ids);
        return ids.map((matchId) => ({ matchId, status: 'finished' as const, homeSets: 3, awaySets: 1, sets: [], currentSet: null }));
      },
    });
    const live = (await get('/api/c/15/live')).data;
    expect(live.map((l: any) => l.matchId)).toContain(386);
    expect(live.find((l: any) => l.matchId === 386).status).toBe('finished');
  });

  it('is dropped from the live answer five hours after its start', async () => {
    const { get } = harness({ start: '2026-11-07T19:30:00Z', liveScores: async () => [] }); // 23:30 in Tbilisi
    expect((await get('/api/c/15/live')).data).toEqual([]);
  });
});

describe('pages that are not what they should be', () => {
  const maintenance = `<html><body>${'Site under maintenance. '.repeat(400)}</body></html>`;

  it('treats a 200 page that is not a competition page as an outage: stale data, not empty data', async () => {
    let down = false;
    const { get, advance } = harness({ fetchPage: async (url) => (down ? maintenance : fixtureFor(url)!) });
    const first = await get('/api/c/15/standings');
    down = true;
    advance(10 * 60_000);
    const second = await get('/api/c/15/standings');
    expect(second.stale).toBe(true);
    expect(second.data.rows).toHaveLength(10);
    expect(second.fetchedAt).toBe(first.fetchedAt);
  });

  it('answers 502, not "no such competition", when such a page arrives with nothing cached', async () => {
    const { raw } = harness({ fetchPage: async () => maintenance });
    expect((await raw('/api/c/15')).status).toBe(502);
    expect((await raw('/api/c/15/standings')).status).toBe(502);
  });

  it('does not replace a filled table or list with an empty one', async () => {
    let emptied = false;
    const { get, advance } = harness({
      fetchPage: async (url) => {
        const body = fixtureFor(url)!;
        // a real competition page whose content block is missing
        return emptied ? body.replace(/id="TeamLogo"/g, 'id="x"').replace(/_MatchRow"/g, '_Row"').replace(/TeamID=/g, 'T=') : body;
      },
    });
    await get('/api/c/15/standings');
    await get('/api/c/15/matches');
    await get('/api/c/15');
    emptied = true;
    advance(2 * 3600_000);
    expect((await get('/api/c/15/standings')).data.rows).toHaveLength(10);
    expect((await get('/api/c/15/matches')).data).toHaveLength(23);
    const comp = await get('/api/c/15');
    expect(comp.data.id).toBe(15);
    expect(comp.stale).toBe(true);
  });
});

describe('failure handling', () => {
  it('serves the last good data marked stale when upstream goes down', async () => {
    const { get, state, advance } = harness();
    const first = await get('/api/c/15/standings');
    state.failing = true;
    advance(10 * 60_000);
    const second = await get('/api/c/15/standings');
    expect(second.stale).toBe(true);
    expect(second.fetchedAt).toBe(first.fetchedAt);
    expect(second.data.rows).toHaveLength(10);
  });

  it('answers 502 when upstream is down and nothing is cached', async () => {
    const { raw, state } = harness();
    state.failing = true;
    const res = await raw('/api/c/15/standings');
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'upstream_unavailable' });
  });

  it('answers 404 for a competition without teams', async () => {
    const { raw } = harness();
    const res = await raw('/api/c/2');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_found' });
  });
});

describe('request validation', () => {
  it.each([
    '/api/c/abc/matches',
    '/api/c/15/team/66;drop',
    '/api/c/1234567/standings',
    '/api/c/15/matches?pid=1x',
    '/api/c/15/match/386?cid=a',
    '/api/c/15/player/66/-1',
  ])('rejects %s with 400', async (path) => {
    const { raw, calls } = harness();
    const res = await raw(path);
    expect(res.status).toBe(400);
    expect(calls).toEqual([]);
  });

  it('answers 404 for unknown paths without touching upstream', async () => {
    const { raw, calls } = harness();
    expect((await raw('/api/anything-else')).status).toBe(404);
    expect((await raw('/https://example.com/')).status).toBe(404);
    expect(calls).toEqual([]);
  });

  it('answers 429 when the rate limiter refuses the client', async () => {
    const { raw, calls } = harness({ rateLimit: async () => false });
    expect((await raw('/api/c/15/standings')).status).toBe(429);
    expect(calls).toEqual([]);
  });
});

describe('cors', () => {
  it('allows the app origin and local development only', async () => {
    const { raw } = harness();
    const ok = await raw('/api/c/15/standings');
    expect(ok.headers.get('access-control-allow-origin')).toBe(APP_ORIGIN);
    const dev = await raw('/api/c/15/standings', { Origin: 'http://localhost:5173' });
    expect(dev.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
    const evil = await raw('/api/c/15/standings', { Origin: 'https://evil.example' });
    expect(evil.headers.get('access-control-allow-origin')).toBeNull();
  });
});

describe('pages that rarely change are not waited for', () => {
  /** Upstream where pages matching `slow` stop answering once `hold` is set, until `release()`. */
  function slowUpstream(slow: string) {
    const gate = { hold: false, release: () => {} };
    const opened = new Promise<void>((r) => (gate.release = r));
    const calls: string[] = [];
    const fetchPage = async (url: string) => {
      calls.push(url);
      if (gate.hold && url.includes(slow)) await opened;
      return fixtureFor(url)!;
    };
    return { gate, calls, fetchPage };
  }

  it('serves fresh standings without waiting for the hour-old competition page', async () => {
    const up = slowUpstream('CompetitionHome.aspx');
    const { get, advance, settle } = harness({ fetchPage: up.fetchPage });
    await get('/api/c/15/standings');
    advance(61 * 60_000);
    up.gate.hold = true;
    const res = await get('/api/c/15/standings'); // would hang here if it waited for the competition page
    expect(Date.parse(res.fetchedAt)).toBe(Date.parse('2026-11-14T12:00:00Z') + 61 * 60_000);
    expect(up.calls.filter((u) => u.includes('CompetitionStandings.aspx'))).toHaveLength(2);
    up.gate.release();
    await settle();
    expect(up.calls.filter((u) => u.includes('CompetitionHome.aspx'))).toHaveLength(2);
  });

  it('never answers with an expired matches list', async () => {
    const { get, calls, advance } = harness();
    await get('/api/c/15/matches');
    advance(31_000);
    const before = calls.length;
    const res = await get('/api/c/15/matches');
    expect(calls.slice(before).filter((u) => u.includes('CompetitionMatches.aspx'))).toHaveLength(1);
    expect(Date.parse(res.fetchedAt)).toBe(Date.parse('2026-11-14T12:00:00Z') + 31_000);
  });

  it('serves the players list from hour-old team pages at once and re-reads them afterwards', async () => {
    const up = slowUpstream('CompetitionTeamDetails.aspx');
    const { get, advance, settle } = harness({ fetchPage: up.fetchPage });
    const first = await get('/api/c/15/players');
    advance(2 * 3600_000);
    up.gate.hold = true;
    const second = await get('/api/c/15/players');
    expect(second.data).toEqual(first.data);
    up.gate.release();
    const teamPages = up.calls.filter((u) => u.includes('CompetitionTeamDetails.aspx')).length;
    await settle();
    advance(1000);
    await get('/api/c/15/players');
    expect(up.calls.filter((u) => u.includes('CompetitionTeamDetails.aspx'))).toHaveLength(teamPages);
  });
});

describe('rally-by-rally score of a set', () => {
  const points = [{ home: 1, away: 0 }, { home: 1, away: 1 }];

  it('comes from the hub and is kept for a finished match', async () => {
    const asked: [number, number][] = [];
    const { get, advance } = harness({ setPoints: async (mId, set) => (asked.push([mId, set]), points) });
    expect((await get('/api/c/15/match/386/set/1')).data).toEqual(points);
    advance(3_600_000);
    expect((await get('/api/c/15/match/386/set/1')).data).toEqual(points);
    expect(asked).toEqual([[386, 1]]);
  });

  it('asks again later when the hub had nothing', async () => {
    let n = 0;
    const { get, advance } = harness({ setPoints: async () => (n++, []) });
    await get('/api/c/15/match/386/set/2');
    advance(2 * 3_600_000);
    await get('/api/c/15/match/386/set/2');
    expect(n).toBe(2);
  });

  it.each([
    ['/api/c/15/match/386/set/0', 400],
    ['/api/c/15/match/386/set/6', 400],
    ['/api/c/15/match/386/set/x', 400],
    ['/api/c/15/match/999999/set/1', 404],
  ])('answers %s with %i without asking the hub', async (path, status) => {
    let n = 0;
    const { raw } = harness({ setPoints: async () => (n++, points) });
    expect((await raw(path)).status).toBe(status);
    expect(n).toBe(0);
  });
});
