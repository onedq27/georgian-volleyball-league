import { describe, expect, it } from 'vitest';
import { classifyStatus, seasonFromMatches, settleStaleLive } from '../src';
import type { Match } from '../src';

const match = (dateTime: string | null, status: Match['status']): Match => ({
  id: 1, key: 'm1', competitionId: 1, cid: null, pid: 1, round: null, dateTime, venue: null,
  home: { id: 1, name: 'A', logoUrl: null }, away: { id: 2, name: 'B', logoUrl: null },
  homeSets: status === 'scheduled' ? null : 3, awaySets: status === 'scheduled' ? null : 0, sets: [], status,
});

describe('classifyStatus', () => {
  const today = '2026-11-14';
  it('is current while a match is scheduled or live', () => {
    expect(classifyStatus([match('2026-12-01', 'scheduled')], today)).toBe('current');
    expect(classifyStatus([match(null, 'scheduled')], today)).toBe('current');
    expect(classifyStatus([match('2026-11-14T18:00', 'live')], today)).toBe('current');
  });
  it('stays current for 30 days after the last result', () => {
    expect(classifyStatus([match('2026-10-16T18:00', 'finished')], today)).toBe('current');
    expect(classifyStatus([match('2026-10-15T18:00', 'finished')], today)).toBe('current');
    expect(classifyStatus([match('2026-10-14T18:00', 'finished')], today)).toBe('archive');
  });
  it('does not let undated leftovers keep an old competition current', () => {
    expect(classifyStatus([match(null, 'scheduled'), match('2024-05-13T17:00', 'finished')], today)).toBe('archive');
    expect(classifyStatus([match(null, 'scheduled'), match('2026-11-08T17:00', 'finished')], today)).toBe('current');
  });
  it('is archive without matches', () => {
    expect(classifyStatus([], today)).toBe('archive');
  });
  it('treats fixtures left unplayed for more than two weeks as abandoned', () => {
    expect(classifyStatus([match('2026-10-31', 'scheduled')], today)).toBe('current');
    expect(classifyStatus([match('2026-10-30', 'scheduled')], today)).toBe('archive');
    expect(classifyStatus([match('2026-04-25T14:30', 'scheduled'), match('2026-04-22', 'finished')], today)).toBe('archive');
  });
});

describe('seasonFromMatches', () => {
  it('names an autumn-to-spring season after both years', () => {
    expect(seasonFromMatches([match('2025-11-02T14:00', 'finished'), match('2026-04-20', 'finished')])).toBe('2025/26');
  });
  it('uses the earliest match, so a spring start belongs to the season begun the year before', () => {
    expect(seasonFromMatches([match('2025-02-10', 'finished')])).toBe('2024/25');
  });
  it('is null without dated matches', () => {
    expect(seasonFromMatches([match(null, 'scheduled')])).toBeNull();
  });
});

describe('settleStaleLive', () => {
  const today = '2026-11-14';
  it('treats a partial score left on an old match as its final result', () => {
    const old = { ...match('2024-05-11T17:00', 'live'), homeSets: 1, awaySets: 0 };
    const [settled] = settleStaleLive([old], today);
    expect(settled).toMatchObject({ status: 'finished', homeSets: 1, awaySets: 0 });
    expect(classifyStatus(settleStaleLive([old], today), today)).toBe('archive');
  });
  it('leaves matches of today and yesterday, and undated ones, live', () => {
    const list = [match('2026-11-14T18:00', 'live'), match('2026-11-13T22:00', 'live'), match(null, 'live')];
    expect(settleStaleLive(list, today).map((m) => m.status)).toEqual(['live', 'live', 'live']);
    expect(settleStaleLive([match('2026-11-12T22:00', 'live')], today)[0].status).toBe('finished');
  });
  it('does not touch other matches', () => {
    const list = [match('2024-05-11', 'finished'), match('2024-05-11', 'scheduled')];
    expect(settleStaleLive(list, today)).toEqual(list);
  });
});
