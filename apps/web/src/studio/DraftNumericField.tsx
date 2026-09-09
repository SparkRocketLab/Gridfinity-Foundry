import { useState } from "react";
import { finalizeNumericValue, liveNumericValue } from "../draftNumber";

type NumericFieldProps = {
  value: number;
  min: number;
  max: number;
  step?: number;
  onCommit: (value: number) => void;
};

export function NumericField({
  value,
  min,
  max,
  step,
  onCommit,
}: NumericFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);

  const commit = (raw: string) => {
    onCommit(finalizeNumericValue(raw, min, max, value));
    setDraft(null);
  };

  return (
    <input
      type="number"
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
