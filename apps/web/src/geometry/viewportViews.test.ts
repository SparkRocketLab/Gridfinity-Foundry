import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  ISOMETRIC_VIEWS,
  STANDARD_VIEWS,
  cameraPoseForView,
  cameraQuaternionLookingAt,
  orderedAxisParts,
  projectWorldAxes,
  viewCubeIconFaces,
  viewIdForAxis,
} from "./viewportViews.js";

function quaternionForView(
  viewId: Parameters<typeof cameraPoseForView>[0],
): THREE.Quaternion {
  const pose = cameraPoseForView(viewId, new THREE.Vector3(0, 0, 0), 10);
  return cameraQuaternionLookingAt(pose.position, new THREE.Vector3(0, 0, 0), pose.up);
}

describe("viewport view presets", () => {
  it("lists the six orthographic sides and four isometric views", () => {
    expect(STANDARD_VIEWS.map((view) => view.id)).toEqual([
      "front",
      "back",
      "left",
      "right",
      "top",
      "bottom",
    ]);
    expect(ISOMETRIC_VIEWS.map((view) => view.id)).toEqual([
      "iso-front-right",
      "iso-front-left",
      "iso-back-right",
      "iso-back-left",
    ]);
  });

  it("places the camera on the Front (-Y) side looking at the target", () => {
    const target = new THREE.Vector3(10, 20, 30);
    const pose = cameraPoseForView("front", target, 100);
    expect(pose.position.x).toBeCloseTo(10);
    expect(pose.position.y).toBeCloseTo(-80);
    expect(pose.position.z).toBeCloseTo(30);
    expect(pose.up.z).toBe(1);
  });

  it("uses Y as screen-up for Top and Bottom so lookAt is not gimbal-locked", () => {
    const target = new THREE.Vector3();
    const top = cameraPoseForView("top", target, 50);
    expect(top.position.z).toBeCloseTo(50);
    expect(top.up.y).toBe(1);

    const bottom = cameraPoseForView("bottom", target, 50);
    expect(bottom.position.z).toBeCloseTo(-50);
    expect(bottom.up.y).toBe(-1);
  });

  it("matches three.js camera.lookAt for a Z-up Front view", () => {
    const pose = cameraPoseForView("front", new THREE.Vector3(), 10);
    const camera = new THREE.PerspectiveCamera();
    camera.up.copy(pose.up);
    camera.position.copy(pose.position);
    camera.lookAt(0, 0, 0);
    const quat = cameraQuaternionLookingAt(
      pose.position,
      new THREE.Vector3(),
      pose.up,
    );
    expect(quat.angleTo(camera.quaternion)).toBeLessThan(1e-6);
  });
});

describe("axis projection", () => {
  it("shows +X right and +Z up in Front view", () => {
    const axes = projectWorldAxes(quaternionForView("front"));
    const x = axes.find((axis) => axis.axis === "x");
    const y = axes.find((axis) => axis.axis === "y");
    const z = axes.find((axis) => axis.axis === "z");
    expect(x?.x).toBeCloseTo(1, 5);
    expect(x?.y).toBeCloseTo(0, 5);
    expect(z?.x).toBeCloseTo(0, 5);
    expect(z?.y).toBeCloseTo(1, 5);
    expect(y?.depth ?? 0).toBeLessThan(0);
  });

  it("draws nearer axis tips on top", () => {
    const parts = orderedAxisParts(projectWorldAxes(quaternionForView("front")));
    const last = parts[parts.length - 1];
    expect(last?.axis).toBe("y");
    expect(last?.sign).toBe(-1);
  });
});

describe("axis snapping", () => {
  it("aligns a click on +X to the Right view, or Left if already there", () => {
    expect(viewIdForAxis("x", new THREE.Vector3(0, -1, 0))).toBe("right");
    expect(viewIdForAxis("x", new THREE.Vector3(1, 0, 0))).toBe("left");
    expect(viewIdForAxis("y", new THREE.Vector3(0, -1, 0))).toBe("back");
    expect(viewIdForAxis("z", new THREE.Vector3(0, 0, 1))).toBe("bottom");
  });
});

describe("view cube icons", () => {
  it("keeps the same cube pose for every standard view", () => {
    const frontIcon = viewCubeIconFaces("front");
    const backIcon = viewCubeIconFaces("back");
    expect(frontIcon.map((face) => face.points)).toEqual(
      backIcon.map((face) => face.points),
    );
  });

  it("puts blue on the Front face for Front and the Back face for Back", () => {
    const front = viewCubeIconFaces("front").filter((face) => face.highlighted);
    const back = viewCubeIconFaces("back").filter((face) => face.highlighted);
    expect(front.map((face) => face.id)).toEqual(["face-front"]);
    expect(back.map((face) => face.id)).toEqual(["face-back"]);
    expect(front[0]?.facing).toBe(true);
    expect(back[0]?.facing).toBe(false);
  });

  it("puts blue on the Top face for Top view", () => {
    const highlighted = viewCubeIconFaces("top")
      .filter((face) => face.highlighted)
      .map((face) => face.id);
    expect(highlighted).toEqual(["face-top"]);
  });

  it("shades the three home-isometric cube faces", () => {
    const highlighted = viewCubeIconFaces("iso-front-right")
      .filter((face) => face.highlighted)
      .map((face) => face.id)
      .sort();
    expect(highlighted).toEqual(["face-front", "face-right", "face-top"]);
  });
});
