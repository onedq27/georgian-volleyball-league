import { describe, expect, it } from 'vitest';
import { buildClubImages } from '../club-images';

const t = (id: number, name: string) => ({ id, name, logoUrl: null });
const has = (ids: number[]) => async (url: string) => ids.some((id) => url.endsWith(`_${id}.jpg`));

describe('buildClubImages', () => {
  const seasons = [
    { season: '2026/27', gender: 'men' as const, teams: [t(66, 'Batumi M'), t(70, 'Kutaisi "Aieti" M')] },
    { season: '2025/26', gender: 'men' as const, teams: [t(48, 'Batumi M'), t(52, 'Kutaisi M')] },
    { season: '2025/26', gender: 'women' as const, teams: [t(58, 'Batumi W'), t(62, 'Kutaisi W')] },
    { season: '2024/25', gender: 'men' as const, teams: [t(32, 'Batumi M')] },
  ];

  it('takes each club logo from the newest season that has one', async () => {
    const out = await buildClubImages(seasons, has([48, 52, 32]));
    expect(out.logos.batumi).toContain('TeamLogo_48.jpg');
    expect(out.logos.kutaisi).toContain('TeamLogo_52.jpg');
  });

  it('prefers the current season when it has a logo', async () => {
    const out = await buildClubImages(seasons, has([66, 48]));
    expect(out.logos.batumi).toContain('TeamLogo_66.jpg');
  });

  it('keeps team photos per gender with the season they are from', async () => {
    const out = await buildClubImages(seasons, has([48, 62, 32]));
    expect(out.photos['batumi|men']).toEqual({ url: expect.stringContaining('TeamPhoto_48.jpg'), season: '2025/26' });
    expect(out.photos['kutaisi|women']).toMatchObject({ season: '2025/26' });
    expect(out.photos['kutaisi|men']).toBeUndefined();
    expect(out.photos['batumi|women']).toBeUndefined();
  });

  it('leaves out clubs without any image and survives a failing check', async () => {
    const out = await buildClubImages(seasons, async () => {
      throw new Error('network');
    });
    expect(out).toEqual({ logos: {}, photos: {} });
  });

  it('takes the gender of a team in a joint competition from its name, or skips its photo', async () => {
    const out = await buildClubImages(
      [{ season: '2023/24', gender: 'unknown' as const, teams: [t(24, 'Batumi Volleyball Club M'), t(25, 'Gori Volleyball Club')] }],
      async () => true,
    );
    expect(out.photos['batumi|men']).toBeDefined();
    expect(Object.keys(out.photos)).toEqual(['batumi|men']);
    expect(out.logos.gori).toBeDefined();
  });
});
