import {
  BLOCKED_ERROR,
  guardedLookup,
  isBlockedAddress,
  validateTarget,
} from './ssrf-guard';

describe('isBlockedAddress', () => {
  it.each([
    '10.1.2.3',
    '127.0.0.1',
    '169.254.169.254',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.1',
    '100.64.0.1',
    '0.0.0.0',
    '::1',
    '::',
    'fc00::1',
    'fd12::1',
    'fe80::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    'garbage',
  ])('blocks %s', (ip) => expect(isBlockedAddress(ip)).toBe(true));

  it.each(['8.8.8.8', '172.32.0.1', '100.63.0.1', '2606:4700::1111'])(
    'allows %s',
    (ip) => expect(isBlockedAddress(ip)).toBe(false),
  );
});

describe('guardedLookup', () => {
  it('rejects hosts resolving to a blocked address', (done) => {
    guardedLookup('localhost', {}, (err) => {
      expect((err as Error).message).toBe(BLOCKED_ERROR);
      done();
    });
  });
  it('rejects an IP literal in a blocked range', (done) => {
    guardedLookup('169.254.169.254', { all: true }, (err) => {
      expect((err as Error).message).toBe(BLOCKED_ERROR);
      done();
    });
  });
});

describe('validateTarget', () => {
  const env = { ...process.env };
  afterEach(() => {
    process.env = { ...env };
  });
  it('allows localhost http outside production', async () => {
    process.env.NODE_ENV = 'test';
    delete process.env.OS_CAIXA_ALLOWED_HOSTS;
    expect(await validateTarget('http://localhost:3010')).toBeNull();
  });
  it('requires https and public targets in production', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.OS_CAIXA_ALLOWED_HOSTS;
    expect(await validateTarget('http://8.8.8.8')).not.toBeNull();
    expect(await validateTarget('https://169.254.169.254')).not.toBeNull();
    expect(await validateTarget('https://localhost')).not.toBeNull();
    expect(await validateTarget('https://[::1]')).not.toBeNull();
    expect(await validateTarget('https://8.8.8.8/api')).toBeNull();
  });
  it('allowlist is exclusive when set', async () => {
    process.env.NODE_ENV = 'test';
    process.env.OS_CAIXA_ALLOWED_HOSTS = 'caixa.example.com';
    expect(await validateTarget('http://localhost')).not.toBeNull();
    expect(await validateTarget('http://caixa.example.com')).toBeNull();
  });
});
