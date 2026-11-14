import { describe, expect, it } from 'vitest';
import { clubKey, findClub, teamGender } from '../src';

describe('clubKey', () => {
  it('is the same for one club across seasons, genders and spellings of the suffix', () => {
    expect(clubKey('Batumi M')).toBe('batumi');
    expect(clubKey('Batumi W')).toBe('batumi');
    expect(clubKey('Batumi Volleyball Club M')).toBe('batumi');
    expect(clubKey('Kutaisi "Aieti" M')).toBe('kutaisi');
    expect(clubKey('Kutaisi M')).toBe('kutaisi');
    expect(clubKey('EU Un. W')).toBe('eu un');
    expect(clubKey('  UG   M ')).toBe('ug');
  });
  it('keeps different clubs apart', () => {
    expect(clubKey('Tbilisi W')).not.toBe(clubKey('Tfilisi W'));
    expect(clubKey('GTU M')).not.toBe(clubKey('UG M'));
  });
  it('is empty for an empty name', () => {
    expect(clubKey('')).toBe('');
  });
});

describe('teamGender', () => {
  it('reads the trailing M or W', () => {
    expect(teamGender('Batumi M')).toBe('men');
    expect(teamGender('UG W')).toBe('women');
    expect(teamGender('Batumi Volleyball Club M')).toBe('men');
    expect(teamGender('Gori Volleyball Club')).toBeNull();
  });
});

describe('findClub', () => {
  const map = { batumi: 'B', dedoflistskaro: 'D', tbilisi: 'T' };
  it('finds an exact key', () => {
    expect(findClub(map, 'batumi')).toBe('B');
  });
  it('tolerates a small spelling difference in a long name', () => {
    expect(findClub(map, 'dedoflitskaro')).toBe('D');
  });
  it('does not guess for short names, where one letter is another club', () => {
    expect(findClub(map, 'tfilisi')).toBeUndefined();
    expect(findClub(map, 'thor')).toBeUndefined();
    expect(findClub(map, '')).toBeUndefined();
  });
});
