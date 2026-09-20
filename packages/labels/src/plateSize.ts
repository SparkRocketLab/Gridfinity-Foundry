import {
  printedLabelPlateSizeMm,
  type PrintedLabelPlateSize,
} from "@gridfinity-studio/gridfinity";
import type { LabelSettings } from "./types.js";

export type { PrintedLabelPlateSize as LabelPlateSize };

export function labelPlateSizeFromSettings(
  settings: Pick<
    LabelSettings,
    "plateUnitsAlong" | "plateCompartmentsAlong" | "plateLabelLengthMm"
  >,
): PrintedLabelPlateSize {
  return printedLabelPlateSizeMm({
    unitsAlong: settings.plateUnitsAlong,
    compartmentsAlong: settings.plateCompartmentsAlong,
    labelLengthMm: settings.plateLabelLengthMm,
  });
}

export function labelFaceSizeMm(settings: LabelSettings): {
  widthMm: number;
  heightMm: number;
  cornerRadiusMm?: number;
  thicknessMm?: number;
} {
  if (settings.media === "plate") {
    const plate = labelPlateSizeFromSettings(settings);
    return {
      widthMm: plate.alongMm,
      heightMm: plate.depthMm,
      cornerRadiusMm: plate.cornerRadiusMm,
      thicknessMm: plate.thicknessMm,
    };
  }
  return {
    widthMm: settings.widthMm,
    heightMm: settings.heightMm,
  };
}
