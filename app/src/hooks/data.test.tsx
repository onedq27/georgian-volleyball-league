import type { LiveMatch, Match } from '@gnvf/parser';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { api, type Resource } from '../api';
import { competition, match } from '../lib/fixtures';
import { CompetitionProvider } from '../state/competition';
import { isOutdated, pollInterval, useMatches } from './data';

const envelope = <T,>(data: T) => ({ data, fetchedAt: new Date().toISOString(), stale: false });

function Probe() {
  const { matches } = useMatches();
  return <ul>{matches.map((m) => <li key={m.key}>{`${m.id} ${m.status} ${m.homeSets ?? '-'}:${m.awaySets ?? '-'}`}</li>)}</ul>;
}

function setup(opts: { status: 'current' | 'archive'; matches: Match[]; live: LiveMatch[] }) {
  const asked: Resource['kind'][] = [];
  vi.spyOn(api, 'get').mockImplementation(async (_c, r) => {
    asked.push(r.kind);
    return envelope(r.kind === 'live' ? opts.live : opts.matches) as never;
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <CompetitionProvider all={[competition({ status: opts.status })]}>{children}</CompetitionProvider>
    </QueryClientProvider>
  );
  render(<Probe />, { wrapper });
  return asked;
}

afterEach(() => vi.restoreAllMocks());

const startingNow = () => new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 16);

describe('useMatches', () => {
  it('overlays the live score on a match that is under way', async () => {
    const asked = setup({
      status: 'current',
      matches: [match({ id: 394, dateTime: startingNow() }), match({ id: 395, dateTime: '2099-01-01T10:00' })],
      live: [{ matchId: 394, status: 'live', homeSets: 1, awaySets: 0, sets: [{ home: 25, away: 22 }], currentSet: 2 }],
    });
    expect(await screen.findByText('394 live 1:0')).toBeInTheDocument();
    expect(screen.getByText('395 scheduled -:-')).toBeInTheDocument();
    expect(asked).toContain('live');
  });

  it('does not ask for live scores when no match is due', async () => {
    const asked = setup({ status: 'current', matches: [match({ id: 395, dateTime: '2099-01-01T10:00' })], live: [] });
    expect(await screen.findByText('395 scheduled -:-')).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 30));
    expect(asked).not.toContain('live');
  });

  it('never asks for live scores for an archived competition', async () => {
    const asked = setup({ status: 'archive', matches: [match({ id: 394, dateTime: startingNow() })], live: [] });
    expect(await screen.findByText('394 scheduled -:-')).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 30));
    expect(asked).not.toContain('live');
  });

  it('reloads the matches once the live feed reports a match as finished', async () => {
    const asked = setup({
      status: 'current',
      matches: [match({ id: 394, dateTime: startingNow() })],
      live: [{ matchId: 394, status: 'finished', homeSets: 3, awaySets: 0, sets: [], currentSet: null }],
    });
    expect(await screen.findByText('394 finished 3:0')).toBeInTheDocument();
    await waitFor(() => expect(asked.filter((k) => k === 'matches').length).toBeGreaterThanOrEqual(2));
  });
});

describe('pollInterval', () => {
  const now = '2026-11-15T14:00';
  it('refreshes the list every 30 seconds while a match is on or due, so final results arrive', () => {
    expect(pollInterval('current', [match({ status: 'live' })], now)).toBe(30_000);
    expect(pollInterval('current', [match({ dateTime: '2026-11-15T13:00' })], now)).toBe(30_000);
  });
  it('does not refresh on a timer otherwise', () => {
    expect(pollInterval('current', [match({ status: 'finished', dateTime: '2026-11-15T10:00' })], now)).toBe(false);
    expect(pollInterval('current', undefined, now)).toBe(false);
    expect(pollInterval('archive', [match({ status: 'live' })], now)).toBe(false);
  });
});

describe('isOutdated', () => {
  const at = (iso: string) => Date.parse(iso);
  it('flags current data that is far older than its refresh period', () => {
    expect(isOutdated('matches', 'current', '2026-11-14T12:00:00Z', at('2026-11-14T12:04:00Z'))).toBe(false);
    expect(isOutdated('matches', 'current', '2026-11-14T12:00:00Z', at('2026-11-14T12:11:00Z'))).toBe(true);
    expect(isOutdated('team', 'current', '2026-11-14T12:00:00Z', at('2026-11-14T15:00:00Z'))).toBe(false);
    expect(isOutdated('team', 'current', '2026-11-14T12:00:00Z', at('2026-11-14T19:00:00Z'))).toBe(true);
  });
  it('never flags archived seasons, whose files are old by nature', () => {
    expect(isOutdated('matches', 'archive', '2026-01-01T00:00:00Z', at('2026-11-14T12:00:00Z'))).toBe(false);
  });
  it('is not outdated without a timestamp', () => {
    expect(isOutdated('matches', 'current', undefined, at('2026-11-14T12:00:00Z'))).toBe(false);
  });
});
