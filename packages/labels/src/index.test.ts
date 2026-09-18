import { describe, expect, it } from "vitest";
import {
  FASTENER_STANDARDS,
  defaultPitchForSize,
  formatFastenerTitle,
  formatImperialLength,
  labelExportFilename,
  labelIsReady,
  pitchesForSize,
  searchStandards,
  sizesForSeries,
  standardById,
  composeLabelContent,
} from "./index.js";
import type { LabelDraft } from "./index.js";

const settings = {
  showStandard: true,
  showIcon: true,
  showQr: false,
  widthMm: 35,
  heightMm: 12 as const,
};

function fastenerDraft(
  patch: Partial<Extract<LabelDraft, { kind: "fastener" }>> = {},
): LabelDraft {
  return {
    id: "label-1",
    kind: "fastener",
    system: "metric",
    standardId: "iso-4762",
    size: "M3",
    pitch: "0.5",
    length: "20",
    note: "A2",
    qr: "",
    settings,
    ...patch,
  };
}

describe("catalog", () => {
  it("includes common workshop standards with unique ids", () => {
    const ids = FASTENER_STANDARDS.map((row) => row.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(standardById("iso-4762")?.kind).toBe("socket");
    expect(standardById("iso-4762")?.designation).toBe("DIN 912");
    expect(standardById("iso-4762")?.title).toBe("DIN 912 / ISO 4762");
    expect(standardById("din-913")?.title).toBe("DIN 913 / ISO 4026");
    expect(standardById("iso-4032")?.needsLength).toBe(false);
    expect(standardById("iso-7089")?.kind).toBe("washer");
    expect(standardById("din-315")?.needsLength).toBe(false);
    expect(standardById("din-7997")?.series).toBe("wood");
    expect(FASTENER_STANDARDS.length).toBeGreaterThan(120);
  });
});

describe("searchStandards", () => {
  it("finds a standard by number, alias, or description words", () => {
    const byNumber = searchStandards("4762");
    expect(byNumber.some((row) => row.id === "iso-4762")).toBe(true);

    const byAlias = searchStandards("912");
    expect(byAlias.some((row) => row.id === "iso-4762")).toBe(true);

    const byWord = searchStandards("countersunk");
    expect(byWord.some((row) => /countersunk/i.test(row.description))).toBe(true);
  });

  it("expands workshop slang and tolerates small typos", () => {
    const allen = searchStandards("allen");
    expect(allen.some((row) => row.kind === "socket")).toBe(true);

    const torx = searchStandards("torx");
    expect(torx.some((row) => /hexalobular/i.test(row.description))).toBe(true);

    const typo = searchStandards("philips");
    expect(typo.some((row) => /cross/i.test(row.description))).toBe(true);
  });
});

describe("thread tables", () => {
  it("returns metric machine sizes and the coarse pitch by default", () => {
    expect(sizesForSeries("metric", "metric")).toContain("M3");
    expect(defaultPitchForSize("metric", "M3")).toBe("0.5");
    expect(pitchesForSize("metric", "M8")).toEqual(["1.25", "1", "0.75"]);
  });

  it("returns imperial machine sizes with TPI pitches", () => {
    expect(sizesForSeries("metric", "imperial")).toContain("#8");
    expect(sizesForSeries("metric", "imperial")).toContain("1/4");
    expect(defaultPitchForSize("imperial", "#8")).toBe("32");
    expect(pitchesForSize("imperial", "1/4")).toEqual(["20", "28"]);
  });

  it("returns tapping and wood series sizes", () => {
    expect(sizesForSeries("tapping", "metric")).toContain("ST3.5");
    expect(sizesForSeries("wood", "imperial")).toContain("#10");
  });
});

describe("formatFastenerTitle", () => {
  it("omits coarse metric pitch and includes length for screws", () => {
    expect(
      formatFastenerTitle({
        system: "metric",
        size: "M3",
        pitch: "0.5",
        length: "20",
        needsLength: true,
      }),
    ).toBe("M3 × 20mm");
  });

  it("includes fine metric pitch", () => {
    expect(
      formatFastenerTitle({
        system: "metric",
        size: "M3",
        pitch: "0.35",
        length: "12",
        needsLength: true,
      }),
    ).toBe("M3 × 0.35 × 12mm");
  });

  it("formats nuts without length", () => {
    expect(
      formatFastenerTitle({
        system: "metric",
        size: "M8",
        pitch: "1.25",
        length: "20",
        needsLength: false,
      }),
    ).toBe("M8");
  });

  it("formats imperial fasteners with TPI and fractional lengths", () => {
    expect(
      formatFastenerTitle({
        system: "imperial",
        size: "#8",
        pitch: "32",
        length: "1-1/2",
        needsLength: true,
      }),
    ).toBe("#8-32 × 1-1/2\"");
    expect(formatImperialLength("1.5")).toBe("1-1/2");
    expect(formatImperialLength("0.25")).toBe("1/4");
  });
});

describe("labelIsReady / composeLabelContent", () => {
  it("requires standard, size, and length for socket screws", () => {
    expect(labelIsReady(fastenerDraft({ length: "" }))).toBe(false);
    expect(labelIsReady(fastenerDraft())).toBe(true);
    const content = composeLabelContent(fastenerDraft());
    expect(content?.title).toBe("M3 × 20mm");
    expect(content?.subtitle).toBe("DIN 912");
    expect(content?.note).toBe("A2");
    expect(content?.icon).toBe("socket");
  });

  it("does not require length for nuts and washers", () => {
    expect(
      labelIsReady(
        fastenerDraft({
          standardId: "iso-4032",
          size: "M8",
          pitch: "1.25",
          length: "",
        }),
      ),
    ).toBe(true);
  });

  it("requires a title for general items", () => {
    const empty: LabelDraft = {
      id: "item-1",
      kind: "item",
      title: "  ",
      note: "drawer",
      qr: "",
      settings,
    };
    expect(labelIsReady(empty)).toBe(false);
    const ready: LabelDraft = { ...empty, title: "Resistors" };
    expect(labelIsReady(ready)).toBe(true);
    expect(composeLabelContent(ready)?.title).toBe("Resistors");
    expect(composeLabelContent(ready)?.icon).toBe("item");
  });

  it("hides standard and QR when those settings are off", () => {
    const content = composeLabelContent(
      fastenerDraft({
        qr: "https://example.com",
        settings: { ...settings, showStandard: false, showQr: true },
      }),
    );
    expect(content?.subtitle).toBeUndefined();
    expect(content?.qr).toBe("https://example.com");
  });
});

describe("labelExportFilename", () => {
  it("builds a descriptive png name", () => {
    const content = composeLabelContent(fastenerDraft());
    expect(content).not.toBeNull();
    expect(labelExportFilename(content!)).toBe("DIN-912-M3x20mm-12mm.png");
    expect(
      labelExportFilename({
        title: "Resistors",
        widthMm: 35,
        heightMm: 9,
      }),
    ).toBe("Resistors-9mm.png");
  });
});
