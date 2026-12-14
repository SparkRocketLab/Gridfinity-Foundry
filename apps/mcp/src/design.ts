import { access, constants } from "node:fs/promises";
import {
  DocumentSession,
  addInsertShapeCommand,
  binShellFeature,
  configureBaseplateCommand,
  configureBinShellCommand,
  configureStandaloneBinCommand,
  type Command,
  type ConfigureBaseplateOptions,
  type ConfigureStandaloneBinOptions,
} from "@gridfinity-studio/app-core";
import {
  createEmptyDocument,
  identityTransform2D,
  type StudioDocument,
} from "@gridfinity-studio/document";
import { evaluateDocument } from "@gridfinity-studio/geometry";
import {
  DEFAULT_BIN_INTERIOR_WALL_THICKNESS_MM,
  DEFAULT_BIN_WALL_THICKNESS_MM,
  DEFAULT_BUILD_PLATE_MM,
  DEFAULT_INSERT_BUILD_PLATE_MM,
  INSERT_POCKET_DEPTH_DEFAULT_MM,
  INSERT_POCKET_OFFSET_DEFAULT_MM,
  buildBaseplateFeature,
  buildBinShellFeature,
  clampGridSizeMm,
  insertHeightFromPocketing,
  traceOffsetMm,
} from "@gridfinity-studio/gridfinity";
import { ToolFailure } from "./errors.js";
import {
  readDocumentFile,
  resolveDocumentPath,
  writeDocumentFile,
} from "./files.js";
import { ensureOpenCascade } from "./opencascade.js";
import { summarizeDocument, type DesignSummary } from "./summary.js";

export type DocumentKind = "bin" | "baseplate" | "insert";

export type CreateDocumentInput = {
  path: string;
  kind: DocumentKind;
  title?: string;
  overwrite?: boolean;
};

export type OpenDocumentInput = {
  path: string;
};

export type ConfigureBinInput = ConfigureStandaloneBinOptions & {
  path: string;
  gridSizeMm?: number;
};

export type ConfigureBaseplateInput = ConfigureBaseplateOptions & {
  path: string;
};

export type PocketShapeKind =
  | "circle"
  | "square"
  | "rectangle"
  | "hexagon"
  | "fingerNotch";

export type AddPocketInput = {
  path: string;
  kind: PocketShapeKind;
  sizeMm?: number;
  widthMm?: number;
  heightMm?: number;
  depthMm?: number;
  diameterMm?: number;
  lengthMm?: number;
  xMm?: number;
  yMm?: number;
};

export type DescribeDocumentInput = {
  path: string;
  /** Rebuild the solid and attach kernel diagnostics. Defaults to true. */
  evaluate?: boolean;
};

const BIN_KEYS = [
  "unitsX",
  "unitsY",
  "heightUnits",
  "wallThicknessMm",
  "interiorWallThicknessMm",
  "compartmentsX",
  "compartmentsY",
  "binStyle",
  "lipDesign",
  "magnets",
  "labelSlot",
  "labelStyle",
  "labelLengthMm",
  "frontSide",
  "fingerScoop",
  "fingerScoopSide",
  "fingerScoopLengthMm",
  "fingerScoopOffsetMm",
  "fingerScoopRadiusMm",
] as const satisfies readonly (keyof ConfigureStandaloneBinOptions)[];

const PLATE_KEYS = [
  "gridSizeMm",
  "unitsX",
  "unitsY",
  "magnets",
  "screws",
  "ultralight",
  "interconnects",
  "peanutExtraCount",
  "splitToBuildPlate",
  "buildPlateWidthMm",
  "buildPlateDepthMm",
  "spacerWestMm",
  "spacerEastMm",
  "spacerSouthMm",
  "spacerNorthMm",
  "id",
] as const satisfies readonly (keyof ConfigureBaseplateOptions)[];

function pickDefined<T extends object, K extends keyof T>(
  input: T,
  keys: readonly K[],
): Pick<T, K> {
  const picked = {} as Pick<T, K>;
  for (const key of keys) {
    if (input[key] !== undefined) {
      picked[key] = input[key];
    }
  }
  return picked;
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

function defaultBinDocument(title: string): StudioDocument {
  const doc = createEmptyDocument({ title });
  return {
    ...doc,
    features: [
      buildBinShellFeature({
        id: "bin-1",
        unitsX: 2,
        unitsY: 1,
        heightUnits: 6,
        wallThicknessMm: DEFAULT_BIN_WALL_THICKNESS_MM,
        interiorWallThicknessMm: DEFAULT_BIN_INTERIOR_WALL_THICKNESS_MM,
        compartmentsX: 1,
        compartmentsY: 1,
        binStyle: "normal",
        lipDesign: "default",
        magnets: false,
        screws: false,
        labelSlot: false,
        labelStyle: "tape12",
        labelLengthMm: 0,
        buildPlateWidthMm: DEFAULT_INSERT_BUILD_PLATE_MM,
        buildPlateDepthMm: DEFAULT_INSERT_BUILD_PLATE_MM,
      }),
    ],
  };
}

function defaultBaseplateDocument(title: string): StudioDocument {
  const doc = createEmptyDocument({ title });
  return {
    ...doc,
    features: [
      buildBaseplateFeature({
        unitsX: 3,
        unitsY: 2,
        magnets: false,
        splitToBuildPlate: false,
        buildPlateWidthMm: DEFAULT_BUILD_PLATE_MM,
        buildPlateDepthMm: DEFAULT_BUILD_PLATE_MM,
        id: "baseplate",
      }),
    ],
  };
}

function defaultInsertDocument(title: string): StudioDocument {
  const doc = createEmptyDocument({ title });
  const { heightUnits } = insertHeightFromPocketing({
    pocketDepthMm: INSERT_POCKET_DEPTH_DEFAULT_MM,
    pocketOffsetMm: INSERT_POCKET_OFFSET_DEFAULT_MM,
  });
  const bin = buildBinShellFeature({
    id: "insert-bin",
    unitsX: 1,
    unitsY: 1,
    heightUnits,
    lipDesign: "default",
    magnets: false,
    pocketOffsetMm: INSERT_POCKET_OFFSET_DEFAULT_MM,
    splitToBuildPlate: false,
    buildPlateWidthMm: DEFAULT_INSERT_BUILD_PLATE_MM,
    buildPlateDepthMm: DEFAULT_INSERT_BUILD_PLATE_MM,
  });
  return {
    ...doc,
    features: [bin],
    arrangements: [
      {
        id: "insert-layout",
        name: "Layout",
        targetFeatureId: bin.id,
        placements: [],
        clearanceMm: traceOffsetMm("small"),
      },
    ],
  };
}

function seedDocument(kind: DocumentKind, title: string | undefined): StudioDocument {
  if (kind === "baseplate") {
    return defaultBaseplateDocument(title ?? "Baseplate");
  }
  if (kind === "insert") {
    return defaultInsertDocument(title ?? "Cutout");
  }
  return defaultBinDocument(title ?? "Bin");
}

function ensureStandaloneBin(document: StudioDocument): StudioDocument {
  if (binShellFeature(document)) {
    return document;
  }
  const seeded = defaultBinDocument(document.meta.title);
  const bin = seeded.features[0];
  if (!bin) {
    return document;
  }
  return { ...document, features: [...document.features, bin] };
}

function ensureInsertBin(document: StudioDocument): StudioDocument {
  if (binShellFeature(document)) {
    return document;
  }
  const seeded = defaultInsertDocument(document.meta.title);
  return {
    ...document,
    features: [...document.features, ...seeded.features],
    arrangements:
      document.arrangements.length > 0
        ? document.arrangements
        : seeded.arrangements,
  };
}

function setBinGridSizeCommand(gridSizeMm: number): Command {
  const nextSize = clampGridSizeMm(gridSizeMm);
  return {
    id: "bin-grid-size-mm",
    type: "SetBinGridSize",
    label: `Grid size ${nextSize} mm`,
    apply: (doc) => {
      const bin = binShellFeature(doc);
      return configureBinShellCommand({
        id: bin?.id,
        customGridSize: true,
      }).apply({
        ...doc,
        gridfinity: { ...doc.gridfinity, gridSizeMm: nextSize },
      });
    },
    invert: (doc) => doc,
  };
}

async function saveSession(
  filePath: string,
  session: DocumentSession,
): Promise<DesignSummary> {
  const absolute = await writeDocumentFile(filePath, session.Document);
  return summarizeDocument(absolute, session.Document);
}

export async function createDocument(
  input: CreateDocumentInput,
): Promise<DesignSummary> {
  if (!input.overwrite && (await fileExists(input.path))) {
    throw new ToolFailure(
      `A file already exists at ${input.path}. Open it, or pass overwrite true.`,
    );
  }
  const document = seedDocument(input.kind, input.title);
  const absolute = await writeDocumentFile(input.path, document);
  return summarizeDocument(absolute, document);
}

export async function openDocument(
  input: OpenDocumentInput,
): Promise<DesignSummary> {
  const loaded = await readDocumentFile(input.path);
  const absolute = loaded.migrated
    ? await writeDocumentFile(input.path, loaded.document)
    : resolveDocumentPath(input.path);
  const summary = summarizeDocument(absolute, loaded.document);
  if (loaded.migrated) {
    summary.migrated = true;
  }
  return summary;
}

export async function configureBin(
  input: ConfigureBinInput,
): Promise<DesignSummary> {
  const loaded = await readDocumentFile(input.path);
  const session = new DocumentSession(ensureStandaloneBin(loaded.document));
  session.dispatch(
    configureStandaloneBinCommand(pickDefined(input, BIN_KEYS)),
  );
  if (input.gridSizeMm !== undefined) {
    session.dispatch(setBinGridSizeCommand(input.gridSizeMm));
  }
  return saveSession(input.path, session);
}

export async function configureBaseplate(
  input: ConfigureBaseplateInput,
): Promise<DesignSummary> {
  const loaded = await readDocumentFile(input.path);
  const session = new DocumentSession(loaded.document);
  session.dispatch(configureBaseplateCommand(pickDefined(input, PLATE_KEYS)));
  return saveSession(input.path, session);
}

export async function addPocketShape(
  input: AddPocketInput,
): Promise<DesignSummary> {
  const hasX = input.xMm !== undefined;
  const hasY = input.yMm !== undefined;
  if (hasX !== hasY) {
    throw new ToolFailure("Pass both xMm and yMm, or neither.");
  }
  const loaded = await readDocumentFile(input.path);
  const session = new DocumentSession(ensureInsertBin(loaded.document));
  session.dispatch(
    addInsertShapeCommand(input.kind, {
      sizeMm: input.sizeMm,
      widthMm: input.widthMm,
      heightMm: input.heightMm,
      depthMm: input.depthMm,
      diameterMm: input.diameterMm,
      lengthMm: input.lengthMm,
      transform:
        hasX && hasY
          ? {
              ...identityTransform2D(),
              translation: { x: input.xMm ?? 0, y: input.yMm ?? 0 },
            }
          : undefined,
    }),
  );
  return saveSession(input.path, session);
}

export async function describeDocument(
  input: DescribeDocumentInput,
): Promise<DesignSummary> {
  const loaded = await readDocumentFile(input.path);
  const absolute = resolveDocumentPath(input.path);
  const summary = summarizeDocument(absolute, loaded.document);
  if (input.evaluate === false) {
    return summary;
  }
  await ensureOpenCascade();
  const result = await evaluateDocument(loaded.document);
  summary.diagnostics = result.diagnostics;
  summary.meshCount = result.meshPreview.length;
  summary.solidCount = result.solids.length;
  return summary;
}
