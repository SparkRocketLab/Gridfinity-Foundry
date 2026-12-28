import { describe, expect, it } from "vitest";
import { createEmptyDocument, identityTransform2D, toolOutlineBounds } from "@gridfinity-studio/document";
import {
  buildBinShellFeature,
  footprintMm,
  stackingLipTaperWidthMm,
} from "@gridfinity-studio/gridfinity";
import {
  DocumentSession,
  configureBaseplateCommand,
  setTitleCommand,
  upsertToolCommand,
  duplicateToolCommand,
  deleteToolCommand,
  setToolOutlinesCommand,
  setToolNameCommand,
  prepareInsertLayoutCommand,
  autosizeInsertBinCommand,
  setInsertCustomGridCommand,
  setInsertCustomGridSizeCommand,
  setInsertGridSizeMmCommand,
  setInsertGridUnitsCommand,
  setInsertLipDesignCommand,
  addInsertShapeCommand,
  setTraceOffsetCommand,
  setToolTransformCommand,
  setFingerNotchSlotCommand,
  setFingerNotchDiameterCommand,
  setFingerNotchDepthCommand,
  setPocketShapeSizeCommand,
  setPocketShapeDepthCommand,
  addInsertTopTextCommand,
  setTopTextContentCommand,
  setTopTextSizeCommand,
  setAllToolsPocketDepthCommand,
  binShellFeature,
  configureStandaloneBinCommand,
  removeBinCellCommand,
  restoreBinCellCommand,
} from "./index.js";

describe("DocumentSession", () => {
  it("renames without clearing undo", () => {
    const session = new DocumentSession(createEmptyDocument({ title: "A" }));
    session.dispatch(
      configureBaseplateCommand({ unitsX: 4, unitsY: 2 }),
    );
    session.rename("Shelf");
    expect(session.Document.meta.title).toBe("Shelf");
    expect(session.CanUndo).toBe(true);
    session.undo();
    expect(session.Document.meta.title).toBe("Shelf");
    expect(session.CanUndo).toBe(false);
  });

  it("applies commands and supports undo", () => {
    const session = new DocumentSession(createEmptyDocument({ title: "A" }));
    session.dispatch(setTitleCommand("B"));
    expect(session.Document.meta.title).toBe("B");
    session.undo();
    expect(session.Document.meta.title).toBe("A");
  });

  it("undoes from the session snapshot when a command omits invert", () => {
    const session = new DocumentSession(createEmptyDocument({ title: "A" }));
    session.dispatch({
      id: "set-title-without-invert",
      type: "SetTitle",
      label: "Rename without invert",
      apply: (doc) => ({
        ...doc,
        meta: { ...doc.meta, title: "Snapshot" },
      }),
    });
    expect(session.Document.meta.title).toBe("Snapshot");
    session.undo();
    expect(session.Document.meta.title).toBe("A");
  });

  it("updates grid size and upserts a baseplate", () => {
    const session = new DocumentSession(createEmptyDocument());
    session.dispatch(
      configureBaseplateCommand({
        gridSizeMm: 40,
        unitsX: 3,
        unitsY: 2,
      }),
    );
    expect(session.Document.gridfinity.gridSizeMm).toBe(40);
    const plate = session.Document.features.find((f) => f.kind === "baseplate");
    expect(plate).toMatchObject({
      kind: "baseplate",
      unitsX: 3,
      unitsY: 2,
      magnets: false,
    });

    session.dispatch(configureBaseplateCommand({ unitsX: 4, unitsY: 1 }));
    const plates = session.Document.features.filter(
      (f) => f.kind === "baseplate",
    );
    expect(plates).toHaveLength(1);
    expect(plates[0]).toMatchObject({ unitsX: 4, unitsY: 1 });
  });

  it("configures grid size and baseplate in one command", () => {
    const session = new DocumentSession(createEmptyDocument());
    session.dispatch(
      configureBaseplateCommand({
        gridSizeMm: 40,
        unitsX: 5,
        unitsY: 2,
        buildPlateWidthMm: 256,
        buildPlateDepthMm: 256,
        spacerWestMm: 1.5,
        spacerEastMm: 2.5,
      }),
    );
    expect(session.Document.gridfinity.gridSizeMm).toBe(40);
    expect(session.Document.features[0]).toMatchObject({
      kind: "baseplate",
      unitsX: 5,
      unitsY: 2,
      buildPlateWidthMm: 256,
      buildPlateDepthMm: 256,
      spacerWestMm: 1.5,
      spacerEastMm: 2.5,
    });
  });

  it("patches baseplate style without resetting size", () => {
    const session = new DocumentSession(createEmptyDocument());
    session.dispatch(
      configureBaseplateCommand({
        gridSizeMm: 42,
        unitsX: 5,
        unitsY: 2,
      }),
    );
    session.dispatch(configureBaseplateCommand({ magnets: true }));
    expect(session.Document.features[0]).toMatchObject({
      kind: "baseplate",
      unitsX: 5,
      unitsY: 2,
      magnets: true,
    });
    expect(session.Document.gridfinity.gridSizeMm).toBe(42);
  });

  it("coalesces consecutive baseplate size edits", () => {
    const session = new DocumentSession(createEmptyDocument());
    session.dispatch(
      configureBaseplateCommand({
        gridSizeMm: 42,
        unitsX: 3,
        unitsY: 2,
      }),
    );
    session.dispatch(configureBaseplateCommand({ unitsX: 4 }));
    session.dispatch(configureBaseplateCommand({ unitsX: 6 }), {
      coalesce: true,
    });
    expect(session.Document.features[0]).toMatchObject({
      kind: "baseplate",
      unitsX: 6,
      unitsY: 2,
    });
    session.undo();
    expect(session.Document.features[0]).toMatchObject({
      kind: "baseplate",
      unitsX: 3,
      unitsY: 2,
    });
  });

  it("upserts tools and undoes delete", () => {
    const session = new DocumentSession(createEmptyDocument());
    session.dispatch(
      upsertToolCommand({
        id: "t1",
        name: "Wrench",
        outlines: [
          {
            id: "o1",
            points: [
              { x: 0, y: 0 },
              { x: 20, y: 0 },
              { x: 20, y: 8 },
              { x: 0, y: 8 },
            ],
          },
        ],
        transform: {
          translation: { x: 0, y: 0 },
          rotationDeg: 0,
          scale: { x: 1, y: 1 },
          mirrored: false,
        },
        depthProfile: { kind: "constant", depthMm: 12 },
      }),
    );
    expect(session.Document.tools).toHaveLength(1);
    session.dispatch(duplicateToolCommand("t1"));
    expect(session.Document.tools).toHaveLength(2);
    session.dispatch(deleteToolCommand("t1"));
    expect(session.Document.tools).toHaveLength(1);
    session.undo();
    expect(session.Document.tools).toHaveLength(2);
  });

  it("coalesces a drag into a single undo step", () => {
    const session = new DocumentSession(createEmptyDocument());
    const tool = {
      id: "t1",
      name: "Wrench",
      outlines: [
        {
          id: "o1",
          points: [
            { x: 0, y: 0 },
            { x: 20, y: 0 },
            { x: 20, y: 8 },
            { x: 0, y: 8 },
          ],
        },
      ],
      transform: {
        translation: { x: 0, y: 0 },
        rotationDeg: 0,
        scale: { x: 1, y: 1 },
        mirrored: false,
      },
      depthProfile: { kind: "constant" as const, depthMm: 12 },
    };
    session.dispatch(upsertToolCommand(tool));
    const moved = (x: number) =>
      tool.outlines.map((o) => ({
        ...o,
        points: o.points.map((p, i) => (i === 0 ? { x, y: 0 } : { ...p })),
      }));
    session.dispatch(setToolOutlinesCommand("t1", moved(2)));
    session.dispatch(setToolOutlinesCommand("t1", moved(4)), { coalesce: true });
    session.dispatch(setToolOutlinesCommand("t1", moved(8)), { coalesce: true });
    expect(session.Document.tools[0]!.outlines[0]!.points[0]!.x).toBe(8);
    session.undo();
    expect(session.Document.tools[0]!.outlines[0]!.points[0]!.x).toBe(0);
  });

  it("renames a tool", () => {
    const session = new DocumentSession(createEmptyDocument());
    session.dispatch(
      upsertToolCommand({
        id: "t1",
        name: "Wrench",
        outlines: [],
        transform: {
          translation: { x: 0, y: 0 },
          rotationDeg: 0,
          scale: { x: 1, y: 1 },
          mirrored: false,
        },
        depthProfile: { kind: "constant", depthMm: 12 },
      }),
    );
    session.dispatch(setToolNameCommand("t1", "Hex key"));
    expect(session.Document.tools[0]!.name).toBe("Hex key");
  });
});

describe("prepareInsertLayoutCommand", () => {
  it("sizes the bin to the smallest grid and places tools on it", () => {
    const session = new DocumentSession(createEmptyDocument());
    session.dispatch(
      upsertToolCommand({
        id: "t1",
        name: "Wrench",
        outlines: [
          {
            id: "o1",
            points: [
              { x: 80, y: 120 },
              { x: 108, y: 120 },
              { x: 108, y: 132 },
              { x: 80, y: 132 },
            ],
          },
        ],
        transform: {
          translation: { x: 0, y: 0 },
          rotationDeg: 0,
          scale: { x: 1, y: 1 },
          mirrored: false,
        },
        depthProfile: { kind: "constant", depthMm: 12 },
      }),
    );
    session.dispatch(
      prepareInsertLayoutCommand({
        arrangementId: "layout",
        clearanceMm: 2,
        wallThicknessMm: 1,
      }),
    );
    const bin = session.Document.features.find((f) => f.kind === "binShell");
    expect(bin).toMatchObject({ kind: "binShell", unitsX: 1, unitsY: 1 });
    if (!bin || bin.kind !== "binShell") {
      throw new Error("expected bin shell");
    }
    expect(bin.heightUnits).toBeCloseTo((5 + 12 + 6.4) / 7);
    const tool = session.Document.tools[0]!;
    const box = toolOutlineBounds(
      tool.outlines,
      tool.transform,
      tool.clearanceMm ?? 0,
    );
    const inner = footprintMm(1, 1).widthMm - 2;
    expect((box.minX + box.maxX) / 2).toBeCloseTo(inner / 2, 0);
    expect((box.minY + box.maxY) / 2).toBeCloseTo(
      (footprintMm(1, 1).depthMm - 2) / 2,
      0,
    );
    expect(
      session.Document.features.some(
        (f) => f.kind === "cavitySubtract" && f.toolId === "t1",
      ),
    ).toBe(true);
  });
});

describe("insert lip design layout", () => {
  it("keeps auto-placed tools inside the lip inset", () => {
    const session = new DocumentSession(createEmptyDocument());
    session.dispatch(
      upsertToolCommand({
        id: "t1",
        name: "Wrench",
        outlines: [
          {
            id: "o1",
            points: [
              { x: 0, y: 0 },
              { x: 28, y: 0 },
              { x: 28, y: 12 },
              { x: 0, y: 12 },
            ],
          },
        ],
        transform: identityTransform2D(),
        depthProfile: { kind: "constant", depthMm: 12 },
      }),
    );
    session.dispatch(
      prepareInsertLayoutCommand({
        arrangementId: "layout",
        clearanceMm: 0,
        wallThicknessMm: 1,
      }),
    );
    session.dispatch(setInsertLipDesignCommand("default"));
    const bin = session.Document.features.find((f) => f.kind === "binShell");
    expect(bin).toMatchObject({ kind: "binShell", lipDesign: "default" });
    if (!bin || bin.kind !== "binShell") {
      throw new Error("expected bin shell");
    }
    const lip = stackingLipTaperWidthMm();
    const outer = footprintMm(bin.unitsX, bin.unitsY);
    const tool = session.Document.tools[0]!;
    const box = toolOutlineBounds(tool.outlines, tool.transform, 0);
    expect(box.minX).toBeGreaterThanOrEqual(lip - 1e-6);
    expect(box.minY).toBeGreaterThanOrEqual(lip - 1e-6);
    expect(box.maxX).toBeLessThanOrEqual(outer.widthMm - lip + 1e-6);
    expect(box.maxY).toBeLessThanOrEqual(outer.depthMm - lip + 1e-6);
    expect((box.minX + box.maxX) / 2).toBeCloseTo(outer.widthMm / 2, 0);
    expect((box.minY + box.maxY) / 2).toBeCloseTo(outer.depthMm / 2, 0);
  });

  it("autosizes with lip inset so a near-full cell needs a larger grid", () => {
    const session = new DocumentSession(createEmptyDocument());
    session.dispatch(
      upsertToolCommand({
        id: "t1",
        name: "Wrench",
        outlines: [
          {
            id: "o1",
            points: [
              { x: 0, y: 0 },
              { x: 36, y: 0 },
              { x: 36, y: 20 },
              { x: 0, y: 20 },
            ],
          },
        ],
        transform: identityTransform2D(),
        depthProfile: { kind: "constant", depthMm: 12 },
      }),
    );
    session.dispatch(
      prepareInsertLayoutCommand({
        arrangementId: "layout",
        clearanceMm: 0,
        wallThicknessMm: 1,
      }),
    );
    // Force no-lip packing first, then enable lip (re-packs).
    session.dispatch(setInsertLipDesignCommand("none"));
    const before = session.Document.features.find((f) => f.kind === "binShell");
    session.dispatch(setInsertLipDesignCommand("default"));
    const after = session.Document.features.find((f) => f.kind === "binShell");
    expect(after?.kind).toBe("binShell");
    if (!before || before.kind !== "binShell" || !after || after.kind !== "binShell") {
      throw new Error("expected bin shell");
    }
    expect(after.unitsX * after.unitsY).toBeGreaterThanOrEqual(
      before.unitsX * before.unitsY,
    );
    const lip = stackingLipTaperWidthMm();
    const outer = footprintMm(after.unitsX, after.unitsY);
    const box = toolOutlineBounds(
      session.Document.tools[0]!.outlines,
      session.Document.tools[0]!.transform,
      0,
    );
    expect(box.minX).toBeGreaterThanOrEqual(lip - 1e-6);
    expect(box.maxX).toBeLessThanOrEqual(outer.widthMm - lip + 1e-6);
  });
});

describe("custom insert grid", () => {
  it("locks width and length so autosize does not shrink the bin", () => {
    const session = new DocumentSession(createEmptyDocument());
    session.dispatch(
      upsertToolCommand({
        id: "t1",
        name: "Wrench",
        outlines: [
          {
            id: "o1",
            points: [
              { x: 0, y: 0 },
              { x: 20, y: 0 },
              { x: 20, y: 12 },
              { x: 0, y: 12 },
            ],
          },
        ],
        transform: {
          translation: { x: 2, y: 2 },
          rotationDeg: 0,
          scale: { x: 1, y: 1 },
          mirrored: false,
        },
        depthProfile: { kind: "constant", depthMm: 12 },
      }),
    );
    session.dispatch(setInsertGridUnitsCommand(4, 3));
    session.dispatch(autosizeInsertBinCommand());
    const bin = session.Document.features.find((f) => f.kind === "binShell");
    expect(bin).toMatchObject({
      kind: "binShell",
      unitsX: 4,
      unitsY: 3,
      customGrid: true,
    });
  });

  it("packs into the locked grid instead of shrinking it", () => {
    const session = new DocumentSession(createEmptyDocument());
    session.dispatch(
      upsertToolCommand({
        id: "t1",
        name: "Wrench",
        outlines: [
          {
            id: "o1",
            points: [
              { x: 0, y: 0 },
              { x: 20, y: 0 },
              { x: 20, y: 12 },
              { x: 0, y: 12 },
            ],
          },
        ],
        transform: {
          translation: { x: 0, y: 0 },
          rotationDeg: 0,
          scale: { x: 1, y: 1 },
          mirrored: false,
        },
        depthProfile: { kind: "constant", depthMm: 12 },
      }),
    );
    session.dispatch(setInsertGridUnitsCommand(3, 2));
    session.dispatch(
      prepareInsertLayoutCommand({
        arrangementId: "layout",
        clearanceMm: 0,
        wallThicknessMm: 1,
      }),
    );
    const bin = session.Document.features.find((f) => f.kind === "binShell");
    expect(bin).toMatchObject({
      kind: "binShell",
      unitsX: 3,
      unitsY: 2,
      customGrid: true,
    });
  });

  it("resumes shrink-wrap when custom size is turned off", () => {
    const session = new DocumentSession(createEmptyDocument());
    session.dispatch(
      upsertToolCommand({
        id: "t1",
        name: "Wrench",
        outlines: [
          {
            id: "o1",
            points: [
              { x: 0, y: 0 },
              { x: 20, y: 0 },
              { x: 20, y: 12 },
              { x: 0, y: 12 },
            ],
          },
        ],
        transform: {
          translation: { x: 2, y: 2 },
          rotationDeg: 0,
          scale: { x: 1, y: 1 },
          mirrored: false,
        },
        depthProfile: { kind: "constant", depthMm: 12 },
      }),
    );
    session.dispatch(setInsertGridUnitsCommand(4, 3));
    session.dispatch(setInsertCustomGridCommand(false));
    const bin = session.Document.features.find((f) => f.kind === "binShell");
    expect(bin).toMatchObject({ kind: "binShell", customGrid: false });
    if (!bin || bin.kind !== "binShell") {
      throw new Error("expected bin shell");
    }
    expect(bin.unitsX * bin.unitsY).toBeLessThan(12);
  });

  it("sets a custom Gridfinity pitch and restores 42 mm when turned off", () => {
    const session = new DocumentSession(createEmptyDocument());
    session.dispatch(setInsertCustomGridSizeCommand(true));
    expect(session.Document.gridfinity.gridSizeMm).toBe(42);
    const on = session.Document.features.find((f) => f.kind === "binShell");
    expect(on).toMatchObject({ kind: "binShell", customGridSize: true });

    session.dispatch(setInsertGridSizeMmCommand(40));
    expect(session.Document.gridfinity.gridSizeMm).toBe(40);

    session.dispatch(setInsertCustomGridSizeCommand(false));
    expect(session.Document.gridfinity.gridSizeMm).toBe(42);
    const off = session.Document.features.find((f) => f.kind === "binShell");
    expect(off).toMatchObject({ kind: "binShell", customGridSize: false });
  });
});

describe("insert layout shapes", () => {
  it("adds a world-space finger notch at the bin center", () => {
    const session = new DocumentSession(createEmptyDocument());
    session.dispatch(
      upsertToolCommand({
        id: "t1",
        name: "Wrench",
        outlines: [
          {
            id: "o1",
            points: [
              { x: 0, y: 0 },
              { x: 20, y: 0 },
              { x: 20, y: 12 },
              { x: 0, y: 12 },
            ],
          },
        ],
        transform: {
          translation: { x: 4, y: 4 },
          rotationDeg: 0,
          scale: { x: 1, y: 1 },
          mirrored: false,
        },
        depthProfile: { kind: "constant", depthMm: 12 },
      }),
    );
    session.dispatch(
      prepareInsertLayoutCommand({
        arrangementId: "insert-layout",
        clearanceMm: 1.5,
        wallThicknessMm: 1,
      }),
    );
    session.dispatch(addInsertShapeCommand("fingerNotch"));
    const notch = session.Document.tools.find((t) => t.builtinShape === "fingerNotch");
    expect(notch).toMatchObject({
      name: "Finger notch",
      outlineSpace: "world",
      builtinShape: "fingerNotch",
      clearanceMm: 0,
    });
    expect(notch?.outlines[0]?.points.length).toBeGreaterThan(8);
    expect(notch?.depthProfile).toMatchObject({
      kind: "constant",
      depthMm: 10,
    });
    const bin = session.Document.features.find((f) => f.kind === "binShell");
    if (!bin || bin.kind !== "binShell") {
      throw new Error("expected bin shell");
    }
    const outer = footprintMm(bin.unitsX, bin.unitsY).widthMm;
    expect(notch?.transform.translation.x).toBeCloseTo(outer / 2, 0);
  });

  it("leaves finger notches in place when auto-placing traces", () => {
    const session = new DocumentSession(createEmptyDocument());
    session.dispatch(
      upsertToolCommand({
        id: "t1",
        name: "Wrench",
        outlines: [
          {
            id: "o1",
            points: [
              { x: 0, y: 0 },
              { x: 20, y: 0 },
              { x: 20, y: 12 },
              { x: 0, y: 12 },
            ],
          },
        ],
        transform: {
          translation: { x: 4, y: 4 },
          rotationDeg: 0,
          scale: { x: 1, y: 1 },
          mirrored: false,
        },
        depthProfile: { kind: "constant", depthMm: 12 },
      }),
    );
    session.dispatch(
      prepareInsertLayoutCommand({
        arrangementId: "insert-layout",
        clearanceMm: 1.5,
        wallThicknessMm: 1,
      }),
    );
    session.dispatch(addInsertShapeCommand("fingerNotch"));
    const before = session.Document.tools.find((t) => t.builtinShape === "fingerNotch")!;
    const parked = {
      ...before.transform,
      translation: { x: 8, y: 3 },
    };
    session.dispatch(setToolTransformCommand(before.id, parked));
    session.dispatch(
      prepareInsertLayoutCommand({
        arrangementId: "insert-layout",
        clearanceMm: 1.5,
        wallThicknessMm: 1,
      }),
    );
    const after = session.Document.tools.find((t) => t.builtinShape === "fingerNotch");
    expect(after?.transform.translation).toEqual(parked.translation);
    expect(after?.clearanceMm).toBe(0);
  });

  it("does not apply trace offset to finger notches", () => {
    const session = new DocumentSession(createEmptyDocument());
    session.dispatch(addInsertShapeCommand("fingerNotch"));
    session.dispatch(setTraceOffsetCommand("large"));
    const notch = session.Document.tools.find((t) => t.builtinShape === "fingerNotch");
    expect(notch?.clearanceMm).toBe(0);
  });

  it("expands a finger notch slot and keeps it 2 mm above the pocket floor", () => {
    const session = new DocumentSession(createEmptyDocument());
    session.dispatch(addInsertShapeCommand("fingerNotch"));
    const notch = session.Document.tools.find((t) => t.builtinShape === "fingerNotch")!;
    session.dispatch(setFingerNotchSlotCommand(notch.id, 80, notch.transform));
    const expanded = session.Document.tools.find((t) => t.id === notch.id)!;
    const xs = expanded.outlines[0]!.points.map((p) => p.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(80, 4);
    session.dispatch(setAllToolsPocketDepthCommand(20));
    const afterDepth = session.Document.tools.find((t) => t.id === notch.id)!;
    expect(afterDepth.depthProfile).toMatchObject({
      kind: "constant",
      depthMm: 18,
    });
  });

  it("places a finger notch from a drawn slot", () => {
    const session = new DocumentSession(createEmptyDocument());
    session.dispatch(
      addInsertShapeCommand("fingerNotch", {
        lengthMm: 80,
        transform: {
          ...identityTransform2D(),
          translation: { x: 30, y: 12 },
          rotationDeg: 90,
        },
      }),
    );
    const notch = session.Document.tools.find((t) => t.builtinShape === "fingerNotch");
    const xs = notch?.outlines[0]?.points.map((p) => p.x) ?? [];
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(80, 4);
    expect(notch?.transform.translation).toEqual({ x: 30, y: 12 });
    expect(notch?.transform.rotationDeg).toBe(90);
  });

  it("resizes a finger notch slot and transform together", () => {
    const session = new DocumentSession(createEmptyDocument());
    session.dispatch(addInsertShapeCommand("fingerNotch"));
    const notch = session.Document.tools.find((t) => t.builtinShape === "fingerNotch")!;
    session.dispatch(
      setFingerNotchSlotCommand(notch.id, 64, {
        ...notch.transform,
        translation: { x: 18, y: 9 },
        rotationDeg: 45,
      }),
    );
    const updated = session.Document.tools.find((t) => t.id === notch.id)!;
    const xs = updated.outlines[0]!.points.map((p) => p.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(64, 4);
    expect(updated.transform.translation).toEqual({ x: 18, y: 9 });
    expect(updated.transform.rotationDeg).toBe(45);
    const placement = session.Document.arrangements
      .flatMap((arr) => arr.placements)
      .find((p) => p.toolId === notch.id);
    expect(placement?.transform.translation).toEqual({ x: 18, y: 9 });
  });

  it("adds a finger notch 20 mm wide and 2 mm above the tool pocket", () => {
    const session = new DocumentSession(createEmptyDocument());
    session.dispatch(addInsertShapeCommand("fingerNotch"));
    const notch = session.Document.tools.find((t) => t.builtinShape === "fingerNotch")!;
    const ys = notch.outlines[0]!.points.map((p) => p.y);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(20, 4);
    expect(notch.depthProfile).toMatchObject({
      kind: "constant",
      depthMm: 18,
    });
  });

  it("places a finger notch with a custom diameter and depth", () => {
    const session = new DocumentSession(createEmptyDocument());
    session.dispatch(
      addInsertShapeCommand("fingerNotch", {
        lengthMm: 50,
        transform: {
          ...identityTransform2D(),
          translation: { x: 12, y: 8 },
        },
        diameterMm: 16,
        depthMm: 7,
      }),
    );
    const notch = session.Document.tools.find((t) => t.builtinShape === "fingerNotch")!;
    const xs = notch.outlines[0]!.points.map((p) => p.x);
    const ys = notch.outlines[0]!.points.map((p) => p.y);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(50, 4);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(16, 4);
    expect(notch.depthProfile).toMatchObject({
      kind: "constant",
      depthMm: 7,
    });
  });

  it("changes finger notch diameter without resetting length", () => {
    const session = new DocumentSession(createEmptyDocument());
    session.dispatch(addInsertShapeCommand("fingerNotch"));
    const notch = session.Document.tools.find((t) => t.builtinShape === "fingerNotch")!;
    session.dispatch(setFingerNotchSlotCommand(notch.id, 80, notch.transform));
    session.dispatch(setFingerNotchDiameterCommand(notch.id, 16));
    const updated = session.Document.tools.find((t) => t.id === notch.id)!;
    const xs = updated.outlines[0]!.points.map((p) => p.x);
    const ys = updated.outlines[0]!.points.map((p) => p.y);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(80, 4);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(16, 4);
  });

  it("keeps a custom finger notch diameter when the slot is dragged", () => {
    const session = new DocumentSession(createEmptyDocument());
    session.dispatch(addInsertShapeCommand("fingerNotch"));
    const notch = session.Document.tools.find((t) => t.builtinShape === "fingerNotch")!;
    session.dispatch(setFingerNotchDiameterCommand(notch.id, 16));
    session.dispatch(
      setFingerNotchSlotCommand(notch.id, 64, {
        ...notch.transform,
        translation: { x: 18, y: 9 },
      }),
    );
    const updated = session.Document.tools.find((t) => t.id === notch.id)!;
    const ys = updated.outlines[0]!.points.map((p) => p.y);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(16, 4);
  });

  it("keeps a custom finger notch depth when the tool pocket changes", () => {
    const session = new DocumentSession(createEmptyDocument());
    session.dispatch(
      upsertToolCommand({
        id: "t1",
        name: "Wrench",
        outlines: [
          {
            id: "o1",
            points: [
              { x: 0, y: 0 },
              { x: 20, y: 0 },
              { x: 20, y: 12 },
              { x: 0, y: 12 },
            ],
          },
        ],
        transform: identityTransform2D(),
        depthProfile: { kind: "constant", depthMm: 12 },
      }),
    );
    session.dispatch(addInsertShapeCommand("fingerNotch"));
    const notch = session.Document.tools.find((t) => t.builtinShape === "fingerNotch")!;
    expect(notch.depthProfile).toMatchObject({ kind: "constant", depthMm: 10 });
    session.dispatch(setFingerNotchDepthCommand(notch.id, 6));
    session.dispatch(setAllToolsPocketDepthCommand(20));
    const after = session.Document.tools.find((t) => t.id === notch.id)!;
    const wrench = session.Document.tools.find((t) => t.id === "t1")!;
    expect(after.depthProfile).toMatchObject({ kind: "constant", depthMm: 6 });
    expect(wrench.depthProfile).toMatchObject({ kind: "constant", depthMm: 20 });
  });

  it("adds pocket shapes and grows bin height when cut depth exceeds tools", () => {
    const session = new DocumentSession(createEmptyDocument({ title: "Shapes" }));
    session.dispatch(
      upsertToolCommand({
        id: "t1",
        name: "Wrench",
        outlines: [
          {
            id: "o1",
            points: [
              { x: 0, y: 0 },
              { x: 20, y: 0 },
              { x: 20, y: 12 },
              { x: 0, y: 12 },
            ],
          },
        ],
        transform: identityTransform2D(),
        depthProfile: { kind: "constant", depthMm: 12 },
      }),
    );
    session.dispatch(prepareInsertLayoutCommand({ arrangementId: "insert-layout" }));
    const before = session.Document.features.find((f) => f.kind === "binShell")!;
    expect(before.kind).toBe("binShell");
    const beforeHeight = before.heightUnits;

    session.dispatch(addInsertShapeCommand("circle", { sizeMm: 20, depthMm: 30 }));
    const circle = session.Document.tools.find((t) => t.builtinShape === "circle");
    expect(circle).toMatchObject({
      builtinShape: "circle",
      depthProfile: { kind: "constant", depthMm: 30 },
    });
    const after = session.Document.features.find((f) => f.kind === "binShell")!;
    expect(after.kind).toBe("binShell");
    expect(after.heightUnits).toBeGreaterThan(beforeHeight);

    session.dispatch(addInsertShapeCommand("rectangle"));
    session.dispatch(addInsertShapeCommand("hexagon"));
    session.dispatch(addInsertShapeCommand("square", { sizeMm: 16 }));
    expect(
      session.Document.tools.filter((t) =>
        ["circle", "square", "rectangle", "hexagon"].includes(t.builtinShape ?? ""),
      ),
    ).toHaveLength(4);
  });

  it("updates pocket shape size and cut depth", () => {
    const session = new DocumentSession(createEmptyDocument({ title: "Shapes" }));
    session.dispatch(addInsertShapeCommand("square", { sizeMm: 20, depthMm: 10 }));
    const square = session.Document.tools.find((t) => t.builtinShape === "square")!;
    session.dispatch(setPocketShapeSizeCommand(square.id, { sizeMm: 28 }));
    session.dispatch(setPocketShapeDepthCommand(square.id, 22));
    const updated = session.Document.tools.find((t) => t.id === square.id)!;
    const bounds = toolOutlineBounds(updated.outlines, updated.transform);
    expect(bounds.maxX - bounds.minX).toBeCloseTo(28, 3);
    expect(updated.depthProfile).toMatchObject({ kind: "constant", depthMm: 22 });
  });

  it("adds top text and clamps letter height", () => {
    const session = new DocumentSession(createEmptyDocument({ title: "Text" }));
    session.dispatch(prepareInsertLayoutCommand({ arrangementId: "insert-layout" }));
    session.dispatch(addInsertTopTextCommand({ content: "Hi", sizeMm: 2 }));
    const label = session.Document.tools.find((t) => t.builtinShape === "topText")!;
    expect(label.topText).toMatchObject({ content: "Hi", sizeMm: 5 });
    session.dispatch(setTopTextSizeCommand(label.id, 12));
    session.dispatch(setTopTextContentCommand(label.id, "Bin A"));
    const updated = session.Document.tools.find((t) => t.id === label.id)!;
    expect(updated.topText).toMatchObject({ content: "Bin A", sizeMm: 12 });
    expect(updated.name).toBe("Bin A");
  });

  it("keeps spaces and empty text without resetting to Label", () => {
    const session = new DocumentSession(createEmptyDocument({ title: "Text" }));
    session.dispatch(addInsertTopTextCommand({ content: "Hello" }));
    const label = session.Document.tools.find((t) => t.builtinShape === "topText")!;
    session.dispatch(setTopTextContentCommand(label.id, "Hello "));
    expect(
      session.Document.tools.find((t) => t.id === label.id)!.topText?.content,
    ).toBe("Hello ");
    session.dispatch(setTopTextContentCommand(label.id, ""));
    const cleared = session.Document.tools.find((t) => t.id === label.id)!;
    expect(cleared.topText?.content).toBe("");
    expect(cleared.name).toBe("Text");
  });

  it("keeps top text out of packing and pocket-depth updates", () => {
    const session = new DocumentSession(createEmptyDocument({ title: "Text" }));
    session.dispatch(
      upsertToolCommand({
        id: "t1",
        name: "Wrench",
        outlines: [
          {
            id: "o1",
            points: [
              { x: 0, y: 0 },
              { x: 20, y: 0 },
              { x: 20, y: 12 },
              { x: 0, y: 12 },
            ],
          },
        ],
        transform: identityTransform2D(),
        depthProfile: { kind: "constant", depthMm: 12 },
      }),
    );
    session.dispatch(prepareInsertLayoutCommand({ arrangementId: "insert-layout" }));
    session.dispatch(
      addInsertTopTextCommand({
        content: "Stay",
        transform: {
          ...identityTransform2D(),
          translation: { x: 5, y: 5 },
        },
      }),
    );
    const before = session.Document.tools.find((t) => t.builtinShape === "topText")!;
    session.dispatch(setAllToolsPocketDepthCommand(18));
    session.dispatch(prepareInsertLayoutCommand({ arrangementId: "insert-layout" }));
    const after = session.Document.tools.find((t) => t.id === before.id)!;
    expect(after.transform.translation).toEqual(before.transform.translation);
    expect(after.depthProfile).toMatchObject({ kind: "constant", depthMm: 1 });
    expect(after.clearanceMm).toBe(0);
  });
});

describe("standalone bin commands", () => {
  function sessionWithBin(
    options: Parameters<typeof buildBinShellFeature>[0] = { id: "a" },
  ) {
    const doc = createEmptyDocument({ title: "Bin" });
    return new DocumentSession({
      ...doc,
      features: [buildBinShellFeature(options)],
    });
  }

  it("patches a bin without replacing other fields", () => {
    const session = sessionWithBin({
      id: "a",
      unitsX: 2,
      unitsY: 1,
      heightUnits: 6,
    });
    session.dispatch(configureStandaloneBinCommand({ unitsX: 4 }));
    expect(binShellFeature(session.Document)).toMatchObject({
      id: "a",
      unitsX: 4,
      unitsY: 1,
      heightUnits: 6,
      magnets: false,
    });
  });

  it("clamps wall thickness when applying a partial patch", () => {
    const session = sessionWithBin({
      id: "a",
      unitsX: 1,
      unitsY: 1,
      heightUnits: 6,
    });
    session.dispatch(configureStandaloneBinCommand({ wallThicknessMm: 40 }));
    const bin = binShellFeature(session.Document)!;
    expect(bin.wallThicknessMm).toBeLessThan(20);
    expect(bin.wallThicknessMm).toBeGreaterThanOrEqual(0.8);
  });

  it("coalesces consecutive numeric configures into one undo step", () => {
    const session = sessionWithBin({
      id: "a",
      unitsX: 2,
      unitsY: 1,
      heightUnits: 6,
    });
    session.dispatch(configureStandaloneBinCommand({ unitsX: 3 }));
    session.dispatch(configureStandaloneBinCommand({ unitsX: 4 }), {
      coalesce: true,
    });
    expect(binShellFeature(session.Document)!.unitsX).toBe(4);
    session.undo();
    expect(binShellFeature(session.Document)!.unitsX).toBe(2);
  });

  it("removes and restores bin cells without changing the bounding grid", () => {
    const session = sessionWithBin({
      id: "a",
      unitsX: 2,
      unitsY: 2,
      heightUnits: 6,
    });
    session.dispatch(removeBinCellCommand(1, 1));
    expect(binShellFeature(session.Document)).toMatchObject({
      unitsX: 2,
      unitsY: 2,
      occupiedCells: [
        { col: 0, row: 0 },
        { col: 0, row: 1 },
        { col: 1, row: 0 },
      ],
    });
    session.dispatch(removeBinCellCommand(0, 0));
    expect(binShellFeature(session.Document)?.occupiedCells).toHaveLength(3);
    session.dispatch(restoreBinCellCommand(1, 1));
    expect(binShellFeature(session.Document)?.occupiedCells).toBeUndefined();
  });

  it("keeps occupancy connected when the bin is resized", () => {
    const session = sessionWithBin({
      id: "a",
      unitsX: 2,
      unitsY: 2,
      heightUnits: 6,
    });
    session.dispatch(removeBinCellCommand(1, 1));
    session.dispatch(configureStandaloneBinCommand({ unitsX: 3 }));
    const grown = binShellFeature(session.Document);
    expect(grown?.unitsX).toBe(3);
    expect(grown?.occupiedCells?.some((cell) => cell.col === 2)).toBe(true);
    expect(
      grown?.occupiedCells?.some((cell) => cell.col === 1 && cell.row === 1),
    ).toBe(false);
  });

  it("does not coalesce a size edit into a previous magnet toggle", () => {
    const session = sessionWithBin({
      id: "a",
      unitsX: 2,
      unitsY: 1,
      heightUnits: 6,
    });
    session.dispatch(configureStandaloneBinCommand({ magnets: true }));
    session.dispatch(configureStandaloneBinCommand({ unitsX: 5 }), {
      coalesce: true,
    });
    expect(binShellFeature(session.Document)).toMatchObject({
      magnets: true,
      unitsX: 5,
    });
    session.undo();
    expect(binShellFeature(session.Document)).toMatchObject({
      magnets: true,
      unitsX: 2,
    });
  });

  it("configures the single standalone bin", () => {
    const session = sessionWithBin({
      id: "a",
      unitsX: 2,
      unitsY: 1,
      heightUnits: 6,
    });
    session.dispatch(
      configureStandaloneBinCommand({
        unitsX: 3,
        unitsY: 2,
        heightUnits: 8,
        wallThicknessMm: 1.2,
        interiorWallThicknessMm: 0.8,
        compartmentsX: 2,
        compartmentsY: 1,
        binStyle: "lightweight",
        lipDesign: "default",
        magnets: true,
        labelSlot: true,
        labelStyle: "tape12",
        labelLengthMm: 0,
        frontSide: "east",
      }),
    );
    expect(binShellFeature(session.Document)).toMatchObject({
      id: "a",
      unitsX: 3,
      unitsY: 2,
      heightUnits: 8,
      magnets: true,
      screws: false,
      labelSlot: true,
      labelStyle: "tape12",
      labelLengthMm: 0,
      frontSide: "east",
      binStyle: "lightweight",
      compartmentsX: 2,
      compartmentsY: 1,
      interiorWallThicknessMm: 0.8,
    });
  });
});
