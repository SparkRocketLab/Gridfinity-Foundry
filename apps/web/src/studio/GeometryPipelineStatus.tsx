export type PipelinePhase = "waiting" | "generating" | "ready" | "error";

export type PipelineStatus = {
  phase: PipelinePhase;
  label: string;
  fraction: number;
};

export type SolidProgress = {
  phase: PipelinePhase;
  label: string;
  fraction: number;
};

export function meshPipelineStatus(
  busy: boolean,
  progress?: { label: string; fraction: number } | null,
): PipelineStatus {
  if (!busy) {
    return { phase: "ready", label: "Mesh ready", fraction: 1 };
  }
  if (progress && progress.label) {
    return {
      phase: "generating",
      label: progress.label,
      fraction: Math.min(0.98, Math.max(0.02, progress.fraction)),
    };
  }
  return { phase: "generating", label: "Generating mesh…", fraction: 0 };
}

export function solidPipelineStatus(
  meshBusy: boolean,
  solid: SolidProgress,
): PipelineStatus {
  if (meshBusy) {
    return { phase: "waiting", label: "Waiting for mesh", fraction: 0 };
  }
  return {
    phase: solid.phase,
    label: solid.label,
    fraction: Math.min(1, Math.max(0, solid.fraction)),
  };
}

function PipelineRow({
  status,
  showBar,
}: {
  status: PipelineStatus;
  showBar?: boolean;
}) {
  const percent = Math.round(status.fraction * 100);
  const indeterminate = status.phase === "generating" && status.fraction <= 0.02;
  return (
    <div className={`geometry-pipeline-row is-${status.phase}`}>
      <p className={status.phase === "error" ? "error" : "note"} key={status.phase}>
        {status.label}
      </p>
      {showBar ? (
        <div
          className={
            indeterminate
              ? "geometry-status-bar is-indeterminate"
              : "geometry-status-bar"
          }
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={indeterminate ? undefined : percent}
          aria-label={status.label}
        >
          <div
            className="geometry-status-fill"
            style={indeterminate ? undefined : { width: `${percent}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}

export function GeometryPipelineStatus({
  mesh,
  solid,
}: {
  mesh: PipelineStatus;
  solid: PipelineStatus;
}) {
  return (
    <div className="geometry-pipeline" role="status" aria-live="polite">
      <PipelineRow status={mesh} showBar />
      <PipelineRow status={solid} showBar />
    </div>
  );
}
