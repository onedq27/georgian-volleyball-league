import type { MatchDetail as MatchDetailData, TeamRef } from '@gnvf/parser';
import { useMemo } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Page } from '../components/Page';
import { StatTables } from '../components/StatTables';
import { TeamLogo } from '../components/TeamLogo';
import { useLiveOverlay, useResource } from '../hooks/data';
import { formatDate, formatTime, winner } from '../lib/matches';
import { DASH, t } from '../strings';

function TeamSide({ team, won }: { team: TeamRef; won: boolean }) {
  const inner = (
    <>
      <TeamLogo team={team} size={64} />
      <span className={won ? 'hero-name win' : 'hero-name'}>{team.name || DASH}</span>
    </>
  );
  return team.id !== null ? <Link to={`/team/${team.id}`} className="hero-team">{inner}</Link> : <div className="hero-team">{inner}</div>;
}

export function MatchDetailView({ match: m }: { match: MatchDetailData }) {
  const won = winner(m);
  const time = formatTime(m.dateTime);
  const place = [m.venue, m.city].filter(Boolean).join(', ');
  const played = m.status !== 'scheduled';
  return (
    <>
      <section className={`card hero${m.status === 'live' ? ' is-live' : ''}`}>
        <p className="hero-when">{formatDate(m.dateTime)}{time ? ` · ${time}` : ''}</p>
        <div className="hero-row">
          <TeamSide team={m.home} won={won === 'home'} />
          <div className="hero-score" aria-label="ანგარიში">
            {played ? `${m.homeSets ?? 0}:${m.awaySets ?? 0}` : DASH}
          </div>
          <TeamSide team={m.away} won={won === 'away'} />
        </div>
        <p className="hero-state">
          {m.status === 'live' ? <span className="badge-live">{t.live}</span> : m.status === 'finished' ? t.finished : t.notStarted}
        </p>
        {place && <p className="hero-place">{place}</p>}
      </section>

      {played && m.sets.length > 0 && (
        <div className="card table-card">
          <div className="table-scroll">
            <table className="sets" aria-label={t.sets}>
              <thead>
                <tr>
                  <th />
                  {m.sets.map((_, i) => <th key={i} className="num">{i + 1}</th>)}
                </tr>
              </thead>
              <tbody>
                {(['home', 'away'] as const).map((side) => (
                  <tr key={side}>
                    <th scope="row" title={m[side].name}><TeamLogo team={m[side]} size={24} /></th>
                    {m.sets.map((s, i) => {
                      const mine = s[side];
                      const theirs = side === 'home' ? s.away : s.home;
                      const current = m.status === 'live' && i === m.sets.length - 1;
                      return <td key={i} className={`num${!current && mine > theirs ? ' win' : ''}${current ? ' set-current' : ''}`}>{mine}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {m.statTables.length > 0 && (
        <section className="section">
          <h2 className="section-title">{t.statistics}</h2>
          <StatTables tables={m.statTables} />
        </section>
      )}
    </>
  );
}

const optNum = (raw: string | null) => (raw && /^\d+$/.test(raw) ? Number(raw) : null);

export function MatchDetail() {
  const { mId } = useParams();
  const [query] = useSearchParams();
  const id = optNum(mId ?? null);
  const state = useResource<MatchDetailData>(
    id === null ? null : { kind: 'match', mId: id, cid: optNum(query.get('cid')), pid: optNum(query.get('pid')) },
  );
  const base = useMemo(() => (state.data ? [state.data] : []), [state.data]);
  const [live] = useLiveOverlay(base);
  return <Page state={state}>{(data) => <MatchDetailView match={{ ...data, ...live }} />}</Page>;
}
