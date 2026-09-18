import { useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_LABEL_WIDTH_MM,
  LABEL_HEIGHTS_MM,
  MAX_LABEL_WIDTH_MM,
  MIN_LABEL_WIDTH_MM,
  composeLabelContent,
  defaultLabelSettings,
  defaultPitchForSize,
  labelExportFilename,
  labelIsReady,
  pitchesForStandard,
  sizesForStandard,
  standardById,
  type FastenerDraft,
  type ItemDraft,
  type LabelDraft,
  type LabelHeightMm,
  type LabelSettings,
  type UnitSystem,
} from "@gridfinity-studio/labels";
import { LengthField } from "../../studio/DraftNumericField";
import { FieldToggle } from "../../studio/DockControls";
import { triggerBrowserDownload } from "../../studio/ExportDialog";
import type { ProductWorkspaceProps } from "../../studio/types";
import { LabelPreview } from "./LabelPreview";
import { StandardPicker } from "./StandardPicker";
import { shouldAddLabelOnReturn } from "./labelsHotkeys";
import { labelsToPngBlob } from "./labelRender";

function newId(): string {
  return crypto.randomUUID();
}

function emptyFastener(
  settings: LabelSettings = defaultLabelSettings(),
): FastenerDraft {
  return {
    id: newId(),
    kind: "fastener",
    system: "metric",
    catalog: "din-iso",
    standardId: null,
    size: "",
    pitch: "",
    length: "",
    note: "",
    qr: "",
    settings,
  };
}

function emptyItem(settings: LabelSettings = defaultLabelSettings()): ItemDraft {
  return {
    id: newId(),
    kind: "item",
    title: "",
    note: "",
    qr: "",
    settings,
  };
}

function cloneDraft(draft: LabelDraft): LabelDraft {
  return {
    ...draft,
    id: newId(),
    settings: { ...draft.settings },
  };
}

function downloadBlob(blob: Blob, filename: string): void {
  void blob.arrayBuffer().then((buffer) => {
    triggerBrowserDownload({
      bytes: new Uint8Array(buffer),
      mimeType: "image/png",
      filename,
    });
  });
}

function TrashIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M6.5 1.5h3a.5.5 0 0 1 .5.5v1H14v1h-1.08l-.72 9.14A1.5 1.5 0 0 1 10.71 15H5.29a1.5 1.5 0 0 1-1.49-1.36L3.08 4H2V3h4V2a.5.5 0 0 1 .5-.5ZM5 3h6V2.5H5V3Zm-.9 1 .7 8.9a.5.5 0 0 0 .5.45h5.4a.5.5 0 0 0 .5-.45L11.9 4H4.1ZM7 6h1v6H7V6Zm2 0h1v6H9V6Z"
      />
    </svg>
  );
}

export function LabelsWorkspace({
  lengthUnit,
  onChromeChange,
  active,
}: ProductWorkspaceProps) {
  const [draft, setDraft] = useState<LabelDraft>(() => emptyFastener());
  const [batch, setBatch] = useState<LabelDraft[]>([]);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const editingExisting = Boolean(focusedId);
  const [past, setPast] = useState<Array<{ draft: LabelDraft; batch: LabelDraft[] }>>(
    [],
  );
  const [future, setFuture] = useState<
    Array<{ draft: LabelDraft; batch: LabelDraft[] }>
  >([]);

  const snapshot = () => {
    setPast((current) => [...current, { draft, batch }]);
    setFuture([]);
  };

  const applyDraft = (next: LabelDraft, record = true) => {
    if (record) {
      snapshot();
    }
    setDraft(next);
    if (focusedId && next.id === focusedId) {
      setBatch((current) =>
        current.map((row) => (row.id === focusedId ? next : row)),
      );
    }
  };

  const updateDraft = (next: LabelDraft, record = true) => {
    applyDraft(next, record);
  };

  const focusBatchItem = (entry: LabelDraft) => {
    setFocusedId(entry.id);
    setDraft(entry);
  };

  const startNewLabel = (from: LabelDraft = draft) => {
    snapshot();
    setFocusedId(null);
    setDraft(cloneDraft(from));
  };

  const addToBatch = () => {
    if (!labelIsReady(draft)) {
      return;
    }
    snapshot();
    setBatch((current) => [...current, cloneDraft(draft)]);
    setFocusedId(null);
    setDraft(cloneDraft(draft));
  };
  const addToBatchRef = useRef(addToBatch);
  addToBatchRef.current = addToBatch;

  const removeBatchItem = (id: string) => {
    snapshot();
    setBatch((current) => current.filter((row) => row.id !== id));
    if (focusedId === id) {
      setFocusedId(null);
      setDraft((current) => cloneDraft(current));
    }
  };

  const clearBatch = () => {
    if (batch.length === 0) {
      return;
    }
    snapshot();
    setBatch([]);
    if (focusedId) {
      setFocusedId(null);
      setDraft((current) => cloneDraft(current));
    }
  };

  const content = useMemo(() => composeLabelContent(draft), [draft]);
  const batchContents = useMemo(
    () => batch.map(composeLabelContent).filter((row) => row !== null),
    [batch],
  );
  const ready = labelIsReady(draft);

  useEffect(() => {
    if (!active) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (!shouldAddLabelOnReturn(event) || !labelIsReady(draft)) {
        return;
      }
      event.preventDefault();
      addToBatchRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, draft]);
  const standard =
    draft.kind === "fastener" && draft.standardId
      ? standardById(draft.standardId)
      : undefined;
  const sizes =
    draft.kind === "fastener" && standard
      ? sizesForStandard(standard, draft.system)
      : [];
  const pitches =
    draft.kind === "fastener" && standard && draft.size
      ? pitchesForStandard(standard, draft.system, draft.size)
      : [];
  const needsLength = standard?.needsLength ?? true;
  const lengthLabel = draft.kind === "fastener" && draft.system === "imperial"
    ? "Length (in)"
    : "Length (mm)";

  const exportContents =
    batchContents.length > 0 ? batchContents : content ? [content] : [];

  const exportPng = async () => {
    if (exportContents.length === 0) {
      return;
    }
    const blob = await labelsToPngBlob(exportContents);
    const filename = labelExportFilename(exportContents[0]!, exportContents.length);
    downloadBlob(blob, filename);
  };

  useEffect(() => {
    if (!active) {
      return;
    }
    const canExport = exportContents.length > 0;
    onChromeChange({
      canUndo: past.length > 0,
      canRedo: future.length > 0,
      canExport,
      showUnits: false,
      exportFormats: ["png"],
      onUndo: () => {
        setPast((current) => {
          const previous = current[current.length - 1];
          if (!previous) {
            return current;
          }
          setFuture((next) => [{ draft, batch }, ...next]);
          setDraft(previous.draft);
          setBatch(previous.batch);
          setFocusedId(
            previous.batch.some((row) => row.id === previous.draft.id)
              ? previous.draft.id
              : null,
          );
          return current.slice(0, -1);
        });
      },
      onRedo: () => {
        setFuture((current) => {
          const next = current[0];
          if (!next) {
            return current;
          }
          setPast((prev) => [...prev, { draft, batch }]);
          setDraft(next.draft);
          setBatch(next.batch);
          setFocusedId(
            next.batch.some((row) => row.id === next.draft.id)
              ? next.draft.id
              : null,
          );
          return current.slice(1);
        });
      },
      onExport: () => {
        void exportPng();
      },
    });
  }, [
    active,
    batch,
    exportContents.length,
    draft,
    future.length,
    onChromeChange,
    past.length,
    ready,
  ]);

  const settings = draft.settings;

  const patchSettings = (patch: Partial<LabelSettings>) => {
    updateDraft({ ...draft, settings: { ...settings, ...patch } });
  };

  const switchKind = (kind: "fastener" | "item") => {
    if (draft.kind === kind) {
      return;
    }
    const blank = kind === "fastener" ? emptyFastener(settings) : emptyItem(settings);
    updateDraft({ ...blank, id: draft.id });
  };

  const switchSystem = (system: UnitSystem) => {
    if (draft.kind !== "fastener" || draft.system === system) {
      return;
    }
    updateDraft({
      ...draft,
      system,
      size: "",
      pitch: "",
      length: "",
    });
  };

  return (
    <div className="workspace">
      <aside className="dock">
        <section>
          <h2>Labels</h2>
          <button
            type="button"
            className="primary label-add-batch-btn"
            disabled={!ready}
            title="Add to batch (Return)"
            aria-keyshortcuts="Enter"
            onClick={addToBatch}
          >
            Add to batch
            <kbd>Return</kbd>
          </button>
          {editingExisting ? (
            <button
              type="button"
              className="toolbar-btn label-dock-btn label-new-btn"
              onClick={() => startNewLabel()}
            >
              New label
            </button>
          ) : null}
          <button
            type="button"
            className="toolbar-btn label-dock-btn"
            disabled={batch.length === 0}
            onClick={clearBatch}
          >
            Clear batch
          </button>
          <p className="field-hint">
            {editingExisting
              ? "Editing a label in the batch. Add to batch copies it, then starts a new one."
              : "Add this label to the batch to include it in the export."}
          </p>
        </section>

        <section>
          <div className="label-section-head">
            <h2>Product</h2>
            <button
              type="button"
              className="toolbar-btn label-clear"
              onClick={() => {
                const blank =
                  draft.kind === "item" ? emptyItem(settings) : emptyFastener(settings);
                updateDraft({ ...blank, id: draft.id });
              }}
            >
              Clear
            </button>
          </div>
          <span className="field-label">Product type</span>
          <div className="mode-switch" role="radiogroup" aria-label="Product type">
            <button
              type="button"
              role="radio"
              aria-checked={draft.kind === "fastener"}
              className={draft.kind === "fastener" ? "active" : undefined}
              onClick={() => switchKind("fastener")}
            >
              Fastener
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={draft.kind === "item"}
              className={draft.kind === "item" ? "active" : undefined}
              onClick={() => switchKind("item")}
            >
              General item
            </button>
          </div>

          {draft.kind === "fastener" ? (
            <>
              <span className="field-label">System</span>
              <div className="mode-switch" role="radiogroup" aria-label="Unit system">
                <button
                  type="button"
                  role="radio"
                  aria-checked={draft.system === "metric"}
                  className={draft.system === "metric" ? "active" : undefined}
                  onClick={() => switchSystem("metric")}
                >
                  Metric
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={draft.system === "imperial"}
                  className={draft.system === "imperial" ? "active" : undefined}
                  onClick={() => switchSystem("imperial")}
                >
                  Imperial
                </button>
              </div>
              <label className="field">
                <span>Standard</span>
                <StandardPicker
                  value={draft.standardId}
                  onChange={(id) => {
                    const next = standardById(id);
                    updateDraft({
                      ...draft,
                      catalog: next?.catalog ?? draft.catalog,
                      standardId: id,
                      size: "",
                      pitch: "",
                      length: next?.needsLength ? draft.length : "",
                    });
                  }}
                />
              </label>
              <label className="field">
                <span>Note</span>
                <input
                  value={draft.note}
                  autoComplete="off"
                  placeholder="TX20, A2, 8.8..."
                  onChange={(event) =>
                    applyDraft({ ...draft, note: event.target.value }, false)
                  }
                />
              </label>
              <label className="field">
                <span>Thread size</span>
                <span className="field-shell">
                  <select
                    value={draft.size}
                    disabled={!standard}
                    onChange={(event) => {
                      const size = event.target.value;
                      updateDraft({
                        ...draft,
                        size,
                        pitch: defaultPitchForSize(draft.system, size),
                      });
                    }}
                  >
                    <option value="">Select size...</option>
                    {sizes.map((size) => (
                      <option key={size} value={size}>
                        {size}
                      </option>
                    ))}
                  </select>
                </span>
              </label>
              {pitches.length > 0 ? (
                <label className="field">
                  <span>
                    {draft.system === "imperial" ? "Threads per inch" : "Thread pitch"}
                  </span>
                  <span className="field-shell">
                    <select
                      value={draft.pitch}
                      onChange={(event) =>
                        updateDraft({ ...draft, pitch: event.target.value })
                      }
                    >
                      {pitches.map((pitch) => (
                        <option key={pitch} value={pitch}>
                          {pitch}
                        </option>
                      ))}
                    </select>
                  </span>
                </label>
              ) : null}
              {needsLength ? (
                <label className="field">
                  <span>{lengthLabel}</span>
                  <input
                    value={draft.length}
                    autoComplete="off"
                    placeholder={
                      draft.system === "imperial" ? "1/2, 1, 1-1/2..." : "5, 25, 50..."
                    }
                    onChange={(event) =>
                      applyDraft({ ...draft, length: event.target.value }, false)
                    }
                  />
                </label>
              ) : null}
            </>
          ) : (
            <>
              <label className="field">
                <span>Item name</span>
                <input
                  value={draft.title}
                  autoComplete="off"
                  placeholder="Resistors, SD cards..."
                  onChange={(event) =>
                    applyDraft({ ...draft, title: event.target.value }, false)
                  }
                />
              </label>
              <label className="field">
                <span>Note</span>
                <input
                  value={draft.note}
                  autoComplete="off"
                  placeholder="Optional second line"
                  onChange={(event) =>
                    applyDraft({ ...draft, note: event.target.value }, false)
                  }
                />
              </label>
            </>
          )}
          <label className="field">
            <span>QR code</span>
            <input
              value={draft.qr}
              autoComplete="off"
              disabled={!settings.showQr}
              placeholder="Text or URL for QR code"
              onChange={(event) =>
                applyDraft({ ...draft, qr: event.target.value }, false)
              }
            />
          </label>
        </section>

        <section>
          <h2>Label settings</h2>
          {draft.kind === "fastener" ? (
            <FieldToggle
              checked={settings.showStandard}
              label="Standard name"
              onChange={(checked) => patchSettings({ showStandard: checked })}
            />
          ) : null}
          <FieldToggle
            checked={settings.showIcon}
            label={draft.kind === "fastener" ? "Hardware icon" : "Item icon"}
            onChange={(checked) => patchSettings({ showIcon: checked })}
          />
          <FieldToggle
            checked={settings.showQr}
            label="QR code"
            onChange={(checked) => patchSettings({ showQr: checked })}
          />
          <label className="field">
            <span>Label width</span>
            <LengthField
              valueMm={settings.widthMm}
              minMm={MIN_LABEL_WIDTH_MM}
              maxMm={MAX_LABEL_WIDTH_MM}
              unit={lengthUnit}
              onCommitMm={(widthMm) => patchSettings({ widthMm })}
            />
          </label>
          <span className="field-label">Label height</span>
          <div className="mode-switch" role="radiogroup" aria-label="Label height">
            {LABEL_HEIGHTS_MM.map((heightMm) => (
              <button
                key={heightMm}
                type="button"
                role="radio"
                aria-checked={settings.heightMm === heightMm}
                className={settings.heightMm === heightMm ? "active" : undefined}
                onClick={() => patchSettings({ heightMm: heightMm as LabelHeightMm })}
              >
                {heightMm}mm
              </button>
            ))}
          </div>
          <p className="field-hint">
            Default {DEFAULT_LABEL_WIDTH_MM}×12 mm fits a 1-unit Gridfinity label
            ledge and 12 mm tape.
          </p>
        </section>
      </aside>
      <main className="stage label-stage-wrap">
        <section className={editingExisting ? "label-current is-editing" : "label-current"}>
          <div className="label-section-head">
            {editingExisting ? (
              <p className="label-editing-badge">Editing batch label</p>
            ) : (
              <h2>New Label</h2>
            )}
            {editingExisting ? (
              <button
                type="button"
                className="toolbar-btn label-new-btn"
                onClick={() => startNewLabel()}
              >
                New label
              </button>
            ) : null}
          </div>
          {editingExisting ? (
            <p className="label-editing-copy">
              Changes save to this label in the strip. Use New label when you are done.
            </p>
          ) : (
            <p className="label-new-copy">
              Add this label to the batch to include it in the export.
            </p>
          )}
          <div className={editingExisting ? "label-pane is-focused" : "label-pane is-current"}>
            <LabelPreview content={content} />
          </div>
        </section>
        {batch.length > 0 ? (
          <section className="label-batch">
            <div className="label-section-head">
              <h2>Batch</h2>
              <button type="button" className="toolbar-btn" onClick={clearBatch}>
                Clear batch
              </button>
            </div>
            <div className="label-batch-panes">
              {batch.map((entry) => {
                const row = composeLabelContent(entry);
                const focused = entry.id === focusedId;
                return (
                  <div
                    key={entry.id}
                    className={focused ? "label-pane is-focused" : "label-pane"}
                  >
                    {focused ? <span className="label-pane-editing">Editing</span> : null}
                    <button
                      type="button"
                      className="label-pane-hit"
                      aria-pressed={focused}
                      aria-label={`Edit ${row?.title ?? "label"}`}
                      onClick={() => focusBatchItem(entry)}
                    >
                      <LabelPreview content={row} compact />
                    </button>
                    <button
                      type="button"
                      className="label-pane-delete"
                      aria-label={`Delete ${row?.title ?? "label"}`}
                      onClick={() => removeBatchItem(entry.id)}
                    >
                      <TrashIcon />
                    </button>
                  </div>
                );
              })}
            </div>
            {batchContents.length > 1 ? (
              <p className="label-stage-batch-note">
                Export will stitch {batchContents.length} labels into one strip.
              </p>
            ) : null}
          </section>
        ) : null}
      </main>
    </div>
  );
}
