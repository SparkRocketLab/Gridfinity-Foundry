import type { Calibration, Tool, Vec2 } from "@gridfinity-studio/document";
import { invertTransform2D } from "@gridfinity-studio/document";
import { applyHomography } from "@gridfinity-studio/vision";

export function worldFromImage(pt: Vec2, calibration?: Calibration): Vec2 {
  if (calibration?.homography && calibration.homography.length >= 9) {
    return applyHomography(calibration.homography, pt);
  }
  return pt;
}

export function photoEditPoint(
  tool: Tool,
  imagePt: Vec2,
  calibration?: Calibration,
): Vec2 {
  if (tool.outlineSpace === "image") {
    return imagePt;
  }
  return invertTransform2D(worldFromImage(imagePt, calibration), tool.transform);
}
