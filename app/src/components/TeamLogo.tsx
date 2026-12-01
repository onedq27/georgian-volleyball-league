import type { TeamRef } from '@gnvf/parser';
import { useState } from 'react';
import { clubLogo, useClubImages } from '../hooks/clubImages';

export function initials(name: string): string {
  const words = name.replace(/["'“”]/g, '').split(/\s+/).filter(Boolean);
  return words.slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';
}

interface Props {
  team: Pick<TeamRef, 'name' | 'logoUrl'>;
  size?: number;
  /** False for pictures that are not club logos (player photos): no club logo is borrowed for them. */
  club?: boolean;
}

/**
 * This season's logo; if the federation has not uploaded one, the club's logo from an earlier
 * season; if there is none either, the initials.
 */
export function TeamLogo({ team, size = 36, club = true }: Props) {
  const images = useClubImages();
  const [failed, setFailed] = useState<string[]>([]);
  const earlier = club ? clubLogo(images, team.name) : null;
  const src = [team.logoUrl, earlier].find((url): url is string => !!url && !failed.includes(url));
  const style = { width: size, height: size, fontSize: Math.round(size * 0.36) };
  if (!src) {
    return <span className="logo logo-fallback" style={style} aria-hidden="true">{initials(team.name)}</span>;
  }
  // A new element per address, loaded at once: on the iPhone a broken lazy image that was given the
  // earlier logo's address stayed an empty dot in the table header.
  return <img key={src} className="logo" style={style} src={src} alt="" role="img" onError={() => setFailed((f) => [...f, src])} />;
}
