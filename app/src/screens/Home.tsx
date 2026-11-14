import type { Match, StandingRow, Standings } from '@gnvf/parser';
import { Link } from 'react-router-dom';
import { MatchCard } from '../components/MatchCard';
import { Page } from '../components/Page';
import { EmptyState } from '../components/Status';
import { StandingsTable } from '../components/StandingsTable';
import { useMatches, useResource } from '../hooks/data';
import { groupForHome, tbilisiNow } from '../lib/matches';
import { useCompetition } from '../state/competition';
import { t } from '../strings';

function Section({ title, matches, live }: { title: string; matches: Match[]; live?: boolean }) {
  if (matches.length === 0) return null;
  return (
    <section className="section">
      <h2 className={live ? 'section-title is-live' : 'section-title'}>{title}</h2>
      <div className="stack">{matches.map((m) => <MatchCard key={m.key} match={m} />)}</div>
    </section>
  );
}

export function HomeView({ matches, standings, now }: { matches: Match[]; standings: StandingRow[]; now: string }) {
  const g = groupForHome(matches, now);
  if (matches.length === 0 && standings.length === 0) return <EmptyState />;
  return (
    <>
      <Section title={t.liveNow} matches={g.live} live />
      <Section title={t.today} matches={g.today} />
      <Section title={t.recent} matches={g.recent} />
      <Section title={t.upcoming} matches={g.upcoming} />
      {matches.length > 0 && <Link to="/matches" className="more-link">{t.allMatches} →</Link>}
      {standings.length > 0 && (
        <section className="section">
          <h2 className="section-title">{t.tableTop}</h2>
          <StandingsTable rows={standings} limit={4} />
          <Link to="/standings" className="more-link">{t.wholeTable} →</Link>
        </section>
      )}
    </>
  );
}

export function Home() {
  const { pid } = useCompetition();
  const matches = useMatches();
  const standings = useResource<Standings>({ kind: 'standings', pid });
  return (
    <Page state={matches}>
      {() => <HomeView matches={matches.matches} standings={standings.data?.rows ?? []} now={tbilisiNow()} />}
    </Page>
  );
}
