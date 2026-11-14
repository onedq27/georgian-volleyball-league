import { clubKey, findClub, teamGender, type ClubImages, type Gender } from '@gnvf/parser';
import { useQuery } from '@tanstack/react-query';

const BASE = import.meta.env.BASE_URL;

/** The map made by the archive step; if this build has none, the copy shipped with the app. */
async function load(): Promise<ClubImages> {
  for (const file of ['archive/club-images.json', 'club-images.json']) {
    try {
      const res = await fetch(`${BASE}${file}`);
      if (res.ok) return (await res.json()) as ClubImages;
    } catch {
      // try the next source
    }
  }
  return { logos: {}, photos: {} };
}

/** Logos and team photos of clubs from every season (undefined until loaded). */
export function useClubImages(): ClubImages | undefined {
  return useQuery({ queryKey: ['club-images'], queryFn: load, staleTime: Infinity, gcTime: Infinity, retry: false }).data;
}

/** A club's logo from the newest season that has one. */
export function clubLogo(images: ClubImages | undefined, teamName: string): string | null {
  return images ? (findClub(images.logos, clubKey(teamName)) ?? null) : null;
}

/** The newest photo of this club's team of the same gender (from the name, else the competition). */
export function teamPhoto(
  images: ClubImages | undefined,
  teamName: string,
  competitionGender: Gender,
): { url: string; season: string | null } | null {
  if (!images) return null;
  const gender = teamGender(teamName) ?? (competitionGender === 'unknown' ? null : competitionGender);
  if (gender === null) return null;
  const key = clubKey(teamName);
  const byClub: Record<string, { url: string; season: string | null }> = {};
  for (const [k, v] of Object.entries(images.photos)) {
    const [club, g] = k.split('|');
    if (g === gender) byClub[club] = v;
  }
  return findClub(byClub, key) ?? null;
}
