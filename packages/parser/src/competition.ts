import { clean, decode, load } from './html';
import type { Competition, Gender, Phase } from './types';

export function detectGender(name: string): Gender {
  if (/\bwom(en)?\b|\bfemale\b|\bgirls?\b|\bW\b/i.test(name)) return 'women';
  if (/\bmen\b|\bmale\b|\bboys?\b|\bM\b/i.test(name)) return 'men';
  return 'unknown';
}

/** `2026/27` and `2026/2027` both become `2026/27`. */
export function detectSeason(name: string): string | null {
  const m = /(20\d{2})\s*[/\-–]\s*(?:20)?(\d{2})\b/.exec(name);
  return m ? `${m[1]}/${m[2]}` : null;
}

export function parseCompetitionHome(html: string, id: number): Omit<Competition, 'status'> | null {
  const teamIds = [...new Set([...html.matchAll(/TeamID=(\d+)/g)].map((m) => Number(m[1])))];
  if (teamIds.length === 0) return null;

  const doc = load(html);
  const headers = doc.root
    .querySelectorAll('.CompetitionDescription_Header')
    .map((h) => clean(h.text))
    .filter((t): t is string => t !== null);
  // The same title is rendered several times, once truncated; the longest is the real one.
  const name = headers.sort((a, b) => b.length - a.length)[0] ?? `Competition ${id}`;

  const phases: Phase[] = [];
  for (const a of doc.root.querySelectorAll('a')) {
    const href = decode(a.getAttribute('href') ?? '');
    const m = /Competition(?:Matches|Standings)\.aspx\?ID=\d+&PID=(\d+)/.exec(href);
    if (!m) continue;
    const pid = Number(m[1]);
    if (phases.some((p) => p.pid === pid)) continue;
    const label = clean(a.text);
    // With a single phase the link is just the menu entry itself.
    phases.push({ pid, name: label && !/^(matches|standings?)$/i.test(label) ? label : null });
  }

  return { id, name, season: detectSeason(name), gender: detectGender(name), phases, teamIds };
}
