import type { StudioDocument } from "@gridfinity-studio/document";
import { createEmptyDocument } from "@gridfinity-studio/document";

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
