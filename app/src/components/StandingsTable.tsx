import type { StandingRow } from '@gnvf/parser';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useCompId, withComp } from '../state/competition';
import { DASH, t } from '../strings';
import { TeamLogo } from './TeamLogo';

const or = (n: number | null, digits?: number) => (n === null ? DASH : digits === undefined ? n : n.toFixed(digits));

/** `limit` shows only the top of the table (home screen) without the detail toggle. */
export function StandingsTable({ rows, limit }: { rows: StandingRow[]; limit?: number }) {
  const [full, setFull] = useState(false);
  const comp = useCompId();
  const shown = limit ? rows.slice(0, limit) : rows;
  return (
    <div className="card table-card">
      {!limit && (
        <div className="table-tools">
          <button type="button" className="chip" aria-pressed={full} onClick={() => setFull(!full)}>
            {full ? t.compact : t.full}
          </button>
        </div>
      )}
      <div className="table-scroll">
        <table className="standings">
          <thead>
            <tr>
              <th className="num">#</th>
              <th className="team-col">{t.col.team}</th>
              <th className="num">{t.col.played}</th>
              <th className="num">{t.col.wonLost}</th>
              <th className="num">{t.col.sets}</th>
              {full && (
                <>
                  <th className="num">{t.col.balls}</th>
                  <th className="num">3:0</th><th className="num">3:1</th><th className="num">3:2</th>
                  <th className="num">2:3</th><th className="num">1:3</th><th className="num">0:3</th>
                  <th className="num">{t.col.setRatio}</th>
                  <th className="num">{t.col.pointRatio}</th>
                  <th className="num">{t.col.penalty}</th>
                </>
              )}
              <th className="num pts">{t.col.points}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={`${r.rank}-${r.team.name}`}>
                <td className="num rank">{r.rank}</td>
                <td className="team-col">
                  {r.team.id !== null ? (
                    <Link to={withComp(`/team/${r.team.id}`, comp)} className="team-link">
                      <TeamLogo team={r.team} size={24} />
                      <span>{r.team.name}</span>
                    </Link>
                  ) : (
                    <span className="team-link"><TeamLogo team={r.team} size={24} /><span>{r.team.name}</span></span>
                  )}
                </td>
                <td className="num">{r.played}</td>
                <td className="num">{r.won}–{r.lost}</td>
                <td className="num">{r.setsWon}:{r.setsLost}</td>
                {full && (
                  <>
                    <td className="num">{r.pointsWon}:{r.pointsLost}</td>
                    <td className="num">{r.breakdown.w30}</td><td className="num">{r.breakdown.w31}</td>
                    <td className="num">{r.breakdown.w32}</td><td className="num">{r.breakdown.l23}</td>
                    <td className="num">{r.breakdown.l13}</td><td className="num">{r.breakdown.l03}</td>
                    <td className="num">{or(r.setRatio, 2)}</td>
                    <td className="num">{or(r.pointRatio, 3)}</td>
                    <td className="num">{or(r.penalty)}</td>
                  </>
                )}
                <td className="num pts">{r.points}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
