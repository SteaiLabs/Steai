import {
  assertSafeProviderUrl,
  isPrivateAddress,
  normalizeProviderHost,
} from './provider-url';

describe('provider-url', () => {
  it('normalizes a host without accepting a path', () => {
    expect(normalizeProviderHost(' Example.COM:443 ')).toBe('example.com');
    expect(() => normalizeProviderHost('example.com/api')).toThrow();
  });

  it('rejects private and loopback addresses', async () => {
    expect(isPrivateAddress('127.0.0.1')).toBe(true);
    expect(isPrivateAddress('10.0.0.1')).toBe(true);
    expect(isPrivateAddress('192.168.1.10')).toBe(true);
    expect(isPrivateAddress('::1')).toBe(true);
    await expect(assertSafeProviderUrl('https://127.0.0.1')).rejects.toThrow(
      'private address',
    );
  });

  it('rejects a public hostname resolving to a private address', async () => {
    await expect(
      assertSafeProviderUrl('https://provider.example', {
        lookup: jest.fn(async () => [
          { address: '192.168.1.10', family: 4 },
        ]) as unknown as typeof import('node:dns/promises').lookup,
      }),
    ).rejects.toThrow('private address');
  });

  it('allows localhost HTTP only when explicitly enabled', async () => {
    await expect(
      assertSafeProviderUrl('http://localhost:4000', {
        allowInsecureLocalhost: true,
      }),
    ).resolves.toBeInstanceOf(URL);
    await expect(
      assertSafeProviderUrl('http://localhost:4000'),
    ).rejects.toThrow('must use HTTPS');
  });
});
