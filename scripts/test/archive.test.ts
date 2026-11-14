import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fixtureFor } from '../../worker/test/helpers';
import { buildArchive } from '../archive';

async function run(overrides: { failOnce?: string } = {}) {
  const outDir = mkdtempSync(join(tmpdir(), 'gnvf-archive-'));
  const requests: string[] = [];
  const sleeps: number[] = [];
  const logs: string[] = [];
  let failed = false;
  const result = await buildArchive({
    outDir,
    now: () => Date.parse('2026-11-14T12:00:00Z'),
    config: { knownIds: [15, 12], probeAhead: 0, overrides: {} },
    sleep: async (ms) => void sleeps.push(ms),
    log: (line) => void logs.push(line),
    imageExists: async (url) => url.includes('TeamLogo_66.'),
    fetchPage: async (url) => {
      requests.push(url);
      if (overrides.failOnce && url.includes(overrides.failOnce) && !failed) {
        failed = true;
        throw new Error('flaky');
      }
      // The fixtures hold no standings page for competition 12: that page keeps failing.
      if (url.includes('CompetitionStandings.aspx?ID=12')) throw new Error('no page');
      const body = fixtureFor(url);
      if (body === null) throw new Error(`no fixture for ${url}`);
      return body;
    },
  });
  const read = (file: string) => JSON.parse(readFileSync(join(outDir, file), 'utf8'));
  return { outDir, requests, sleeps, logs, result, read };
}

describe('buildArchive', () => {
  it('lists only finished competitions in the index', async () => {
    const { read, result } = await run();
    const index = read('index.json');
    expect(index.map((c: any) => c.id)).toEqual([12]);
    expect(index[0]).toMatchObject({ status: 'archive', gender: 'men' });
    expect(result.competitions).toEqual([12]);
  });

  it('writes nothing for a competition that is still being played', async () => {
    const { outDir } = await run();
    expect(existsSync(join(outDir, '15'))).toBe(false);
  });

  it('writes matches per phase, teams, players and every team in the app envelope shape', async () => {
    const { outDir, read } = await run();
    const files = readdirSync(join(outDir, '12')).sort();
    expect(files).toEqual(expect.arrayContaining(['matches-15.json', 'matches-19.json', 'matches-21.json', 'teams.json', 'players.json']));
    expect(files.filter((f) => f.startsWith('team-'))).toHaveLength(read('index.json')[0].teamIds.length);
    const teams = read('12/teams.json');
    expect(teams.stale).toBe(false);
    expect(typeof teams.fetchedAt).toBe('string');
    expect(Array.isArray(teams.data)).toBe(true);
    expect(read('12/players.json').data.length).toBeGreaterThan(0);
  });

  it('skips and reports a page that keeps failing instead of aborting', async () => {
    const { outDir, logs } = await run();
    expect(readdirSync(join(outDir, '12')).some((f) => f.startsWith('standings-'))).toBe(false);
    expect(logs.some((l) => l.includes('skipped') && l.includes('standings-15'))).toBe(true);
  });

  it('retries a page once when it fails', async () => {
    const { outDir, requests } = await run({ failOnce: 'CompetitionMatches.aspx?ID=12&PID=19' });
    expect(requests.filter((u) => u.includes('CompetitionMatches.aspx?ID=12&PID=19'))).toHaveLength(2);
    expect(existsSync(join(outDir, '12', 'matches-19.json'))).toBe(true);
  });

  it('pauses 300 ms between upstream requests and never runs two at once', async () => {
    const { requests, sleeps } = await run();
    expect(sleeps.every((ms) => ms === 300)).toBe(true);
    expect(sleeps).toHaveLength(requests.length - 1);
  });

  it('writes the club image map gathered from every competition, current ones included', async () => {
    const { read } = await run();
    const images = read('club-images.json');
    expect(images.logos.batumi).toContain('TeamLogo_66.jpg');
    expect(Object.keys(images.logos)).toEqual(['batumi']);
    expect(images.photos).toEqual({});
  });
});
