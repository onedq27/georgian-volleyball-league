import { act, fireEvent, screen, within } from '@testing-library/react';
import { competition, match, standing, team } from '../lib/fixtures';
import { renderApp } from '../lib/render';
import { CompetitionSwitcher } from './CompetitionSwitcher';
import { MatchCard } from './MatchCard';
import { OfflineBadge, StaleNotice } from './Status';
import { StandingsTable } from './StandingsTable';
import { TeamLogo } from './TeamLogo';

const noJunk = (el: HTMLElement) => expect(el.textContent).not.toMatch(/null|undefined|NaN/);

describe('MatchCard', () => {
  it('shows the start time and a dash instead of a score for a fixture', () => {
    const { container } = renderApp(<MatchCard match={match({ id: 394, dateTime: '2026-11-15T13:00' })} />);
    expect(screen.getByText('13:00')).toBeInTheDocument();
    expect(screen.getByText('15 ნოე')).toBeInTheDocument();
    expect(screen.queryByText('3')).not.toBeInTheDocument();
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
    noJunk(container);
  });

  it('shows only the date when the time is not set, and no junk for an undated fixture', () => {
    const a = renderApp(<MatchCard match={match({ dateTime: '2026-11-29' })} />);
    expect(screen.getByText('29 ნოე')).toBeInTheDocument();
    noJunk(a.container);
    a.unmount();
    const b = renderApp(<MatchCard match={match({ dateTime: null, venue: null })} />);
    noJunk(b.container);
  });

  it('shows the result with the winner emphasised and the set scores', () => {
    renderApp(
      <MatchCard
        match={match({
          id: 386, status: 'finished', homeSets: 3, awaySets: 1,
          sets: [{ home: 25, away: 16 }, { home: 25, away: 20 }, { home: 19, away: 25 }, { home: 25, away: 14 }],
        })}
      />,
    );
    expect(screen.getByText('Batumi M').closest('.side')).toHaveClass('win');
    expect(screen.getByText('Kvareli M').closest('.side')).not.toHaveClass('win');
    expect(screen.getByText('25:16')).toBeInTheDocument();
    expect(screen.getByText('19:25')).toBeInTheDocument();
  });

  it('marks a match in progress as live', () => {
    renderApp(<MatchCard match={match({ status: 'live', homeSets: 1, awaySets: 0, sets: [{ home: 25, away: 22 }, { home: 7, away: 9 }] })} />);
    expect(screen.getByText('LIVE')).toBeInTheDocument();
    expect(screen.getByText('7:9')).toBeInTheDocument();
  });

  it('links to the match page', () => {
    renderApp(<MatchCard match={match({ id: 386, status: 'finished' })} />);
    expect(screen.getByRole('link')).toHaveAttribute('href', '/match/386?c=15');
  });

  it('is not a link when the match has no page yet', () => {
    renderApp(<MatchCard match={match({ id: null })} />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});

describe('TeamLogo', () => {
  it('falls back to initials when the image fails or is missing', () => {
    const first = renderApp(<TeamLogo team={team(70, 'Kutaisi "Aieti" M')} />);
    fireEvent.error(screen.getByRole('img'));
    expect(screen.getByText('KA')).toBeInTheDocument();
    first.unmount();
    renderApp(<TeamLogo team={{ name: 'Gori M', logoUrl: null }} />);
    expect(screen.getByText('GM')).toBeInTheDocument();
  });
});

describe('StandingsTable', () => {
  const rows = [
    standing(1, team(70, 'Kutaisi "Aieti" M')),
    standing(2, team(68, 'Gori M'), { points: 5, setRatio: null, pointRatio: null }),
    standing(3, team(74, 'Tsageri M'), { points: 0, won: 0, lost: 2, setsWon: 1, setsLost: 6, penalty: 1 }),
  ];

  it('lists teams in rank order with the key numbers', () => {
    renderApp(<StandingsTable rows={rows} />);
    const body = screen.getAllByRole('row').slice(1);
    expect(body).toHaveLength(3);
    expect(within(body[0]).getByText('Kutaisi "Aieti" M')).toBeInTheDocument();
    expect(within(body[0]).getByText('6:2')).toBeInTheDocument();
    expect(within(body[2]).getByText('1:6')).toBeInTheDocument();
    expect(within(body[2]).getByText('0–2')).toBeInTheDocument();
  });

  it('hides the detailed columns until asked, then shows them with dashes for missing values', () => {
    const { container } = renderApp(<StandingsTable rows={rows} />);
    expect(screen.queryByText('3:0')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'სრულად' }));
    expect(screen.getByText('3:0')).toBeInTheDocument();
    expect(screen.getAllByText('1.174')).toHaveLength(2);
    const gori = screen.getByText('Gori M').closest('tr')!;
    expect(within(gori).getAllByText('—').length).toBeGreaterThanOrEqual(2);
    noJunk(container);
  });

  it('links each team to its page', () => {
    renderApp(<StandingsTable rows={rows} />);
    expect(screen.getByRole('link', { name: /Gori M/ })).toHaveAttribute('href', '/team/68');
  });

  it('can be limited to the top of the table', () => {
    renderApp(<StandingsTable rows={rows} limit={2} />);
    expect(screen.getAllByRole('row')).toHaveLength(3);
    expect(screen.queryByRole('button', { name: 'სრულად' })).not.toBeInTheDocument();
  });
});

describe('CompetitionSwitcher', () => {
  const all = [
    competition(),
    competition({ id: 16, gender: 'women', name: 'High League Women 2026/2027' }),
    competition({ id: 12, season: '2025/26', status: 'archive', name: 'High League _ MEN' }),
    competition({ id: 13, season: '2025/26', status: 'archive', gender: 'women', name: 'High League _ Women' }),
    competition({ id: 6, season: '2023/24', status: 'archive', gender: 'unknown', name: 'High League _Men & Women' }),
  ];

  it('shows the current season and gender on the button', () => {
    renderApp(<CompetitionSwitcher all={all} current={all[0]} onSelect={() => undefined} />);
    expect(screen.getByRole('button', { name: /2026\/27.*ბიჭები/ })).toBeInTheDocument();
  });

  it('offers every season with the genders it has and selects the chosen one', async () => {
    const picked: number[] = [];
    renderApp(<CompetitionSwitcher all={all} current={all[0]} onSelect={(id) => picked.push(id)} />);
    fireEvent.click(screen.getByRole('button', { name: /2026\/27/ }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getAllByText(/^20\d\d\/\d\d$/).map((e) => e.textContent)).toEqual(['2026/27', '2025/26', '2023/24']);
    const season = within(dialog).getByText('2026/27').closest('section')!;
    fireEvent.click(within(season).getByRole('button', { name: 'გოგოები' }));
    expect(picked).toEqual([16]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('offers a joint men-and-women competition under its own label', () => {
    renderApp(<CompetitionSwitcher all={all} current={all[0]} onSelect={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: /2026\/27/ }));
    const season = within(screen.getByRole('dialog')).getByText('2023/24').closest('section')!;
    expect(within(season).getByRole('button', { name: 'საერთო' })).toBeInTheDocument();
  });
});

describe('status notices', () => {
  it('tells when the data is not fresh', () => {
    renderApp(<StaleNotice stale fetchedAt="2026-11-14T12:05:00.000Z" />);
    expect(screen.getByText(/ბოლო განახლება/)).toBeInTheDocument();
  });
  it('says nothing when the data is fresh', () => {
    const { container } = renderApp(<StaleNotice stale={false} fetchedAt="2026-11-14T12:05:00.000Z" />);
    expect(container).toBeEmptyDOMElement();
  });
  it('shows an offline badge only while the phone is offline', () => {
    renderApp(<OfflineBadge />);
    expect(screen.queryByText('ოფლაინ')).not.toBeInTheDocument();
    act(() => void window.dispatchEvent(new Event('offline')));
    expect(screen.getByText('ოფლაინ')).toBeInTheDocument();
    act(() => void window.dispatchEvent(new Event('online')));
    expect(screen.queryByText('ოფლაინ')).not.toBeInTheDocument();
  });
});
