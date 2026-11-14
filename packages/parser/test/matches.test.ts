import { describe, expect, it } from 'vitest';
import { parseMatches } from '../src';
import { fx } from './fx';

describe('parseMatches', () => {
  const ms = parseMatches(fx('matches-15-23.html'), 15, 23);

  it('returns every match of the phase once', () => {
    expect(ms).toHaveLength(23);
    expect(new Set(ms.map((m) => m.key)).size).toBe(23);
    expect(ms.every((m) => m.home.name !== '' && m.away.name !== '' && m.home.id !== null && m.away.id !== null)).toBe(true);
  });

  it('reads a finished match', () => {
    const m = ms.find((x) => x.id === 386)!;
    expect(m).toMatchObject({
      key: 'm386', competitionId: 15, cid: 22, pid: 23, round: 'Round 1 M',
      dateTime: '2026-11-07T14:00', venue: 'Arena 2 Sports Complex',
      homeSets: 3, awaySets: 1, status: 'finished',
    });
    expect(m.home).toMatchObject({ id: 73, name: 'Thor M' });
    expect(m.away).toMatchObject({ id: 72, name: 'Telavi M' });
    expect(m.home.logoUrl).toContain('TeamLogo_73');
    const alt = ms.find((x) => x.id === 388)!;
    expect(alt.home).toMatchObject({ id: 66, name: 'Batumi M' });
    expect(alt.away).toMatchObject({ id: 71, name: 'Kvareli M' });
    expect(alt.venue).toBe('Mtskheta Sports Complex');
  });

  it('gives scheduled matches no score and a date without a fake midnight time', () => {
    const scheduled = ms.filter((x) => x.status === 'scheduled');
    expect(scheduled).toHaveLength(15);
    expect(scheduled.every((x) => x.homeSets === null && x.awaySets === null && x.sets.length === 0)).toBe(true);
    const last = ms[ms.length - 1];
    expect(last).toMatchObject({ id: 408, key: 'm408', dateTime: '2026-11-29', status: 'scheduled' });
    expect(last.home).toMatchObject({ id: 68, name: 'Gori M' });
    expect(last.away.name).toBe('Batumi M');
  });

  it('marks every match with a result as finished with both set counts', () => {
    const finished = ms.filter((x) => x.status === 'finished');
    expect(finished).toHaveLength(8);
    expect(finished.every((x) => Math.max(x.homeSets!, x.awaySets!) === 3)).toBe(true);
  });

  it('marks a match with a partial result as live', () => {
    const html = fx('matches-15-23.html')
      .replace(/(ctrl44_HF_WonSetHome" value=")0/, '$11')
      .replace(/(ctrl44_HF_WonSetGuest" value=")0/, '$11');
    const live = parseMatches(html, 15, 23).filter((x) => x.status === 'live');
    expect(live).toHaveLength(1);
    expect(live[0]).toMatchObject({ homeSets: 1, awaySets: 1 });
  });

  it('returns an empty list for a page without matches', () => {
    expect(parseMatches('<html></html>', 15, 23)).toEqual([]);
  });
});
