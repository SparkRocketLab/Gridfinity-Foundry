import { useEffect, useRef, useState } from "react";
import { finalizeNumericValue, liveNumericValue } from "../draftNumber";
import {
  displayToMm,
  lengthBound,
  lengthLabel,
  lengthStep,
  mmToDisplay,
  type LengthUnit,
} from "../units";

type NumericFieldProps = {
  value: number;
  min: number;
  max: number;
  step?: number;
  disabled?: boolean;
  onCommit: (value: number) => void;
};

export function NumericField({
  value,
  min,
  max,
  step,
  disabled,
  onCommit,
}: NumericFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<string | null>(null);

  useEffect(() => {
    if (draft === null || document.activeElement === inputRef.current) {
      return;
    }
    setDraft(null);
  }, [value, draft]);

  const commit = (raw: string) => {
    onCommit(finalizeNumericValue(raw, min, max, value));
    setDraft(null);
  };

  return (
    <input
      ref={inputRef}
      type="number"
      disabled={disabled}
      min={draft !== null && liveNumericValue(draft, min, max) === undefined ? undefined : min}
      max={max}
      step={step}
      value={draft !== null ? draft : value}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        const live = liveNumericValue(raw, min, max);
        if (live !== undefined) {
          onCommit(live);
        }
      }}
      onBlur={() => {
        if (draft !== null) {
          commit(draft);
        }
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.currentTarget.blur();
        }
      }}
    />
  );
}

type LengthFieldProps = {
  valueMm: number;
  minMm: number;
  maxMm: number;
  stepMm?: number;
  unit: LengthUnit;
  onCommitMm: (mm: number) => void;
};

export function LengthField({
  valueMm,
  minMm,
  maxMm,
  stepMm = 0.1,
  unit,
  onCommitMm,
}: LengthFieldProps) {
  return (
    <span className="field-shell">
      <NumericField
        min={lengthBound(minMm, unit)}
        max={lengthBound(maxMm, unit)}
        step={lengthStep(unit, stepMm)}
        value={mmToDisplay(valueMm, unit)}
        onCommit={(display) => onCommitMm(displayToMm(display, unit))}
      />
      <span className="field-suffix">{lengthLabel(unit)}</span>
    </span>
  );
}
