import type { FastenerStandard, SizeSeries, UnitSystem } from "./types.js";

const METRIC_PITCHES: Record<string, string[]> = {
  "M1.4": ["0.3"],
  "M1.6": ["0.35"],
  M2: ["0.4", "0.25"],
  "M2.5": ["0.45", "0.35"],
  M3: ["0.5", "0.35"],
  "M3.5": ["0.6", "0.35"],
  M4: ["0.7", "0.5"],
  M5: ["0.8", "0.5"],
  M6: ["1", "0.75"],
  M8: ["1.25", "1", "0.75"],
  M10: ["1.5", "1.25", "1"],
  M12: ["1.75", "1.5", "1.25"],
  M14: ["2", "1.5"],
  M16: ["2", "1.5"],
  M18: ["2.5", "2", "1.5"],
  M20: ["2.5", "2", "1.5"],
  M22: ["2.5", "1.5"],
  M24: ["3", "2"],
};

const IMPERIAL_PITCHES: Record<string, string[]> = {
  "#0": ["80"],
  "#1": ["64", "72"],
  "#2": ["56", "64"],
  "#3": ["48", "56"],
  "#4": ["40", "48"],
  "#5": ["40", "44"],
  "#6": ["32", "40"],
  "#8": ["32", "36"],
  "#10": ["24", "32"],
  "#12": ["24", "28"],
  "1/4": ["20", "28"],
  "5/16": ["18", "24"],
  "3/8": ["16", "24"],
  "7/16": ["14", "20"],
  "1/2": ["13", "20"],
};

const TAPPING_METRIC = [
  "ST2.2",
  "ST2.9",
  "ST3.5",
  "ST3.9",
  "ST4.2",
  "ST4.8",
  "ST5.5",
  "ST6.3",
  "ST8",
];

const TAPPING_IMPERIAL = ["#4", "#6", "#8", "#10", "#12", "#14"];

const WOOD_METRIC = ["2.5", "3", "3.5", "4", "4.2", "4.5", "4.8", "5", "6", "8"];
const WOOD_IMPERIAL = ["#4", "#6", "#8", "#10", "#12", "#14"];

const PIN_METRIC = [
  "1",
  "1.5",
  "2",
  "2.5",
  "3",
  "4",
  "5",
  "6",
  "8",
  "10",
  "12",
];
const PIN_IMPERIAL = ["1/16", "3/32", "1/8", "5/32", "3/16", "1/4", "5/16", "3/8"];

export function sizesForSeries(series: SizeSeries, system: UnitSystem): string[] {
  if (series === "tapping") {
    return system === "imperial" ? TAPPING_IMPERIAL : TAPPING_METRIC;
  }
  if (series === "wood") {
    return system === "imperial" ? WOOD_IMPERIAL : WOOD_METRIC;
  }
  if (series === "pin") {
    return system === "imperial" ? PIN_IMPERIAL : PIN_METRIC;
  }
  return system === "imperial"
    ? Object.keys(IMPERIAL_PITCHES)
    : Object.keys(METRIC_PITCHES);
}

export function sizesForStandard(
  standard: FastenerStandard,
  system: UnitSystem,
): string[] {
  if (system === "imperial" && standard.imperialSizes !== undefined) {
    return standard.imperialSizes;
  }
  if (system === "metric" && standard.metricSizes !== undefined) {
    return standard.metricSizes;
  }
  return sizesForSeries(standard.series, system);
}

export function pitchesForStandard(
  standard: FastenerStandard,
  system: UnitSystem,
  size: string,
): string[] {
  if (standard.series !== "metric") {
    return [];
  }
  return pitchesForSize(system, size);
}

export function pitchesForSize(system: UnitSystem, size: string): string[] {
  if (system === "imperial") {
    return IMPERIAL_PITCHES[size] ?? [];
  }
  if (size.startsWith("ST") || WOOD_METRIC.includes(size) || PIN_METRIC.includes(size)) {
    return [];
  }
  return METRIC_PITCHES[size] ?? [];
}

export function defaultPitchForSize(system: UnitSystem, size: string): string {
  return pitchesForSize(system, size)[0] ?? "";
}

export function isCoarseMetricPitch(size: string, pitch: string): boolean {
  const pitches = METRIC_PITCHES[size];
  return Boolean(pitches && pitches[0] === pitch);
}
