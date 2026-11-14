import { describe, expect, it } from 'vitest';
import { parseTeam, parseTeamList } from '../src';
import { fx } from './fx';

describe('parseTeam', () => {
  const t = parseTeam(fx('team-66-15.html'), 66);

  it('reads the team name and logo', () => {
    expect(t).toMatchObject({ id: 66, name: 'Batumi M' });
    expect(t.logoUrl).toContain('TeamLogo_66');
  });

  it('reads the whole roster with missing values as null', () => {
    expect(t.roster).toHaveLength(14);
    expect(new Set(t.roster.map((p) => p.id)).size).toBe(14);
    expect(t.roster[0]).toMatchObject({
      id: 1008, name: 'Abuseridze Abuser', birthYear: 2003,
      number: null, height: null, position: null, spikeReach: null, blockReach: null,
    });
    expect(t.roster[0].photoUrl).toContain('TeamPlayer_66_1008');
    expect(t.roster[1]).toMatchObject({ id: 1015, name: 'Bolkvadze Gela', birthYear: 1994 });
    expect(t.roster[13]).toMatchObject({ name: 'Tsiteladze Giorgi', birthYear: 2010 });
  });

  it('reads coaches with their role', () => {
    expect(t.coaches).toHaveLength(1);
    expect(t.coaches[0]).toMatchObject({ id: 1020, name: 'Khomeriki Eduard', role: 'Head Coach' });
  });

  it('reads the team history', () => {
    expect(t.history).toEqual([
      { year: 2026, competitionId: null, name: 'High League Men 2026/27' },
      { year: 2025, competitionId: null, name: 'High League _ MEN' },
      { year: 2024, competitionId: null, name: 'High League _ Men Phase 1' },
    ]);
  });

  it('returns an empty team for a page without content', () => {
    expect(parseTeam('<html></html>', 1)).toEqual({
      id: 1, name: '', logoUrl: expect.stringContaining('TeamLogo_1.'), roster: [], coaches: [], history: [],
    });
  });
});

describe('parseTeamList', () => {
  it('lists the teams of the competition with names', () => {
    const teams = parseTeamList(fx('team-66-15.html'));
    expect(teams).toHaveLength(10);
    expect(teams[0]).toMatchObject({ id: 66, name: 'Batumi M' });
    expect(teams.map((x) => x.id)).toEqual([66, 67, 68, 69, 70, 71, 72, 73, 74, 75]);
  });

  it('is empty for a page without the team strip', () => {
    expect(parseTeamList('<html></html>')).toEqual([]);
  });
});
