/** Shortest clip the backend accepts. */
export const MIN_TRIM_SECS = 0.5;

/** Seconds relative to the first frame of the video. */
export interface TrimRange {
  start_secs: number;
  end_secs: number;
}

const roundMs = (x: number) => Math.round(x * 1000) / 1000;

const clamp = (x: number, min: number, max: number) => Math.min(Math.max(x, min), max);

/** Read "12.5", "12,5", "1:02.5" or "1:02:03.250"; anything else is null. */
export function parseTimecode(text: string): number | null {
  const parts = text.trim().split(":");
  if (parts.length > 3) return null;
  const seconds = parts.pop()!;
  if (!/^\d+([.,]\d+)?$/.test(seconds) || !parts.every((p) => /^\d+$/.test(p))) return null;

  const values = [...parts.map(Number), Number(seconds.replace(",", "."))];
  // Only the leading unit may reach 60: "90" is fine, "1:90" is a typo.
  if (values.slice(1).some((v) => v >= 60)) return null;
  return roundMs(values.reduce((total, v) => total * 60 + v, 0));
}

/** "0:20.500", "1:02:03.250". */
export function formatTimecode(secs: number): string {
  const totalMs = Math.round(secs * 1000);
  const h = Math.floor(totalMs / 3_600_000);
  const m = Math.floor((totalMs % 3_600_000) / 60_000);
  const s = Math.floor((totalMs % 60_000) / 1000);
  const tail = `${String(s).padStart(2, "0")}.${String(totalMs % 1000).padStart(3, "0")}`;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${tail}` : `${m}:${tail}`;
}

export function moveStart(r: TrimRange, value: number): TrimRange {
  return {
    start_secs: roundMs(clamp(value, 0, r.end_secs - MIN_TRIM_SECS)),
    end_secs: roundMs(r.end_secs),
  };
}

export function moveEnd(r: TrimRange, value: number, duration: number): TrimRange {
  return {
    start_secs: roundMs(r.start_secs),
    end_secs: roundMs(clamp(value, r.start_secs + MIN_TRIM_SECS, duration)),
  };
}

/** False when the range covers the whole video. */
export function isTrimActive(r: TrimRange | null, duration: number): boolean {
  return !!r && (roundMs(r.start_secs) > 0 || roundMs(r.end_secs) < roundMs(duration));
}

export function trimSuffix(r: TrimRange): string {
  return `_clip_${roundMs(r.start_secs)}s-${roundMs(r.end_secs)}s`;
}

const TRIM_ERROR_KEYS: Record<string, string> = {
  trim_invalid_range: "trim.errorRange",
  trim_too_short: "trim.errorTooShort",
  trim_duration_unknown: "trim.errorDuration",
  trim_empty: "trim.errorEmpty",
};

/** i18n key of a backend trim error code, or undefined for any other error. */
export function trimErrorKey(error: string): string | undefined {
  return TRIM_ERROR_KEYS[error];
}
