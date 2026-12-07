/** Shortens a Stellar address or hash to `GABC…WXYZ`; short values are returned unchanged. */
export const formatAddress = (address: string, visibleCharacters = 4): string =>
  address.length <= visibleCharacters * 2 + 1
    ? address
    : `${address.slice(0, visibleCharacters)}…${address.slice(-visibleCharacters)}`;

const DURATION_UNITS = [
  { unit: "d", ms: 86_400_000 },
  { unit: "h", ms: 3_600_000 },
  { unit: "min", ms: 60_000 },
  { unit: "s", ms: 1_000 }
] as const;

/** Formats a millisecond interval with the largest unit that divides it exactly (`5 min`, `90 s`). */
export const formatDuration = (ms: number): string => {
  if (!Number.isFinite(ms) || ms <= 0) {
    return `${ms} ms`;
  }

  const match = DURATION_UNITS.find(({ ms: unitMs }) => ms >= unitMs && ms % unitMs === 0);

  return match ? `${ms / match.ms} ${match.unit}` : `${ms} ms`;
};
