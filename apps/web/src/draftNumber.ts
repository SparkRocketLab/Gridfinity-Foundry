function parseNumericDraft(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (trimmed === "" || trimmed === "-" || trimmed === "." || trimmed === "-.") {
    return undefined;
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return undefined;
  }
  return parsed;
}

/** Parsed number if `raw` is in range; otherwise undefined so typing can stay local. */
export function liveNumericValue(
  raw: string,
  min: number,
  max: number,
): number | undefined {
  const parsed = parseNumericDraft(raw);
  if (parsed === undefined || parsed < min || parsed > max) {
    return undefined;
  }
  return parsed;
}

/** Clamp a finished edit; invalid input falls back to the last committed value. */
export function finalizeNumericValue(
  raw: string,
  min: number,
  max: number,
  fallback: number,
): number {
  const parsed = parseNumericDraft(raw);
  if (parsed === undefined) {
    return fallback;
  }
  return Math.min(max, Math.max(min, parsed));
}
