import { describe, expect, it } from "vitest";
import { createEmptyDocument } from "@gridfinity-studio/document";
import {
  DocumentSession,
  configureBaseplateCommand,
  setGridSizeCommand,
  setTitleCommand,
  upsertBaseplateCommand,
} from "./index.js";

describe("DocumentSession", () => {
  it("applies commands and supports undo", () => {
    const session = new DocumentSession(createEmptyDocument({ title: "A" }));
    session.dispatch(setTitleCommand("B"));
    expect(session.Document.meta.title).toBe("B");
    session.undo();
    expect(session.Document.meta.title).toBe("A");
  });

  it("updates grid size and upserts a baseplate", () => {
    const session = new DocumentSession(createEmptyDocument());
    session.dispatch(setGridSizeCommand(40));
    session.dispatch(upsertBaseplateCommand({ unitsX: 3, unitsY: 2 }));
    expect(session.Document.gridfinity.gridSizeMm).toBe(40);
    const plate = session.Document.features.find((f) => f.kind === "baseplate");
    expect(plate).toMatchObject({
      kind: "baseplate",
      unitsX: 3,
      unitsY: 2,
      magnets: false,
    });

    session.dispatch(upsertBaseplateCommand({ unitsX: 4, unitsY: 1 }));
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
});
