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
    expect(c.teamIds).toEqual([66, 67, 68, 69, 70, 71, 72, 73, 74, 75]);
  });

  it('recognises the women competition and normalises a long season', () => {
    const w = parseCompetitionHome(fx('home-16.html'), 16)!;
    expect(w.gender).toBe('women');
    expect(w.season).toBe('2026/27');
    expect(w.phases[0].pid).toBe(24);
    expect(w.teamIds).toHaveLength(8);
  });

  it('reads several named phases and leaves an absent season null', () => {
    const c = parseCompetitionHome(fx('home-12.html'), 12)!;
    expect(c.name).toBe('High League _ MEN');
    expect(c.season).toBeNull();
    expect(c.gender).toBe('men');
    expect(c.phases).toEqual([
      { pid: 15, name: 'High League _ Phase 1 MEN' },
      { pid: 19, name: 'Semi Finals _ High League Men' },
      { pid: 21, name: 'Finals High League Men' },
    ]);
  });

  it('takes the gender from the phase names when the title does not say it', () => {
    const c = parseCompetitionHome(fx('home-5.html'), 5)!;
    expect(c.name).toBe('High League');
    expect(c.gender).toBe('men');
  });

  it('leaves the gender unknown for a competition that mixes men and women', () => {
    const c = parseCompetitionHome(fx('home-6.html'), 6)!;
    expect(c.name).toBe('High League _Men & Women');
    expect(c.gender).toBe('unknown');
    expect(c.phases).toHaveLength(4);
  });

  it('gives a single unnamed phase a null name', () => {
    expect(parseCompetitionHome(fx('home-15.html'), 15)!.phases).toEqual([{ pid: 23, name: null }]);
  });

  it('returns null for a competition id without teams', () => {
    expect(parseCompetitionHome(fx('home-empty.html'), 2)).toBeNull();
    expect(parseCompetitionHome('<html></html>', 2)).toBeNull();
  });
});
