import { clean, float, int, teamIdFromLogo } from './html';
import type { StandingRow, Standings } from './types';
import { urls } from './urls';

/**
 * Upstream repeats the same element ids (`TeamName`, `Points`, …) in every row, so the page is
 * cut into one chunk per team logo and the labelled spans are read out of each chunk.
 */
export function parseStandings(html: string): Standings {
  const title = /lbl_title[^>]*>([^<]*)/.exec(html);
  const phaseName = phaseFromTitle(clean(title?.[1]));

  const starts = [...html.matchAll(/id="TeamLogo"/g)].map((m) => m.index!);
  const rows: StandingRow[] = [];
  starts.forEach((start, i) => {
    const chunk = html.slice(start, starts[i + 1] ?? html.length);
    const field = new Map<string, string>();
    for (const m of chunk.matchAll(/<span id="([A-Za-z0-9]+)"[^>]*>([^<]*)/g)) {
      if (!field.has(m[1])) field.set(m[1], m[2]);
    }
    const name = clean(field.get('TeamName'));
    if (!name) return;
    const id = teamIdFromLogo(chunk.slice(0, 400));
    const n = (k: string) => int(field.get(k)) ?? 0;
    rows.push({
      rank: rows.length + 1,
      team: { id, name, logoUrl: id === null ? null : urls.teamLogo(id) },
      points: n('Points'),
      played: n('MatchesPlayed'),
      won: n('WonMatches'),
      lost: n('LostMatches'),
      setsWon: n('SetsWon'),
      setsLost: n('SetsLost'),
      pointsWon: n('PuntiFatti'),
      pointsLost: n('PuntiSubiti'),
      breakdown: {
        w30: n('Final30'), w31: n('Final31'), w32: n('Final32'),
        l23: n('Final23'), l13: n('Final13'), l03: n('Final03'),
      },
      setRatio: float(field.get('QuotSet')),
      pointRatio: float(field.get('QuotPoints')),
      penalty: float(field.get('Penalty')),
    });
  });
  return { phaseName, rows };
}

/** `Round 1 Men Round 1 Men Standing` → `Round 1 Men` (upstream prints the name twice). */
function phaseFromTitle(title: string | null): string | null {
  if (!title) return null;
  const t = title.replace(/\s*Standing.*$/i, '').trim();
  const half = t.length >> 1;
  if (t.length % 2 === 1 && t.slice(0, half) === t.slice(half + 1)) return t.slice(0, half);
  return t || null;
}
