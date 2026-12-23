import { isValidSlug, slugify } from './slug';

describe('slug', () => {
  it('accepts lowercase a-z0-9- with 3-40 chars', () => {
    expect(isValidSlug('barbearia-exemplo')).toBe(true);
    expect(isValidSlug('abc')).toBe(true);
    expect(isValidSlug('a'.repeat(40))).toBe(true);
  });
  it('rejects bad shapes and reserved words', () => {
    for (const s of [
      'ab',
      'a'.repeat(41),
      'Barbearia',
      'barb_aria',
      '-abc',
      'abc-',
      'são',
      'admin',
      'api',
      'dashboard',
      'sign-in',
    ])
      expect(isValidSlug(s)).toBe(false);
  });
  it('slugify strips accents and always returns a valid slug', () => {
    expect(slugify('Barbearia São João')).toBe('barbearia-sao-joao');
    expect(isValidSlug(slugify('Admin'))).toBe(true);
    expect(isValidSlug(slugify('!!'))).toBe(true);
    expect(isValidSlug(slugify('x'.repeat(80)))).toBe(true);
  });
});
