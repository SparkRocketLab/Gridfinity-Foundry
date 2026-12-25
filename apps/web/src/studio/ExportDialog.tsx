import { useEffect, useRef } from "react";

export type GeometryExportFormat =
  | "stl"
  | "step"
  | "bambu-3mf"
  | "prusa-3mf"
  | "solidcraft";

export type ExportUiState = {
  format: GeometryExportFormat;
  description: string;
  fraction: number;
  error: string | null;
};

export type ExportDialogProps = {
  open: boolean;
  title: string;
  description: string;
  fraction: number;
  error?: string | null;
  onDismiss?: () => void;
};

export function createExportUi(
  kind: "baseplate" | "insert" | "bin" | "meshCutout",
  format: GeometryExportFormat,
): ExportUiState {
  return {
    format,
    description: exportDialogIntro(kind, format),
    fraction: 0.06,
    error: null,
  };
}

export function waitForPaint(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 50);
  });
}

export function holdCompletedExport(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 450);
  });
}

export function exportDialogTitle(format: GeometryExportFormat): string {
  if (format === "bambu-3mf") {
    return "Exporting Bambu 3MF";
  }
  if (format === "prusa-3mf") {
    return "Exporting Prusa 3MF";
  }
  if (format === "solidcraft") {
    return "Exporting SolidCraft";
  }
  return format === "step" ? "Exporting STEP" : "Exporting STL";
}

export function exportDialogIntro(
  kind: "baseplate" | "insert" | "bin" | "meshCutout",
  format: GeometryExportFormat,
): string {
  if (format === "bambu-3mf") {
    if (kind === "bin") {
      return "Writing a Bambu Studio 3MF of the bin.";
    }
    if (kind === "insert") {
      return "Writing a Bambu Studio 3MF of the insert.";
    }
    if (kind === "meshCutout") {
      return "Writing a Bambu Studio 3MF of the cutout.";
    }
    return "Writing a Bambu Studio 3MF with one plate per baseplate segment.";
  }
  if (format === "prusa-3mf") {
    if (kind === "bin") {
      return "Writing a PrusaSlicer 3MF of the bin.";
    }
    if (kind === "insert") {
      return "Writing a PrusaSlicer 3MF of the insert.";
    }
    if (kind === "meshCutout") {
      return "Writing a PrusaSlicer 3MF of the cutout.";
    }
    return "Writing a PrusaSlicer 3MF with one bed per baseplate segment.";
  }
  if (format === "solidcraft") {
    if (kind === "bin") {
      return "Writing a SolidCraft model. Grid, units, height, wall, floor, dividers, labels, and scoops stay editable.";
    }
    if (kind === "insert") {
      return "Writing a SolidCraft model. Grid, units, height, and each traced pocket stay editable.";
    }
    if (kind === "meshCutout") {
      return "Writing a SolidCraft model. Grid, units, height, and the 3D cavity stay editable.";
    }
    return "Writing a SolidCraft socket plate. Columns, rows, grid, edge spacers, magnets, screws, and peanuts stay editable.";
  }
  if (kind === "insert" || kind === "meshCutout") {
    return format === "step"
      ? "Writing a STEP file from the insert solid. SolidWorks and other CAD tools open STEP."
      : "Writing a 3D-printable STL from the insert solid.";
  }
  if (kind === "bin") {
    return format === "step"
      ? "Writing a CAD STEP file from the bin solid."
      : "Writing a 3D-printable STL from the bin solid.";
  }
  return format === "step"
    ? "Building a watertight solid, then writing a CAD STEP file."
    : "Building a watertight solid, then writing an STL for your slicer.";
}

export function triggerBrowserDownload(file: {
  bytes: Uint8Array;
  mimeType: string;
  filename: string;
}): void {
  const blob = new Blob([new Uint8Array(file.bytes)], { type: file.mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = file.filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function ExportDialog({
  open,
  title,
  description,
  fraction,
  error,
  onDismiss,
}: ExportDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const percent = Math.round(Math.min(1, Math.max(0, fraction)) * 100);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="export-dialog"
      aria-labelledby="export-dialog-title"
      aria-describedby="export-dialog-copy"
      onCancel={(event) => {
        if (!error) {
          event.preventDefault();
        }
      }}
      onClose={() => {
        if (error) {
          onDismiss?.();
        }
      }}
    >
      <h2 id="export-dialog-title">{title}</h2>
      <p id="export-dialog-copy">{error ?? description}</p>
      {error ? (
        <button type="button" className="primary" onClick={onDismiss}>
          Close
        </button>
      ) : (
        <>
          <div
            className="export-progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            aria-label={description}
          >
            <div className="export-progress-fill" style={{ width: `${percent}%` }} />
          </div>
          <p className="export-progress-value">{percent}%</p>
        </>
      )}
    </dialog>
  );
}

export function GeometryExportDialog({
  exportUi,
  onDismiss,
}: {
  exportUi: ExportUiState | null;
  onDismiss: () => void;
}) {
  return (
    <ExportDialog
      open={exportUi !== null}
      title={exportUi ? exportDialogTitle(exportUi.format) : ""}
      description={exportUi?.description ?? ""}
      fraction={exportUi?.fraction ?? 0}
      error={exportUi?.error}
      onDismiss={exportUi?.error ? onDismiss : undefined}
    />
  );
}
