import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createEmptyDocument } from "@gridfinity-studio/document";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  addPocketShape,
  configureBaseplate,
  configureBin,
  createDocument,
  describeDocument,
  openDocument,
} from "./design.js";
import { ToolFailure } from "./errors.js";

let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "gf-mcp-"));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

function fileIn(name: string): string {
  return path.join(directory, name);
}

describe("document tools", () => {
  it("creates a 2 by 1 by 6 bin and turns magnets on", async () => {
    const documentPath = fileIn("socket-bin.json");
    const created = await createDocument({ path: documentPath, kind: "bin" });
    expect(created.features[0]).toMatchObject({
      kind: "binShell",
      unitsX: 2,
      unitsY: 1,
      heightUnits: 6,
      widthMm: 83.5,
      depthMm: 41.5,
      heightMm: 42,
      magnets: false,
    });

    const configured = await configureBin({
      path: documentPath,
      unitsX: 2,
      unitsY: 1,
      heightUnits: 6,
      magnets: true,
      gridSizeMm: 42,
    });
    expect(configured.features[0]).toMatchObject({
      magnets: true,
      unitsX: 2,
      unitsY: 1,
      heightUnits: 6,
      widthMm: 83.5,
      depthMm: 41.5,
    });
    expect(configured.gridSizeMm).toBe(42);

    const described = await describeDocument({
      path: documentPath,
      evaluate: false,
    });
    expect(described.path).toBe(documentPath);
    expect(described.features[0]).toMatchObject({ magnets: true });

    const stored = JSON.parse(await readFile(documentPath, "utf8")) as {
      features: Array<{ magnets?: boolean }>;
    };
    expect(stored.features[0]?.magnets).toBe(true);
  });

  it("stores occupied cells for a non-rectangular bin", async () => {
    const documentPath = fileIn("ell-bin.json");
    await createDocument({ path: documentPath, kind: "bin" });
    const configured = await configureBin({
      path: documentPath,
      unitsX: 2,
      unitsY: 2,
      occupiedCells: [
        { col: 0, row: 0 },
        { col: 1, row: 0 },
        { col: 0, row: 1 },
      ],
    });
    expect(configured.features[0]).toMatchObject({
      unitsX: 2,
      unitsY: 2,
      occupiedCells: [
        { col: 0, row: 0 },
        { col: 0, row: 1 },
        { col: 1, row: 0 },
      ],
    });
    const described = await describeDocument({
      path: documentPath,
      evaluate: false,
    });
    expect(described.features[0]).toMatchObject({
      occupiedCells: [
        { col: 0, row: 0 },
        { col: 0, row: 1 },
        { col: 1, row: 0 },
      ],
    });
  });

  it("creates a 3 by 2 baseplate and sets magnets", async () => {
    const documentPath = fileIn("drawer.json");
    const created = await createDocument({
      path: documentPath,
      kind: "baseplate",
      title: "Drawer",
    });
    expect(created.title).toBe("Drawer");
    expect(created.features[0]).toMatchObject({
      kind: "baseplate",
      unitsX: 3,
      unitsY: 2,
      widthMm: 126,
      depthMm: 84,
      magnets: false,
    });

    const configured = await configureBaseplate({
      path: documentPath,
      unitsX: 3,
      unitsY: 2,
      magnets: true,
    });
    expect(configured.features[0]).toMatchObject({
      unitsX: 3,
      unitsY: 2,
      magnets: true,
      widthMm: 126,
      depthMm: 84,
    });
  });

  it("adds a centered circle pocket to an insert", async () => {
    const documentPath = fileIn("cutout.json");
    await createDocument({ path: documentPath, kind: "insert" });
    const withPocket = await addPocketShape({
      path: documentPath,
      kind: "circle",
      sizeMm: 20,
      depthMm: 12,
      xMm: 10,
      yMm: 12,
    });
    expect(withPocket.pockets).toEqual([
      expect.objectContaining({
        name: "Circle",
        kind: "circle",
        depthMm: 12,
        xMm: 10,
        yMm: 12,
      }),
    ]);
  });

  it("refuses to overwrite a document unless asked", async () => {
    const documentPath = fileIn("bin.json");
    await createDocument({ path: documentPath, kind: "bin", title: "First" });
    await expect(
      createDocument({ path: documentPath, kind: "baseplate" }),
    ).rejects.toBeInstanceOf(ToolFailure);
    const opened = await openDocument({ path: documentPath });
    expect(opened.title).toBe("First");
    const replaced = await createDocument({
      path: documentPath,
      kind: "baseplate",
      overwrite: true,
      title: "Plate",
    });
    expect(replaced.title).toBe("Plate");
    expect(replaced.features[0]?.kind).toBe("baseplate");
  });

  it("reports a missing file and rejects text that is not JSON", async () => {
    await expect(
      openDocument({ path: fileIn("missing.json") }),
    ).rejects.toThrow(/No document/);
    const broken = fileIn("notes.json");
    await writeFile(broken, "not json", "utf8");
    await expect(openDocument({ path: broken })).rejects.toThrow(/not JSON/);
  });

  it("rejects a pocket position that only sets one axis", async () => {
    const documentPath = fileIn("cutout.json");
    await createDocument({ path: documentPath, kind: "insert" });
    await expect(
      addPocketShape({ path: documentPath, kind: "square", xMm: 4 }),
    ).rejects.toThrow(/both xMm and yMm/);
  });
});

describe("empty documents", () => {
  it("round-trips a document with no features through open", async () => {
    const documentPath = fileIn("empty.json");
    const empty = createEmptyDocument({ title: "Empty" });
    await writeFile(documentPath, `${JSON.stringify(empty)}\n`, "utf8");
    const opened = await openDocument({ path: documentPath });
    expect(opened.title).toBe("Empty");
    expect(opened.features).toEqual([]);
  });
});
