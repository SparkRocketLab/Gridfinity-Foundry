import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  BIN_FRONT_SIDES,
  BIN_LABEL_STYLES,
  BIN_STYLES,
  LIP_DESIGNS,
} from "@gridfinity-studio/document";
import { z } from "zod";
import {
  addPocketShape,
  configureBaseplate,
  configureBin,
  createDocument,
  describeDocument,
  openDocument,
} from "./design.js";
import { exportDesign } from "./exportDesign.js";

const pathField = z
  .string()
  .min(1)
  .describe("Path to the document JSON file. Relative paths use the server working directory.");

const serverInstructions = [
  "Gridfinity Foundry designs bins, baseplates, and pocketed inserts.",
  "Each design is a JSON file you pass as path. The desktop app library is a separate store.",
  "Lengths are millimeters. unitsX and unitsY count 42 mm grid cells. heightUnits count 7 mm.",
  "Call describe_document to read sizes and kernel diagnostics. Call export_model to write STL, STEP, 3MF, or SolidCraft.",
  "The first geometry call loads OpenCascade and can take longer than later calls.",
].join(" ");

function textResult(value: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }],
  };
}

function errorResult(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return {
    isError: true,
    content: [{ type: "text" as const, text: message }],
  };
}

async function runTool<T>(task: () => Promise<T>) {
  try {
    return textResult(await task());
  } catch (error) {
    return errorResult(error);
  }
}

export function createServer(): McpServer {
  const server = new McpServer(
    { name: "gridfinity-foundry", version: "0.3.0" },
    { instructions: serverInstructions },
  );

  server.registerTool(
    "create_document",
    {
      title: "Create document",
      description:
        "Write a new Gridfinity Foundry document JSON file. kind bin starts a 2 by 1 by 6 bin. kind baseplate starts a 3 by 2 baseplate. kind insert starts a cutout bin that can take pocket shapes. Refuses to replace an existing file unless overwrite is true.",
      inputSchema: {
        path: pathField,
        kind: z
          .enum(["bin", "baseplate", "insert"])
          .describe("Which design to start."),
        title: z.string().min(1).optional().describe("Design name stored in the file."),
        overwrite: z
          .boolean()
          .optional()
          .describe("Replace an existing file at path."),
      },
    },
    async (args) => runTool(() => createDocument(args)),
  );

  server.registerTool(
    "open_document",
    {
      title: "Open document",
      description:
        "Read a document JSON file and return its grid, features, and pockets. Upgrades an older schema and writes that upgrade back to the file.",
      inputSchema: { path: pathField },
    },
    async (args) => runTool(() => openDocument(args)),
  );

  server.registerTool(
    "configure_bin",
    {
      title: "Configure bin",
      description:
        "Change the bin in a document file. Creates a 2 by 1 by 6 bin when the file has none. Omitted fields keep their current values. gridSizeMm changes the grid pitch and keeps the bin's unit counts.",
      inputSchema: {
        path: pathField,
        unitsX: z.number().finite().optional().describe("Grid cells along X."),
        unitsY: z.number().finite().optional().describe("Grid cells along Y."),
        heightUnits: z
          .number()
          .finite()
          .optional()
          .describe("Height in 7 mm units."),
        gridSizeMm: z
          .number()
          .finite()
          .optional()
          .describe("Grid pitch in millimeters. 42 is the Gridfinity standard."),
        wallThicknessMm: z.number().finite().optional(),
        interiorWallThicknessMm: z.number().finite().optional(),
        compartmentsX: z.number().finite().optional(),
        compartmentsY: z.number().finite().optional(),
        binStyle: z.enum(BIN_STYLES).optional(),
        lipDesign: z.enum(LIP_DESIGNS).optional(),
        magnets: z.boolean().optional().describe("Magnet sockets in the base."),
        labelSlot: z.boolean().optional(),
        labelStyle: z.enum(BIN_LABEL_STYLES).optional(),
        labelLengthMm: z
          .number()
          .finite()
          .optional()
          .describe("0 spans the compartment side."),
        frontSide: z.enum(BIN_FRONT_SIDES).optional(),
        fingerScoop: z.boolean().optional(),
        fingerScoopSide: z.enum(BIN_FRONT_SIDES).optional(),
        fingerScoopLengthMm: z.number().finite().optional(),
        fingerScoopOffsetMm: z.number().finite().optional(),
        fingerScoopRadiusMm: z.number().finite().optional(),
        occupiedCells: z
          .array(
            z.object({
              col: z.number().int().nonnegative(),
              row: z.number().int().nonnegative(),
            }),
          )
          .nullable()
          .optional()
          .describe(
            "Occupied grid cells. Omit or pass null for a full rectangle. Cells must stay 4-connected.",
          ),
      },
    },
    async (args) => runTool(() => configureBin(args)),
  );

  server.registerTool(
    "configure_baseplate",
    {
      title: "Configure baseplate",
      description:
        "Change the baseplate in a document file. Creates a 3 by 2 plate when the file has none. Omitted fields keep their current values. gridSizeMm is the grid pitch for the whole document.",
      inputSchema: {
        path: pathField,
        gridSizeMm: z.number().finite().optional(),
        unitsX: z.number().finite().optional(),
        unitsY: z.number().finite().optional(),
        magnets: z.boolean().optional(),
        screws: z.boolean().optional().describe("M3 screw holes at cell corners."),
        ultralight: z.boolean().optional().describe("Skeleton walls between cell corners."),
        interconnects: z
          .boolean()
          .optional()
          .describe("Peanut connector sockets and separate peanut keys."),
        peanutExtraCount: z.number().finite().optional(),
        splitToBuildPlate: z.boolean().optional(),
        buildPlateWidthMm: z.number().finite().optional(),
        buildPlateDepthMm: z.number().finite().optional(),
        spacerWestMm: z.number().finite().optional(),
        spacerEastMm: z.number().finite().optional(),
        spacerSouthMm: z.number().finite().optional(),
        spacerNorthMm: z.number().finite().optional(),
      },
    },
    async (args) => runTool(() => configureBaseplate(args)),
  );

  server.registerTool(
    "add_pocket_shape",
    {
      title: "Add pocket shape",
      description:
        "Add a circle, square, rectangle, hexagon, or finger notch pocket to the bin. Creates a cutout bin when the file has none. Pass both xMm and yMm to place the pocket, or neither to center it. The bin height follows the pocket depth.",
      inputSchema: {
        path: pathField,
        kind: z.enum([
          "circle",
          "square",
          "rectangle",
          "hexagon",
          "fingerNotch",
        ]),
        sizeMm: z
          .number()
          .finite()
          .optional()
          .describe("Circle, square, or hexagon size in millimeters."),
        widthMm: z.number().finite().optional().describe("Rectangle width."),
        heightMm: z.number().finite().optional().describe("Rectangle depth in the layout."),
        depthMm: z.number().finite().optional().describe("Pocket depth."),
        diameterMm: z.number().finite().optional().describe("Finger notch diameter."),
        lengthMm: z.number().finite().optional().describe("Finger notch length."),
        xMm: z.number().finite().optional().describe("Pocket center X in the bin layout."),
        yMm: z.number().finite().optional().describe("Pocket center Y in the bin layout."),
      },
    },
    async (args) => runTool(() => addPocketShape(args)),
  );

  server.registerTool(
    "describe_document",
    {
      title: "Describe document",
      description:
        "Return grid pitch, feature sizes, pockets, and kernel diagnostics for a document file. Set evaluate false to skip the solid rebuild.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        path: pathField,
        evaluate: z
          .boolean()
          .optional()
          .describe("Rebuild the solid and return kernel diagnostics. Defaults to true."),
      },
    },
    async (args) => runTool(() => describeDocument(args)),
  );

  server.registerTool(
    "export_model",
    {
      title: "Export model",
      description:
        "Write an STL, STEP, Bambu Studio 3MF, Prusa 3MF, or SolidCraft model next to the document, or to outputPath. format is stl, step, bambu-3mf, prusa-3mf, or solidcraft. filament is PLA or PETG and applies to 3MF files. Several separate parts become a zip for STL, STEP, and SolidCraft.",
      inputSchema: {
        path: pathField,
        format: z.enum(["stl", "step", "bambu-3mf", "prusa-3mf", "solidcraft"]),
        outputPath: z
          .string()
          .min(1)
          .optional()
          .describe("File to write. Omit to place the export beside the document."),
        filament: z.enum(["PLA", "PETG"]).optional(),
      },
    },
    async (args) => runTool(() => exportDesign(args)),
  );

  return server;
}

export async function startServer(): Promise<void> {
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
