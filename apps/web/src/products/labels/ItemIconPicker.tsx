import { useMemo, useRef, useState } from "react";
import type { ItemDraft, ItemIconMode } from "@gridfinity-studio/labels";
import {
  itemIconHref,
  libraryIconDataUrl,
  readIconUpload,
  searchLibraryIcons,
} from "./itemIcons";

type ItemIconPickerProps = {
  draft: ItemDraft;
  onChange: (patch: Partial<ItemDraft>) => void;
};

export function ItemIconPicker({ draft, onChange }: ItemIconPickerProps) {
  const [query, setQuery] = useState("");
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const icons = useMemo(() => searchLibraryIcons(query), [query]);
  const previewHref = itemIconHref(draft);

  const setMode = (iconMode: ItemIconMode) => {
    setUploadError(null);
    onChange({ iconMode });
  };

  return (
    <div className="item-icon-picker">
      <span className="field-label">Icon source</span>
      <div className="mode-switch" role="radiogroup" aria-label="Icon source">
        <button
          type="button"
          role="radio"
          aria-checked={draft.iconMode === "library"}
          className={draft.iconMode === "library" ? "active" : undefined}
          onClick={() => setMode("library")}
        >
          Search
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={draft.iconMode === "upload"}
          className={draft.iconMode === "upload" ? "active" : undefined}
          onClick={() => setMode("upload")}
        >
          Upload
        </button>
      </div>

      <div className="item-icon-preview-row">
        <img className="item-icon-preview" src={previewHref} alt="" />
        <span className="field-hint">
          {draft.iconMode === "library"
            ? draft.libraryIcon || "package"
            : draft.uploadIconDataUrl
              ? "Custom upload"
              : "No file yet — using default"}
        </span>
      </div>

      {draft.iconMode === "library" ? (
        <>
          <label className="field">
            <span>Search icons</span>
            <input
              value={query}
              autoComplete="off"
              placeholder="package, wrench, cpu..."
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <div className="item-icon-grid" role="listbox" aria-label="Icon results">
            {icons.map((name) => {
              const src = libraryIconDataUrl(name);
              if (!src) {
                return null;
              }
              const selected = draft.libraryIcon === name;
              return (
                <button
                  key={name}
                  type="button"
                  role="option"
                  title={name}
                  aria-label={name}
                  aria-selected={selected}
                  className={selected ? "is-selected" : undefined}
                  onClick={() => onChange({ libraryIcon: name })}
                >
                  <img src={src} alt="" draggable={false} />
                </button>
              );
            })}
            {icons.length === 0 ? (
              <p className="field-hint item-icon-empty">No icons match that search.</p>
            ) : null}
          </div>
        </>
      ) : (
        <div className="item-icon-upload">
          <input
            ref={fileRef}
            type="file"
            accept="image/svg+xml,image/png,image/jpeg,image/webp"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) {
                return;
              }
              void readIconUpload(file)
                .then((dataUrl) => {
                  setUploadError(null);
                  onChange({ uploadIconDataUrl: dataUrl, iconMode: "upload" });
                })
                .catch((error: unknown) => {
                  setUploadError(
                    error instanceof Error ? error.message : "Upload failed.",
                  );
                });
            }}
          />
          <button
            type="button"
            className="label-dock-btn"
            onClick={() => fileRef.current?.click()}
          >
            Choose image…
          </button>
          {draft.uploadIconDataUrl ? (
            <button
              type="button"
              className="label-dock-btn"
              onClick={() => {
                setUploadError(null);
                onChange({ uploadIconDataUrl: "" });
              }}
            >
              Clear upload
            </button>
          ) : null}
          <p className="field-callout" role="note">
            SVG, PNG, JPEG, or WebP up to 1.5 MB.
          </p>
          {uploadError ? <p className="field-error">{uploadError}</p> : null}
        </div>
      )}
    </div>
  );
}
