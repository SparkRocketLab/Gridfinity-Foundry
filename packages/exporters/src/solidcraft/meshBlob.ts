import { sha256Hex } from "./sha256.js";

export type TriangleMesh = {
  positions: number[];
  indices: number[];
};

function weldKey(x: number, y: number, z: number): string {
  return `${x.toFixed(5)},${y.toFixed(5)},${z.toFixed(5)}`;
}

export function encodeScMesh(mesh: TriangleMesh): Uint8Array {
  const indexMap = new Map<string, number>();
  const coords: number[] = [];
  const remap: number[] = [];
  for (let i = 0; i < mesh.positions.length; i += 3) {
    const x = mesh.positions[i]!;
    const y = mesh.positions[i + 1]!;
    const z = mesh.positions[i + 2]!;
    const key = weldKey(x, y, z);
    let index = indexMap.get(key);
    if (index === undefined) {
      index = coords.length / 3;
      indexMap.set(key, index);
      coords.push(x, y, z);
    }
    remap.push(index);
  }
  const indices =
    mesh.indices.length > 0
      ? mesh.indices.map((index) => remap[index] ?? index)
      : remap;
  const blob = new Uint8Array(24 + coords.length * 8 + indices.length * 4);
  blob.set(new TextEncoder().encode("SCMESH01"), 0);
  const view = new DataView(blob.buffer);
  view.setBigUint64(8, BigInt(coords.length), true);
  view.setBigUint64(16, BigInt(indices.length), true);
  coords.forEach((value, index) => {
    view.setFloat64(24 + index * 8, value, true);
  });
  const indexOffset = 24 + coords.length * 8;
  indices.forEach((value, index) => {
    view.setUint32(indexOffset + index * 4, value, true);
  });
  return blob;
}

export function meshBlobPath(bytes: Uint8Array): string {
  return `blobs/${sha256Hex(bytes)}.mesh`;
}

export function stepBlobPath(bytes: Uint8Array): string {
  return `blobs/${sha256Hex(bytes)}.step`;
}

function asBytes(data: ArrayBuffer | Uint8Array): Uint8Array {
  return data instanceof Uint8Array ? data : new Uint8Array(data);
}

export function parseStl(data: ArrayBuffer | Uint8Array): TriangleMesh {
  const bytes = asBytes(data);
  if (bytes.byteLength >= 84) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const count = view.getUint32(80, true);
    if (84 + count * 50 === bytes.byteLength) {
      const positions: number[] = [];
      const indices: number[] = [];
      let offset = 84;
      for (let tri = 0; tri < count; tri += 1) {
        offset += 12;
        for (let v = 0; v < 3; v += 1) {
          positions.push(
            view.getFloat32(offset, true),
            view.getFloat32(offset + 4, true),
            view.getFloat32(offset + 8, true),
          );
          indices.push(tri * 3 + v);
          offset += 12;
        }
        offset += 2;
      }
      return { positions, indices };
    }
  }
  const text = new TextDecoder().decode(bytes);
  const positions: number[] = [];
  const indices: number[] = [];
  const vertex = /vertex\s+([^\s]+)\s+([^\s]+)\s+([^\s]+)/gi;
  let match: RegExpExecArray | null;
  while ((match = vertex.exec(text))) {
    positions.push(Number(match[1]), Number(match[2]), Number(match[3]));
    indices.push(indices.length);
  }
  if (indices.length < 3) {
    throw new Error("STL mesh has no triangles");
  }
  return { positions, indices };
}

export function meshBounds(mesh: TriangleMesh): {
  min: [number, number, number];
  max: [number, number, number];
  size: [number, number, number];
} {
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < mesh.positions.length; i += 3) {
    minX = Math.min(minX, mesh.positions[i]!);
    minY = Math.min(minY, mesh.positions[i + 1]!);
    minZ = Math.min(minZ, mesh.positions[i + 2]!);
    maxX = Math.max(maxX, mesh.positions[i]!);
    maxY = Math.max(maxY, mesh.positions[i + 1]!);
    maxZ = Math.max(maxZ, mesh.positions[i + 2]!);
  }
  return {
    min: [minX, minY, minZ],
    max: [maxX, maxY, maxZ],
    size: [maxX - minX, maxY - minY, maxZ - minZ],
  };
}
