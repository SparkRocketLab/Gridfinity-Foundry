import { describe, expect, it } from "vitest";
import { createEmptyDocument } from "@gridfinity-studio/document";
import { DocumentSession, setTitleCommand } from "./index.js";

describe("DocumentSession", () => {
  it("applies commands and supports undo", () => {
    const session = new DocumentSession(createEmptyDocument({ title: "A" }));
    session.dispatch(setTitleCommand("B"));
    expect(session.Document.meta.title).toBe("B");
    session.undo();
    expect(session.Document.meta.title).toBe("A");
  });
});
