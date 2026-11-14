import { describe, expect, it } from 'vitest';
import { parsePlayer } from '../src';
import { fx } from './fx';

describe('parsePlayer', () => {
  const p = parsePlayer(fx('player-1008.html'), 1008);

  it('reads identity and team', () => {
    expect(p).toMatchObject({ id: 1008, name: 'Abuseridze Abuser', teamId: 66, teamName: 'Batumi M' });
    expect(p.photoUrl).toContain('TeamPlayer_66_1008');
  });

  it('treats zero and dash placeholders as missing', () => {
    expect(p).toMatchObject({ number: null, height: null, position: null, spikeReach: null, blockReach: null });
  });

  it('reads the birth year and the labelled info that has a value', () => {
    expect(p.birthYear).toBe(2003);
    expect(p.info).toEqual([
      { label: 'birthDate', value: '2003-01-01' },
      { label: 'nationality', value: 'GEO' },
    ]);
  });

  it('reads the career history as a table', () => {
    expect(p.statTables).toEqual([
      {
        title: 'History',
        columns: ['Team', 'Period', 'Nationality'],
        rows: [['Batumi M', 'GNVF', 'GEO'], ['Batumi M', 'GNVF', 'GEO'], ['Batumi M', 'GNVF', 'GEO']],
      },
    ]);
  });

  it('returns an empty player for a page without content', () => {
    expect(parsePlayer('<html></html>', 5)).toMatchObject({ id: 5, name: '', info: [], statTables: [], teamId: null });
  });
});
