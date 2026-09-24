import { describe, expect, it } from "vitest";
import {
  cadImportKind,
  isLikelyCadFile,
} from "./pickCadFile";

function file(name: string, type = ""): File {
  return new File([new Uint8Array([0])], name, { type });
}

describe("pickCadFile", () => {
  it("accepts stl and step names", () => {
    expect(isLikelyCadFile(file("part.stl"))).toBe(true);
    expect(isLikelyCadFile(file("part.STEP"))).toBe(true);
    expect(isLikelyCadFile(file("part.stp"))).toBe(true);
    expect(isLikelyCadFile(file("photo.jpg", "image/jpeg"))).toBe(false);
  });

  it("resolves import kind from extension", () => {
    expect(cadImportKind(file("a.stl"))).toBe("stl");
    expect(cadImportKind(file("a.step"))).toBe("step");
    expect(cadImportKind(file("a.stp"))).toBe("step");
    expect(cadImportKind(file("a.png"))).toBe(null);
  });
});
