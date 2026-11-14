import type { TeamRef } from '@gnvf/parser';
import { Link } from 'react-router-dom';
import { Page } from '../components/Page';
import { EmptyState } from '../components/Status';
import { TeamLogo } from '../components/TeamLogo';
import { useResource } from '../hooks/data';

export function Teams() {
  const state = useResource<TeamRef[]>({ kind: 'teams' });
  return (
    <Page state={state}>
      {(teams) =>
        teams.length === 0 ? <EmptyState /> : (
          <div className="team-grid">
            {teams.map((tm) => (
              <Link key={tm.id} to={`/team/${tm.id}`} className="card team-tile">
                <TeamLogo team={tm} size={56} />
                <span>{tm.name}</span>
              </Link>
            ))}
          </div>
        )
      }
    </Page>
  );
}
