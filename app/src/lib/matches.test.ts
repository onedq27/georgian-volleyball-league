import { applyLive, buildCross, formatDate, formatTime, groupByRound, groupForHome, shouldPoll } from './matches';
import { match, team } from './fixtures';

describe('groupForHome', () => {
  const now = '2026-11-15T15:00';
  const list = [
    match({ id: 1, status: 'finished', dateTime: '2026-11-07T14:00' }),
    match({ id: 2, status: 'finished', dateTime: '2026-11-08T18:00' }),
    match({ id: 3, status: 'live', dateTime: '2026-11-15T14:00' }),
    match({ id: 4, status: 'scheduled', dateTime: '2026-11-15T18:00' }),
    match({ id: 5, status: 'scheduled', dateTime: '2026-11-21' }),
    match({ id: 6, status: 'scheduled', dateTime: null }),
    match({ id: 7, status: 'finished', dateTime: '2026-11-15T12:00' }),
  ];
  const g = groupForHome(list, now);

  it('puts matches in progress first', () => {
    expect(g.live.map((m) => m.id)).toEqual([3]);
  });
  it('lists the rest of today in start order, played or not', () => {
    expect(g.today.map((m) => m.id)).toEqual([7, 4]);
  });
  it('lists earlier results newest first', () => {
    expect(g.recent.map((m) => m.id)).toEqual([2, 1]);
  });
  it('lists later fixtures soonest first with undated ones last', () => {
    expect(g.upcoming.map((m) => m.id)).toEqual([5, 6]);
  });
  it('limits results and fixtures to five each', () => {
    const many = Array.from({ length: 9 }, (_, i) => match({ id: 100 + i, status: 'finished', dateTime: `2026-10-0${i + 1}T14:00` }));
    const later = Array.from({ length: 9 }, (_, i) => match({ id: 200 + i, dateTime: `2026-12-0${i + 1}T14:00` }));
    const big = groupForHome([...many, ...later], now);
    expect(big.recent).toHaveLength(5);
    expect(big.recent[0].id).toBe(108);
    expect(big.upcoming.map((m) => m.id)).toEqual([200, 201, 202, 203, 204]);
  });
});

describe('groupByRound', () => {
  it('groups by round name in first-appearance order', () => {
    const groups = groupByRound([match({ id: 1, round: 'Round 1' }), match({ id: 2, round: 'Round 2' }), match({ id: 3, round: 'Round 1' })]);
    expect(groups.map((g) => [g.label, g.matches.map((m) => m.id)])).toEqual([['Round 1', [1, 3]], ['Round 2', [2]]]);
  });
  it('splits a single long round by day so the list is browsable', () => {
    const groups = groupByRound([
      match({ id: 1, dateTime: '2026-11-07T14:00' }), match({ id: 2, dateTime: '2026-11-07T18:00' }),
      match({ id: 3, dateTime: '2026-11-08T14:00' }), match({ id: 4, dateTime: null }),
    ]);
    expect(groups.map((g) => [g.label, g.matches.map((m) => m.id)])).toEqual([
      ['7 ნოემბერი, შაბათი', [1, 2]], ['8 ნოემბერი, კვირა', [3]], ['თარიღი უცნობია', [4]],
    ]);
  });
});

describe('formatting', () => {
  it('writes dates in Georgian', () => {
    expect(formatDate('2026-11-07T14:00')).toBe('7 ნოემბერი, შაბათი');
    expect(formatDate('2026-11-29')).toBe('29 ნოემბერი, კვირა');
    expect(formatDate(null)).toBe('თარიღი უცნობია');
  });
  it('shows the time only when it is known', () => {
    expect(formatTime('2026-11-07T14:00')).toBe('14:00');
    expect(formatTime('2026-11-29')).toBeNull();
    expect(formatTime(null)).toBeNull();
  });
});

describe('shouldPoll', () => {
  const now = '2026-11-15T14:00';
  it('polls while a match is live', () => {
    expect(shouldPoll([match({ status: 'live' })], now)).toBe(true);
  });
  it('polls from 15 minutes before the start', () => {
    expect(shouldPoll([match({ dateTime: '2026-11-15T14:16' })], now)).toBe(false);
    expect(shouldPoll([match({ dateTime: '2026-11-15T14:14' })], now)).toBe(true);
  });
  it('keeps polling for 3.5 hours after the start when no result has arrived', () => {
    expect(shouldPoll([match({ dateTime: '2026-11-15T11:00' })], now)).toBe(true);
    expect(shouldPoll([match({ dateTime: '2026-11-15T10:00' })], now)).toBe(false);
  });
  it('polls all day for a fixture whose time is not set', () => {
    expect(shouldPoll([match({ dateTime: '2026-11-15' })], now)).toBe(true);
    expect(shouldPoll([match({ dateTime: '2026-11-16' })], now)).toBe(false);
  });
  it('does not poll for finished or undated matches', () => {
    expect(shouldPoll([match({ status: 'finished', dateTime: '2026-11-15T13:00' }), match({ dateTime: null })], now)).toBe(false);
  });
});

describe('applyLive', () => {
  it('overlays the live score on the matching fixture and leaves the others alone', () => {
    const list = [match({ id: 394 }), match({ id: 395 })];
    const out = applyLive(list, [
      { matchId: 394, status: 'live', homeSets: 1, awaySets: 0, sets: [{ home: 25, away: 22 }, { home: 7, away: 9 }], currentSet: 2 },
    ]);
    expect(out[0]).toMatchObject({ id: 394, status: 'live', homeSets: 1, awaySets: 0 });
    expect(out[0].sets).toHaveLength(2);
    expect(out[1]).toBe(list[1]);
  });
  it('never downgrades a match that is already finished', () => {
    const done = match({ id: 386, status: 'finished' });
    const out = applyLive([done], [{ matchId: 386, status: 'live', homeSets: 2, awaySets: 1, sets: [], currentSet: 4 }]);
    expect(out[0]).toBe(done);
  });
});

describe('buildCross', () => {
  const a = team(1, 'A'), b = team(2, 'B'), c = team(3, 'C');
  it('places each finished result in the home row and away column', () => {
    const cross = buildCross(
      [a, b, c],
      [
        match({ id: 1, home: a, away: b, status: 'finished', homeSets: 3, awaySets: 1 }),
        match({ id: 2, home: c, away: a, status: 'finished', homeSets: 0, awaySets: 3 }),
        match({ id: 3, home: b, away: c, status: 'scheduled' }),
      ],
    );
    expect(cross.teams.map((t) => t.id)).toEqual([1, 2, 3]);
    expect(cross.cell(1, 2)).toMatchObject({ homeSets: 3, awaySets: 1, matchId: 1 });
    expect(cross.cell(3, 1)).toMatchObject({ homeSets: 0, awaySets: 3 });
    expect(cross.cell(2, 3)).toBeNull();
    expect(cross.cell(2, 1)).toBeNull();
  });
});
