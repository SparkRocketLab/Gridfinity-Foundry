import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { OrbitControls as ThreeOrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { MeshPreview } from "@gridfinity-studio/geometry";
import { ViewportOrientation } from "./ViewportOrientation";
import {
  HOME_VIEW_ID,
  cameraPoseForView,
  cameraQuaternionLookingAt,
  type CameraOrientationState,
  type ViewCommand,
  type ViewId,
} from "./viewportViews";
import { MM_PER_INCH } from "../units";
import { useStudioTheme } from "../studio/ThemeProvider";
import { themeColor } from "../studio/theme";
import { DEFAULT_BASEPLATE_COLOR, darkenHex } from "./meshColors";

function ViewportGrid({ color, opacity }: { color: string; opacity: number }) {
  const geometry = useMemo(() => {
    const extentIn = 48;
    const extent = extentIn * MM_PER_INCH;
    const positions: number[] = [];
    for (let i = -extentIn; i <= extentIn; i += 1) {
      const t = i * MM_PER_INCH;
      positions.push(-extent, t, 0, extent, t, 0);
      positions.push(t, -extent, 0, t, extent, 0);
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    return geom;
  }, []);

  useLayoutEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <lineSegments geometry={geometry} frustumCulled={false} position={[0, 0, -0.15]}>
      <lineBasicMaterial
        color={color}
        transparent
        opacity={opacity}
        depthWrite={false}
        toneMapped={false}
      />
    </lineSegments>
  );
}

function PreviewMesh({
  mesh,
  fallbackColor,
}: {
  mesh: MeshPreview;
  fallbackColor: string;
}) {
  const fillColor = mesh.color ?? fallbackColor;
  const edgeColor = darkenHex(fillColor, 0.52);

  const geom = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(mesh.positions, 3),
    );
    if (mesh.normals && mesh.normals.length === mesh.positions.length) {
      geometry.setAttribute(
        "normal",
        new THREE.BufferAttribute(mesh.normals, 3),
      );
    } else {
      geometry.computeVertexNormals();
    }
    if (mesh.indices && mesh.indices.length > 0) {
      geometry.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
    }
    geometry.computeBoundingSphere();
    return geometry;
  }, [mesh]);

  const edges = useMemo(
    () => new THREE.EdgesGeometry(geom, 22),
    [geom],
  );

  useLayoutEffect(
    () => () => {
      geom.dispose();
      edges.dispose();
    },
    [geom, edges],
  );

  return (
    <group>
      <mesh geometry={geom}>
        <meshStandardMaterial
          color={fillColor}
          metalness={0.08}
          roughness={0.62}
          side={THREE.DoubleSide}
          polygonOffset
          polygonOffsetFactor={1}
          polygonOffsetUnits={1}
        />
      </mesh>
      <lineSegments geometry={edges} renderOrder={1}>
        <lineBasicMaterial
          color={edgeColor}
          toneMapped={false}
          depthTest
          transparent={false}
        />
      </lineSegments>
    </group>
  );
}

function computeMeshesBox(meshes: MeshPreview[]): THREE.Box3 {
  const box = new THREE.Box3();
  for (const mesh of meshes) {
    const geom = new THREE.BufferGeometry();
    geom.setAttribute(
      "position",
      new THREE.BufferAttribute(mesh.positions, 3),
    );
    if (mesh.indices && mesh.indices.length > 0) {
      geom.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
    }
    geom.computeBoundingBox();
    if (geom.boundingBox) {
      box.union(geom.boundingBox);
    }
    geom.dispose();
  }
  return box;
}

function fitDistance(
  camera: THREE.Camera,
  viewSize: { width: number; height: number },
  radius: number,
): number {
  const persp = camera as THREE.PerspectiveCamera;
  const aspect = Math.max(viewSize.width / Math.max(viewSize.height, 1), 0.1);
  const vFov = THREE.MathUtils.degToRad(persp.fov);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
  const fitFov = Math.min(vFov, hFov);
  return (radius / Math.sin(fitFov / 2)) * 1.15;
}

function meshFitKey(meshes: MeshPreview[]): string {
  return meshes.map((m) => `${m.positions.length}:${m.indices?.length ?? 0}`).join("|");
}

type CameraTween = {
  start: number;
  duration: number;
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  fromQuat: THREE.Quaternion;
  toQuat: THREE.Quaternion;
  fromUp: THREE.Vector3;
  toUp: THREE.Vector3;
  target: THREE.Vector3;
};

function beginTween(
  camera: THREE.Camera,
  position: THREE.Vector3,
  up: THREE.Vector3,
  target: THREE.Vector3,
  duration = 280,
): CameraTween {
  return {
    start: performance.now(),
    duration,
    fromPos: camera.position.clone(),
    toPos: position.clone(),
    fromQuat: camera.quaternion.clone(),
    toQuat: cameraQuaternionLookingAt(position, target, up),
    fromUp: camera.up.clone(),
    toUp: up.clone(),
    target: target.clone(),
  };
}

function applyTweenFrame(
  camera: THREE.Camera,
  controls: ThreeOrbitControls,
  tween: CameraTween,
  now: number,
): boolean {
  const t = Math.min((now - tween.start) / tween.duration, 1);
  const k = t * t * (3 - 2 * t);
  camera.position.lerpVectors(tween.fromPos, tween.toPos, k);
  camera.up.lerpVectors(tween.fromUp, tween.toUp, k).normalize();
  camera.quaternion.slerpQuaternions(tween.fromQuat, tween.toQuat, k);
  controls.target.copy(tween.target);
  if (t < 1) {
    return true;
  }
  camera.position.copy(tween.toPos);
  camera.up.copy(tween.toUp);
  camera.quaternion.copy(tween.toQuat);
  controls.enabled = true;
  controls.update();
  return false;
}

function syncOrientation(
  camera: THREE.Camera,
  controls: ThreeOrbitControls,
  state: CameraOrientationState,
) {
  state.quaternion.copy(camera.quaternion);
  state.direction.copy(camera.position).sub(controls.target);
  if (state.direction.lengthSq() > 1e-8) {
    state.direction.normalize();
  }
}

function CameraRig({
  meshes,
  viewCommand,
  cameraState,
}: {
  meshes: MeshPreview[];
  viewCommand: ViewCommand | null;
  cameraState: CameraOrientationState;
}) {
  const { camera, gl, size: viewSize } = useThree();
  const controlsRef = useRef<ThreeOrbitControls | null>(null);
  const fittedKey = useRef("");
  const appliedNonce = useRef(0);
  const tweenRef = useRef<CameraTween | null>(null);

  useLayoutEffect(() => {
    camera.up.set(0, 0, 1);
    if (!controlsRef.current) {
      const controls = new ThreeOrbitControls(camera, gl.domElement);
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controlsRef.current = controls;
    }
    return () => {
      controlsRef.current?.dispose();
      controlsRef.current = null;
    };
  }, [camera, gl]);

  useLayoutEffect(() => {
    if (meshes.length === 0 || !controlsRef.current) {
      if (meshes.length === 0) {
        fittedKey.current = "";
      }
      return;
    }
    if (viewSize.width < 2 || viewSize.height < 2) {
      return;
    }

    const key = meshFitKey(meshes);
    if (key === fittedKey.current) {
      return;
    }
    const isInitialFit = fittedKey.current === "";
    fittedKey.current = key;

    const box = computeMeshesBox(meshes);
    if (box.isEmpty()) {
      return;
    }

    const center = new THREE.Vector3();
    box.getCenter(center);
    const controls = controlsRef.current;
    tweenRef.current = null;
    controls.enabled = true;

    if (!isInitialFit) {
      // Keep the user's orbit/zoom when the mesh is rebuilt (e.g. solid tessellation).
      const offset = camera.position.clone().sub(controls.target);
      controls.target.copy(center);
      camera.position.copy(center).add(offset);
      const distance = Math.max(offset.length(), 1);
      camera.near = Math.max(distance / 200, 0.1);
      camera.far = Math.max(distance * 20, 5000);
      camera.updateProjectionMatrix();
      controls.update();
      return;
    }

    const sphere = new THREE.Sphere();
    box.getBoundingSphere(sphere);
    const distance = fitDistance(camera, viewSize, sphere.radius);
    const pose = cameraPoseForView(HOME_VIEW_ID, center, distance);

    camera.up.copy(pose.up);
    camera.position.copy(pose.position);
    camera.near = Math.max(distance / 200, 0.1);
    camera.far = Math.max(distance * 20, 5000);
    camera.lookAt(center);
    camera.updateProjectionMatrix();

    controls.target.copy(center);
    controls.update();
  }, [camera, meshes, viewSize.height, viewSize.width]);

  useLayoutEffect(() => {
    const controls = controlsRef.current;
    if (!viewCommand || !controls || viewCommand.nonce === appliedNonce.current) {
      return;
    }
    appliedNonce.current = viewCommand.nonce;

    const target = controls.target.clone();
    const currentDistance = Math.max(camera.position.distanceTo(target), 1);

    if (viewCommand.type === "home") {
      const box = computeMeshesBox(meshes);
      const center = new THREE.Vector3();
      let distance = currentDistance;
      if (!box.isEmpty()) {
        box.getCenter(center);
        const sphere = new THREE.Sphere();
        box.getBoundingSphere(sphere);
        distance = fitDistance(camera, viewSize, sphere.radius);
        camera.near = Math.max(distance / 200, 0.1);
        camera.far = Math.max(distance * 20, 5000);
        camera.updateProjectionMatrix();
      }
      const pose = cameraPoseForView(HOME_VIEW_ID, center, distance);
      controls.enabled = false;
      tweenRef.current = beginTween(camera, pose.position, pose.up, center);
      return;
    }

    const pose = cameraPoseForView(viewCommand.viewId, target, currentDistance);
    controls.enabled = false;
    tweenRef.current = beginTween(camera, pose.position, pose.up, target);
  }, [camera, meshes, viewCommand, viewSize]);

  useFrame(() => {
    const controls = controlsRef.current;
    if (!controls) {
      return;
    }
    const tween = tweenRef.current;
    if (tween) {
      const running = applyTweenFrame(camera, controls, tween, performance.now());
      if (!running) {
        tweenRef.current = null;
      }
    } else {
      controls.update();
    }
    syncOrientation(camera, controls, cameraState);
  });

  return null;
}

export function BaseplateViewport({
  meshes,
  generating = false,
  generatingLabel = "Generating model…",
}: {
  meshes: MeshPreview[];
  generating?: boolean;
  generatingLabel?: string;
}) {
  const { theme } = useStudioTheme();
  const viewportBackground = themeColor("--viewport-bg", "#dce0e8");
  const viewportSky = themeColor("--viewport-sky", "#eff1f5");
  const viewportGround = themeColor("--viewport-ground", "#bcc0cc");
  const viewportGrid = themeColor("--viewport-grid", "#1e66f5");
  const viewportGridOpacity = Number(
    themeColor("--viewport-grid-opacity", "0.28"),
  );
  const meshFallback = themeColor("--mesh", DEFAULT_BASEPLATE_COLOR);
  const [viewCommand, setViewCommand] = useState<ViewCommand | null>(null);
  const cameraStateRef = useRef<CameraOrientationState>({
    quaternion: new THREE.Quaternion(),
    direction: new THREE.Vector3(1, -1, 1).normalize(),
  });

  const requestHome = useCallback(() => {
    setViewCommand((current) => ({
      nonce: (current?.nonce ?? 0) + 1,
      type: "home",
    }));
  }, []);

  const requestView = useCallback((viewId: ViewId) => {
    setViewCommand((current) => ({
      nonce: (current?.nonce ?? 0) + 1,
      type: "preset",
      viewId,
    }));
  }, []);

  return (
    <div className="viewport">
      <Canvas
        camera={{
          position: [0, 0, 200],
          up: [0, 0, 1],
          fov: 35,
          near: 0.1,
          far: 5000,
        }}
        gl={{ antialias: true }}
      >
        <color attach="background" args={[viewportBackground]} />
        <ambientLight intensity={theme === "mocha" ? 0.62 : 0.82} />
        <hemisphereLight
          color={viewportSky}
          groundColor={viewportGround}
          intensity={theme === "mocha" ? 0.38 : 0.45}
        />
        <directionalLight position={[60, -40, 120]} intensity={0.95} />
        <directionalLight position={[-50, 70, 40]} intensity={0.28} />
        <ViewportGrid
          color={viewportGrid}
          opacity={Number.isFinite(viewportGridOpacity) ? viewportGridOpacity : 0.28}
        />
        {meshes.map((mesh, index) => (
          <PreviewMesh key={index} mesh={mesh} fallbackColor={meshFallback} />
        ))}
        <CameraRig
          meshes={meshes}
          viewCommand={viewCommand}
          cameraState={cameraStateRef.current}
        />
      </Canvas>
      {generating ? (
        <div className="viewport-generating" role="status">
          <span>{generatingLabel}</span>
        </div>
      ) : null}
      <ViewportOrientation
        cameraStateRef={cameraStateRef}
        onHome={requestHome}
        onSelectView={requestView}
      />
    </div>
  );
}
