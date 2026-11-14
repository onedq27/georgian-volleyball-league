import type { Match, Team as TeamData } from '@gnvf/parser';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { MatchCard } from '../components/MatchCard';
import { Page } from '../components/Page';
import { EmptyState } from '../components/Status';
import { TeamLogo } from '../components/TeamLogo';
import { teamPhoto, useClubImages } from '../hooks/clubImages';
import { useMatches, useResource } from '../hooks/data';
import { useCompId, useCompetition, withComp } from '../state/competition';
import { DASH, t } from '../strings';

const or = (v: number | string | null) => (v === null || v === '' ? DASH : v);

interface Photo { url: string; season: string | null }

/** `photo` may come from an earlier season of the same club; it is then captioned with that season. */
export function TeamView({ team, matches, photo, season }: { team: TeamData; matches: Match[]; photo?: Photo | null; season?: string | null }) {
  const comp = useCompId();
  const [photoFailed, setPhotoFailed] = useState(false);
  const own = matches.filter((m) => m.home.id === team.id || m.away.id === team.id);
  return (
    <>
      <header className="entity-head">
        <TeamLogo team={team} size={72} />
        <h1>{team.name || DASH}</h1>
      </header>

      {photo && !photoFailed && (
        <figure className="card team-photo">
          <img src={photo.url} alt={team.name} loading="lazy" onError={() => setPhotoFailed(true)} />
          {photo.season && photo.season !== season && <figcaption>{t.photoFrom(photo.season)}</figcaption>}
        </figure>
      )}

      <section className="section">
        <h2 className="section-title">{t.roster}</h2>
        {team.roster.length === 0 ? <EmptyState /> : (
          <div className="card table-card">
            <div className="table-scroll">
              <table className="plain roster" aria-label={t.roster}>
                <thead>
                  <tr>
                    <th className="num">{t.col.number}</th><th>{t.col.name}</th><th>{t.col.position}</th>
                    <th className="num">{t.col.height}</th><th className="num">{t.col.born}</th>
                    <th className="num">{t.col.spike}</th><th className="num">{t.col.block}</th>
                  </tr>
                </thead>
                <tbody>
                  {team.roster.map((p) => (
                    <tr key={p.id}>
                      <td className="num">{or(p.number)}</td>
                      <td><Link to={withComp(`/player/${team.id}/${p.id}`, comp)}>{p.name}</Link></td>
                      <td>{p.position ? (t.position[p.position] ?? p.position) : DASH}</td>
                      <td className="num">{or(p.height)}</td>
                      <td className="num">{or(p.birthYear)}</td>
                      <td className="num">{or(p.spikeReach)}</td>
                      <td className="num">{or(p.blockReach)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {team.coaches.length > 0 && (
        <section className="section">
          <h2 className="section-title">{t.coaches}</h2>
          <ul className="card plain-list">
            {team.coaches.map((c, i) => (
              <li key={c.id ?? i}><strong>{c.name}</strong>{c.role && <span className="muted">{c.role}</span>}</li>
            ))}
          </ul>
        </section>
      )}

      {own.length > 0 && (
        <section className="section">
          <h2 className="section-title">{t.matches}</h2>
          <div className="stack">{own.map((m) => <MatchCard key={m.key} match={m} />)}</div>
        </section>
      )}

      {team.history.length > 0 && (
        <section className="section">
          <h2 className="section-title">{t.history}</h2>
          <ul className="card plain-list">
            {team.history.map((h, i) => (
              <li key={i}><span className="muted">{h.year ?? DASH}</span><span>{h.name}</span></li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

export function Team() {
  const { teamId } = useParams();
  const id = teamId && /^\d+$/.test(teamId) ? Number(teamId) : null;
  const state = useResource<TeamData>(id === null ? null : { kind: 'team', teamId: id });
  const matches = useMatches();
  const { competition } = useCompetition();
  const images = useClubImages();
  return (
    <Page state={state}>
      {(team) => (
        <TeamView
          team={team}
          matches={matches.matches}
          photo={teamPhoto(images, team.name, competition.gender)}
          season={competition.season}
        />
      )}
    </Page>
  );
}
