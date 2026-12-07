import {
  assertSameRequestFingerprint,
  requestFingerprint,
} from './request-fingerprint';

describe('request fingerprint', () => {
  it('canonicalizes recursively but preserves array order and types', () => {
    const body = { b: [{ z: 1, a: 2 }], a: null };
    expect(requestFingerprint(body)).toBe(
      requestFingerprint({ a: null, b: [{ a: 2, z: 1 }] }),
    );
    expect(requestFingerprint([1, 2])).not.toBe(requestFingerprint([2, 1]));
    expect(requestFingerprint('1')).not.toBe(requestFingerprint(1));
    expect(() =>
      assertSameRequestFingerprint(requestFingerprint(body), body),
    ).not.toThrow();
    expect(() =>
      assertSameRequestFingerprint(requestFingerprint(body), { b: 3 }),
    ).toThrow('different request');
    expect(() => assertSameRequestFingerprint(null, body)).toThrow();
  });

  it.each([undefined, NaN, Infinity, 1n, new Date()])(
    'rejects non-JSON input',
    (value) => {
      expect(() => requestFingerprint(value)).toThrow();
    },
  );
});
