/** Document / geometry stay in millimeters; UI may display inches. */

export type LengthUnit = "mm" | "in";

export const MM_PER_INCH = 25.4;

export function mmToDisplay(mm: number, unit: LengthUnit): number {
  if (!Number.isFinite(mm)) {
    return 0;
  }
  if (unit === "in") {
    return Math.round((mm / MM_PER_INCH) * 1000) / 1000;
  }
  return Math.round(mm * 10) / 10;
}

export function displayToMm(value: number, unit: LengthUnit): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  if (unit === "in") {
    return value * MM_PER_INCH;
  }
  return value;
}

export function lengthLabel(unit: LengthUnit): string {
  return unit === "in" ? "in" : "mm";
}

export function lengthDigits(unit: LengthUnit): number {
  return unit === "in" ? 3 : 1;
}

export function formatLength(mm: number, unit: LengthUnit): string {
  return `${mmToDisplay(mm, unit).toFixed(lengthDigits(unit))} ${lengthLabel(unit)}`;
}

export function formatLengthProduct(
  valuesMm: number[],
  unit: LengthUnit,
): string {
  const digits = lengthDigits(unit);
  const body = valuesMm
    .map((value) => mmToDisplay(value, unit).toFixed(digits))
    .join(" × ");
  return `${body} ${lengthLabel(unit)}`;
}

export function lengthStep(unit: LengthUnit, mmStep: number): number {
  if (unit === "in") {
    return Math.round((mmStep / MM_PER_INCH) * 1000) / 1000;
  }
  return mmStep;
}

export function lengthBound(mm: number, unit: LengthUnit): number {
  return mmToDisplay(mm, unit);
}
