import { strToU8, zipSync } from "fflate";
import { DEFAULT_GRIDFINITY_PROFILE } from "@gridfinity-studio/document";
import type { MeshPreview } from "@gridfinity-studio/geometry";

export type Bambu3mfOptions = {
  gridSizeMm?: number;
};

const BAMBU_STUDIO_VERSION = "02.02.00.00";
/** PartPlate stride is bed * (1 + 1/5). */
const BAMBU_PART_PLATE_GAP = 1 / 5;

type BambuPrinter = {
  model: string;
  printerSettingsId: string;
  printSettingsId: string;
  widthMm: number;
  depthMm: number;
  heightMm: number;
  bedExcludeArea: string[];
};

const BAMBU_X1_CARBON: BambuPrinter = {
  model: "Bambu Lab X1 Carbon",
  printerSettingsId: "Bambu Lab X1 Carbon 0.4 nozzle",
  printSettingsId: "0.20mm Standard @BBL X1C",
  widthMm: 256,
  depthMm: 256,
  heightMm: 256,
  bedExcludeArea: ["0x0", "18x0", "18x28", "0x28"],
};

const BAMBU_H2S: BambuPrinter = {
  model: "Bambu Lab H2S",
  printerSettingsId: "Bambu Lab H2S 0.4 nozzle",
  printSettingsId: "0.20mm Standard @BBL H2S",
  widthMm: 340,
  depthMm: 320,
  heightMm: 340,
  bedExcludeArea: [],
};

function partFitsPrinter(
  widthMm: number,
  depthMm: number,
  printer: BambuPrinter,
): boolean {
  return (
    (widthMm <= printer.widthMm && depthMm <= printer.depthMm) ||
    (depthMm <= printer.widthMm && widthMm <= printer.depthMm)
  );
}

function chooseBambuPrinter(
  parts: Array<{ widthMm: number; depthMm: number }>,
): BambuPrinter {
  if (parts.every((part) => partFitsPrinter(part.widthMm, part.depthMm, BAMBU_X1_CARBON))) {
    return BAMBU_X1_CARBON;
  }
  return BAMBU_H2S;
}

function bambuPlateColumnCount(plateCount: number): number {
  const value = Math.sqrt(plateCount);
  const rounded = Math.round(value);
  return value > rounded ? rounded + 1 : rounded;
}

function bambuPlateOrigin(
  plateIndex: number,
  plateCount: number,
  printer: BambuPrinter,
): { x: number; y: number } {
  const cols = Math.max(1, bambuPlateColumnCount(plateCount));
  const col = plateIndex % cols;
  const row = Math.floor(plateIndex / cols);
  return {
    x: col * printer.widthMm * (1 + BAMBU_PART_PLATE_GAP),
    y: -row * printer.depthMm * (1 + BAMBU_PART_PLATE_GAP),
  };
}

type Aabb = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
};

type NestGrid = {
  columns: number;
  rows: number;
  pitchMm: number;
  originX: number;
  originY: number;
};

type MeshWithGrid = MeshPreview & { grid?: NestGrid };

type LocalMesh = {
  mesh: MeshPreview;
  aabb: Aabb;
  positions: Float32Array;
  grid?: NestGrid;
};

type PlacedObject = {
  /** Parent object Bambu assigns to a plate. */
  objectId: number;
  /** Mesh / volume object referenced by a component. */
  meshId: number;
  name: string;
  mesh: LocalMesh;
  plateIndex: number;
  tx: number;
  ty: number;
  tz: number;
};

function meshAabb(positions: ArrayLike<number>): Aabb {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i]!;
    const y = positions[i + 1]!;
    const z = positions[i + 2]!;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  return { minX, maxX, minY, maxY, minZ, maxZ };
}

function localizeMesh(mesh: MeshPreview): LocalMesh {
  const aabb = meshAabb(mesh.positions);
  const positions = new Float32Array(mesh.positions.length);
  for (let i = 0; i < mesh.positions.length; i += 3) {
    positions[i] = mesh.positions[i]! - aabb.minX;
    positions[i + 1] = mesh.positions[i + 1]! - aabb.minY;
    positions[i + 2] = mesh.positions[i + 2]! - aabb.minZ;
  }
  const sourceGrid = (mesh as MeshWithGrid).grid;
  return {
    mesh,
    aabb: {
      minX: 0,
      maxX: aabb.maxX - aabb.minX,
      minY: 0,
      maxY: aabb.maxY - aabb.minY,
      minZ: 0,
      maxZ: aabb.maxZ - aabb.minZ,
    },
    positions,
    grid: sourceGrid
      ? {
          ...sourceGrid,
          originX: sourceGrid.originX - aabb.minX,
          originY: sourceGrid.originY - aabb.minY,
        }
      : undefined,
  };
}

function xmlEscape(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function fmt(value: number): string {
  const rounded = Number(value.toFixed(6));
  return Object.is(rounded, -0) ? "0" : String(rounded);
}

function partName(mesh: MeshPreview, index: number): string {
  const label = mesh.label?.replace(/[^a-zA-Z0-9._-]+/g, "-");
  if (label) {
    return label;
  }
  return `part-${index + 1}`;
}

function partFitsBed(
  widthMm: number,
  depthMm: number,
  printer: BambuPrinter,
): boolean {
  return (
    widthMm <= printer.widthMm + 1e-6 && depthMm <= printer.depthMm + 1e-6
  );
}

/** Rotate 90° CCW about Z so X maps to Y and the AABB stays at the origin. */
function rotateLocalMesh90(local: LocalMesh): LocalMesh {
  const width = local.aabb.maxX;
  const positions = new Float32Array(local.positions.length);
  for (let i = 0; i < local.positions.length; i += 3) {
    const x = local.positions[i]!;
    const y = local.positions[i + 1]!;
    positions[i] = y;
    positions[i + 1] = width - x;
    positions[i + 2] = local.positions[i + 2]!;
  }
  return {
    ...local,
    positions,
    aabb: {
      ...local.aabb,
      maxX: local.aabb.maxY,
      maxY: width,
    },
    grid: undefined,
  };
}

function orientOnBed(local: LocalMesh, printer: BambuPrinter): LocalMesh {
  const width = local.aabb.maxX;
  const depth = local.aabb.maxY;
  if (partFitsBed(width, depth, printer)) {
    return local;
  }
  if (partFitsBed(depth, width, printer)) {
    return rotateLocalMesh90(local);
  }
  return local;
}

function packPlateAndStrip(
  plateW: number,
  plateD: number,
  stripW: number,
  stripD: number,
  printer: BambuPrinter,
  gapMm = 4,
): { stack: "x" | "y"; groupW: number; groupD: number } | null {
  const southMargin = (printer.depthMm - plateD) / 2;
  const westMargin = (printer.widthMm - plateW) / 2;
  if (
    Math.max(plateW, stripW) <= printer.widthMm + 1e-6 &&
    southMargin >= stripD + gapMm - 1e-6
  ) {
    return {
      stack: "y",
      groupW: Math.max(plateW, stripW),
      groupD: plateD + gapMm + stripD,
    };
  }
  if (
    Math.max(plateD, stripD) <= printer.depthMm + 1e-6 &&
    westMargin >= stripW + gapMm - 1e-6
  ) {
    return {
      stack: "x",
      groupW: plateW + gapMm + stripW,
      groupD: Math.max(plateD, stripD),
    };
  }
  return null;
}

function weldMesh(local: LocalMesh): {
  vertices: Array<[number, number, number]>;
  triangles: Array<[number, number, number]>;
} {
  const pos = local.positions;
  const indexOf = (() => {
    const seen = new Map<string, number>();
    const vertices: Array<[number, number, number]> = [];
    return {
      vertices,
      at(x: number, y: number, z: number): number {
        const key = `${Math.round(x * 1e5)}:${Math.round(y * 1e5)}:${Math.round(z * 1e5)}`;
        const existing = seen.get(key);
        if (existing !== undefined) {
          return existing;
        }
        const id = vertices.length;
        seen.set(key, id);
        vertices.push([x, y, z]);
        return id;
      },
    };
  })();

  const triangles: Array<[number, number, number]> = [];
  const push = (ia: number, ib: number, ic: number) => {
    const a = indexOf.at(pos[ia * 3]!, pos[ia * 3 + 1]!, pos[ia * 3 + 2]!);
    const b = indexOf.at(pos[ib * 3]!, pos[ib * 3 + 1]!, pos[ib * 3 + 2]!);
    const c = indexOf.at(pos[ic * 3]!, pos[ic * 3 + 1]!, pos[ic * 3 + 2]!);
    if (a !== b && b !== c && c !== a) {
      triangles.push([a, b, c]);
    }
  };

  const indices = local.mesh.indices;
  if (indices && indices.length > 0) {
    for (let i = 0; i + 2 < indices.length; i += 3) {
      push(indices[i]!, indices[i + 1]!, indices[i + 2]!);
    }
  } else {
    const count = Math.floor(pos.length / 9);
    for (let t = 0; t < count; t += 1) {
      const v = t * 3;
      push(v, v + 1, v + 2);
    }
  }

  return { vertices: indexOf.vertices, triangles };
}

function writeMeshXml(local: LocalMesh): { vertices: string; triangles: string } {
  const welded = weldMesh(local);
  return {
    vertices: welded.vertices
      .map(
        ([x, y, z]) =>
          `          <vertex x="${fmt(x)}" y="${fmt(y)}" z="${fmt(z)}"/>`,
      )
      .join("\n"),
    triangles: welded.triangles
      .map(
        ([a, b, c]) =>
          `          <triangle v1="${a}" v2="${b}" v3="${c}"/>`,
      )
      .join("\n"),
  };
}

function placeObjects(
  meshes: MeshPreview[],
  _gridSizeMm: number,
): { placed: PlacedObject[]; printer: BambuPrinter } {
  const segments = meshes.filter((mesh) => mesh.role === "baseplate-segment");
  const peanuts = meshes.filter((mesh) => mesh.role === "peanut");
  const leftover = meshes.filter(
    (mesh) => mesh.role !== "baseplate-segment" && mesh.role !== "peanut",
  );
  const rawPlates = (segments.length > 0 ? segments : leftover).map(
    (mesh, index) => ({
      mesh: localizeMesh(mesh),
      source: mesh,
      index,
    }),
  );
  if (rawPlates.length === 0) {
    throw new Error("No mesh available to export");
  }

  const printer = chooseBambuPrinter(
    rawPlates.map((plate) => ({
      widthMm: plate.mesh.aabb.maxX,
      depthMm: plate.mesh.aabb.maxY,
    })),
  );
  const plates = rawPlates.map((plate) => ({
    ...plate,
    mesh: orientOnBed(plate.mesh, printer),
  }));
  const strips = peanuts.map((mesh) => orientOnBed(localizeMesh(mesh), printer));
  const firstStrip = strips[0];
  const pack =
    firstStrip && strips.length === 1
      ? packPlateAndStrip(
          plates[0]!.mesh.aabb.maxX,
          plates[0]!.mesh.aabb.maxY,
          firstStrip.aabb.maxX,
          firstStrip.aabb.maxY,
          printer,
        )
      : null;
  const extraStripPlate = strips.length > 0 && !pack;
  const plateCount = plates.length + (extraStripPlate ? 1 : 0);

  const placed: PlacedObject[] = [];
  let nextId = 1;
  const allocIds = () => {
    const meshId = nextId;
    nextId += 1;
    const objectId = nextId;
    nextId += 1;
    return { meshId, objectId };
  };
  const plateCorner = (plateIndex: number, widthMm: number, depthMm: number) => {
    const origin = bambuPlateOrigin(plateIndex, plateCount, printer);
    return {
      tx: origin.x + (printer.widthMm - widthMm) / 2,
      ty: origin.y + (printer.depthMm - depthMm) / 2,
    };
  };

  for (const plate of plates) {
    const width = plate.mesh.aabb.maxX;
    const depth = plate.mesh.aabb.maxY;
    const pose = plateCorner(plate.index, width, depth);
    placed.push({
      ...allocIds(),
      name: partName(plate.source, plate.index),
      mesh: plate.mesh,
      plateIndex: plate.index,
      tx: pose.tx,
      ty: pose.ty,
      tz: 0,
    });
  }

  if (firstStrip && pack) {
    const plate = plates[0]!;
    const origin = bambuPlateOrigin(0, plateCount, printer);
    const gap = 4;
    const platePose = plateCorner(0, plate.mesh.aabb.maxX, plate.mesh.aabb.maxY);
    const pose =
      pack.stack === "y"
        ? {
            tx: origin.x + (printer.widthMm - firstStrip.aabb.maxX) / 2,
            ty: platePose.ty - gap - firstStrip.aabb.maxY,
          }
        : {
            tx: platePose.tx - gap - firstStrip.aabb.maxX,
            ty: origin.y + (printer.depthMm - firstStrip.aabb.maxY) / 2,
          };
    placed.push({
      ...allocIds(),
      name: partName(firstStrip.mesh, placed.length),
      mesh: firstStrip,
      plateIndex: 0,
      tx: pose.tx,
      ty: pose.ty,
      tz: 0,
    });
  } else if (strips.length > 0) {
    const stripPlate = plates.length;
    const origin = bambuPlateOrigin(stripPlate, plateCount, printer);
    const gap = 4;
    let cursorX = origin.x + gap;
    let cursorY = origin.y + gap;
    let rowHeight = 0;
    const maxX = origin.x + printer.widthMm - gap;
    for (const strip of strips) {
      if (
        cursorX > origin.x + gap + 1e-6 &&
        cursorX + strip.aabb.maxX > maxX
      ) {
        cursorX = origin.x + gap;
        cursorY += rowHeight + gap;
        rowHeight = 0;
      }
      placed.push({
        ...allocIds(),
        name: partName(strip.mesh, placed.length),
        mesh: strip,
        plateIndex: stripPlate,
        tx: cursorX,
        ty: cursorY,
        tz: 0,
      });
      cursorX += strip.aabb.maxX + gap;
      rowHeight = Math.max(rowHeight, strip.aabb.maxY);
    }
  }

  return { placed, printer };
}

function modelXml(placed: PlacedObject[]): string {
  const resources = placed.flatMap((object) => {
    const { vertices, triangles } = writeMeshXml(object.mesh);
    return [
      `      <object id="${object.meshId}" type="model">
        <mesh>
          <vertices>
${vertices}
          </vertices>
          <triangles>
${triangles}
          </triangles>
        </mesh>
      </object>`,
      `      <object id="${object.objectId}" name="${xmlEscape(object.name)}" type="model">
        <components>
          <component objectid="${object.meshId}" transform="1 0 0 0 1 0 0 0 1 0 0 0"/>
        </components>
      </object>`,
    ];
  });
  const items = placed.map(
    (object) =>
      `      <item objectid="${object.objectId}" transform="1 0 0 0 1 0 0 0 1 ${fmt(object.tx)} ${fmt(object.ty)} ${fmt(object.tz)}"/>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021">
  <metadata name="Application">BambuStudio-${BAMBU_STUDIO_VERSION}</metadata>
  <metadata name="BambuStudio:3mfVersion">1</metadata>
  <resources>
${resources.join("\n")}
  </resources>
  <build>
${items.join("\n")}
  </build>
</model>
`;
}

function modelSettingsXml(placed: PlacedObject[]): string {
  const objectBlocks = placed.map(
    (object) => `  <object id="${object.objectId}">
    <metadata key="name" value="${xmlEscape(object.name)}"/>
    <metadata key="extruder" value="1"/>
    <part id="${object.meshId}" subtype="normal_part">
      <metadata key="name" value="${xmlEscape(object.name)}"/>
      <metadata key="matrix" value="1 0 0 0 1 0 0 0 1 0 0 0"/>
      <metadata key="extruder" value="1"/>
    </part>
  </object>`,
  );

  const plateCount = placed.reduce(
    (max, object) => Math.max(max, object.plateIndex + 1),
    0,
  );
  const plates: string[] = [];
  for (let plateIndex = 0; plateIndex < plateCount; plateIndex += 1) {
    const members = placed.filter((object) => object.plateIndex === plateIndex);
    const instances = members
      .map(
        (object) => `    <model_instance>
      <metadata key="object_id" value="${object.objectId}"/>
      <metadata key="instance_id" value="0"/>
      <metadata key="identify_id" value="${object.objectId}"/>
    </model_instance>`,
      )
      .join("\n");
    plates.push(`  <plate>
    <metadata key="plater_id" value="${plateIndex + 1}"/>
    <metadata key="plater_name" value=""/>
    <metadata key="locked" value="false"/>
${instances}
  </plate>`);
  }

  const assemble = placed
    .map(
      (object) =>
        `    <assemble_item object_id="${object.objectId}" instance_id="0" transform="1 0 0 0 1 0 0 0 1 ${fmt(object.tx)} ${fmt(object.ty)} ${fmt(object.tz)}" offset="0 0 0"/>`,
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<config>
${objectBlocks.join("\n")}
${plates.join("\n")}
  <assemble>
${assemble}
  </assemble>
</config>
`;
}

function contentTypesXml(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
  <Override PartName="/Metadata/model_settings.config" ContentType="application/octet-stream"/>
  <Override PartName="/Metadata/project_settings.config" ContentType="application/octet-stream"/>
</Types>
`;
}

function rootRelsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" Target="/3D/3dmodel.model"/>
</Relationships>
`;
}

function modelRelsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rel-2" Type="http://schemas.bambulab.com/package/2021/3mf/model-settings" Target="/Metadata/model_settings.config"/>
  <Relationship Id="rel-3" Type="http://schemas.bambulab.com/package/2021/3mf/project-settings" Target="/Metadata/project_settings.config"/>
</Relationships>
`;
}

/**
 * Bambu Studio only applies plate assignments when project_settings.config
 * parses into a non-empty print config. Without it, Studio treats the file as
 * an old project and dumps every object onto one bed.
 */
function projectSettingsJson(printer: BambuPrinter): string {
  return `${JSON.stringify(
    {
      version: BAMBU_STUDIO_VERSION,
      name: "project_settings",
      from: "project",
      printer_model: printer.model,
      printer_variant: "0.4",
      printer_settings_id: printer.printerSettingsId,
      nozzle_diameter: ["0.4"],
      extruder_type: ["DirectDrive"],
      filament_colour: ["#018001"],
      filament_type: ["PLA"],
      filament_diameter: ["1.75"],
      filament_settings_id: ["Generic PLA"],
      print_settings_id: printer.printSettingsId,
      printable_area: [
        "0x0",
        `${printer.widthMm}x0`,
        `${printer.widthMm}x${printer.depthMm}`,
        `0x${printer.depthMm}`,
      ],
      printable_height: String(printer.heightMm),
      bed_exclude_area: printer.bedExcludeArea,
    },
    null,
    4,
  )}\n`;
}

/**
 * Bambu Studio project 3MF: one object per mesh, one plate per baseplate
 * segment, peanuts nested in grid cells. Not a generic or Prusa 3MF.
 */
export function writeBambu3mf(
  meshes: MeshPreview[],
  options: Bambu3mfOptions = {},
): Uint8Array {
  if (meshes.length === 0) {
    throw new Error("No mesh available to export");
  }
  const gridSizeMm =
    options.gridSizeMm ?? DEFAULT_GRIDFINITY_PROFILE.gridSizeMm;
  const { placed, printer } = placeObjects(meshes, gridSizeMm);
  return zipSync({
    "[Content_Types].xml": strToU8(contentTypesXml()),
    "_rels/.rels": strToU8(rootRelsXml()),
    "3D/3dmodel.model": strToU8(modelXml(placed)),
    "3D/_rels/3dmodel.model.rels": strToU8(modelRelsXml()),
    "Metadata/model_settings.config": strToU8(modelSettingsXml(placed)),
    "Metadata/project_settings.config": strToU8(projectSettingsJson(printer)),
  });
}
