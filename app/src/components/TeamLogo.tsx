import type { TeamRef } from '@gnvf/parser';
import { useState } from 'react';

export function initials(name: string): string {
  const words = name.replace(/["'“”]/g, '').split(/\s+/).filter(Boolean);
  return words.slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';
}

export function TeamLogo({ team, size = 36 }: { team: Pick<TeamRef, 'name' | 'logoUrl'>; size?: number }) {
  const [failed, setFailed] = useState(false);
  const style = { width: size, height: size, fontSize: Math.round(size * 0.36) };
  if (!team.logoUrl || failed) {
    return <span className="logo logo-fallback" style={style} aria-hidden="true">{initials(team.name)}</span>;
  }
  return (
    <img className="logo" style={style} src={team.logoUrl} alt="" role="img" loading="lazy" onError={() => setFailed(true)} />
  );
}
