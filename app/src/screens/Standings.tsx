import type { Match, Standings as StandingsData, TeamRef } from '@gnvf/parser';
import { Link } from 'react-router-dom';
import { Page } from '../components/Page';
import { EmptyState } from '../components/Status';
import { StandingsTable } from '../components/StandingsTable';
import { TeamLogo } from '../components/TeamLogo';
import { useMatches, useResource } from '../hooks/data';
import { buildCross } from '../lib/matches';
import { useCompId, useCompetition, withComp } from '../state/competition';
import { t } from '../strings';

/** Home teams in rows, away teams in columns, like the federation's "Results Breakdown". */
export function CrossTable({ teams, matches }: { teams: TeamRef[]; matches: Match[] }) {
  const cross = buildCross(teams, matches);
  const comp = useCompId();
  return (
    <div className="card table-card">
      <div className="table-scroll">
        <table className="cross">
          <thead>
            <tr>
              <th className="cross-corner" />
              {teams.map((tm) => (
                <th key={tm.id} className="num" title={tm.name}><TeamLogo team={tm} size={22} /></th>
              ))}
            </tr>
          </thead>
          <tbody>
            {teams.map((home) => (
              <tr key={home.id}>
                <th scope="row" className="cross-team">
                  <span className="cross-team-in"><TeamLogo team={home} size={22} /><span>{home.name}</span></span>
                </th>
                {teams.map((away) => {
                  if (home.id === away.id) return <td key={away.id} className="cross-self" />;
                  const cell = cross.cell(home.id!, away.id!);
                  if (!cell) return <td key={away.id} className="num" />;
                  const text = `${cell.homeSets}:${cell.awaySets}`;
                  const cls = `num ${cell.homeSets > cell.awaySets ? 'cross-win' : 'cross-loss'}`;
                  return (
                    <td key={away.id} className={cls}>
                      {cell.matchId !== null ? <Link to={withComp(`/match/${cell.matchId}`, comp)}>{text}</Link> : text}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function Standings() {
  const { pid } = useCompetition();
  const standings = useResource<StandingsData>({ kind: 'standings', pid });
  const matches = useMatches();
  return (
    <Page state={standings}>
      {(data) => {
        if (data.rows.length === 0) return <EmptyState />;
        const teams = data.rows.map((r) => r.team).filter((tm) => tm.id !== null);
        const anyResult = matches.matches.some((m) => m.status === 'finished');
        return (
          <>
            <StandingsTable rows={data.rows} />
            {anyResult && (
              <section className="section">
                <h2 className="section-title">{t.crossTable}</h2>
                <CrossTable teams={teams} matches={matches.matches} />
              </section>
            )}
          </>
        );
      }}
    </Page>
  );
}
