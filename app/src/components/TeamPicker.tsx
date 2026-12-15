import { useState } from 'react';
import { createPortal } from 'react-dom';
import { t } from '../strings';
import { TeamLogo } from './TeamLogo';

export interface TeamOption { id: string; name: string; logoUrl: string | null }

/** Team filter: a button that opens a sheet listing the teams with their logos. */
export function TeamPicker({ teams, value, onChange }: { teams: TeamOption[]; value: string; onChange(id: string): void }) {
  const [open, setOpen] = useState(false);
  const current = teams.find((tm) => tm.id === value);
  const pick = (id: string) => {
    onChange(id);
    setOpen(false);
  };
  return (
    <>
      <button type="button" className="select team-pick" aria-label={t.col.team} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {current && <TeamLogo team={current} size={22} />}
        <span>{current ? current.name : t.allTeams}</span>
      </button>
      {open && createPortal(
        <div className="sheet-backdrop" onClick={() => setOpen(false)}>
          <div className="sheet team-sheet" role="dialog" aria-label={t.col.team} onClick={(e) => e.stopPropagation()}>
            <h2 className="sheet-title">{t.col.team}</h2>
            <ul className="team-options">
              <li>
                <button type="button" className={`team-option${value === '' ? ' on' : ''}`} aria-pressed={value === ''} onClick={() => pick('')}>
                  <span className="team-option-all" aria-hidden="true" />
                  <span>{t.allTeams}</span>
                </button>
              </li>
              {teams.map((tm) => (
                <li key={tm.id}>
                  <button type="button" className={`team-option${value === tm.id ? ' on' : ''}`} aria-pressed={value === tm.id} onClick={() => pick(tm.id)}>
                    <TeamLogo team={tm} size={26} />
                    <span>{tm.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
