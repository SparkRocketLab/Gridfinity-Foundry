import { DEFAULT_GRIDFINITY_PROFILE } from "@gridfinity-studio/document";
import { GRIDFINITY } from "@gridfinity-studio/gridfinity";
import { importSTEP } from "replicad";
import { beforeAll, describe, expect, it } from "vitest";
import { loadOpenCascadeForTests } from "../opencascade/loadOpenCascadeForTests.js";
import { asSolid } from "../opencascade/solid.js";
import { blobFromBytes } from "../opencascade/importCad.js";
import { buildBaseplateSolid } from "./buildBaseplateSolid.js";
import { baseplateCellOrigins, baseplatePadOrigins } from "./pattern.js";

function topOpeningRadiusMm(
  positions: Float32Array,
  center: { x: number; y: number },
  padZ: number,
): number {
  let minR = Number.POSITIVE_INFINITY;
  for (let i = 0; i < positions.length; i += 3) {
    const z = positions[i + 2]!;
    if (Math.abs(z - padZ) > 0.08) {
      continue;
    }
    const r = Math.hypot(positions[i]! - center.x, positions[i + 1]! - center.y);
    if (r > 0.2 && r < minR) {
      minR = r;
    }
  }
  return minR;
}

describe("buildBaseplateSolid screw-only STEP", () => {
  beforeAll(async () => {
    await loadOpenCascadeForTests();
  }, 60_000);

  it("cuts the M3 countersink into a screw-only plate solid", async () => {
    const params = {
      columns: 1,
      rows: 1,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      magnets: false,
      screws: true,
    };
    const built = await buildBaseplateSolid(params, { mesh: true, step: true });
    expect(built.step?.byteLength).toBeGreaterThan(0);
    expect(built.mesh).toBeDefined();

    const imported = asSolid(
      await importSTEP(blobFromBytes(built.step!, "application/step")),
    );
    const mesh = imported.mesh({ tolerance: 0.08, angularTolerance: 0.2 });
    const padZ = Math.min(2.4, DEFAULT_GRIDFINITY_PROFILE.magnetDepthMm);
    const cells = baseplateCellOrigins(1, 1, DEFAULT_GRIDFINITY_PROFILE, {
      westMm: 0,
      southMm: 0,
    });
    const pad = baseplatePadOrigins(cells, DEFAULT_GRIDFINITY_PROFILE)[0]!;
    const openingR = topOpeningRadiusMm(
      Float32Array.from(mesh.vertices),
      pad,
      padZ,
    );
    expect(openingR).toBeGreaterThan(GRIDFINITY.screwDiameterMm / 2 + 0.4);
    expect(openingR).toBeLessThan(GRIDFINITY.screwCountersinkDiameterMm / 2 + 0.3);

    const step = new TextDecoder().decode(built.step!);
    expect(step).toMatch(/CIRCLE\([^)]*,\s*3(\.0*)?\)/);
  }, 60_000);
});
