import type { StudioDocument } from "@gridfinity-studio/document";

export type Command = {
  id: string;
  type: string;
  label: string;
  apply: (doc: StudioDocument) => StudioDocument;
  invert: (doc: StudioDocument) => StudioDocument;
};
