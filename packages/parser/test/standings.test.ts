import { describe, expect, it } from 'vitest';
import { parseStandings } from '../src';
import { fx } from './fx';

describe('parseStandings', () => {
  const s = parseStandings(fx('standings-15-23.html'));

  it('reads every team in rank order', () => {
    expect(s.rows).toHaveLength(10);
    expect(s.rows.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(s.rows[0].team).toMatchObject({ id: 70, name: 'Kutaisi "Aieti" M' });
    expect(s.rows[9].team.name).toBe('Tsageri M');
  });

  it('reads all numeric columns of the leader', () => {
    expect(s.rows[0]).toMatchObject({
      points: 6, played: 2, won: 2, lost: 0, setsWon: 6, setsLost: 2,
      pointsWon: 189, pointsLost: 161, setRatio: 3, pointRatio: 1.174, penalty: null,
      breakdown: { w30: 0, w31: 2, w32: 0, l23: 0, l13: 0, l03: 0 },
    });
  });

  it('reads the last team', () => {
    expect(s.rows[9]).toMatchObject({
      points: 0, played: 2, won: 0, lost: 2, pointsWon: 139, pointsLost: 164,
      setRatio: 0.17, breakdown: { w30: 0, w31: 0, w32: 0, l23: 0, l13: 1, l03: 1 },
    });
  });

  it('reads the phase name', () => {
    expect(s.phaseName).toBe('Round 1 Men');
  });

  it('returns an empty table for a page without standings', () => {
    expect(parseStandings('<html></html>')).toEqual({ phaseName: null, rows: [] });
  });
});
