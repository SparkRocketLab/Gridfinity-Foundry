import { describe, expect, it } from "vitest";
import {
  meshPipelineStatus,
  solidPipelineStatus,
} from "./GeometryPipelineStatus";

describe("geometry pipeline status", () => {
  it("labels mesh generation and readiness", () => {
    expect(meshPipelineStatus(true)).toEqual({
      phase: "generating",
      label: "Generating mesh…",
      fraction: 0,
    });
    expect(meshPipelineStatus(false)).toEqual({
      phase: "ready",
      label: "Mesh ready",
      fraction: 1,
    });
  });

  it("keeps the solid waiting until the mesh is ready", () => {
    expect(
      solidPipelineStatus(true, {
        phase: "generating",
        label: "Tessellating the solid…",
        fraction: 0.4,
      }),
    ).toMatchObject({
      phase: "waiting",
      label: "Waiting for mesh",
      fraction: 0,
    });
  });

  it("reports solid generation progress after the mesh is ready", () => {
    expect(
      solidPipelineStatus(false, {
        phase: "generating",
        label: "Tessellating the solid…",
        fraction: 0.42,
      }),
    ).toEqual({
      phase: "generating",
      label: "Tessellating the solid…",
      fraction: 0.42,
    });
    expect(
      solidPipelineStatus(false, {
        phase: "ready",
        label: "Solid ready",
        fraction: 1,
      }),
    ).toMatchObject({
      phase: "ready",
      label: "Solid ready",
      fraction: 1,
    });
  });
});
