import { describe, expect, it } from 'vitest';
import { fixtureFor, harness } from './helpers';

const config = { knownIds: [15, 16, 12, 2], probeAhead: 2, overrides: {} };

describe('GET /api/competitions', () => {
  it('lists competitions that have teams and skips empty ids', async () => {
    const { get } = harness({ config });
    const list = (await get('/api/competitions')).data;
    expect(list.map((c: any) => c.id)).toEqual([15, 16, 12]);
  });

  it('orders by season (newest first), men before women, seasonless last', async () => {
    const { get } = harness({ config });
    const list = (await get('/api/competitions')).data;
    expect(list.map((c: any) => [c.id, c.season, c.gender])).toEqual([
      [15, '2026/27', 'men'],
      [16, '2026/27', 'women'],
      [12, null, 'men'],
    ]);
  });

  it('classifies each competition from its matches', async () => {
    const { get } = harness({ config });
    const list = (await get('/api/competitions')).data;
    expect(list.find((c: any) => c.id === 15).status).toBe('current');
    expect(list.find((c: any) => c.id === 12).status).toBe('archive');
  });

  it('probes ids above the highest known one and includes those that have teams', async () => {
    const { get, calls } = harness({
      config,
      fetchPage: async (url) => {
        calls.push(url);
        if (url.includes('CompetitionHome.aspx?ID=17')) return fixtureFor(url.replace('ID=17', 'ID=16'))!;
        return fixtureFor(url)!;
      },
    });
    const list = (await get('/api/competitions')).data;
    expect(list.map((c: any) => c.id)).toEqual([15, 17, 16, 12]);
    expect(calls.some((u) => u.includes('CompetitionHome.aspx?ID=18'))).toBe(true);
    expect(calls.some((u) => u.includes('CompetitionHome.aspx?ID=19'))).toBe(false);
  });

  it('lets a manual override win over what the page says', async () => {
    const { get } = harness({
      config: { ...config, overrides: { 12: { season: '2025/26', name: 'High League Men' } } },
    });
    const c12 = (await get('/api/competitions')).data.find((c: any) => c.id === 12);
    expect(c12).toMatchObject({ season: '2025/26', name: 'High League Men', gender: 'men' });
  });

  it('keeps the list for a day instead of re-reading every competition', async () => {
    const { get, calls, advance } = harness({ config });
    await get('/api/competitions');
    const before = calls.length;
    advance(23 * 3600_000);
    await get('/api/competitions');
    expect(calls.length).toBe(before);
  });

  it('skips a competition whose pages fail and still serves the rest', async () => {
    const { get } = harness({
      config,
      fetchPage: async (url) => {
        if (url.includes('ID=16')) throw new Error('boom');
        return fixtureFor(url)!;
      },
    });
    expect((await get('/api/competitions')).data.map((c: any) => c.id)).toEqual([15, 12]);
  });

  it('retries soon after a partial failure instead of hiding a competition for a day', async () => {
    let broken = true;
    const { get, advance } = harness({
      config,
      fetchPage: async (url) => {
        if (broken && url.includes('ID=16')) throw new Error('boom');
        return fixtureFor(url)!;
      },
    });
    expect((await get('/api/competitions')).data.map((c: any) => c.id)).toEqual([15, 12]);
    broken = false;
    advance(6 * 60_000);
    expect((await get('/api/competitions')).data.map((c: any) => c.id)).toEqual([15, 16, 12]);
  });

  it('reads the newest competitions first so they are the ones that make it under tight limits', async () => {
    const { get, calls } = harness({ config });
    await get('/api/competitions');
    const homes = calls.filter((u) => u.includes('CompetitionHome.aspx')).map((u) => Number(/ID=(\d+)/.exec(u)![1]));
    expect(homes.slice(0, 3)).toEqual([18, 17, 16]);
  });

  it('answers 502 when no competition can be read at all', async () => {
    const { raw, state } = harness({ config });
    state.failing = true;
    expect((await raw('/api/competitions')).status).toBe(502);
  });

  it('answers with yesterday\'s list at once and re-reads the competitions after the answer', async () => {
    const gate = { hold: false, release: () => {} };
    const opened = new Promise<void>((r) => (gate.release = r));
    const calls: string[] = [];
    const { get, advance, settle } = harness({
      config,
      fetchPage: async (url) => {
        calls.push(url);
        if (gate.hold) await opened;
        return fixtureFor(url)!;
      },
    });
    const first = await get('/api/competitions');
    const before = calls.length;
    advance(25 * 3600_000);
    gate.hold = true; // upstream stops answering: the list must not wait for it
    const second = await get('/api/competitions');
    expect(second).toMatchObject({ fetchedAt: first.fetchedAt, stale: false });
    gate.release();
    await settle();
    expect(calls.length).toBeGreaterThan(before);
    const third = await get('/api/competitions');
    expect(third.fetchedAt).not.toBe(first.fetchedAt);
    expect(third.data.map((c: any) => c.id)).toEqual([15, 16, 12]);
  });

  it('waits for a fresh list when the saved one is older than two days', async () => {
    const { get, calls, advance } = harness({ config });
    const first = await get('/api/competitions');
    const before = calls.length;
    advance(49 * 3600_000);
    const second = await get('/api/competitions');
    expect(calls.length).toBeGreaterThan(before);
    expect(second.fetchedAt).not.toBe(first.fetchedAt);
  });
});
