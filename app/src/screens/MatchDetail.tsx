import type { MatchDetail as MatchDetailData, SetScore, TeamRef } from '@gnvf/parser';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Page } from '../components/Page';
import { StatTables } from '../components/StatTables';
import { TeamLogo } from '../components/TeamLogo';
import { pollInterval, useLiveOverlay, useResource } from '../hooks/data';
import { tbilisiNow } from '../lib/matches';
import { useCompetition, withComp } from '../state/competition';
import { formatDate, formatTime, winner } from '../lib/matches';
import { DASH, t } from '../strings';

function TeamSide({ team, won, comp }: { team: TeamRef; won: boolean; comp: number }) {
  const inner = (
    <>
      <TeamLogo team={team} size={64} />
      <span className={won ? 'hero-name win' : 'hero-name'}>{team.name || DASH}</span>
    </>
  );
  return team.id !== null ? <Link to={withComp(`/team/${team.id}`, comp)} className="hero-team">{inner}</Link> : <div className="hero-team">{inner}</div>;
}

/** The score after every rally of one set; loaded only once the set is opened. */
function SetPoints({ mId, set, live }: { mId: number; set: number; live: boolean }) {
  const { data, isLoading, isError } = useResource<SetScore[]>({ kind: 'points', mId, set }, { refetchInterval: live ? 15_000 : false });
  if (isLoading) return <p className="points-note">{t.loading}</p>;
  if (isError) return <p className="points-note">{t.loadError}</p>;
  if (!data || data.length === 0) return <p className="points-note">{t.noPoints}</p>;
  return (
    <ol className="points" aria-label={t.pointByPoint}>
      {data.map((p, i) => {
        const prev = i > 0 ? data[i - 1] : { home: 0, away: 0 };
        const homeScored = p.home > prev.home;
        return (
          <li key={i} className={`point ${homeScored ? 'point-home' : 'point-away'}`}>
            <span className={homeScored ? 'scored' : undefined}>{p.home}</span>
            <span className="point-sep">:</span>
            <span className={homeScored ? undefined : 'scored'}>{p.away}</span>
          </li>
        );
      })}
    </ol>
  );
}

function SetsCard({ match: m }: { match: MatchDetailData }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <section className="card sets-card" aria-label={t.sets}>
      <div className="set-row set-head" aria-hidden="true">
        <span />
        <span className="set-team"><TeamLogo team={m.home} size={24} /></span>
        <span />
        <span className="set-team"><TeamLogo team={m.away} size={24} /></span>
        <span />
      </div>
      <ul className="set-list">
        {m.sets.map((s, i) => {
          const current = m.status === 'live' && i === m.sets.length - 1;
          // The feed has rally scores for sets 1–5 of matches with an id (not for a golden set).
          const canOpen = m.id !== null && i < 5;
          const isOpen = open === i;
          const cls = (mine: number, theirs: number) => `set-pts${current ? ' set-current' : mine > theirs ? ' win' : ''}`;
          const row = (
            <>
              <span className="set-name">{t.set} {i + 1}</span>
              <span className={cls(s.home, s.away)}>{s.home}</span>
              <span className="set-colon">:</span>
              <span className={cls(s.away, s.home)}>{s.away}</span>
              <span className={`set-caret${isOpen ? ' is-open' : ''}`} aria-hidden="true">{canOpen ? '›' : ''}</span>
            </>
          );
          return (
            <li key={i}>
              {canOpen ? (
                <button type="button" className="set-row set-btn" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : i)}>{row}</button>
              ) : (
                <div className="set-row">{row}</div>
              )}
              {isOpen && m.id !== null && <SetPoints mId={m.id} set={i + 1} live={current} />}
            </li>
          );
        })}
      </ul>
    </section>
  );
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
          <TeamSide team={m.home} won={won === 'home'} comp={m.competitionId} />
          <div className="hero-score" aria-label="ანგარიში">
            {played ? `${m.homeSets ?? 0}:${m.awaySets ?? 0}` : DASH}
          </div>
          <TeamSide team={m.away} won={won === 'away'} comp={m.competitionId} />
        </div>
        <p className="hero-state">
          {m.status === 'live' ? <span className="badge-live">{t.live}</span> : m.status === 'finished' ? t.finished : t.notStarted}
        </p>
        {place && <p className="hero-place">{place}</p>}
      </section>

      {played && m.sets.length > 0 && <SetsCard match={m} />}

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
  const { competition } = useCompetition();
  const id = optNum(mId ?? null);
  // While the match is on or due, the page itself is re-read too, so the final result arrives.
  const state = useResource<MatchDetailData>(id === null ? null : { kind: 'match', mId: id }, {
    refetchInterval: (data) => pollInterval(competition.status, data ? [data] : undefined, tbilisiNow()),
  });
  const base = useMemo(() => (state.data ? [state.data] : []), [state.data]);
  const [live] = useLiveOverlay(base);
  return <Page state={state}>{(data) => <MatchDetailView match={{ ...data, ...live }} />}</Page>;
}
