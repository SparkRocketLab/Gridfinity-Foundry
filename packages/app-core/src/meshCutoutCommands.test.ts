import { describe, expect, it } from "vitest";
import {
  DocumentSession,
  addMeshToolCommand,
  prepareMeshCutoutLayoutCommand,
  setMeshClearanceCommand,
  setMeshLayoutFaceCommand,
} from "./index.js";
import { createEmptyDocument } from "@gridfinity-studio/document";
import {
  buildBinShellFeature,
  meshFootprintPoints,
  traceOffsetMm,
} from "@gridfinity-studio/gridfinity";

describe("mesh cutout commands", () => {
  it("adds a mesh tool with footprint and cavity feature", () => {
    const doc = createEmptyDocument({ title: "3D Cutout" });
    const bin = buildBinShellFeature({
      id: "mesh-bin",
      unitsX: 1,
      unitsY: 1,
      heightUnits: 6,
      lipDesign: "default",
      magnets: false,
    });
    const session = new DocumentSession({
      ...doc,
      features: [bin],
      arrangements: [
        {
          id: "mesh-layout",
          name: "Layout",
          targetFeatureId: bin.id,
          placements: [],
          clearanceMm: traceOffsetMm("small"),
        },
      ],
    });

    session.dispatch(
      addMeshToolCommand({
        asset: {
          id: "cad-1",
          kind: "stl",
          uri: "cad://cad-1/tool.stl",
        },
        bounds: { sizeX: 20, sizeY: 10, sizeZ: 8 },
        name: "tool",
        clearanceMm: 1.5,
      }),
    );

    const tool = session.Document.tools[0];
    expect(tool?.meshBoundsMm).toEqual({ sizeX: 20, sizeY: 10, sizeZ: 8 });
    expect(tool?.clearanceMm).toBe(1.5);
    expect(tool?.sourceAssetId).toBe("cad-1");
    expect(session.Document.assets[0]?.kind).toBe("stl");
    expect(
      session.Document.features.some(
        (f) => f.kind === "cavitySubtract" && f.toolId === tool?.id,
      ),
    ).toBe(true);
  });

  it("updates clearance footprint and bin height", () => {
    const doc = createEmptyDocument();
    const bin = buildBinShellFeature({
      id: "mesh-bin",
      unitsX: 1,
      unitsY: 1,
      heightUnits: 3,
      lipDesign: "default",
      magnets: false,
    });
    const session = new DocumentSession({
      ...doc,
      features: [bin],
      arrangements: [
        {
          id: "mesh-layout",
          name: "Layout",
          placements: [],
          clearanceMm: 0,
        },
      ],
    });
    session.dispatch(
      addMeshToolCommand({
        asset: { id: "a", kind: "step", uri: "cad://a/part.step" },
        bounds: { sizeX: 30, sizeY: 20, sizeZ: 15 },
        clearanceMm: 0,
      }),
    );
    const heightBefore = session.Document.features.find(
      (f) => f.kind === "binShell",
    )!.heightUnits;

    session.dispatch(setMeshClearanceCommand(3));
    const tool = session.Document.tools[0]!;
    expect(tool.clearanceMm).toBe(3);
    expect(tool.depthProfile).toEqual({
      kind: "constant",
      // Half-bury: 0.5 * 15 + 3
      depthMm: 10.5,
    });
    const footprint = meshFootprintPoints({ sizeX: 30, sizeY: 20 }, 3);
    expect(tool.outlines[0]?.points).toEqual(footprint);
    const heightAfter = session.Document.features.find(
      (f) => f.kind === "binShell",
    )!.heightUnits;
    expect(heightAfter).toBeGreaterThanOrEqual(heightBefore);
  });

  it("packs the mesh into a bin on prepare layout", () => {
    const doc = createEmptyDocument();
    const bin = buildBinShellFeature({
      id: "mesh-bin",
      unitsX: 1,
      unitsY: 1,
      heightUnits: 6,
      lipDesign: "default",
      magnets: false,
    });
    const session = new DocumentSession({
      ...doc,
      features: [bin],
      arrangements: [
        {
          id: "mesh-layout",
          name: "Layout",
          targetFeatureId: bin.id,
          placements: [],
          clearanceMm: 1.5,
        },
      ],
    });
    session.dispatch(
      addMeshToolCommand({
        asset: { id: "a", kind: "stl", uri: "cad://a/big.stl" },
        bounds: { sizeX: 60, sizeY: 40, sizeZ: 12 },
        clearanceMm: 1.5,
      }),
    );
    session.dispatch(prepareMeshCutoutLayoutCommand({ clearanceMm: 1.5 }));
    const shell = session.Document.features.find((f) => f.kind === "binShell")!;
    expect(shell.unitsX * shell.unitsY).toBeGreaterThanOrEqual(2);
    expect(session.Document.arrangements[0]?.placements.length).toBe(1);
  });

  it("applies layout face and silhouette hull", () => {
    const doc = createEmptyDocument();
    const bin = buildBinShellFeature({
      id: "mesh-bin",
      unitsX: 1,
      unitsY: 1,
      heightUnits: 6,
      lipDesign: "default",
      magnets: false,
    });
    const session = new DocumentSession({
      ...doc,
      features: [bin],
      arrangements: [
        {
          id: "mesh-layout",
          name: "Layout",
          targetFeatureId: bin.id,
          placements: [],
          clearanceMm: 1.5,
        },
      ],
    });
    session.dispatch(
      addMeshToolCommand({
        asset: { id: "a", kind: "stl", uri: "cad://a/part.stl" },
        bounds: { sizeX: 20, sizeY: 10, sizeZ: 8 },
        clearanceMm: 1.5,
      }),
    );
    const hull = [
      { x: -8, y: -3 },
      { x: 8, y: -3 },
      { x: 8, y: 1 },
      { x: 2, y: 1 },
      { x: 2, y: 4 },
      { x: -8, y: 4 },
    ];
    session.dispatch(
      setMeshLayoutFaceCommand({ face: "front", silhouettePoints: hull }),
    );
    const tool = session.Document.tools[0]!;
    expect(tool.meshLayoutFace).toBe("front");
    expect(tool.meshSilhouetteMm?.length).toBe(6);
    expect(tool.outlines[0]!.points.length).toBeGreaterThanOrEqual(4);
    // Burial axis is former Y (10) → pocket 0.5*10 + 1.5
    expect(tool.depthProfile).toEqual({
      kind: "constant",
      depthMm: 6.5,
    });
  });
});
