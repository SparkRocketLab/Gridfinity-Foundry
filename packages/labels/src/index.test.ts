import { describe, expect, it } from "vitest";
import {
  FASTENER_STANDARDS,
  defaultPitchForSize,
  applyResistorPackage,
  defaultWattageForPackage,
  formatFastenerTitle,
  formatImperialLength,
  formatResistance,
  formatResistorSubtitle,
  isResistorPackage,
  labelExportFilename,
  labelFaceSizeMm,
  labelIsReady,
  labelPlateSizeFromSettings,
  labelWidthForUnits,
  labelWidthUnitsForMm,
  packagesForMount,
  parseResistanceOhms,
  pitchesForSize,
  RESISTOR_PACKAGES,
  searchStandards,
  sizesForSeries,
  sizesForStandard,
  standardById,
  composeLabelContent,
} from "./index.js";
import type { LabelDraft } from "./index.js";

const settings = {
  standardLine: "din" as const,
  showIcon: true,
  showQr: false,
  media: "tape" as const,
  widthMm: 35,
  heightMm: 12 as const,
  plateUnitsAlong: 1 as const,
  plateCompartmentsAlong: 1,
  plateLabelLengthMm: 0,
};

function fastenerDraft(
  patch: Partial<Extract<LabelDraft, { kind: "fastener" }>> = {},
): LabelDraft {
  return {
    id: "label-1",
    kind: "fastener",
    system: "metric",
    catalog: "din-iso",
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
    expect(standardById("iso-4762")?.catalog).toBe("din-iso");
    expect(standardById("iso-4762")?.din).toBe("DIN 912");
    expect(standardById("iso-4762")?.iso).toBe("ISO 4762");
    expect(standardById("din-95")?.iso).toBeUndefined();
    expect(FASTENER_STANDARDS.length).toBeGreaterThan(120);
  });

  it("keeps common types out of DIN-first titles", () => {
    const deck = standardById("common-deck-tx");
    expect(deck?.catalog).toBe("common");
    expect(deck?.designation).toBe("TX deck screw");
    expect(deck?.title).toBe("TX deck screw");
    expect(deck?.needsLength).toBe(true);
    expect(standardById("common-t-nut")?.needsLength).toBe(false);
    expect(standardById("common-heat-set")?.needsLength).toBe(true);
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
    expect(torx.some((row) => row.id === "common-deck-tx")).toBe(true);

    const typo = searchStandards("philips");
    expect(typo.some((row) => /cross/i.test(row.description))).toBe(true);
  });

  it("ranks socket / button / flat head cap-screw acronyms and phrases", () => {
    expect(searchStandards("SHCS")[0]?.id).toBe("iso-4762");
    expect(searchStandards("Socket Head Cap Screw")[0]?.id).toBe("iso-4762");
    expect(searchStandards("Allen bolt")[0]?.id).toBe("iso-4762");

    expect(searchStandards("BHCS")[0]?.kind).toBe("button");
    expect(searchStandards("button head")[0]?.kind).toBe("button");

    const fhcs = searchStandards("FHCS")[0];
    expect(fhcs?.id === "iso-10642" || fhcs?.id === "din-7991").toBe(true);

    expect(searchStandards("LHCS")[0]?.id).toBe("din-7984");
    expect(searchStandards("shoulder bolt")[0]?.id).toBe("iso-7379");
  });

  it("ranks hex-head, set-screw, and washer slang ahead of loose screw matches", () => {
    const hhcs = searchStandards("HHCS")[0];
    expect(hhcs?.kind === "hex_bolt" || hhcs?.kind === "hex_screw").toBe(true);

    expect(searchStandards("set screw")[0]?.kind).toBe("set");
    expect(searchStandards("grub screw")[0]?.kind).toBe("set");
    expect(searchStandards("SSS")[0]?.kind).toBe("set");

    expect(searchStandards("fender washer")[0]?.id).toMatch(/9021|iso-7093/);
    expect(searchStandards("coach bolt")[0]?.kind).toBe("carriage");
    expect(searchStandards("nylock")[0]?.id).toMatch(/7040|din-985|iso-7040/);
    expect(searchStandards("rivnut")[0]?.id).toBe("common-rivet-nut");
  });

  it("searches DIN/ISO and common types in one list", () => {
    expect(searchStandards("deck").some((row) => row.id === "common-deck-tx")).toBe(true);
    expect(searchStandards("tapcon").some((row) => row.id === "common-concrete")).toBe(true);
    expect(searchStandards("912").some((row) => row.id === "iso-4762")).toBe(true);
    const empty = searchStandards("");
    expect(empty[0]?.catalog).toBe("common");
    expect(empty.some((row) => row.catalog === "din-iso")).toBe(true);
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
    expect(sizesForSeries("wood", "metric")).toContain("4.8");
  });

  it("uses per-row size lists for common types", () => {
    const deck = standardById("common-deck-tx");
    expect(deck).toBeDefined();
    expect(sizesForStandard(deck!, "metric")).toEqual(["3.5", "4", "4.2", "4.5", "4.8", "5", "6"]);
    expect(sizesForStandard(deck!, "imperial")).toEqual(["#6", "#8", "#10"]);
    const euro = standardById("common-euro");
    expect(sizesForStandard(euro!, "metric")).toEqual(["5", "6.3"]);
    expect(sizesForStandard(euro!, "imperial")).toEqual([]);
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

  it("lets the subtitle be DIN, ISO, or the fastener name", () => {
    expect(composeLabelContent(fastenerDraft())?.subtitle).toBe("DIN 912");
    expect(
      composeLabelContent(
        fastenerDraft({ settings: { ...settings, standardLine: "iso" } }),
      )?.subtitle,
    ).toBe("ISO 4762");
    expect(
      composeLabelContent(
        fastenerDraft({ settings: { ...settings, standardLine: "name" } }),
      )?.subtitle,
    ).toBe("Hexagon socket head cap screws");
    expect(
      composeLabelContent(
        fastenerDraft({ settings: { ...settings, standardLine: "none" } }),
      )?.subtitle,
    ).toBeUndefined();
  });

  it("composes a common deck screw with the type name as subtitle", () => {
    const content = composeLabelContent(
      fastenerDraft({
        catalog: "common",
        standardId: "common-deck-tx",
        size: "4.8",
        pitch: "",
        length: "75",
        note: "TX20",
      }),
    );
    expect(content?.title).toBe("4.8 × 75mm");
    expect(content?.subtitle).toBe("TX deck screw");
    expect(content?.note).toBe("TX20");
    expect(content?.icon).toBe("wood");
  });

  it("requires length for heat-set inserts but not T-nuts", () => {
    expect(
      labelIsReady(
        fastenerDraft({
          catalog: "common",
          standardId: "common-heat-set",
          size: "M3",
          pitch: "0.5",
          length: "",
        }),
      ),
    ).toBe(false);
    expect(
      labelIsReady(
        fastenerDraft({
          catalog: "common",
          standardId: "common-heat-set",
          size: "M3",
          pitch: "0.5",
          length: "5",
        }),
      ),
    ).toBe(true);
    expect(
      labelIsReady(
        fastenerDraft({
          catalog: "common",
          standardId: "common-t-nut",
          size: "M6",
          pitch: "1",
          length: "",
        }),
      ),
    ).toBe(true);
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
      iconMode: "library",
      libraryIcon: "package",
      uploadIconDataUrl: "",
      settings,
    };
    expect(labelIsReady(empty)).toBe(false);
    const ready: LabelDraft = { ...empty, title: "Resistors" };
    expect(labelIsReady(ready)).toBe(true);
    expect(composeLabelContent(ready)?.title).toBe("Resistors");
    expect(composeLabelContent(ready)?.icon).toBe("item");
  });

  it("omits the item icon when showIcon is off", () => {
    const content = composeLabelContent({
      id: "item-2",
      kind: "item",
      title: "Resistors",
      note: "",
      qr: "",
      iconMode: "library",
      libraryIcon: "cpu",
      uploadIconDataUrl: "",
      settings: { ...settings, showIcon: false },
    });
    expect(content?.icon).toBeUndefined();
  });

  it("hides standard and QR when those settings are off", () => {
    const content = composeLabelContent(
      fastenerDraft({
        qr: "https://example.com",
        settings: { ...settings, standardLine: "none", showQr: true },
      }),
    );
    expect(content?.subtitle).toBeUndefined();
    expect(content?.qr).toBe("https://example.com");
  });
});

describe("label width grid units", () => {
  it("maps 1–5 units onto ledge widths from the 35 mm baseline", () => {
    expect(labelWidthForUnits(1)).toBe(35);
    expect(labelWidthForUnits(2)).toBe(77);
    expect(labelWidthForUnits(3)).toBe(119);
    expect(labelWidthForUnits(4)).toBe(161);
    expect(labelWidthForUnits(5)).toBe(203);
  });

  it("recognizes preset widths and rejects custom values", () => {
    expect(labelWidthUnitsForMm(35)).toBe(1);
    expect(labelWidthUnitsForMm(77)).toBe(2);
    expect(labelWidthUnitsForMm(40)).toBeNull();
  });
});

function resistorDraft(
  patch: Partial<Extract<LabelDraft, { kind: "resistor" }>> = {},
): LabelDraft {
  return {
    id: "resistor-1",
    kind: "resistor",
    mount: "smd",
    package: "0603",
    resistance: "10k",
    tolerance: "1%",
    wattage: "1/10W",
    note: "",
    qr: "",
    settings,
    ...patch,
  };
}

describe("resistor catalog", () => {
  it("lists through-hole and SMD packages without duplicates", () => {
    expect(new Set(RESISTOR_PACKAGES).size).toBe(RESISTOR_PACKAGES.length);
    expect(packagesForMount("through_hole")).toEqual(["axial"]);
    expect(packagesForMount("smd")).toEqual([
      "0201",
      "0402",
      "0603",
      "0805",
      "1206",
      "1210",
      "2010",
      "2512",
    ]);
    expect(isResistorPackage("axial")).toBe(true);
    expect(isResistorPackage("0603")).toBe(true);
    expect(isResistorPackage("socket")).toBe(false);
  });

  it("suggests a typical wattage for each package", () => {
    expect(defaultWattageForPackage("axial")).toBe("1/4W");
    expect(defaultWattageForPackage("0603")).toBe("1/10W");
    expect(defaultWattageForPackage("2512")).toBe("1W");
  });

  it("applies mount, wattage, and default tolerance from a single package choice", () => {
    const smd = applyResistorPackage(
      {
        mount: "smd",
        package: "0603",
        tolerance: "0.1%",
        wattage: "1/10W",
      },
      "0805",
    );
    expect(smd).toEqual({
      mount: "smd",
      package: "0805",
      tolerance: "0.1%",
      wattage: "1/8W",
    });

    const throughHole = applyResistorPackage(smd, "axial");
    expect(throughHole.mount).toBe("through_hole");
    expect(throughHole.package).toBe("axial");
    expect(throughHole.tolerance).toBe("5%");
    expect(throughHole.wattage).toBe("1/4W");
  });
});

describe("parseResistanceOhms / formatResistance", () => {
  it("parses common workshop notations into ohms", () => {
    expect(parseResistanceOhms("10k")).toBe(10_000);
    expect(parseResistanceOhms("4.7k")).toBe(4_700);
    expect(parseResistanceOhms("4k7")).toBe(4_700);
    expect(parseResistanceOhms("100R")).toBe(100);
    expect(parseResistanceOhms("100")).toBe(100);
    expect(parseResistanceOhms("1M")).toBe(1_000_000);
    expect(parseResistanceOhms("2M2")).toBe(2_200_000);
    expect(parseResistanceOhms("10Ω")).toBe(10);
    expect(parseResistanceOhms("10 ohm")).toBe(10);
    expect(parseResistanceOhms("0R1")).toBe(0.1);
    expect(parseResistanceOhms("10m")).toBe(0.01);
    expect(parseResistanceOhms("")).toBeNull();
    expect(parseResistanceOhms("abc")).toBeNull();
  });

  it("formats resistance with SI prefixes", () => {
    expect(formatResistance("10k")).toBe("10 kΩ");
    expect(formatResistance("4k7")).toBe("4.7 kΩ");
    expect(formatResistance("100")).toBe("100 Ω");
    expect(formatResistance("1M")).toBe("1 MΩ");
    expect(formatResistance("10m")).toBe("10 mΩ");
    expect(formatResistance("")).toBe("");
  });
});

describe("formatResistorSubtitle", () => {
  it("joins package, wattage, and tolerance", () => {
    expect(
      formatResistorSubtitle({
        package: "0603",
        wattage: "1/10W",
        tolerance: "1%",
      }),
    ).toBe("0603 · 1/10W · ±1%");
    expect(
      formatResistorSubtitle({
        package: "axial",
        wattage: "1/4W",
        tolerance: "5%",
      }),
    ).toBe("1/4W · ±5%");
  });

  it("omits blank wattage and tolerance", () => {
    expect(
      formatResistorSubtitle({
        package: "0805",
        wattage: "",
        tolerance: "",
      }),
    ).toBe("0805");
  });
});

describe("composeLabelContent for resistors", () => {
  it("requires a parseable resistance", () => {
    expect(labelIsReady(resistorDraft({ resistance: "" }))).toBe(false);
    expect(labelIsReady(resistorDraft({ resistance: "nope" }))).toBe(false);
    expect(labelIsReady(resistorDraft())).toBe(true);
  });

  it("uses resistance as the title and package details as the subtitle", () => {
    const content = composeLabelContent(resistorDraft({ note: "MF" }));
    expect(content?.title).toBe("10 kΩ");
    expect(content?.subtitle).toBe("0603 · 1/10W · ±1%");
    expect(content?.note).toBe("MF");
    expect(content?.icon).toBe("0603");
  });

  it("uses the through-hole package icon for axial resistors", () => {
    const content = composeLabelContent(
      resistorDraft({
        mount: "through_hole",
        package: "axial",
        resistance: "4.7k",
        tolerance: "5%",
        wattage: "1/4W",
      }),
    );
    expect(content?.title).toBe("4.7 kΩ");
    expect(content?.subtitle).toBe("1/4W · ±5%");
    expect(content?.icon).toBe("axial");
  });

  it("omits the resistor icon when showIcon is off", () => {
    const content = composeLabelContent(
      resistorDraft({ settings: { ...settings, showIcon: false } }),
    );
    expect(content?.icon).toBeUndefined();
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

  it("uses a plate.stl suffix for printed media", () => {
    const content = composeLabelContent(
      fastenerDraft({
        settings: {
          ...settings,
          media: "plate",
          plateUnitsAlong: 1,
        },
      }),
    );
    expect(content).not.toBeNull();
    expect(labelExportFilename(content!)).toBe("DIN-912-M3x20mm-plate.stl");
  });
});

describe("label plate sizing", () => {
  it("sizes undivided plates from bin units", () => {
    const one = labelPlateSizeFromSettings({
      plateUnitsAlong: 1,
      plateCompartmentsAlong: 1,
      plateLabelLengthMm: 0,
    });
    const two = labelPlateSizeFromSettings({
      plateUnitsAlong: 2,
      plateCompartmentsAlong: 1,
      plateLabelLengthMm: 0,
    });
    expect(one.depthMm).toBeCloseTo(9.4, 5);
    expect(one.thicknessMm).toBe(1.2);
    expect(two.alongMm).toBeGreaterThan(one.alongMm);
  });

  it("shrinks along when dividers split the label wall", () => {
    const undivided = labelPlateSizeFromSettings({
      plateUnitsAlong: 2,
      plateCompartmentsAlong: 1,
      plateLabelLengthMm: 0,
    });
    const divided = labelPlateSizeFromSettings({
      plateUnitsAlong: 2,
      plateCompartmentsAlong: 2,
      plateLabelLengthMm: 0,
    });
    expect(divided.alongMm).toBeLessThan(undivided.alongMm);
    expect(divided.alongMm).toBeGreaterThan(15);
  });

  it("honors a custom length shorter than the compartment span", () => {
    const custom = labelPlateSizeFromSettings({
      plateUnitsAlong: 2,
      plateCompartmentsAlong: 1,
      plateLabelLengthMm: 20,
    });
    expect(custom.ledgeAlongMm).toBe(20);
    expect(custom.alongMm).toBeCloseTo(18.8, 5);
  });

  it("compose uses plate face size for plate media", () => {
    const content = composeLabelContent(
      fastenerDraft({
        settings: {
          ...settings,
          media: "plate",
          plateUnitsAlong: 2,
          plateCompartmentsAlong: 2,
          showIcon: true,
        },
      }),
    );
    expect(content).not.toBeNull();
    const face = labelFaceSizeMm({
      ...settings,
      media: "plate",
      plateUnitsAlong: 2,
      plateCompartmentsAlong: 2,
    });
    expect(content!.media).toBe("plate");
    expect(content!.widthMm).toBeCloseTo(face.widthMm, 5);
    expect(content!.heightMm).toBeCloseTo(face.heightMm, 5);
    expect(content!.icon).toBeUndefined();
  });
});
