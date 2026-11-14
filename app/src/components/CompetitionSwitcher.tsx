import type { Competition } from '@gnvf/parser';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { t } from '../strings';

interface Props { all: Competition[]; current: Competition; onSelect(id: number): void }

const seasonOf = (c: Competition) => c.season ?? t.seasonUnknown;

/** Header button that opens a sheet with every season and the competitions it has. */
export function CompetitionSwitcher({ all, current, onSelect }: Props) {
  const [open, setOpen] = useState(false);
  const seasons = [...new Set(all.map(seasonOf))];

  return (
    <>
      <button type="button" className="switcher" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <span className="switcher-season">{seasonOf(current)}</span>
        <span className="switcher-gender">{t.gender[current.gender]}</span>
        <span className="switcher-caret" aria-hidden="true">▾</span>
      </button>
      {/* In a portal: the blurred header would otherwise become the sheet's positioning box. */}
      {open && createPortal(
        <div className="sheet-backdrop" onClick={() => setOpen(false)}>
          <div className="sheet" role="dialog" aria-label={t.chooseCompetition} onClick={(e) => e.stopPropagation()}>
            <h2 className="sheet-title">{t.chooseCompetition}</h2>
            {seasons.map((season) => (
              <section key={season} className="sheet-season">
                <h3>{season}</h3>
                <div className="sheet-options">
                  {all.filter((c) => seasonOf(c) === season).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`chip chip-lg${c.id === current.id ? ' chip-on' : ''}`}
                      title={c.name}
                      onClick={() => {
                        onSelect(c.id);
                        setOpen(false);
                      }}
                    >
                      {t.gender[c.gender]}
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
