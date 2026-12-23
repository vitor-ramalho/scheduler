import { createRateLimiter } from './rate-limit';

describe('createRateLimiter', () => {
  it('allows `limit` hits per window per key, then limits until the window ends', () => {
    const limited = createRateLimiter(2, 1000);
    expect(limited('a', 0)).toBe(false);
    expect(limited('a', 10)).toBe(false);
    expect(limited('a', 20)).toBe(true);
    expect(limited('b', 20)).toBe(false);
    expect(limited('a', 1000)).toBe(false);
  });
});
