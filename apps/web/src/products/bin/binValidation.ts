export function wallLimitMessage(
  requestedMm: number,
  clampedMm: number,
): string | null {
  if (requestedMm === clampedMm) {
    return null;
  }
  return `Wall thickness limited to ${clampedMm.toFixed(1)} mm so the interior stays open.`;
}

export function interiorWallLimitMessage(
  requestedMm: number,
  clampedMm: number,
): string | null {
  if (requestedMm === clampedMm) {
    return null;
  }
  return `Interior wall thickness limited to ${clampedMm.toFixed(1)} mm.`;
}
