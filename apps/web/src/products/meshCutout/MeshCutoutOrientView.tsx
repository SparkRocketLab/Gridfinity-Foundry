import { useEffect, useMemo, useRef } from "react";
import type { MeshLayoutFace, Vec2 } from "@gridfinity-studio/document";
import { MESH_LAYOUT_FACES } from "@gridfinity-studio/document";
import {
  projectVertex,
  silhouetteOrFootprint,
  type Vec3,
} from "./meshSilhouette";

const FACES: MeshLayoutFace[] = [...MESH_LAYOUT_FACES];

const FACE_COPY: Record<MeshLayoutFace, { title: string; blurb: string }> = {
  front: { title: "Front", blurb: "Front down" },
  back: { title: "Back", blurb: "Back down" },
  left: { title: "Left", blurb: "Left down" },
  right: { title: "Right", blurb: "Right down" },
  top: { title: "Top", blurb: "Top down" },
  bottom: { title: "Bottom", blurb: "Bottom down" },
};

type MeshCutoutOrientViewProps = {
  vertices: Vec3[] | null;
  meshPositions: Float32Array | null;
  bounds: { sizeX: number; sizeY: number; sizeZ: number };
  selectedFace: MeshLayoutFace | null;
  onSelectFace: (face: MeshLayoutFace, silhouette: Vec2[]) => void;
};

function pathFromPoints(points: Vec2[]): string {
  if (points.length === 0) {
    return "";
  }
  const cmds = points.map(
    (p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(3)} ${(-p.y).toFixed(3)}`,
  );
  return `${cmds.join(" ")} Z`;
}

function silhouetteViewBox(points: Vec2[]): string {
  if (points.length === 0) {
    return "-10 -10 20 20";
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, -p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, -p.y);
  }
  const pad = Math.max(1, (maxX - minX + maxY - minY) * 0.08);
  return `${minX - pad} ${minY - pad} ${maxX - minX + 2 * pad} ${maxY - minY + 2 * pad}`;
}

/** Depth along the view axis for painter's algorithm. */
function depthOfVertex(v: Vec3, face: MeshLayoutFace): number {
  switch (face) {
    case "front":
      return v.y;
    case "back":
      return -v.y;
    case "left":
      return v.x;
    case "right":
      return -v.x;
    case "top":
      return -v.z;
    case "bottom":
    default:
      return v.z;
  }
}

function drawSolidMesh(
  ctx: CanvasRenderingContext2D,
  positions: Float32Array,
  face: MeshLayoutFace,
  w: number,
  h: number,
) {
  ctx.clearRect(0, 0, w, h);

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const triCount = Math.floor(positions.length / 9);
  type Tri = {
    ax: number;
    ay: number;
    bx: number;
    by: number;
    cx: number;
    cy: number;
    depth: number;
    shade: number;
  };
  const tris: Tri[] = [];

  for (let t = 0; t < triCount; t += 1) {
    const i = t * 9;
    const v0: Vec3 = {
      x: positions[i]!,
      y: positions[i + 1]!,
      z: positions[i + 2]!,
    };
    const v1: Vec3 = {
      x: positions[i + 3]!,
      y: positions[i + 4]!,
      z: positions[i + 5]!,
    };
    const v2: Vec3 = {
      x: positions[i + 6]!,
      y: positions[i + 7]!,
      z: positions[i + 8]!,
    };
    const p0 = projectVertex(v0, face);
    const p1 = projectVertex(v1, face);
    const p2 = projectVertex(v2, face);
    const ax = p0.x;
    const ay = -p0.y;
    const bx = p1.x;
    const by = -p1.y;
    const cx = p2.x;
    const cy = -p2.y;

    const cross = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (cross <= 0) {
      continue;
    }

    minX = Math.min(minX, ax, bx, cx);
    minY = Math.min(minY, ay, by, cy);
    maxX = Math.max(maxX, ax, bx, cx);
    maxY = Math.max(maxY, ay, by, cy);

    const ux = v1.x - v0.x;
    const uy = v1.y - v0.y;
    const uz = v1.z - v0.z;
    const vx = v2.x - v0.x;
    const vy = v2.y - v0.y;
    const vz = v2.z - v0.z;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const nLen = Math.hypot(nx, ny, nz) || 1;
    nx /= nLen;
    ny /= nLen;
    nz /= nLen;
    const light = Math.max(0, nx * 0.35 + ny * 0.55 + nz * 0.75);
    const shade = 0.28 + 0.72 * light;
    const depth =
      (depthOfVertex(v0, face) +
        depthOfVertex(v1, face) +
        depthOfVertex(v2, face)) /
      3;

    tris.push({ ax, ay, bx, by, cx, cy, depth, shade });
  }

  if (tris.length === 0 || !Number.isFinite(minX)) {
    ctx.fillStyle = "var(--muted, #888)";
    ctx.font = "14px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Model preview unavailable", w / 2, h / 2);
    return;
  }

  const span = Math.max(maxX - minX, maxY - minY, 1);
  const pad = span * 0.12;
  const scale = Math.min(w, h) / (span + 2 * pad);
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  const toCanvas = (x: number, y: number) => ({
    x: w / 2 + (x - midX) * scale,
    y: h / 2 + (y - midY) * scale,
  });

  tris.sort((a, b) => a.depth - b.depth);

  const maxTris = 48000;
  const step = Math.max(1, Math.ceil(tris.length / maxTris));
  for (let i = 0; i < tris.length; i += step) {
    const tri = tris[i]!;
    const a = toCanvas(tri.ax, tri.ay);
    const b = toCanvas(tri.bx, tri.by);
    const c = toCanvas(tri.cx, tri.cy);
    const g = Math.round(48 + tri.shade * 150);
    const r = Math.round(g * 0.92);
    const bl = Math.round(g * 0.78);
    ctx.fillStyle = `rgb(${r},${g},${bl})`;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.closePath();
    ctx.fill();
  }
}

function OrientSolidPreview({
  positions,
  face,
}: {
  positions: Float32Array | null;
  face: MeshLayoutFace;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }
    const w = canvas.width;
    const h = canvas.height;
    if (!positions || positions.length < 9) {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "var(--muted, #888)";
      ctx.font = "14px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Model preview unavailable", w / 2, h / 2);
      return;
    }
    drawSolidMesh(ctx, positions, face, w, h);
  }, [face, positions]);

  return (
    <canvas
      ref={canvasRef}
      className="mesh-orient-filled-preview"
      width={720}
      height={360}
      aria-label={`Solid model preview — ${FACE_COPY[face].title} down`}
    />
  );
}

export function MeshCutoutOrientView({
  vertices,
  meshPositions,
  bounds,
  selectedFace,
  onSelectFace,
}: MeshCutoutOrientViewProps) {
  const previewFace = selectedFace ?? "bottom";
  const cards = useMemo(
    () =>
      FACES.map((face) => {
        const silhouette = silhouetteOrFootprint(
          vertices,
          face,
          bounds,
          meshPositions,
        );
        return { face, silhouette };
      }),
    [bounds, meshPositions, vertices],
  );

  return (
    <div className="mesh-orient-layout">
      <div className="mesh-orient-grid">
        {cards.map(({ face, silhouette }) => {
          const copy = FACE_COPY[face];
          const selected = selectedFace === face;
          return (
            <button
              key={face}
              type="button"
              className={
                selected ? "mesh-orient-card is-selected" : "mesh-orient-card"
              }
              onClick={() => onSelectFace(face, silhouette)}
            >
              <header className="mesh-orient-card-head">
                <strong>{copy.title}</strong>
                <span>{copy.blurb}</span>
              </header>
              <svg
                className="mesh-orient-outline mesh-orient-outline-solo"
                viewBox={silhouetteViewBox(silhouette)}
                role="img"
                aria-label={`${copy.title} outline`}
              >
                <path d={pathFromPoints(silhouette)} />
              </svg>
            </button>
          );
        })}
      </div>

      <section className="mesh-orient-filled-pane">
        <header className="mesh-orient-filled-head">
          <strong>Model preview</strong>
          <span>Solid render — confirm which face points down.</span>
          <span className="mesh-orient-filled-face">
            {FACE_COPY[previewFace].title} down
          </span>
        </header>
        <OrientSolidPreview positions={meshPositions} face={previewFace} />
      </section>
    </div>
  );
}
