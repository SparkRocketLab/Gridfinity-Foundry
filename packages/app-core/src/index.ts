import type { Feature, StudioDocument } from "@gridfinity-studio/document";
import { createEmptyDocument } from "@gridfinity-studio/document";
import {
  buildBaseplateFeature,
  clampGridSizeMm,
  clampUnitCount,
} from "@gridfinity-studio/gridfinity";

export type Command = {
  id: string;
  type: string;
  label: string;
  apply: (doc: StudioDocument) => StudioDocument;
  invert: (doc: StudioDocument) => StudioDocument;
};

export class DocumentSession {
  private document: StudioDocument;
  private undoStack: Command[] = [];
  private redoStack: Command[] = [];

  constructor(document: StudioDocument = createEmptyDocument()) {
    this.document = document;
  }

  get Document(): StudioDocument {
    return this.document;
  }

  get CanUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get CanRedo(): boolean {
    return this.redoStack.length > 0;
  }

  dispatch(command: Command): StudioDocument {
    const before = this.document;
    this.document = command.apply(before);
    this.undoStack.push({
      ...command,
      invert: () => before,
      apply: command.apply,
    });
    this.redoStack = [];
    this.document = {
      ...this.document,
      meta: {
        ...this.document.meta,
        updatedAt: new Date().toISOString(),
      },
    };
    return this.document;
  }

  undo(): StudioDocument {
    const command = this.undoStack.pop();
    if (!command) {
      return this.document;
    }
    const current = this.document;
    this.document = command.invert(current);
    this.redoStack.push(command);
    return this.document;
  }

  redo(): StudioDocument {
    const command = this.redoStack.pop();
    if (!command) {
      return this.document;
    }
    this.document = command.apply(this.document);
    this.undoStack.push(command);
    return this.document;
  }
}

export function setTitleCommand(title: string): Command {
  return {
    id: `set-title-${Date.now()}`,
    type: "SetTitle",
    label: `Rename to "${title}"`,
    apply: (doc) => ({
      ...doc,
      meta: { ...doc.meta, title },
    }),
    invert: (doc) => doc,
  };
}

export function setGridSizeCommand(gridSizeMm: number): Command {
  const next = clampGridSizeMm(gridSizeMm);
  return {
    id: `set-grid-size-${Date.now()}`,
    type: "SetGridSize",
    label: `Set grid size to ${next} mm`,
    apply: (doc) => ({
      ...doc,
      gridfinity: {
        ...doc.gridfinity,
        gridSizeMm: next,
      },
    }),
    invert: (doc) => doc,
  };
}

export type UpsertBaseplateOptions = {
  unitsX: number;
  unitsY: number;
  magnets?: boolean;
  id?: string;
};

export function upsertBaseplateCommand(
  options: UpsertBaseplateOptions,
): Command {
  const unitsX = clampUnitCount(options.unitsX);
  const unitsY = clampUnitCount(options.unitsY);
  const magnets = options.magnets ?? false;

  return {
    id: `upsert-baseplate-${Date.now()}`,
    type: "UpsertBaseplate",
    label: `Baseplate ${unitsX}×${unitsY}`,
    apply: (doc) => {
      const existing = doc.features.find((f) => f.kind === "baseplate");
      const feature = buildBaseplateFeature({
        unitsX,
        unitsY,
        magnets,
        id: options.id ?? existing?.id ?? "baseplate",
      });
      const features: Feature[] = [
        ...doc.features.filter((f) => f.kind !== "baseplate"),
        feature,
      ];
      return { ...doc, features };
    },
    invert: (doc) => doc,
  };
}

export type ConfigureBaseplateOptions = {
  gridSizeMm: number;
  unitsX: number;
  unitsY: number;
  magnets?: boolean;
  id?: string;
};

/** Single undoable update for grid pitch + baseplate size. */
export function configureBaseplateCommand(
  options: ConfigureBaseplateOptions,
): Command {
  const gridSizeMm = clampGridSizeMm(options.gridSizeMm);
  const unitsX = clampUnitCount(options.unitsX);
  const unitsY = clampUnitCount(options.unitsY);
  const magnets = options.magnets ?? false;

  return {
    id: `configure-baseplate-${Date.now()}`,
    type: "ConfigureBaseplate",
    label: `Baseplate ${unitsX}×${unitsY} @ ${gridSizeMm}mm`,
    apply: (doc) => {
      const existing = doc.features.find((f) => f.kind === "baseplate");
      const feature = buildBaseplateFeature({
        unitsX,
        unitsY,
        magnets,
        id: options.id ?? existing?.id ?? "baseplate",
      });
      return {
        ...doc,
        gridfinity: {
          ...doc.gridfinity,
          gridSizeMm,
        },
        features: [
          ...doc.features.filter((f) => f.kind !== "baseplate"),
          feature,
        ],
      };
    },
    invert: (doc) => doc,
  };
}
