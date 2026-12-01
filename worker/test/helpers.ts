import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApp, type Deps } from '../src/app';
import { memoryStore } from '../src/cache';

const fx = (name: string) =>
  readFileSync(fileURLToPath(new URL(`../../packages/parser/fixtures/${name}`, import.meta.url)), 'utf8');

/** A genuine upstream page that simply lists nothing. */
export const EMPTY_PAGE = '<html><head><title>Competition Site by Data Project</title></head><body></body></html>';

/** Upstream URL → frozen fixture, the way the real site would answer. */
export function fixtureFor(url: string): string | null {
  const u = new URL(url);
  const id = u.searchParams.get('ID');
  if (u.pathname === '/CompetitionHome.aspx') {
    if (id === '15') return fx('home-15.html');
    if (id === '16') return fx('home-16.html');
    if (id === '12') return fx('home-12.html');
    return fx('home-empty.html');
  }
  if (u.pathname === '/CompetitionMatches.aspx') return id === '15' ? fx('matches-15-23.html') : EMPTY_PAGE;
  if (u.pathname === '/CompetitionStandings.aspx' && id === '15') return fx('standings-15-23.html');
  if (u.pathname === '/CompetitionTeamDetails.aspx') return fx('team-66-15.html');
  if (u.pathname === '/PlayerDetails.aspx') return fx('player-1008.html');
  if (u.pathname === '/MatchStatistics.aspx') return fx('match-386.html');
  if (u.pathname === '/LiveScore.aspx') return fx('live-15-empty.html');
  return null;
}

export const APP_ORIGIN = 'https://example.gitlab.io';

export function harness(overrides: Partial<Deps> & { start?: string } = {}) {
  const calls: string[] = [];
  let clock = Date.parse(overrides.start ?? '2026-11-14T12:00:00Z');
  const state = { failing: false };
  const deferred: Promise<unknown>[] = [];
  const deps: Deps = {
    fetchPage: async (url) => {
      calls.push(url);
      if (state.failing) throw new Error('upstream down');
      const body = fixtureFor(url);
      if (body === null) throw new Error(`no fixture for ${url}`);
      return body;
    },
    config: { knownIds: [15, 16, 12], probeAhead: 0, overrides: {} },
    store: memoryStore(),
    now: () => clock,
    appOrigin: APP_ORIGIN,
    rateLimit: async () => true,
    defer: (work) => void deferred.push(work),
    ...overrides,
  };
  const app = createApp(deps);
  const raw = (path: string, headers: Record<string, string> = {}) =>
    app.request(path, { headers: { Origin: APP_ORIGIN, ...headers } });
  const get = async (path: string) => {
    const res = await raw(path);
    return (await res.json()) as any;
  };
  /** Lets the reloads that were left running after an answer finish. */
  const settle = async () => {
    while (deferred.length > 0) await Promise.all(deferred.splice(0));
  };
  return { app, raw, get, calls, state, settle, advance: (ms: number) => (clock += ms) };
}
