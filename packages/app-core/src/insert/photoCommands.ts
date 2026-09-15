import type { AssetRef, Calibration } from "@gridfinity-studio/document";
import type { Command } from "../command.js";

export function upsertAssetCommand(asset: AssetRef): Command {
  return {
    id: `upsert-asset-${asset.id}`,
    type: "UpsertAsset",
    label: "Add photo",
    apply: (doc) => ({
      ...doc,
      assets: [...doc.assets.filter((a) => a.id !== asset.id), asset],
    }),
    invert: (doc) => doc,
  };
}

export function upsertCalibrationCommand(calibration: Calibration): Command {
  return {
    id: `upsert-cal-${calibration.id}`,
    type: "UpsertCalibration",
    label: "Calibrate photo",
    apply: (doc) => ({
      ...doc,
      calibrations: [
        ...doc.calibrations.filter(
          (c) => c.id !== calibration.id && c.assetId !== calibration.assetId,
        ),
        calibration,
      ],
    }),
    invert: (doc) => doc,
  };
}
