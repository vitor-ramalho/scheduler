import { randomBytes } from 'node:crypto';
import { decryptToken, encryptToken } from './token-crypto';

const key = randomBytes(32).toString('base64');

describe('token-crypto', () => {
  it('round trips and does not store plaintext', () => {
    const blob = encryptToken('EAAGsecret', key);
    expect(blob).toMatch(/^v1:[^:]+:[^:]+:[^:]+$/);
    expect(blob).not.toContain('EAAGsecret');
    expect(decryptToken(blob, key)).toBe('EAAGsecret');
  });

  it('uses a fresh IV each time', () => {
    expect(encryptToken('a', key)).not.toBe(encryptToken('a', key));
  });

  it('throws on a tampered blob', () => {
    const [v, iv, tag, data] = encryptToken('EAAGsecret', key).split(':');
    const flipped = Buffer.from(data, 'base64');
    flipped[0] ^= 1;
    expect(() =>
      decryptToken([v, iv, tag, flipped.toString('base64')].join(':'), key),
    ).toThrow();
  });

  it('throws on a wrong key or a key that is not 32 bytes', () => {
    const blob = encryptToken('x', key);
    expect(() =>
      decryptToken(blob, randomBytes(32).toString('base64')),
    ).toThrow();
    expect(() => encryptToken('x', 'c2hvcnQ=')).toThrow(/32 bytes/);
    expect(() => decryptToken('garbage', key)).toThrow();
  });
});
