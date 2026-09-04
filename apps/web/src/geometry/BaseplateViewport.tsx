import { useLayoutEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { OrbitControls as ThreeOrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { MeshPreview } from "@gridfinity-studio/geometry";

function PreviewMesh({ mesh }: { mesh: MeshPreview }) {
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

  useLayoutEffect(() => () => geom.dispose(), [geom]);

  return (
    <mesh geometry={geom}>
      <meshStandardMaterial
        color="#d4a574"
        metalness={0.08}
        roughness={0.62}
        side={THREE.DoubleSide}
      />
    </mesh>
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

function CameraRig({ meshes }: { meshes: MeshPreview[] }) {
  const { camera, gl, size: viewSize } = useThree();
  const controlsRef = useRef<ThreeOrbitControls | null>(null);
  const fittedKey = useRef("");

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
      return;
    }

    const key = [
      viewSize.width,
      viewSize.height,
      ...meshes.map((m) => `${m.positions.length}:${m.indices?.length ?? 0}`),
    ].join("|");
    if (key === fittedKey.current) {
      return;
    }
    fittedKey.current = key;

    const box = computeMeshesBox(meshes);
    if (box.isEmpty()) {
      return;
    }

    const center = new THREE.Vector3();
    box.getCenter(center);

    const sphere = new THREE.Sphere();
    box.getBoundingSphere(sphere);

    const persp = camera as THREE.PerspectiveCamera;
    const aspect = Math.max(viewSize.width / Math.max(viewSize.height, 1), 0.1);
    const vFov = THREE.MathUtils.degToRad(persp.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
    const fitFov = Math.min(vFov, hFov);
    const distance =
      (sphere.radius / Math.sin(fitFov / 2)) * 1.15;

    // Isometric-from-above (Z-up): 45° yaw, ~35.26° elevation.
    const isoDir = new THREE.Vector3(1, -1, 1).normalize();
    camera.position.copy(center).addScaledVector(isoDir, distance);
    camera.near = Math.max(distance / 200, 0.1);
    camera.far = Math.max(distance * 20, 5000);
    camera.lookAt(center);
    camera.updateProjectionMatrix();

    controlsRef.current.target.copy(center);
    controlsRef.current.update();
  }, [camera, meshes, viewSize.height, viewSize.width]);

  useFrame(() => {
    controlsRef.current?.update();
  });

  return null;
}

export function BaseplateViewport({
  meshes,
}: {
  meshes: MeshPreview[];
}) {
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
        <color attach="background" args={["#2a3038"]} />
        <ambientLight intensity={0.55} />
        <directionalLight position={[60, -40, 120]} intensity={1.15} />
        <directionalLight position={[-50, 70, 40]} intensity={0.4} />
        {meshes.map((mesh, index) => (
          <PreviewMesh key={index} mesh={mesh} />
        ))}
        <CameraRig meshes={meshes} />
      </Canvas>
    </div>
  );
}
