import { competition } from '../lib/fixtures';
import { pickDefault } from './competition';

const all = [
  competition({ id: 16, gender: 'women' }),
  competition({ id: 15 }),
  competition({ id: 12, season: '2025/26', status: 'archive' }),
];

describe('pickDefault', () => {
  it('prefers the competition chosen last time', () => {
    expect(pickDefault(all, 12)?.id).toBe(12);
  });
  it('otherwise opens the newest men competition that is being played', () => {
    expect(pickDefault(all, null)?.id).toBe(15);
    expect(pickDefault(all, 999)?.id).toBe(15);
  });
  it('falls back to any current competition, then to the newest of all', () => {
    expect(pickDefault([all[0], all[2]], null)?.id).toBe(16);
    expect(pickDefault([all[2]], null)?.id).toBe(12);
    expect(pickDefault([], null)).toBeNull();
  });
});
