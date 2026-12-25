import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { exportModel } from "@gridfinity-studio/exporters";
import { filamentExportName, readPreferences } from "../persist/preferences";
import type { StudioDocument } from "@gridfinity-studio/document";
import {
  isEvaluationCancelled,
  type EvaluationResult,
} from "@gridfinity-studio/geometry";
import { createStudioGeometryKernel } from "../geometry/createKernel";
import {
  createExportUi,
  holdCompletedExport,
  triggerBrowserDownload,
  waitForPaint,
  type ExportUiState,
  type GeometryExportFormat,
} from "./ExportDialog";
import type { SolidProgress } from "./GeometryPipelineStatus";
import {
  EVALUATE_DEBOUNCE_MS,
  WAITING_SOLID,
  fatalEvaluationMessage,
} from "./geometryPipeline";
import { presentErrorReport } from "./errorReport";

export type GeometryPipelineKind = "bin" | "baseplate" | "insert" | "meshCutout";

export type MeshBuildProgress = {
  label: string;
  fraction: number;
};

export type UseGeometryPipelineOptions = {
  doc: StudioDocument;
  kind: GeometryPipelineKind;
  /** When false, skip mesh evaluation (e.g. Insert Trace/Layout). Default true. */
  enabled?: boolean;
  /** CAD asset bytes keyed by asset uri / id (3D Cutout). */
  assetBytes?: Record<string, ArrayBuffer>;
  filename: (evaluation: EvaluationResult, format: GeometryExportFormat) => string;
  splitZip?: (evaluation: EvaluationResult) => boolean;
  /** Colors currently selected in the tool, written into Bambu and Prusa 3MF files. */
  colors?: { baseColor: string; insertColor: string };
};

export function useGeometryPipeline({
  doc,
  kind,
  enabled = true,
  assetBytes,
  filename,
  splitZip,
  colors,
}: UseGeometryPipelineOptions) {
  const kernel = useMemo(() => createStudioGeometryKernel(), []);
  const [evaluation, setEvaluation] = useState<EvaluationResult | null>(null);
  const [busy, setBusy] = useState(enabled);
  const meshBusyRef = useRef(enabled);
  const skipDebounce = useRef(true);
  const [error, setError] = useState<string | null>(null);
  const [exportUi, setExportUi] = useState<ExportUiState | null>(null);
  const exportingRef = useRef(false);
  const [solidProgress, setSolidProgress] =
    useState<SolidProgress>(WAITING_SOLID);
  const [meshProgress, setMeshProgress] = useState<MeshBuildProgress | null>(
    null,
  );
  const [buildStartedAt, setBuildStartedAt] = useState<number | null>(null);
  const solidJobRef = useRef<Promise<EvaluationResult> | null>(null);
  const eagerSolid = kind !== "insert" && kind !== "meshCutout";

  const filenameRef = useRef(filename);
  filenameRef.current = filename;
  const splitZipRef = useRef(splitZip);
  splitZipRef.current = splitZip;
  const colorsRef = useRef(colors);
  colorsRef.current = colors;
  const docRef = useRef(doc);
  docRef.current = doc;
  const assetBytesRef = useRef(assetBytes);
  assetBytesRef.current = assetBytes;
  const evaluationRef = useRef(evaluation);
  evaluationRef.current = evaluation;
  const reportedMessage = useRef<string | null>(null);
  const offerReport = (source: string, err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    const key = `${source}\n${message}`;
    if (reportedMessage.current === key) {
      return;
    }
    reportedMessage.current = key;
    presentErrorReport({ source, error: err });
  };
  const solidProgressRef = useRef(solidProgress);
  solidProgressRef.current = solidProgress;

  useEffect(() => {
    if (!enabled) {
      meshBusyRef.current = false;
      setBusy(false);
      setError(null);
      setEvaluation(null);
      setMeshProgress(null);
      setBuildStartedAt(null);
      solidJobRef.current = null;
      setSolidProgress(WAITING_SOLID);
      kernel.cancel?.();
      return;
    }

    let cancelled = false;
    const delay = skipDebounce.current ? 0 : EVALUATE_DEBOUNCE_MS;
    skipDebounce.current = false;

    const run = () => {
      if (cancelled) {
        return;
      }
      meshBusyRef.current = true;
      setBusy(true);
      setError(null);
      solidJobRef.current = null;
      setSolidProgress(WAITING_SOLID);
      setBuildStartedAt(Date.now());
      setMeshProgress({
        label: "Starting mesh build…",
        fraction: 0.02,
      });
      void kernel
        .evaluate(doc, {
          assetBytes,
          skipStep: true,
          onProgress: (progress) => {
            if (cancelled) {
              return;
            }
            setMeshProgress({
              label: progress.label,
              fraction: progress.fraction,
            });
          },
        })
        .then((result) => {
          if (cancelled) {
            return;
          }
          meshBusyRef.current = false;
          setEvaluation(result);
          const fatal = fatalEvaluationMessage(result);
          if (fatal) {
            setError(fatal);
            setMeshProgress({ label: fatal, fraction: 0 });
            setBusy(false);
            setBuildStartedAt(null);
            return;
          }
          if (
            (kind === "meshCutout" || kind === "insert") &&
            result.meshPreview.length === 0
          ) {
            const message =
              "Preview finished with no mesh. Check diagnostics or try again.";
            setError(message);
            setMeshProgress({ label: message, fraction: 0 });
            setBusy(false);
            setBuildStartedAt(null);
            return;
          }
          reportedMessage.current = null;
          setMeshProgress({ label: "Mesh ready", fraction: 1 });
          if (eagerSolid) {
            setSolidProgress({
              phase: "generating",
              label: "Generating solid…",
              fraction: 0.06,
            });
          } else {
            setSolidProgress({
              phase: "ready",
              label: "Mesh ready",
              fraction: 1,
            });
          }
          setBusy(false);
          setBuildStartedAt(null);
        })
        .catch((err: unknown) => {
          if (cancelled || isEvaluationCancelled(err)) {
            return;
          }
          const message =
            err instanceof Error ? err.message : "Evaluation failed";
          offerReport("geometry evaluation", err);
          setError(message);
          setMeshProgress({ label: message, fraction: 0 });
          meshBusyRef.current = false;
          setBusy(false);
          setBuildStartedAt(null);
        });
    };

    if (delay === 0) {
      run();
      return () => {
        cancelled = true;
        kernel.cancel?.();
      };
    }

    const handle = window.setTimeout(run, delay);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
      kernel.cancel?.();
    };
  }, [doc, kernel, enabled, eagerSolid, assetBytes, kind]);

  // Heartbeat so a long solidify/boolean doesn't look frozen.
  useEffect(() => {
    if (!busy || buildStartedAt == null) {
      return;
    }
    const handle = window.setInterval(() => {
      const elapsedSec = Math.floor((Date.now() - buildStartedAt) / 1000);
      if (elapsedSec < 8) {
        return;
      }
      setMeshProgress((current) => {
        if (!current) {
          return {
            label: `Still working… (${elapsedSec}s)`,
            fraction: 0.05,
          };
        }
        const base = current.label.replace(/\s*\(\d+s\)\s*$/, "");
        if (base.startsWith("Still working")) {
          return { ...current, label: `Still working… (${elapsedSec}s)` };
        }
        return {
          ...current,
          label: `${base} (${elapsedSec}s)`,
        };
      });
    }, 1000);
    return () => window.clearInterval(handle);
  }, [busy, buildStartedAt]);

  useEffect(() => {
    if (
      !eagerSolid ||
      !enabled ||
      busy ||
      meshBusyRef.current ||
      !evaluation ||
      solidJobRef.current
    ) {
      return;
    }
    let cancelled = false;
    const report = (label: string, fraction: number) => {
      if (cancelled) {
        return;
      }
      setSolidProgress({ phase: "generating", label, fraction });
      setExportUi((current) =>
        current && !current.error
          ? { ...current, description: label, fraction }
          : current,
      );
    };
    setSolidProgress({
      phase: "generating",
      label: "Generating solid…",
      fraction: 0.06,
    });
    const job = kernel.withExportParts(evaluation, {
      mesh: true,
      step: true,
      document: doc,
      onProgress: (progress) => report(progress.label, progress.fraction),
    });
    solidJobRef.current = job;
    void job
      .then((result) => {
        if (cancelled) {
          return;
        }
        setEvaluation(result);
        setSolidProgress({
          phase: "ready",
          label: "Solid ready",
          fraction: 1,
        });
      })
      .catch((err: unknown) => {
        if (cancelled || isEvaluationCancelled(err)) {
          return;
        }
        offerReport("solid generation", err);
        setSolidProgress({
          phase: "error",
          label: err instanceof Error ? err.message : "Solid failed",
          fraction: 0,
        });
      });
    return () => {
      cancelled = true;
    };
  }, [busy, evaluation, doc, kernel, enabled, eagerSolid]);

  const dismissExport = useCallback(() => {
    exportingRef.current = false;
    setExportUi(null);
  }, []);

  const download = useCallback(
    async (format: GeometryExportFormat) => {
      if (exportingRef.current) {
        return;
      }
      exportingRef.current = true;
      setExportUi(createExportUi(kind, format));
      await waitForPaint();
      try {
        let result = evaluationRef.current;
        if (kind === "insert" || kind === "meshCutout") {
          if (!result) {
            result = await kernel.evaluate(docRef.current, {
              assetBytes: assetBytesRef.current,
              skipStep: true,
            });
            setEvaluation(result);
          }
          if (format === "step" && (kind === "insert" || kind === "meshCutout")) {
            result = await kernel.withExportParts(result, {
              step: true,
              document: docRef.current,
              assetBytes: assetBytesRef.current,
            });
            setEvaluation(result);
          }
        } else if (!result || solidProgressRef.current.phase !== "ready") {
          result = await (solidJobRef.current ??
            kernel.withExportParts(
              result ??
                (await kernel.evaluate(docRef.current, {
                  assetBytes: assetBytesRef.current,
                  skipStep: true,
                })),
              {
                mesh: true,
                step: true,
                document: docRef.current,
                assetBytes: assetBytesRef.current,
                onProgress: (progress) =>
                  setExportUi((current) =>
                    current
                      ? {
                          ...current,
                          description: progress.label,
                          fraction: progress.fraction,
                        }
                      : current,
                  ),
              },
            ));
          setEvaluation(result);
          setSolidProgress({
            phase: "ready",
            label: "Solid ready",
            fraction: 1,
          });
        }
        setExportUi((current) =>
          current
            ? { ...current, description: "Writing the file…", fraction: 0.96 }
            : current,
        );
        const splitZip = splitZipRef.current?.(result);
        let filament: "PLA" | "PETG" = "PLA";
        const paint = colorsRef.current;
        try {
          filament = filamentExportName(readPreferences().filament);
        } catch {
          filament = "PLA";
        }
        const file = await exportModel(result, format, {
          filename: filenameRef.current(result, format),
          gridSizeMm: docRef.current.gridfinity.gridSizeMm,
          document: docRef.current,
          filament,
          baseColor: paint?.baseColor,
          insertColor: paint?.insertColor,
          assetBytes: assetBytesRef.current,
          ...(splitZip !== undefined ? { splitZip } : {}),
        });
        setExportUi((current) =>
          current
            ? { ...current, description: "Starting download…", fraction: 1 }
            : current,
        );
        triggerBrowserDownload(file);
        await holdCompletedExport();
        reportedMessage.current = null;
        setExportUi(null);
      } catch (err: unknown) {
        offerReport("export", err);
        const message = err instanceof Error ? err.message : "Export failed";
        setExportUi((current) =>
          current
            ? { ...current, error: message }
            : { ...createExportUi(kind, format), error: message },
        );
      } finally {
        exportingRef.current = false;
      }
    },
    [kind, kernel],
  );

  return {
    evaluation,
    busy: enabled && busy,
    error,
    meshProgress,
    solidProgress,
    exportUi,
    canExport:
      enabled &&
      !busy &&
      !error &&
      Boolean(evaluation?.meshPreview.length) &&
      !exportUi,
    download,
    dismissExport,
  };
}
