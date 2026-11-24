const DURATION_UNITS = [
  { unit: "d", ms: 86_400_000 },
  { unit: "h", ms: 3_600_000 },
  { unit: "min", ms: 60_000 },
  { unit: "s", ms: 1_000 }
] as const;

export const formatDuration = (ms: number): string => {
  if (!Number.isFinite(ms) || ms <= 0) {
    return `${ms} ms`;
  }

  for (const { unit, ms: unitMs } of DURATION_UNITS) {
    if (ms >= unitMs && ms % unitMs === 0) {
      return `${ms / unitMs} ${unit}`;
    }
  }

  return `${ms} ms`;
};
