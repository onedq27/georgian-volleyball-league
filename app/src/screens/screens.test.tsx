import type { MatchDetail, PlayerDetail, PlayerListItem, Team } from '@gnvf/parser';
import { fireEvent, screen, within } from '@testing-library/react';
import { competition, match, team } from '../lib/fixtures';
import { CompetitionProvider } from '../state/competition';
import { renderApp } from '../lib/render';
import { HomeView } from './Home';
import { MatchDetailView } from './MatchDetail';
import { MatchesView } from './Matches';
import { PlayerView } from './Player';
import { PlayersView } from './Players';
import { CrossTable } from './Standings';
import { TeamView } from './Team';

const noJunk = (el: HTMLElement) => expect(el.textContent).not.toMatch(/null|undefined|NaN/);

const detail = (over: Partial<MatchDetail> = {}): MatchDetail => ({
  ...match({
    id: 386, status: 'finished', homeSets: 3, awaySets: 1, dateTime: '2026-11-07T14:00', venue: 'Arena 2 Sports Complex',
    home: team(73, 'Thor M'), away: team(72, 'Telavi M'),
    sets: [{ home: 25, away: 16 }, { home: 25, away: 20 }, { home: 19, away: 25 }, { home: 25, away: 14 }],
  }),
  city: 'Tbilisi', hasStats: false, referees: [], statTables: [], playByPlay: [],
  ...over,
});

describe('MatchDetailView', () => {
  it('shows the result, every set, the date and the venue', () => {
    const { container } = renderApp(<MatchDetailView match={detail()} />);
    expect(screen.getByText('Thor M')).toBeInTheDocument();
    expect(screen.getByLabelText('ანგარიში')).toHaveTextContent('3:1');
    const sets = screen.getByRole('region', { name: 'სეტები' });
    // One row per set, top to bottom, each opening its rally-by-rally score.
    const rows = within(sets).getAllByRole('button');
    expect(rows.map((r) => r.textContent)).toEqual(['სეტი 125:16›', 'სეტი 225:20›', 'სეტი 319:25›', 'სეტი 425:14›']);
    expect(rows[0]).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('7 ნოემბერი, შაბათი · 14:00')).toBeInTheDocument();
    expect(screen.getByText('Arena 2 Sports Complex, Tbilisi')).toBeInTheDocument();
    noJunk(container);
  });

  it('opens a set into its rally-by-rally score', async () => {
    const fetchMock = vi.fn(async (url: string) => String(url).includes('/api/')
      ? new Response(JSON.stringify({
          data: [{ home: 1, away: 0 }, { home: 1, away: 1 }, { home: 2, away: 1 }], fetchedAt: new Date().toISOString(), stale: false,
        }))
      : new Response('', { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);
    renderApp(
      <CompetitionProvider all={[competition({ id: 15 })]}>
        <MatchDetailView match={detail()} />
      </CompetitionProvider>,
    );
    const asked = () => fetchMock.mock.calls.map((c) => String(c[0])).filter((u) => u.includes('/api/'));
    expect(asked()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: /სეტი 3/ }));
    const list = await screen.findByRole('list', { name: 'ქულა-ქულა ანგარიში' });
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['1:0', '1:1', '2:1']);
    expect(asked()).toHaveLength(1);
    expect(asked()[0]).toMatch(/\/api\/c\/15\/match\/386\/set\/3$/);
    vi.unstubAllGlobals();
  });

  it('links both teams to their pages', () => {
    renderApp(<MatchDetailView match={detail()} />);
    expect(screen.getByRole('link', { name: /Thor M/ })).toHaveAttribute('href', '/team/73?c=15');
    expect(screen.getByRole('link', { name: /Telavi M/ })).toHaveAttribute('href', '/team/72?c=15');
  });

  it('has no statistics section when upstream published none', () => {
    renderApp(<MatchDetailView match={detail()} />);
    expect(screen.queryByText('სტატისტიკა')).not.toBeInTheDocument();
  });

  it('shows statistics tables when there are some', () => {
    renderApp(<MatchDetailView match={detail({ statTables: [{ title: 'Attack', columns: ['Player', 'Pts'], rows: [['A', '12']] }] })} />);
    expect(screen.getByText('სტატისტიკა')).toBeInTheDocument();
    expect(screen.getByText('Attack')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
  });

  it('shows a fixture without a score or set table', () => {
    const { container } = renderApp(
      <MatchDetailView match={detail({ status: 'scheduled', homeSets: null, awaySets: null, sets: [], dateTime: '2026-11-29', venue: null, city: null })} />,
    );
    expect(screen.getByText('თამაში ჯერ არ დაწყებულა')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'სეტები' })).not.toBeInTheDocument();
    expect(screen.getByText('29 ნოემბერი, კვირა')).toBeInTheDocument();
    noJunk(container);
  });

  it('marks a match in progress as live', () => {
    renderApp(<MatchDetailView match={detail({ status: 'live', homeSets: 1, awaySets: 1, sets: [{ home: 25, away: 16 }, { home: 20, away: 25 }, { home: 7, away: 5 }] })} />);
    expect(screen.getByText('LIVE')).toBeInTheDocument();
    expect(screen.getByLabelText('ანგარიში')).toHaveTextContent('1:1');
  });
});

describe('links inside a competition', () => {
  it('carry the competition so that a shared or reopened link shows the right season', () => {
    renderApp(
      <CompetitionProvider all={[competition({ id: 16, gender: 'women' })]}>
        <TeamView
          team={{ id: 83, name: 'UG W', logoUrl: null, coaches: [], history: [],
            roster: [{ id: 5, number: 1, name: 'Player One', position: null, height: null, birthYear: null, spikeReach: null, blockReach: null, photoUrl: null }] }}
          matches={[]}
        />
      </CompetitionProvider>,
    );
    expect(screen.getByRole('link', { name: 'Player One' })).toHaveAttribute('href', '/player/83/5?c=16');
  });
});

describe('MatchesView', () => {
  const list = [
    match({ id: 1, status: 'finished', dateTime: '2026-11-07T14:00', home: team(66, 'Batumi M'), away: team(71, 'Kvareli M') }),
    match({ id: 2, status: 'finished', dateTime: '2026-11-07T16:00', home: team(68, 'Gori M'), away: team(67, 'Dedoflitskaro M') }),
    match({ id: 3, dateTime: '2026-11-29', home: team(68, 'Gori M'), away: team(66, 'Batumi M') }),
  ];
  const teams = [team(66, 'Batumi M'), team(67, 'Dedoflitskaro M'), team(68, 'Gori M'), team(71, 'Kvareli M')];

  it('groups matches under day headings, what is still to be played first and then the results from the newest', () => {
    const earlier = match({ id: 4, status: 'finished', dateTime: '2026-11-01T14:00', home: team(67, 'Dedoflitskaro M'), away: team(71, 'Kvareli M') });
    const later = match({ id: 5, dateTime: '2026-12-05', home: team(71, 'Kvareli M'), away: team(68, 'Gori M') });
    const a = renderApp(<MatchesView matches={[earlier, ...list, later]} teams={teams} />);
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      '29 ნოემბერი, კვირა', '5 დეკემბერი, შაბათი', '7 ნოემბერი, შაბათი', '1 ნოემბერი, კვირა',
    ]);
    a.unmount();
    // A season that is over stays in the order it was played.
    const b = renderApp(<MatchesView matches={[earlier, list[0]]} teams={teams} />);
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['1 ნოემბერი, კვირა', '7 ნოემბერი, შაბათი']);
    b.unmount();
    renderApp(<MatchesView matches={list} teams={teams} />);
    expect(screen.getAllByRole('link')).toHaveLength(3);
  });

  it('filters by team', () => {
    renderApp(<MatchesView matches={list} teams={teams} />);
    fireEvent.click(screen.getByRole('button', { name: 'გუნდი' }));
    const sheet = screen.getByRole('dialog', { name: 'გუნდი' });
    fireEvent.click(within(sheet).getAllByRole('button')[1]);
    expect(screen.getByRole('button', { name: 'გუნდი' })).toHaveTextContent(teams[0].name);
    expect(screen.getAllByRole('link')).toHaveLength(2);
    expect(screen.queryByText('Dedoflitskaro M', { selector: '.side-name' })).not.toBeInTheDocument();
  });

  it('says so when there are no matches', () => {
    renderApp(<MatchesView matches={[]} teams={[]} />);
    expect(screen.getByText('მონაცემი არ არის')).toBeInTheDocument();
  });
});

describe('HomeView', () => {
  it('shows live matches first, then today, results and fixtures, and omits empty sections', () => {
    renderApp(
      <HomeView
        now="2026-11-15T15:00"
        standings={[]}
        matches={[
          match({ id: 1, status: 'finished', dateTime: '2026-11-08T18:00' }),
          match({ id: 2, status: 'live', dateTime: '2026-11-15T14:00', homeSets: 1, awaySets: 0 }),
          match({ id: 3, dateTime: '2026-11-21' }),
        ]}
      />,
    );
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'ახლა მიმდინარეობს', 'მომდევნო თამაშები', 'ბოლო შედეგები',
    ]);
  });

  it('says so when the competition has no matches', () => {
    renderApp(<HomeView now="2026-11-15T15:00" standings={[]} matches={[]} />);
    expect(screen.getByText('მონაცემი არ არის')).toBeInTheDocument();
  });
});

describe('CrossTable', () => {
  it('shows each result in the home row under the away column', () => {
    const a = team(1, 'Alpha'), b = team(2, 'Beta');
    renderApp(<CrossTable teams={[a, b]} matches={[match({ id: 9, home: a, away: b, status: 'finished', homeSets: 3, awaySets: 2 })]} />);
    const row = screen.getByRole('row', { name: /Alpha/ });
    expect(within(row).getByText('3:2')).toBeInTheDocument();
    expect(within(screen.getByRole('row', { name: /Beta/ })).queryByText('3:2')).not.toBeInTheDocument();
  });
});

describe('TeamView', () => {
  const data: Team = {
    id: 66, name: 'Batumi M', logoUrl: null,
    roster: [
      { id: 1008, number: null, name: 'Abuseridze Abuser', position: null, height: null, birthYear: 2003, spikeReach: null, blockReach: null, photoUrl: null },
      { id: 1015, number: 7, name: 'Bolkvadze Gela', position: 'Setter', height: 190, birthYear: 1994, spikeReach: 330, blockReach: 315, photoUrl: null },
    ],
    coaches: [{ id: 1020, name: 'Khomeriki Eduard', role: 'Head Coach', photoUrl: null }],
    history: [{ year: 2026, competitionId: null, name: 'High League Men 2026/27' }, { year: 2025, competitionId: null, name: 'High League _ MEN' }],
  };

  it('shows the roster with dashes for missing details and links to each player', () => {
    const { container } = renderApp(<TeamView team={data} matches={[]} />);
    const rows = within(screen.getByRole('table', { name: 'შემადგენლობა' })).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getAllByText('—').length).toBeGreaterThanOrEqual(3);
    expect(within(rows[1]).getByText('გამთამაშებელი')).toBeInTheDocument();
    expect(within(rows[1]).getByText('190')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Bolkvadze Gela' })).toHaveAttribute('href', '/player/66/1015');
    noJunk(container);
  });

  it('shows the coach with the role and the team history', () => {
    renderApp(<TeamView team={data} matches={[]} />);
    expect(screen.getByText('Khomeriki Eduard')).toBeInTheDocument();
    expect(screen.getByText('Head Coach')).toBeInTheDocument();
    expect(screen.getByText('High League _ MEN')).toBeInTheDocument();
    expect(screen.getByText('2025')).toBeInTheDocument();
  });

  it('shows only the matches of this team', () => {
    renderApp(
      <TeamView
        team={data}
        matches={[
          match({ id: 1, home: team(66, 'Batumi M'), away: team(71, 'Kvareli M') }),
          match({ id: 2, home: team(68, 'Gori M'), away: team(67, 'Dedoflitskaro M') }),
        ]}
      />,
    );
    expect(screen.getAllByRole('link', { name: /Batumi M/ })).toHaveLength(1);
    expect(screen.queryByText('Dedoflitskaro M')).not.toBeInTheDocument();
  });

  it('copes with a team that has no roster, coaches or history', () => {
    renderApp(<TeamView team={{ ...data, roster: [], coaches: [], history: [] }} matches={[]} />);
    expect(screen.getByText('მონაცემი არ არის')).toBeInTheDocument();
    expect(screen.queryByText('მწვრთნელები')).not.toBeInTheDocument();
  });
});

describe('PlayersView', () => {
  const p = (id: number, name: string, position: string | null, teamId: number, teamName: string): PlayerListItem => ({
    id, name, position, teamId, teamName, number: null, height: null, birthYear: null, spikeReach: null, blockReach: null, photoUrl: null,
  });
  const players = [
    p(1, 'Abuseridze Abuser', null, 66, 'Batumi M'),
    p(2, 'Bolkvadze Gela', 'Setter', 66, 'Batumi M'),
    p(3, 'Kutelia Anri', 'Libero', 70, 'Kutaisi M'),
  ];

  it('lists players by name with their team', () => {
    renderApp(<PlayersView players={players} />);
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(3);
    expect(links[2]).toHaveAttribute('href', '/player/70/3');
    expect(within(links[2]).getByText('Kutaisi M')).toBeInTheDocument();
  });

  it('searches by name regardless of case', () => {
    renderApp(<PlayersView players={players} />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'bolk' } });
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByText('Bolkvadze Gela')).toBeInTheDocument();
  });

  it('filters by position and by team', () => {
    renderApp(<PlayersView players={players} />);
    fireEvent.change(screen.getByLabelText('პოზიცია'), { target: { value: 'Libero' } });
    expect(screen.getAllByRole('link')).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('პოზიცია'), { target: { value: '' } });
    // The team filter opens a sheet that lists the teams with their logos.
    fireEvent.click(screen.getByRole('button', { name: 'გუნდი' }));
    const sheet = screen.getByRole('dialog', { name: 'გუნდი' });
    expect(within(sheet).getAllByRole('button').map((b) => b.textContent)).toEqual(['ყველა გუნდი', 'Batumi M', 'Kutaisi M']);
    expect(within(sheet).getAllByRole('img')).toHaveLength(2);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Batumi M' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'გუნდი' })).toHaveTextContent('Batumi M');
  });

  it('has no position filter when no player has a position', () => {
    renderApp(<PlayersView players={players.map((pl) => ({ ...pl, position: null }))} />);
    expect(screen.queryByLabelText('პოზიცია')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'გუნდი' })).toBeInTheDocument();
  });

  it('says so when nothing matches', () => {
    renderApp(<PlayersView players={players} />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zzz' } });
    expect(screen.getByText('მონაცემი არ არის')).toBeInTheDocument();
  });
});

describe('PlayerView', () => {
  const player: PlayerDetail = {
    id: 1008, number: null, name: 'Abuseridze Abuser', position: null, height: null, birthYear: 2003,
    spikeReach: null, blockReach: null, photoUrl: null, teamId: 66, teamName: 'Batumi M',
    info: [{ label: 'birthDate', value: '2003-01-01' }, { label: 'nationality', value: 'GEO' }],
    statTables: [{ title: 'History', columns: ['Team', 'Period', 'Nationality'], rows: [['Batumi M', 'GNVF', 'GEO']] }],
  };

  it('shows the name, the team link and the details that exist', () => {
    const { container } = renderApp(<PlayerView player={player} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Abuseridze Abuser');
    expect(screen.getByRole('link', { name: 'Batumi M' })).toHaveAttribute('href', '/team/66');
    expect(screen.getByText('დაბადების თარიღი')).toBeInTheDocument();
    expect(screen.getByText('1 იანვარი 2003')).toBeInTheDocument();
    expect(screen.getByText('GEO', { selector: 'dd' })).toBeInTheDocument();
    expect(screen.queryByText('სიმაღლე')).not.toBeInTheDocument();
    noJunk(container);
  });

  it('shows the career table with translated headings', () => {
    renderApp(<PlayerView player={player} />);
    expect(screen.getByText('კარიერა')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'პერიოდი' })).toBeInTheDocument();
  });

  it('shows only the header for a player without any details', () => {
    renderApp(<PlayerView player={{ ...player, info: [], statTables: [], birthYear: null }} />);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
