import type { MeshPreview } from "@gridfinity-studio/geometry";

/**
 * Write an AP214 STEP file for a triangle mesh as a faceted manifold solid
 * (one planar face per triangle). Compatible with common CAD importers.
 */
export function writeStep(mesh: MeshPreview, partName = "part"): Uint8Array {
  const name = sanitizeStepName(partName);
  const { points, triangles } = meshToIndexedTriangles(mesh);
  if (triangles.length === 0) {
    throw new Error("No triangles available for STEP export");
  }

  const lines: string[] = [];
  let id = 1;
  const next = () => id++;

  const emit = (entity: string): number => {
    const n = next();
    lines.push(`#${n} = ${entity};`);
    return n;
  };

  // --- Product / context scaffold ---
  const appCtx = emit(
    "APPLICATION_CONTEXT('core data for automotive mechanical design processes')",
  );
  emit(
    `APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,#${appCtx})`,
  );
  const productCtx = emit(`PRODUCT_CONTEXT('',#${appCtx},'mechanical')`);
  const product = emit(`PRODUCT('${name}','${name}','',(#${productCtx}))`);
  const pdf = emit(`PRODUCT_DEFINITION_FORMATION('design','',#${product})`);
  const pdc = emit(`PRODUCT_DEFINITION_CONTEXT('part definition',#${appCtx},'design')`);
  const pd = emit(`PRODUCT_DEFINITION('design','',#${pdf},#${pdc})`);
  const pds = emit(`PRODUCT_DEFINITION_SHAPE('','',#${pd})`);

  // Units / uncertainty
  const lengthSi = emit(
    "( LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.) )",
  );
  const angleSi = emit(
    "( NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.) )",
  );
  const solidSi = emit(
    "( NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT() )",
  );
  const uncertainty = emit(
    `UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-07),#${lengthSi},'distance_accuracy_value','confusion accuracy')`,
  );
  const geomCtx = emit(
    `( GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#${uncertainty})) GLOBAL_UNIT_ASSIGNED_CONTEXT((#${lengthSi},#${angleSi},#${solidSi})) REPRESENTATION_CONTEXT('Context #1','3D Context with UNIT and UNCERTAINTY') )`,
  );

  // Vertices
  const vertexIds: number[] = [];
  for (const p of points) {
    const cp = emit(
      `CARTESIAN_POINT('',(${fmt(p[0])},${fmt(p[1])},${fmt(p[2])}))`,
    );
    vertexIds.push(emit(`VERTEX_POINT('',#${cp})`));
  }

  const faceIds: number[] = [];
  for (const tri of triangles) {
    const ia = tri[0]!;
    const ib = tri[1]!;
    const ic = tri[2]!;
    const a = points[ia]!;
    const b = points[ib]!;
    const c = points[ic]!;
    const [nx, ny, nz] = triangleNormal(a, b, c);

    const p0 = emit(
      `CARTESIAN_POINT('',(${fmt(a[0])},${fmt(a[1])},${fmt(a[2])}))`,
    );
    const axisDir = emit(`DIRECTION('',(${fmt(nx)},${fmt(ny)},${fmt(nz)}))`);
    // Pick a stable reference direction not parallel to the normal.
    const ref = referenceDirection(nx, ny, nz);
    const refDir = emit(
      `DIRECTION('',(${fmt(ref[0])},${fmt(ref[1])},${fmt(ref[2])}))`,
    );
    const axis = emit(`AXIS2_PLACEMENT_3D('',#${p0},#${axisDir},#${refDir})`);
    const plane = emit(`PLANE('',#${axis})`);

    const edgeIds: number[] = [];
    const verts = [ia, ib, ic];
    for (let e = 0; e < 3; e += 1) {
      const v0 = verts[e]!;
      const v1 = verts[(e + 1) % 3]!;
      const pStart = points[v0]!;
      const pEnd = points[v1]!;
      const dx = pEnd[0] - pStart[0];
      const dy = pEnd[1] - pStart[1];
      const dz = pEnd[2] - pStart[2];
      const len = Math.hypot(dx, dy, dz) || 1;
      const edgePoint = emit(
        `CARTESIAN_POINT('',(${fmt(pStart[0])},${fmt(pStart[1])},${fmt(pStart[2])}))`,
      );
      const edgeDir = emit(
        `DIRECTION('',(${fmt(dx / len)},${fmt(dy / len)},${fmt(dz / len)}))`,
      );
      const vector = emit(`VECTOR('',#${edgeDir},1.)`);
      const line = emit(`LINE('',#${edgePoint},#${vector})`);
      const edgeCurve = emit(
        `EDGE_CURVE('',#${vertexIds[v0]},#${vertexIds[v1]},#${line},.T.)`,
      );
      edgeIds.push(
        emit(`ORIENTED_EDGE('',*,*,#${edgeCurve},.T.)`),
      );
    }

    const loop = emit(
      `EDGE_LOOP('',(#${edgeIds[0]},#${edgeIds[1]},#${edgeIds[2]}))`,
    );
    const bound = emit(`FACE_OUTER_BOUND('',#${loop},.T.)`);
    faceIds.push(emit(`ADVANCED_FACE('',(#${bound}),#${plane},.T.)`));
  }

  const shell = emit(
    `CLOSED_SHELL('',(${faceIds.map((f) => `#${f}`).join(",")}))`,
  );
  const solid = emit(`MANIFOLD_SOLID_BREP('${name}',#${shell})`);
  const shapeRep = emit(
    `ADVANCED_BREP_SHAPE_REPRESENTATION('',(#${solid}),#${geomCtx})`,
  );
  emit(`SHAPE_DEFINITION_REPRESENTATION(#${pds},#${shapeRep})`);

  const body = [
    "ISO-10303-21;",
    "HEADER;",
    "FILE_DESCRIPTION(('Gridfinity Foundry'),'2;1');",
    `FILE_NAME('${name}.step','${isoTimestamp()}',('Gridfinity Foundry'),('Gridfinity Foundry'),'Gridfinity Foundry','Gridfinity Foundry','');`,
    "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));",
    "ENDSEC;",
    "DATA;",
    ...lines,
    "ENDSEC;",
    "END-ISO-10303-21;",
    "",
  ].join("\n");

  return new TextEncoder().encode(body);
}

function sanitizeStepName(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return cleaned.length > 0 ? cleaned.slice(0, 64) : "part";
}

function fmt(n: number): string {
  if (!Number.isFinite(n)) {
    return "0.";
  }
  // STEP prefers a trailing decimal for reals.
  const s = Number(n.toFixed(6)).toString();
  return s.includes(".") ? s : `${s}.`;
}

function isoTimestamp(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, "");
}

function triangleNormal(
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number],
): [number, number, number] {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const abz = b[2] - a[2];
  const acx = c[0] - a[0];
  const acy = c[1] - a[1];
  const acz = c[2] - a[2];
  let nx = aby * acz - abz * acy;
  let ny = abz * acx - abx * acz;
  let nz = abx * acy - aby * acx;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

function referenceDirection(
  nx: number,
  ny: number,
  nz: number,
): [number, number, number] {
  // Any unit vector not parallel to the normal.
  const ax = Math.abs(nx);
  const ay = Math.abs(ny);
  const az = Math.abs(nz);
  let rx = 0;
  let ry = 0;
  let rz = 0;
  if (ax <= ay && ax <= az) {
    ry = -nz;
    rz = ny;
  } else if (ay <= az) {
    rx = nz;
    rz = -nx;
  } else {
    rx = -ny;
    ry = nx;
  }
  const len = Math.hypot(rx, ry, rz) || 1;
  return [rx / len, ry / len, rz / len];
}

function meshToIndexedTriangles(mesh: MeshPreview): {
  points: Array<[number, number, number]>;
  triangles: Array<[number, number, number]>;
} {
  const pos = mesh.positions;
  const keyToIndex = new Map<string, number>();
  const points: Array<[number, number, number]> = [];

  const vertexIndex = (x: number, y: number, z: number): number => {
    const key = `${x.toFixed(5)},${y.toFixed(5)},${z.toFixed(5)}`;
    const existing = keyToIndex.get(key);
    if (existing !== undefined) {
      return existing;
    }
    const idx = points.length;
    keyToIndex.set(key, idx);
    points.push([x, y, z]);
    return idx;
  };

  const triangles: Array<[number, number, number]> = [];
  const pushTri = (
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    cx: number,
    cy: number,
    cz: number,
  ) => {
    const ia = vertexIndex(ax, ay, az);
    const ib = vertexIndex(bx, by, bz);
    const ic = vertexIndex(cx, cy, cz);
    if (ia === ib || ib === ic || ia === ic) {
      return;
    }
    triangles.push([ia, ib, ic]);
  };

  const indices = mesh.indices;
  if (indices && indices.length > 0) {
    for (let i = 0; i < indices.length; i += 3) {
      const ia = indices[i]! * 3;
      const ib = indices[i + 1]! * 3;
      const ic = indices[i + 2]! * 3;
      pushTri(
        pos[ia]!,
        pos[ia + 1]!,
        pos[ia + 2]!,
        pos[ib]!,
        pos[ib + 1]!,
        pos[ib + 2]!,
        pos[ic]!,
        pos[ic + 1]!,
        pos[ic + 2]!,
      );
    }
  } else {
    for (let i = 0; i + 8 < pos.length; i += 9) {
      pushTri(
        pos[i]!,
        pos[i + 1]!,
        pos[i + 2]!,
        pos[i + 3]!,
        pos[i + 4]!,
        pos[i + 5]!,
        pos[i + 6]!,
        pos[i + 7]!,
        pos[i + 8]!,
      );
    }
  }

  return { points, triangles };
}
