export const HARDWARE_KINDS = [
  "socket",
  "button",
  "countersunk",
  "hex_bolt",
  "hex_screw",
  "pan",
  "cheese",
  "set",
  "wood",
  "tapping",
  "nut",
  "washer",
  "spring_washer",
  "ring",
  "pin",
  "wing",
  "thumb",
  "eye",
  "carriage",
  "other",
] as const;

export type HardwareKind = (typeof HARDWARE_KINDS)[number];

export const SIZE_SERIES = ["metric", "tapping", "wood", "pin"] as const;
export type SizeSeries = (typeof SIZE_SERIES)[number];

export const CATALOGS = ["din-iso", "common"] as const;
export type FastenerCatalog = (typeof CATALOGS)[number];

export const UNIT_SYSTEMS = ["metric", "imperial"] as const;
export type UnitSystem = (typeof UNIT_SYSTEMS)[number];

export const LABEL_HEIGHTS_MM = [9, 12] as const;
export type LabelHeightMm = (typeof LABEL_HEIGHTS_MM)[number];

export type FastenerStandard = {
  id: string;
  /** Short designation shown on the label, e.g. "DIN 912". */
  designation: string;
  /** Combined picker title, e.g. "DIN 912 / ISO 4762". */
  title: string;
  din?: string;
  iso?: string;
  aliases: string[];
  description: string;
  kind: HardwareKind;
  series: SizeSeries;
  catalog: FastenerCatalog;
  needsLength: boolean;
  keywords: string[];
  metricSizes?: string[];
  imperialSizes?: string[];
};

export const STANDARD_LINES = ["din", "iso", "name", "none"] as const;
export type StandardLine = (typeof STANDARD_LINES)[number];

export const LABEL_MEDIA = ["tape", "plate"] as const;
export type LabelMedia = (typeof LABEL_MEDIA)[number];

export const LABEL_PLATE_UNITS = [1, 2, 3, 4, 5] as const;
export type LabelPlateUnits = (typeof LABEL_PLATE_UNITS)[number];

export type LabelSettings = {
  standardLine: StandardLine;
  showIcon: boolean;
  showQr: boolean;
  /** Tape strip vs drop-in printed plate socket. */
  media: LabelMedia;
  /** Tape label width (mm). Ignored when media is plate. */
  widthMm: number;
  /** Tape height 9/12 mm. Ignored when media is plate. */
  heightMm: LabelHeightMm;
  /** Bin units along the label wall when media is plate. */
  plateUnitsAlong: LabelPlateUnits;
  /** Compartment count along that wall (`1` = undivided). */
  plateCompartmentsAlong: number;
  /** `0` = full compartment; otherwise centered custom ledge length (mm). */
  plateLabelLengthMm: number;
};

export type FastenerDraft = {
  id: string;
  kind: "fastener";
  system: UnitSystem;
  catalog: FastenerCatalog;
  standardId: string | null;
  size: string;
  pitch: string;
  length: string;
  note: string;
  qr: string;
  settings: LabelSettings;
};

export const ITEM_ICON_MODES = ["library", "upload"] as const;
export type ItemIconMode = (typeof ITEM_ICON_MODES)[number];

export const DEFAULT_ITEM_LIBRARY_ICON = "package";

export type ItemDraft = {
  id: string;
  kind: "item";
  title: string;
  note: string;
  qr: string;
  /** Lucide library vs user-uploaded artwork for the item icon. */
  iconMode: ItemIconMode;
  /** Lucide icon name when iconMode is "library". */
  libraryIcon: string;
  /** Data URL for a custom image when iconMode is "upload". */
  uploadIconDataUrl: string;
  settings: LabelSettings;
};

export const RESISTOR_MOUNTS = ["through_hole", "smd"] as const;
export type ResistorMount = (typeof RESISTOR_MOUNTS)[number];

export const RESISTOR_PACKAGES = [
  "axial",
  "0201",
  "0402",
  "0603",
  "0805",
  "1206",
  "1210",
  "2010",
  "2512",
] as const;
export type ResistorPackage = (typeof RESISTOR_PACKAGES)[number];

export const RESISTOR_TOLERANCES = [
  "0.1%",
  "0.25%",
  "0.5%",
  "1%",
  "2%",
  "5%",
  "10%",
] as const;
export type ResistorTolerance = (typeof RESISTOR_TOLERANCES)[number];

export const RESISTOR_WATTAGES = [
  "1/20W",
  "1/16W",
  "1/10W",
  "1/8W",
  "1/4W",
  "1/2W",
  "3/4W",
  "1W",
  "2W",
  "3W",
  "5W",
  "10W",
] as const;
export type ResistorWattage = (typeof RESISTOR_WATTAGES)[number];

export type ResistorDraft = {
  id: string;
  kind: "resistor";
  mount: ResistorMount;
  package: ResistorPackage;
  resistance: string;
  /** Percent tolerance, e.g. "1%" or "5%". */
  tolerance: string;
  wattage: string;
  note: string;
  qr: string;
  settings: LabelSettings;
};

export type LabelDraft = FastenerDraft | ItemDraft | ResistorDraft;

export type LabelIconKind = HardwareKind | "item" | ResistorPackage;

export type LabelContent = {
  title: string;
  subtitle?: string;
  note?: string;
  icon?: LabelIconKind;
  /**
   * Optional image URL or data URL. When set, preview/export use this instead of
   * the hardware catalog lookup for `icon`.
   */
  iconHref?: string;
  standardId?: string;
  qr?: string;
  widthMm: number;
  heightMm: number;
  /** Present when content targets a printed plate socket. */
  media?: LabelMedia;
  cornerRadiusMm?: number;
  thicknessMm?: number;
};

export const DEFAULT_LABEL_WIDTH_MM = 35;
export const MIN_LABEL_WIDTH_MM = 18;
/** Longest preset is 5u; custom entry can go up to this. */
export const MAX_LABEL_WIDTH_MM = 210;

/** Gridfinity pitch used when mapping bin units to label ledge width. */
export const LABEL_WIDTH_GRID_PITCH_MM = 42;
/**
 * Wall/clearance inset so 1u = 35 mm: `units * 42 - 7`.
 * Matches a standard 1-unit Gridfinity label ledge.
 */
export const LABEL_WIDTH_INSET_MM =
  LABEL_WIDTH_GRID_PITCH_MM - DEFAULT_LABEL_WIDTH_MM;

export const LABEL_WIDTH_UNITS = [1, 2, 3, 4, 5] as const;
export type LabelWidthUnits = (typeof LABEL_WIDTH_UNITS)[number];

export function labelWidthForUnits(units: number): number {
  const clamped = Math.max(
    LABEL_WIDTH_UNITS[0],
    Math.min(LABEL_WIDTH_UNITS[LABEL_WIDTH_UNITS.length - 1]!, Math.round(units)),
  );
  return clamped * LABEL_WIDTH_GRID_PITCH_MM - LABEL_WIDTH_INSET_MM;
}

export function labelWidthUnitsForMm(widthMm: number): LabelWidthUnits | null {
  for (const units of LABEL_WIDTH_UNITS) {
    if (Math.abs(labelWidthForUnits(units) - widthMm) < 0.05) {
      return units;
    }
  }
  return null;
}

export const defaultLabelSettings = (): LabelSettings => ({
  standardLine: "din",
  showIcon: true,
  showQr: false,
  media: "tape",
  widthMm: DEFAULT_LABEL_WIDTH_MM,
  heightMm: 12,
  plateUnitsAlong: 1,
  plateCompartmentsAlong: 1,
  plateLabelLengthMm: 0,
});

export const defaultItemIconFields = (): Pick<
  ItemDraft,
  "iconMode" | "libraryIcon" | "uploadIconDataUrl"
> => ({
  iconMode: "library",
  libraryIcon: DEFAULT_ITEM_LIBRARY_ICON,
  uploadIconDataUrl: "",
});
