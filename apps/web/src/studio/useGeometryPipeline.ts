import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { exportModel } from "@gridfinity-studio/exporters";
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
} from "./ExportDialog";
import type { SolidProgress } from "./GeometryPipelineStatus";
import {
  EVALUATE_DEBOUNCE_MS,
  WAITING_SOLID,
  fatalEvaluationMessage,
} from "./geometryPipeline";

export type GeometryPipelineKind = "bin" | "baseplate";

export type UseGeometryPipelineOptions = {
  doc: StudioDocument;
  kind: GeometryPipelineKind;
  filename: (evaluation: EvaluationResult, format: "stl" | "step") => string;
  splitZip?: (evaluation: EvaluationResult) => boolean;
};

export function useGeometryPipeline({
  doc,
  kind,
  filename,
  splitZip,
}: UseGeometryPipelineOptions) {
  const kernel = useMemo(() => createStudioGeometryKernel(), []);
  const [evaluation, setEvaluation] = useState<EvaluationResult | null>(null);
  const [busy, setBusy] = useState(true);
  const meshBusyRef = useRef(true);
  const skipDebounce = useRef(true);
  const [error, setError] = useState<string | null>(null);
  const [exportUi, setExportUi] = useState<ExportUiState | null>(null);
  const exportingRef = useRef(false);
  const [solidProgress, setSolidProgress] =
    useState<SolidProgress>(WAITING_SOLID);
  const solidJobRef = useRef<Promise<EvaluationResult> | null>(null);

  const filenameRef = useRef(filename);
  filenameRef.current = filename;
  const splitZipRef = useRef(splitZip);
  splitZipRef.current = splitZip;
  const docRef = useRef(doc);
  docRef.current = doc;
  const evaluationRef = useRef(evaluation);
  evaluationRef.current = evaluation;
  const solidProgressRef = useRef(solidProgress);
  solidProgressRef.current = solidProgress;

  useEffect(() => {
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
      void kernel
        .evaluate(doc)
        .then((result) => {
          if (cancelled) {
            return;
          }
          meshBusyRef.current = false;
          setEvaluation(result);
          const fatal = fatalEvaluationMessage(result);
          if (fatal) {
            setError(fatal);
            setBusy(false);
            return;
          }
          setSolidProgress({
            phase: "generating",
            label: "Generating solid…",
            fraction: 0.06,
          });
          setBusy(false);
        })
        .catch((err: unknown) => {
          if (cancelled || isEvaluationCancelled(err)) {
            return;
          }
          setError(err instanceof Error ? err.message : "Evaluation failed");
          meshBusyRef.current = false;
          setBusy(false);
        });
    };

    if (delay === 0) {
      run();
    } else {
      const handle = window.setTimeout(run, delay);
      return () => {
        cancelled = true;
        window.clearTimeout(handle);
        kernel.cancel?.();
      };
    }

    return () => {
      cancelled = true;
      kernel.cancel?.();
    };
  }, [doc, kernel]);

  useEffect(() => {
    if (busy || meshBusyRef.current || !evaluation || solidJobRef.current) {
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
        setSolidProgress({
          phase: "error",
          label: err instanceof Error ? err.message : "Solid failed",
          fraction: 0,
        });
      });
    return () => {
      cancelled = true;
    };
  }, [busy, evaluation, doc, kernel]);

  const dismissExport = useCallback(() => {
    exportingRef.current = false;
    setExportUi(null);
  }, []);

  const download = useCallback(
    async (format: "stl" | "step") => {
      if (exportingRef.current) {
        return;
      }
      exportingRef.current = true;
      setExportUi(createExportUi(kind, format));
      await waitForPaint();
      try {
        let result = evaluationRef.current;
        if (!result || solidProgressRef.current.phase !== "ready") {
          result = await (solidJobRef.current ??
            kernel.withExportParts(
              result ?? (await kernel.evaluate(docRef.current)),
              {
                mesh: true,
                step: true,
                document: docRef.current,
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
        const file = await exportModel(result, format, {
          filename: filenameRef.current(result, format),
          ...(splitZip !== undefined ? { splitZip } : {}),
        });
        setExportUi((current) =>
          current
            ? { ...current, description: "Starting download…", fraction: 1 }
            : current,
        );
        triggerBrowserDownload(file);
        await holdCompletedExport();
        setExportUi(null);
      } catch (err: unknown) {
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
    busy,
    error,
    solidProgress,
    exportUi,
    canExport:
      !busy && !error && Boolean(evaluation?.meshPreview.length) && !exportUi,
    download,
    dismissExport,
  };
}
