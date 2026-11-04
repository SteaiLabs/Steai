import {
  hasResultCapability,
  isResultToken,
  newResultToken,
  resultTokenHash,
} from './result-capability';

describe('off-chain result capabilities', () => {
  it('uses independent 32-byte random capabilities and only SHA256 for storage', () => {
    const first = newResultToken();
    const second = newResultToken();
    expect(first).not.toBe(second);
    expect(isResultToken(first)).toBe(true);
    expect(resultTokenHash(first)).toMatch(/^[a-f0-9]{64}$/);
    expect(hasResultCapability(resultTokenHash(first), first)).toBe(true);
    expect(hasResultCapability(resultTokenHash(first), second)).toBe(false);
    expect(hasResultCapability(null, first)).toBe(false);
    expect(hasResultCapability(resultTokenHash(first))).toBe(false);
  });
  it.each([
    undefined,
    '',
    'weak',
    'a'.repeat(42),
    'a'.repeat(44),
    'a'.repeat(43),
    ' '.repeat(43),
  ])('rejects malformed or noncanonical tokens', (value) => {
    expect(isResultToken(value)).toBe(false);
    expect(hasResultCapability('0'.repeat(64), value)).toBe(false);
  });
});
