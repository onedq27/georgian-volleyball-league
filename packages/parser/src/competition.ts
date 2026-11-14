import { clean, stripTags } from './html';
import type { Competition, Gender, Phase } from './types';

// Titles use underscores as separators ("_Men"), so \b is not enough: `_` counts as a word character.
const WOMEN = /(?<![a-z])(wom(en)?|female|girls?)(?![a-z])/i;
const MEN = /(?<![a-z])(men|male|boys?)(?![a-z])/i;

/** `unknown` both when nothing says the gender and when the text names men and women together. */
export function detectGender(name: string): Gender {
  const women = WOMEN.test(name);
  const men = MEN.test(name);
  if (women === men) return 'unknown';
  return women ? 'women' : 'men';
}

/** `2026/27` and `2026/2027` both become `2026/27`. */
export function detectSeason(name: string): string | null {
  const m = /(20\d{2})\s*[/\-–]\s*(?:20)?(\d{2})\b/.exec(name);
  return m ? `${m[1]}/${m[2]}` : null;
}

export function parseCompetitionHome(html: string, id: number): Omit<Competition, 'status'> | null {
  const teamIds = [...new Set([...html.matchAll(/TeamID=(\d+)/g)].map((m) => Number(m[1])))].sort((a, b) => a - b);
  if (teamIds.length === 0) return null;

  const headers = [...html.matchAll(/class="CompetitionDescription_Header"[^>]*>([^<]*)/g)]
    .map((m) => clean(m[1]))
    .filter((t): t is string => t !== null);
  // The same title is rendered several times, once truncated; the longest is the real one.
  const name = headers.sort((x, y) => y.length - x.length)[0] ?? `Competition ${id}`;

  const phases: Phase[] = [];
  const links = /<a\b[^>]*href="Competition(?:Matches|Standings)\.aspx\?ID=\d+&(?:amp;)?PID=(\d+)"[^>]*>([\s\S]*?)<\/a>/g;
  for (const m of html.matchAll(links)) {
    const pid = Number(m[1]);
    if (phases.some((p) => p.pid === pid)) continue;
    const label = stripTags(m[2]);
    // With a single phase the link is just the menu entry itself.
    phases.push({ pid, name: label && !/^(matches|standings?)$/i.test(label) ? label : null });
  }

  // Some titles ("High League") only say the gender in their phase names.
  const titled = WOMEN.test(name) || MEN.test(name);
  const gender = titled ? detectGender(name) : detectGender(phases.map((p) => p.name ?? '').join(' '));

  return { id, name, season: detectSeason(name), gender, phases, teamIds };
}
