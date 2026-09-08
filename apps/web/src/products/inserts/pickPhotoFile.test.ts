import { describe, expect, it } from "vitest";
import {
  PHOTO_UPLOAD_ACCEPT,
  configurePhotoFileInput,
  isLikelyPhotoFile,
  photoInputShouldOmitAccept,
} from "./pickPhotoFile";

function file(name: string, type: string): File {
  return new File([new Uint8Array([0, 0, 0, 0])], name, { type });
}

function fakeFileInput(initial: { capture?: string; accept?: string } = {}): HTMLInputElement {
  const attrs: Record<string, string> = {};
  if (initial.capture !== undefined) {
    attrs.capture = initial.capture;
  }
  if (initial.accept !== undefined) {
    attrs.accept = initial.accept;
  }
  return {
    get accept() {
      return attrs.accept ?? "";
    },
    hasAttribute(name: string) {
      return Object.prototype.hasOwnProperty.call(attrs, name);
    },
    setAttribute(name: string, value: string) {
      attrs[name] = value;
    },
    removeAttribute(name: string) {
      delete attrs[name];
    },
  } as HTMLInputElement;
}

describe("PHOTO_UPLOAD_ACCEPT", () => {
  it("lists photo files without the image/* camera shortcut", () => {
    expect(PHOTO_UPLOAD_ACCEPT).toContain(".jpg");
    expect(PHOTO_UPLOAD_ACCEPT).toContain(".png");
    expect(PHOTO_UPLOAD_ACCEPT).toContain(".heic");
    expect(PHOTO_UPLOAD_ACCEPT.includes("image/*")).toBe(false);
    expect(PHOTO_UPLOAD_ACCEPT.includes("capture")).toBe(false);
  });
});

describe("photoInputShouldOmitAccept", () => {
  it("omits accept on iPhone and Android so the OS does not offer the camera", () => {
    expect(
      photoInputShouldOmitAccept(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15",
        0,
      ),
    ).toBe(true);
    expect(
      photoInputShouldOmitAccept(
        "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/128.0.0.0",
        0,
      ),
    ).toBe(true);
  });

  it("omits accept on iPadOS which reports as Macintosh", () => {
    expect(
      photoInputShouldOmitAccept(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15",
        5,
      ),
    ).toBe(true);
  });

  it("keeps a file-type filter on desktop browsers", () => {
    expect(
      photoInputShouldOmitAccept(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/128.0.0.0",
        0,
      ),
    ).toBe(false);
  });
});

describe("configurePhotoFileInput", () => {
  it("never sets capture and drops accept on phones", () => {
    const input = fakeFileInput({ capture: "environment", accept: "image/*" });
    configurePhotoFileInput(input, true);
    expect(input.hasAttribute("capture")).toBe(false);
    expect(input.hasAttribute("accept")).toBe(false);
  });

  it("uses extension filters on desktop and strips capture", () => {
    const input = fakeFileInput({ capture: "user" });
    configurePhotoFileInput(input, false);
    expect(input.hasAttribute("capture")).toBe(false);
    expect(input.accept).toBe(PHOTO_UPLOAD_ACCEPT);
  });
});

describe("isLikelyPhotoFile", () => {
  it("accepts common photo types and names", () => {
    expect(isLikelyPhotoFile(file("tool.jpg", "image/jpeg"))).toBe(true);
    expect(isLikelyPhotoFile(file("tool.PNG", ""))).toBe(true);
    expect(isLikelyPhotoFile(file("IMG_1.HEIC", "image/heic"))).toBe(true);
  });

  it("rejects non-image uploads", () => {
    expect(isLikelyPhotoFile(file("notes.pdf", "application/pdf"))).toBe(false);
    expect(isLikelyPhotoFile(file("model.stl", ""))).toBe(false);
  });
});
