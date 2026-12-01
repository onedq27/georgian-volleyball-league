import { match } from '../lib/fixtures';
import { createPersister, shouldSave } from './persist';

const query = (queryKey: unknown[], data: unknown, status = 'success') => ({ queryKey, state: { status, data } });
const env = (data: unknown) => ({ data, fetchedAt: '2026-11-14T12:00:00.000Z', stale: false });
const key = (path: string) => ['resource', 15, 'current', path];

describe('shouldSave', () => {
  it('saves the competitions list and ordinary resources', () => {
    expect(shouldSave(query(['competitions'], []))).toBe(true);
    expect(shouldSave(query(key('/api/c/15/standings?pid=23'), env({ rows: [] })))).toBe(true);
    expect(shouldSave(query(key('/api/c/15/matches?pid=23'), env([match({ status: 'finished' }), match({ status: 'scheduled' })])))).toBe(true);
  });

  it('never saves live scores', () => {
    expect(shouldSave(query(key('/api/c/15/live'), env([])))).toBe(false);
  });

  it('never saves a matches list or a match page while a match is being played', () => {
    expect(shouldSave(query(key('/api/c/15/matches?pid=23'), env([match({ status: 'finished' }), match({ status: 'live' })])))).toBe(false);
    expect(shouldSave(query(key('/api/c/15/match/386'), env(match({ status: 'live' }))))).toBe(false);
    expect(shouldSave(query(key('/api/c/15/match/386'), env(match({ status: 'finished' }))))).toBe(true);
  });

  it('saves nothing that failed or is still loading, and nothing it does not know', () => {
    expect(shouldSave(query(['competitions'], undefined, 'pending'))).toBe(false);
    expect(shouldSave(query(['competitions'], undefined, 'error'))).toBe(false);
    expect(shouldSave(query(['club-images'], { logos: {}, photos: {} }))).toBe(false);
  });
});

describe('createPersister', () => {
  it('gives up quietly when the browser storage cannot be used', () => {
    vi.stubGlobal('localStorage', { get length(): number { throw new Error('denied'); }, getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } });
    try {
      expect(createPersister()).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
