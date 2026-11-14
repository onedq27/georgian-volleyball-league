import { clubKey, teamGender, urls, type ClubImages, type Gender, type TeamRef } from '@gnvf/parser';

export interface SeasonTeams { season: string | null; gender: Gender; teams: TeamRef[] }

/**
 * Finds, for every club, the newest logo and (per gender) the newest team photo the federation
 * has uploaded in any season. `seasons` must be ordered newest first; `exists` says whether an
 * image URL really serves an image (the image server answers 500 for missing ones).
 */
export async function buildClubImages(seasons: SeasonTeams[], exists: (url: string) => Promise<boolean>): Promise<ClubImages> {
  const out: ClubImages = { logos: {}, photos: {} };
  const check = (url: string) => exists(url).catch(() => false);
  for (const s of seasons) {
    for (const team of s.teams) {
      const key = clubKey(team.name);
      if (team.id === null || key === '') continue;
      if (!(key in out.logos) && (await check(urls.teamLogo(team.id)))) out.logos[key] = urls.teamLogo(team.id);
      const gender = teamGender(team.name) ?? (s.gender === 'unknown' ? null : s.gender);
      if (gender === null) continue;
      const photoKey = `${key}|${gender}`;
      if (!(photoKey in out.photos) && (await check(urls.teamPhoto(team.id)))) {
        out.photos[photoKey] = { url: urls.teamPhoto(team.id), season: s.season };
      }
    }
  }
  return out;
}
