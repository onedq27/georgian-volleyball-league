import { describe, expect, it } from 'vitest';
import { parseLive, parseMatchDetail } from '../src';
import { fx } from './fx';

const ctx = { matchId: 386, competitionId: 15, cid: 22, pid: 23 };

describe('parseMatchDetail', () => {
  const d = parseMatchDetail(fx('match-386.html'), ctx);

  it('reads date, venue, teams and result', () => {
    expect(d).toMatchObject({
      id: 386, key: 'm386', competitionId: 15, cid: 22, pid: 23,
      dateTime: '2026-11-07T14:00', venue: 'Arena 2 Sports Complex', city: 'Tbilisi',
      homeSets: 3, awaySets: 1, status: 'finished',
    });
    expect(d.home).toMatchObject({ id: 73, name: 'Thor M' });
    expect(d.away).toMatchObject({ id: 72, name: 'Telavi M' });
  });

  it('reads the score of every set', () => {
    expect(d.sets).toEqual([
      { home: 25, away: 16 }, { home: 25, away: 20 }, { home: 19, away: 25 }, { home: 25, away: 14 },
    ]);
  });

  it('reports that upstream has no statistics for this match', () => {
    expect(d.hasStats).toBe(false);
    expect(d.statTables).toEqual([]);
    expect(d.playByPlay).toEqual([]);
    expect(d.referees).toEqual([]);
  });

  it('reads a match in progress as live with the sets played so far', () => {
    const html = fx('match-386.html')
      .replace(/(id="Content_Main_LBL_WonSetHome"[^>]*>)3/, '$11')
      .replace(/(id="Content_Main_LB_SetsPartials"[^>]*>)[^<]*/, '$125/16 20/25 7/5');
    const live = parseMatchDetail(html, ctx);
    expect(live).toMatchObject({ homeSets: 1, awaySets: 1, status: 'live' });
    expect(live.sets).toEqual([{ home: 25, away: 16 }, { home: 20, away: 25 }, { home: 7, away: 5 }]);
  });

  it('returns a scheduled shell for a page without content', () => {
    expect(parseMatchDetail('<html></html>', ctx)).toMatchObject({
      id: 386, dateTime: null, venue: null, homeSets: null, awaySets: null, sets: [], status: 'scheduled',
    });
  });
});

describe('parseLive', () => {
  it('finds no live matches on the idle live page', () => {
    expect(parseLive(fx('live-15-empty.html'))).toEqual([]);
  });
});
