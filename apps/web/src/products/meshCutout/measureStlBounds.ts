/** Axis-aligned bounds of an STL mesh in millimeters. */
export type StlBoundsMm = {
  sizeX: number;
  sizeY: number;
  sizeZ: number;
  min: { x: number; y: number; z: number };
  max: { x: number; y: number; z: number };
};

function isBinaryStl(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 84) {
    return false;
  }
  const view = new DataView(buffer);
  const triangles = view.getUint32(80, true);
  const expected = 84 + triangles * 50;
  if (buffer.byteLength === expected) {
    return true;
  }
  const header = new TextDecoder().decode(new Uint8Array(buffer, 0, 5));
  return !header.toLowerCase().startsWith("solid");
}

function boundsFromPoints(
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
): StlBoundsMm {
  if (
    !Number.isFinite(minX) ||
    !Number.isFinite(maxX) ||
    maxX < minX ||
    maxY < minY ||
    maxZ < minZ
  ) {
    throw new Error("STL file has no usable geometry");
  }
  return {
    sizeX: Math.max(0.01, maxX - minX),
    sizeY: Math.max(0.01, maxY - minY),
    sizeZ: Math.max(0.01, maxZ - minZ),
    min: { x: minX, y: minY, z: minZ },
    max: { x: maxX, y: maxY, z: maxZ },
  };
}

function measureBinaryStl(buffer: ArrayBuffer): StlBoundsMm {
  const view = new DataView(buffer);
  const triangles = view.getUint32(80, true);
  if (triangles <= 0 || 84 + triangles * 50 > buffer.byteLength) {
    throw new Error("Invalid binary STL");
  }
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  let offset = 84;
  for (let i = 0; i < triangles; i += 1) {
    offset += 12; // normal
    for (let v = 0; v < 3; v += 1) {
      const x = view.getFloat32(offset, true);
      const y = view.getFloat32(offset + 4, true);
      const z = view.getFloat32(offset + 8, true);
      offset += 12;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      minZ = Math.min(minZ, z);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
      maxZ = Math.max(maxZ, z);
    }
    offset += 2; // attribute byte count
  }
  return boundsFromPoints(minX, minY, minZ, maxX, maxY, maxZ);
}

function measureAsciiStl(text: string): StlBoundsMm {
  const re = /vertex\s+([-+eE0-9.]+)\s+([-+eE0-9.]+)\s+([-+eE0-9.]+)/g;
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  let match: RegExpExecArray | null;
  let count = 0;
  while ((match = re.exec(text)) !== null) {
    const x = Number(match[1]);
    const y = Number(match[2]);
    const z = Number(match[3]);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      continue;
    }
    count += 1;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
    maxZ = Math.max(maxZ, z);
  }
  if (count === 0) {
    throw new Error("ASCII STL has no vertices");
  }
  return boundsFromPoints(minX, minY, minZ, maxX, maxY, maxZ);
}

/** Measure an STL without OpenCascade (works for open / non-manifold meshes). */
export function measureStlBounds(buffer: ArrayBuffer): StlBoundsMm {
  if (isBinaryStl(buffer)) {
    return measureBinaryStl(buffer);
  }
  return measureAsciiStl(new TextDecoder().decode(buffer));
}
