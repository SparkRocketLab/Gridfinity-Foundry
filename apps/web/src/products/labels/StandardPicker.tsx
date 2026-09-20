import { useEffect, useMemo, useRef, useState } from "react";
import { searchStandards, standardById } from "@gridfinity-studio/labels";
import { HardwareGlyph } from "./HardwareIcons";

type StandardPickerProps = {
  value: string | null;
  onChange: (id: string) => void;
};

export function StandardPicker({ value, onChange }: StandardPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const selected = value ? (standardById(value) ?? null) : null;
  const results = useMemo(() => searchStandards(query).slice(0, 200), [query]);

  useEffect(() => {
    if (!open) {
      return;
    }
    inputRef.current?.focus();
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="label-picker" ref={rootRef}>
      <button
        type="button"
        className="label-picker-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          setQuery("");
          setOpen((current) => !current);
        }}
      >
        {selected
          ? selected.catalog === "common"
            ? selected.title
            : selected.description
          : "Select standard or type..."}
      </button>
      {open ? (
        <div className="label-picker-menu">
          <input
            ref={inputRef}
            className="label-picker-search"
            value={query}
            placeholder="Search DIN, ISO, or type..."
            autoComplete="off"
            onChange={(event) => setQuery(event.target.value)}
          />
          <ul className="label-picker-list" role="listbox">
            {results.map((row) => (
              <li key={row.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={row.id === value}
                  onClick={() => {
                    onChange(row.id);
                    setOpen(false);
                  }}
                >
                  <span className="label-picker-copy">
                    <strong>
                      {row.catalog === "common" ? row.title : row.description}
                    </strong>
                    <em>
                      {row.catalog === "common" ? row.description : row.title}
                    </em>
                  </span>
                  <HardwareGlyph kind={row.kind} standardId={row.id} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
