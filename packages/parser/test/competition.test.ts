import { describe, expect, it } from 'vitest';
import { parseCompetitionHome } from '../src';
import { fx } from './fx';

describe('parseCompetitionHome', () => {
  it('reads name, season, gender, phase and teams of the men competition', () => {
    const c = parseCompetitionHome(fx('home-15.html'), 15)!;
    expect(c.id).toBe(15);
    expect(c.name).toBe('High League Men 2026/27');
    expect(c.season).toBe('2026/27');
    expect(c.gender).toBe('men');
    expect(c.phases.map((p) => p.pid)).toEqual([23]);
    expect([...c.teamIds].sort()).toEqual([66, 67, 68, 69, 70, 71, 72, 73, 74, 75]);
  });

  it('recognises the women competition and normalises a long season', () => {
    const w = parseCompetitionHome(fx('home-16.html'), 16)!;
    expect(w.gender).toBe('women');
    expect(w.season).toBe('2026/27');
    expect(w.phases[0].pid).toBe(24);
    expect(w.teamIds).toHaveLength(8);
  });

  it('returns null for a competition id without teams', () => {
    expect(parseCompetitionHome(fx('home-empty.html'), 2)).toBeNull();
    expect(parseCompetitionHome('<html></html>', 2)).toBeNull();
  });
});
