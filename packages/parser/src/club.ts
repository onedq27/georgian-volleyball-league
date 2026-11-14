import type { Gender } from './types';

/**
 * A team gets a new id every season, so images from earlier seasons are matched by club:
 * the team name without its gender letter, "Volleyball Club", sponsor in quotes and punctuation.
 */
export function clubKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/["“”'][^"“”']*["“”']/g, ' ')
    .replace(/volleyball\s+club?\w*/g, ' ')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+[mw]\s*$/, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Gender from the trailing "M" / "W" of a team name, when it has one. */
export function teamGender(name: string): Exclude<Gender, 'unknown'> | null {
  const m = /\s([MW])\s*$/.exec(name);
  return m ? (m[1] === 'M' ? 'men' : 'women') : null;
}

function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length];
}

/**
 * Looks a club up by key. Long names tolerate a small spelling difference ("Dedoflitskaro" /
 * "Dedoflistskaro"); short ones must match exactly, because there one letter is another club
 * ("Tbilisi" / "Tfilisi").
 */
export function findClub<T>(map: Record<string, T>, key: string): T | undefined {
  if (key === '') return undefined;
  if (key in map) return map[key];
  if (key.length < 10) return undefined;
  const near = Object.keys(map).find((k) => k.length >= 10 && distance(k, key) <= 2);
  return near === undefined ? undefined : map[near];
}

/** Club images gathered from every season: logos by club, team photos by club and gender. */
export interface ClubImages {
  logos: Record<string, string>;
  photos: Record<string, { url: string; season: string | null }>;
}
