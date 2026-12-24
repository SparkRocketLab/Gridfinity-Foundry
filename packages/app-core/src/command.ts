import type { StudioDocument } from "@gridfinity-studio/document";

export type Command = {
  id: string;
  type: string;
  label: string;
  apply: (doc: StudioDocument) => StudioDocument;
  /** Optional. DocumentSession replaces this with a pre-apply snapshot. */
  invert?: (doc: StudioDocument) => StudioDocument;
};

/** Stable slot so consecutive edits of the same fields can coalesce. */
export function commandPatchSlot(
  options: Record<string, unknown>,
  omit: string[] = ["id"],
): string {
  return (
    Object.keys(options)
      .filter((key) => !omit.includes(key) && options[key] !== undefined)
      .sort()
      .join("-") || "patch"
  );
}
