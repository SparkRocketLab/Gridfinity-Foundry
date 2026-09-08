import { describe, expect, it } from "vitest";
import { isHeicFile } from "./decodePhoto";

function file(name: string, type: string): File {
  return new File([new Uint8Array([0, 0, 0, 0])], name, { type });
}

describe("isHeicFile", () => {
  it("detects iPhone HEIC names and mime types", () => {
    expect(isHeicFile(file("IMG_1234.HEIC", "image/heic"))).toBe(true);
    expect(isHeicFile(file("photo.heif", ""))).toBe(true);
    expect(isHeicFile(file("scan.HIEC", "application/octet-stream"))).toBe(true);
    expect(isHeicFile(file("shot.heics", "image/heic-sequence"))).toBe(true);
  });

  it("rejects normal camera jpegs", () => {
    expect(isHeicFile(file("tool.jpg", "image/jpeg"))).toBe(false);
    expect(isHeicFile(file("tool.png", "image/png"))).toBe(false);
  });
});
