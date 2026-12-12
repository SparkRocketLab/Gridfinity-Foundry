import { useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_LABEL_WIDTH_MM,
  LABEL_HEIGHTS_MM,
  LABEL_PLATE_UNITS,
  LABEL_WIDTH_UNITS,
  MAX_LABEL_WIDTH_MM,
  MIN_LABEL_WIDTH_MM,
  composeLabelContent,
  coerceStandardLine,
  defaultItemIconFields,
  defaultLabelSettings,
  defaultPitchForSize,
  defaultResistorFields,
  labelExportFilename,
  labelIsReady,
  labelPlateSizeFromSettings,
  labelWidthForUnits,
  labelWidthUnitsForMm,
  pitchesForStandard,
  sizesForStandard,
  standardById,
  type FastenerDraft,
  type ItemDraft,
  type LabelContent,
  type LabelDraft,
  type LabelHeightMm,
  type LabelMedia,
  type LabelPlateUnits,
  type LabelSettings,
  type LabelWidthUnits,
  type ResistorDraft,
  type StandardLine,
  type UnitSystem,
} from "@gridfinity-studio/labels";
import { LABEL_PLATE_TEXT_MIN_MM } from "@gridfinity-studio/geometry";
import { LengthField } from "../../studio/DraftNumericField";
import { FieldToggle } from "../../studio/DockControls";
import { triggerBrowserDownload } from "../../studio/ExportDialog";
import { LucideIcon } from "../../studio/LucideIcon";
import type { ProductWorkspaceProps } from "../../studio/types";
import { useDesignSave } from "../../persist/useDesignSave";
import { LIBRARY_SCHEMA_VERSION } from "../../persist/projectStore";
import { ItemIconPicker } from "./ItemIconPicker";
import { LabelPreview } from "./LabelPreview";
import { ResistorFields } from "./ResistorFields";
import { StandardPicker } from "./StandardPicker";
import { itemIconHref } from "./itemIcons";
import { shouldAddLabelOnReturn } from "./labelsHotkeys";
import { labelsToStlExport } from "./labelPlateExport";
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
    ...defaultItemIconFields(),
    settings,
  };
}

function emptyResistor(
  settings: LabelSettings = defaultLabelSettings(),
): ResistorDraft {
  return {
    id: newId(),
    kind: "resistor",
    ...defaultResistorFields("smd"),
    note: "",
    qr: "",
    settings,
  };
}

function blankDraft(
  kind: LabelDraft["kind"],
  settings: LabelSettings,
): LabelDraft {
  if (kind === "fastener") {
    return emptyFastener(settings);
  }
  if (kind === "resistor") {
    return emptyResistor(settings);
  }
  return emptyItem(settings);
}

function cloneDraft(draft: LabelDraft): LabelDraft {
  return {
    ...draft,
    id: newId(),
    settings: { ...draft.settings },
  };
}

function composeViewContent(draft: LabelDraft): LabelContent | null {
  const content = composeLabelContent(draft);
  if (!content || draft.kind !== "item" || !content.icon) {
    return content;
  }
  return {
    ...content,
    iconHref: itemIconHref(draft),
  };
}

function downloadBlob(blob: Blob, filename: string, mimeType = "image/png"): void {
  void blob.arrayBuffer().then((buffer) => {
    triggerBrowserDownload({
      bytes: new Uint8Array(buffer),
      mimeType,
      filename,
    });
  });
}


export function LabelsWorkspace({
  lengthUnit,
  onChromeChange,
  active,
  saved,
  onSaveError,
}: ProductWorkspaceProps) {
  const [title, setTitle] = useState(saved?.project.title ?? "Labels");
  const [draft, setDraft] = useState<LabelDraft>(
    () => saved?.project.labels?.draft ?? emptyFastener(),
  );
  const [batch, setBatch] = useState<LabelDraft[]>(
    () => saved?.project.labels?.batch ?? [],
  );
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const editingExisting = Boolean(focusedId);
  const [forceCustomWidth, setForceCustomWidth] = useState(false);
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
    setForceCustomWidth(labelWidthUnitsForMm(entry.settings.widthMm) === null);
  };

  const startNewLabel = (from: LabelDraft = draft) => {
    snapshot();
    setFocusedId(null);
    setDraft(cloneDraft(from));
    setForceCustomWidth(labelWidthUnitsForMm(from.settings.widthMm) === null);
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

  const content = useMemo(() => composeViewContent(draft), [draft]);
  const batchContents = useMemo(
    () => batch.map(composeViewContent).filter((row) => row !== null),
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
  const exportMedia: LabelMedia =
    exportContents[0]?.media === "plate" ? "plate" : "tape";

  const exportLabels = async () => {
    if (exportContents.length === 0) {
      return;
    }
    if (exportMedia === "plate") {
      const result = await labelsToStlExport(exportContents);
      triggerBrowserDownload({
        bytes: result.bytes,
        mimeType: result.mimeType,
        filename: result.filename,
      });
      return;
    }
    const blob = await labelsToPngBlob(exportContents);
    const filename = labelExportFilename(
      exportContents[0]!,
      exportContents.length,
    );
    downloadBlob(blob, filename);
  };

  const saveDesign = useDesignSave({
    initial: saved
      ? { id: saved.project.id, title: saved.project.title }
      : null,
    buildProject: (id, nextTitle) => ({
      id,
      librarySchemaVersion: LIBRARY_SCHEMA_VERSION,
      product: "labels",
      title: nextTitle,
      updatedAt: new Date().toISOString(),
      labels: { draft, batch },
    }),
    onError: onSaveError,
  });

  useEffect(() => {
    if (!active) {
      return;
    }
    const canExport = exportContents.length > 0;
    onChromeChange({
      canUndo: past.length > 0,
      canRedo: future.length > 0,
      projectTitle: title,
      onSaveDesign: async (next) => {
        const stored = await saveDesign(next);
        if (stored) {
          setTitle(stored.title);
        }
      },
      canExport,
      showUnits: false,
      exportFormats: [exportMedia === "plate" ? "stl" : "png"],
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
        void exportLabels();
      },
    });
  }, [
    active,
    batch,
    exportContents.length,
    exportMedia,
    draft,
    future.length,
    onChromeChange,
    past.length,
    ready,
    saveDesign,
    title,
  ]);

  const settings = draft.settings;
  const widthUnits = labelWidthUnitsForMm(settings.widthMm);
  const customWidthSelected = forceCustomWidth || widthUnits === null;
  const plateSize = labelPlateSizeFromSettings(settings);
  const plateCustomLength = settings.plateLabelLengthMm > 0;

  const patchSettings = (patch: Partial<LabelSettings>) => {
    updateDraft({ ...draft, settings: { ...settings, ...patch } });
  };

  const setWidthUnits = (units: LabelWidthUnits) => {
    setForceCustomWidth(false);
    patchSettings({ widthMm: labelWidthForUnits(units) });
  };

  const switchKind = (kind: LabelDraft["kind"]) => {
    if (draft.kind === kind) {
      return;
    }
    const blank = blankDraft(kind, settings);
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
          <p className="field-callout" role="note">
            {editingExisting
              ? "Editing a label in the batch. Add to batch copies it, then starts a new one."
              : "Add this label to the batch to include it in the export."}
          </p>
        </section>

        <section>
          <div className="label-section-head">
            <h2>Item</h2>
            <button
              type="button"
              className="toolbar-btn label-clear"
              onClick={() => {
                updateDraft({ ...blankDraft(draft.kind, settings), id: draft.id });
              }}
            >
              Clear
            </button>
          </div>
          <span className="field-label">Item type</span>
          <div className="mode-switch" role="radiogroup" aria-label="Item type">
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
              aria-checked={draft.kind === "resistor"}
              className={draft.kind === "resistor" ? "active" : undefined}
              onClick={() => switchKind("resistor")}
            >
              Resistor
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={draft.kind === "item"}
              className={draft.kind === "item" ? "active" : undefined}
              onClick={() => switchKind("item")}
            >
              General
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
                      settings: next
                        ? {
                            ...draft.settings,
                            standardLine: coerceStandardLine(
                              next,
                              draft.settings.standardLine,
                            ),
                          }
                        : draft.settings,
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
          ) : draft.kind === "resistor" ? (
            <ResistorFields
              draft={draft}
              onChange={(next, record) => applyDraft(next, record)}
            />
          ) : (
            <>
              <label className="field">
                <span>Item name</span>
                <input
                  value={draft.title}
                  autoComplete="off"
                  placeholder="SD cards, inserts..."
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
        </section>

        <section>
          <h2>Label settings</h2>
          {draft.kind === "fastener" ? (
            <>
              <span className="field-label">Standard on label</span>
              <div className="mode-switch" role="radiogroup" aria-label="Standard on label">
                {(
                  [
                    ["din", "DIN"],
                    ["iso", "ISO"],
                    ["name", "Name"],
                    ["none", "Off"],
                  ] as Array<[StandardLine, string]>
                ).map(([line, label]) => {
                  const available =
                    line === "none" ||
                    line === "name" ||
                    !standard ||
                    (line === "din" ? Boolean(standard.din) : Boolean(standard.iso));
                  return (
                    <button
                      key={line}
                      type="button"
                      role="radio"
                      aria-checked={settings.standardLine === line}
                      disabled={!available}
                      className={settings.standardLine === line ? "active" : undefined}
                      onClick={() => patchSettings({ standardLine: line })}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </>
          ) : null}
          {settings.media === "tape" ? (
            <FieldToggle
              checked={settings.showIcon}
              label={
                draft.kind === "fastener"
                  ? "Hardware icon"
                  : draft.kind === "resistor"
                    ? "Resistor icon"
                    : "Item icon"
              }
              onChange={(checked) => patchSettings({ showIcon: checked })}
            />
          ) : null}
          {draft.kind === "item" &&
          settings.media === "tape" &&
          settings.showIcon ? (
            <ItemIconPicker
              draft={draft}
              onChange={(patch) => applyDraft({ ...draft, ...patch }, false)}
            />
          ) : null}
          <FieldToggle
            checked={settings.showQr}
            label="QR code"
            onChange={(checked) => patchSettings({ showQr: checked })}
          />
          {settings.showQr ? (
            <label className="field">
              <span>QR text</span>
              <input
                value={draft.qr}
                autoComplete="off"
                placeholder="Text or URL for QR code"
                onChange={(event) =>
                  applyDraft({ ...draft, qr: event.target.value }, false)
                }
              />
            </label>
          ) : null}
          <span className="field-label">Media</span>
          <div className="mode-switch" role="radiogroup" aria-label="Label media">
            <button
              type="button"
              role="radio"
              aria-checked={settings.media === "tape"}
              className={settings.media === "tape" ? "active" : undefined}
              onClick={() => patchSettings({ media: "tape" })}
            >
              Tape PNG
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={settings.media === "plate"}
              className={settings.media === "plate" ? "active" : undefined}
              onClick={() => patchSettings({ media: "plate" })}
            >
              3D plate
            </button>
          </div>
          {settings.media === "plate" ? (
            <>
              <span className="field-label">Bin units along wall</span>
              <div
                className="mode-switch"
                role="radiogroup"
                aria-label="Bin units along label wall"
              >
                {LABEL_PLATE_UNITS.map((units) => (
                  <button
                    key={units}
                    type="button"
                    role="radio"
                    aria-checked={settings.plateUnitsAlong === units}
                    className={
                      settings.plateUnitsAlong === units ? "active" : undefined
                    }
                    onClick={() =>
                      patchSettings({
                        plateUnitsAlong: units as LabelPlateUnits,
                      })
                    }
                  >
                    {units}u
                  </button>
                ))}
              </div>
              <label className="field">
                <span>Dividers along wall</span>
                <input
                  type="number"
                  min={1}
                  max={12}
                  step={1}
                  value={settings.plateCompartmentsAlong}
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    if (!Number.isFinite(value)) {
                      return;
                    }
                    patchSettings({
                      plateCompartmentsAlong: Math.max(
                        1,
                        Math.min(12, Math.round(value)),
                      ),
                    });
                  }}
                />
              </label>
              <span className="field-label">Plate length</span>
              <div
                className="mode-switch"
                role="radiogroup"
                aria-label="Plate length"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={!plateCustomLength}
                  className={!plateCustomLength ? "active" : undefined}
                  onClick={() => patchSettings({ plateLabelLengthMm: 0 })}
                >
                  Full compartment
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={plateCustomLength}
                  className={plateCustomLength ? "active" : undefined}
                  onClick={() =>
                    patchSettings({
                      plateLabelLengthMm:
                        settings.plateLabelLengthMm > 0
                          ? settings.plateLabelLengthMm
                          : Math.round(plateSize.compartmentSpanMm * 10) / 10,
                    })
                  }
                >
                  Custom
                </button>
              </div>
              {plateCustomLength ? (
                <label className="field">
                  <span>Custom length</span>
                  <LengthField
                    valueMm={settings.plateLabelLengthMm}
                    minMm={8}
                    maxMm={plateSize.compartmentSpanMm}
                    unit={lengthUnit}
                    onCommitMm={(plateLabelLengthMm) =>
                      patchSettings({ plateLabelLengthMm })
                    }
                  />
                </label>
              ) : null}
              <p className="field-callout" role="note">
                Plate{" "}
                {plateSize.alongMm.toFixed(1)} × {plateSize.depthMm.toFixed(1)} ×{" "}
                {plateSize.thicknessMm.toFixed(1)} mm
                {settings.plateCompartmentsAlong > 1
                  ? ` · one of ${settings.plateCompartmentsAlong} compartments`
                  : ""}
                {" · "}R{plateSize.cornerRadiusMm.toFixed(1)}. Overpass letters ≥
                {LABEL_PLATE_TEXT_MIN_MM} mm (same as cutout text) for a 0.4 mm
                nozzle.
              </p>
            </>
          ) : (
            <>
              <span className="field-label">Label width</span>
              <div className="mode-switch" role="radiogroup" aria-label="Label width">
                {LABEL_WIDTH_UNITS.map((units) => (
                  <button
                    key={units}
                    type="button"
                    role="radio"
                    aria-checked={!customWidthSelected && widthUnits === units}
                    className={
                      !customWidthSelected && widthUnits === units
                        ? "active"
                        : undefined
                    }
                    onClick={() => setWidthUnits(units)}
                  >
                    {units}u
                  </button>
                ))}
                <button
                  type="button"
                  role="radio"
                  aria-checked={customWidthSelected}
                  className={customWidthSelected ? "active" : undefined}
                  onClick={() => setForceCustomWidth(true)}
                >
                  Custom
                </button>
              </div>
              {customWidthSelected ? (
                <label className="field">
                  <span>Custom width</span>
                  <LengthField
                    valueMm={settings.widthMm}
                    minMm={MIN_LABEL_WIDTH_MM}
                    maxMm={MAX_LABEL_WIDTH_MM}
                    unit={lengthUnit}
                    onCommitMm={(widthMm) => patchSettings({ widthMm })}
                  />
                </label>
              ) : null}
              <span className="field-label">Label height</span>
              <div className="mode-switch" role="radiogroup" aria-label="Label height">
                {LABEL_HEIGHTS_MM.map((heightMm) => (
                  <button
                    key={heightMm}
                    type="button"
                    role="radio"
                    aria-checked={settings.heightMm === heightMm}
                    className={
                      settings.heightMm === heightMm ? "active" : undefined
                    }
                    onClick={() =>
                      patchSettings({ heightMm: heightMm as LabelHeightMm })
                    }
                  >
                    {heightMm}mm
                  </button>
                ))}
              </div>
              <p className="field-callout" role="note">
                {customWidthSelected
                  ? `Enter ${MIN_LABEL_WIDTH_MM}–${MAX_LABEL_WIDTH_MM} mm. 1u is ${DEFAULT_LABEL_WIDTH_MM} mm on a Gridfinity label ledge.`
                  : `${widthUnits}u = ${settings.widthMm} mm (1u = ${DEFAULT_LABEL_WIDTH_MM} mm ledge). Height matches 9 mm or 12 mm tape.`}
              </p>
            </>
          )}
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
            <p className="field-callout" role="note">
              Changes save to this label in the strip. Use New label when you are done.
            </p>
          ) : (
            <p className="field-callout" role="note">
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
                      <LucideIcon name="trash" />
                    </button>
                  </div>
                );
              })}
            </div>
            {batchContents.length > 1 ? (
              <p className="field-callout" role="note">
                {exportMedia === "plate"
                  ? `Export will download ${batchContents.length} STL plates (zipped).`
                  : `Export will stitch ${batchContents.length} labels into one strip.`}
              </p>
            ) : null}
          </section>
        ) : null}
      </main>
    </div>
  );
}
