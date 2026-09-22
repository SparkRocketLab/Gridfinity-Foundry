import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import {
  ISOMETRIC_VIEWS,
  STANDARD_VIEWS,
  viewCubeIconFaces,
  orderedAxisParts,
  projectWorldAxes,
  viewIdForAxis,
  type CameraOrientationState,
  type ViewId,
} from "./viewportViews";

const AXIS_SIZE = 108;
const AXIS_CENTER = AXIS_SIZE / 2;
const AXIS_RADIUS = 32;
const AXIS_COLORS = {
  x: "var(--danger)",
  y: "var(--success)",
  z: "var(--accent)",
} as const;
const AXIS_LABELS = { x: "X", y: "Y", z: "Z" } as const;

function HomeIcon() {
  return (
    <svg
      className="view-home-icon"
      viewBox="0 0 16 16"
      width="15"
      height="15"
      aria-hidden="true"
    >
      <path
        d="M2.5 7.25 8 2.75l5.5 4.5V13a.75.75 0 0 1-.75.75H9.25v-3.5h-2.5v3.5H3.25A.75.75 0 0 1 2.5 13V7.25Z"
        fill="currentColor"
      />
    </svg>
  );
}

function ViewCubeIcon({ viewId }: { viewId: ViewId }) {
  const faces = viewCubeIconFaces(viewId);
  return (
    <svg
      className="view-menu-icon"
      viewBox="0 0 48 48"
      width="44"
      height="44"
      aria-hidden="true"
    >
      {faces.map((face) => (
        <polygon
          key={face.id}
          points={face.points}
          fill={face.fill}
          fillOpacity={face.opacity}
          stroke="var(--cube-stroke)"
          strokeWidth="1.25"
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}

function ViewMenu({
  onHome,
  onSelectView,
}: {
  onHome: () => void;
  onSelectView: (viewId: ViewId) => void;
}) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const choose = (viewId: ViewId) => {
    onSelectView(viewId);
    setOpen(false);
  };

  return (
    <div className="view-menu" ref={menuRef}>
      <div className="view-menu-buttons">
        <button
          type="button"
          className="view-home-btn"
          title="Home view"
          aria-label="Home view"
          onClick={onHome}
        >
          <HomeIcon />
        </button>
        <button
          type="button"
          className="view-menu-trigger"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          View
          <span className="export-caret" aria-hidden="true" />
        </button>
      </div>
      {open ? (
        <div className="view-menu-dropdown" role="menu" aria-label="Standard views">
          <p className="view-menu-heading">Standard views</p>
          {STANDARD_VIEWS.map((view) => (
            <button
              key={view.id}
              type="button"
              role="menuitem"
              onClick={() => choose(view.id)}
            >
              <ViewCubeIcon viewId={view.id} />
              {view.label}
            </button>
          ))}
          <p className="view-menu-heading">Isometric</p>
          {ISOMETRIC_VIEWS.map((view) => (
            <button
              key={view.id}
              type="button"
              role="menuitem"
              onClick={() => choose(view.id)}
            >
              <ViewCubeIcon viewId={view.id} />
              {view.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function ViewAxes({
  cameraStateRef,
  onSelectView,
}: {
  cameraStateRef: RefObject<CameraOrientationState>;
  onSelectView: (viewId: ViewId) => void;
}) {
  const [parts, setParts] = useState(() =>
    orderedAxisParts(projectWorldAxes(cameraStateRef.current.quaternion)),
  );

  useEffect(() => {
    let frame = 0;
    let last = "";
    const tick = () => {
      const next = orderedAxisParts(
        projectWorldAxes(cameraStateRef.current.quaternion),
      );
      const signature = next
        .map(
          (part) =>
            `${part.axis}${part.sign}:${part.x.toFixed(3)}:${part.y.toFixed(3)}`,
        )
        .join("|");
      if (signature !== last) {
        last = signature;
        setParts(next);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [cameraStateRef]);

  return (
    <svg
      className="viewport-axes"
      width={AXIS_SIZE}
      height={AXIS_SIZE}
      viewBox={`0 0 ${AXIS_SIZE} ${AXIS_SIZE}`}
      aria-label="View orientation axes"
      role="group"
    >
      <circle
        className="viewport-axes-well"
        cx={AXIS_CENTER}
        cy={AXIS_CENTER}
        r={AXIS_CENTER - 1}
      />
      {parts.map((part) => {
        const color = AXIS_COLORS[part.axis];
        const x2 = AXIS_CENTER + part.x * AXIS_RADIUS;
        const y2 = AXIS_CENTER - part.y * AXIS_RADIUS;
        const angle = Math.atan2(y2 - AXIS_CENTER, x2 - AXIS_CENTER);
        if (part.sign < 0) {
          return (
            <line
              key={`${part.axis}-neg`}
              x1={AXIS_CENTER}
              y1={AXIS_CENTER}
              x2={x2}
              y2={y2}
              stroke={color}
              strokeWidth="2"
              strokeLinecap="round"
              opacity="0.28"
            />
          );
        }
        const tip = 7;
        const spread = Math.PI / 6;
        const ax = x2 - Math.cos(angle) * 1.2;
        const ay = y2 - Math.sin(angle) * 1.2;
        const left = `${ax - Math.cos(angle - spread) * tip},${ay - Math.sin(angle - spread) * tip}`;
        const right = `${ax - Math.cos(angle + spread) * tip},${ay - Math.sin(angle + spread) * tip}`;
        return (
          <g key={`${part.axis}-pos`}>
            <line
              x1={AXIS_CENTER}
              y1={AXIS_CENTER}
              x2={x2}
              y2={y2}
              stroke={color}
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <polygon
              points={`${x2},${y2} ${left} ${right}`}
              fill={color}
            />
            <text
              className="viewport-axes-label"
              x={AXIS_CENTER + part.x * (AXIS_RADIUS + 12)}
              y={AXIS_CENTER - part.y * (AXIS_RADIUS + 12)}
              fill={color}
            >
              {AXIS_LABELS[part.axis]}
            </text>
            <circle
              className="viewport-axes-hit"
              cx={x2}
              cy={y2}
              r="12"
              role="button"
              tabIndex={0}
              aria-label={`Align view to ${AXIS_LABELS[part.axis]} axis`}
              onClick={() =>
                onSelectView(
                  viewIdForAxis(part.axis, cameraStateRef.current.direction),
                )
              }
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onSelectView(
                    viewIdForAxis(part.axis, cameraStateRef.current.direction),
                  );
                }
              }}
            />
          </g>
        );
      })}
    </svg>
  );
}

export function ViewportOrientation({
  cameraStateRef,
  onHome,
  onSelectView,
}: {
  cameraStateRef: RefObject<CameraOrientationState>;
  onHome: () => void;
  onSelectView: (viewId: ViewId) => void;
}) {
  return (
    <>
      <div className="viewport-view-bar">
        <ViewMenu onHome={onHome} onSelectView={onSelectView} />
      </div>
      <div className="viewport-orientation">
        <ViewAxes cameraStateRef={cameraStateRef} onSelectView={onSelectView} />
      </div>
    </>
  );
}
