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

export type LabelSettings = {
  showStandard: boolean;
  showIcon: boolean;
  showQr: boolean;
  widthMm: number;
  heightMm: LabelHeightMm;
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

export type ItemDraft = {
  id: string;
  kind: "item";
  title: string;
  note: string;
  qr: string;
  settings: LabelSettings;
};

export type LabelDraft = FastenerDraft | ItemDraft;

export type LabelContent = {
  title: string;
  subtitle?: string;
  note?: string;
  icon?: HardwareKind | "item";
  standardId?: string;
  qr?: string;
  widthMm: number;
  heightMm: LabelHeightMm;
};

export const DEFAULT_LABEL_WIDTH_MM = 35;
export const MIN_LABEL_WIDTH_MM = 18;
export const MAX_LABEL_WIDTH_MM = 80;

export const defaultLabelSettings = (): LabelSettings => ({
  showStandard: true,
  showIcon: true,
  showQr: false,
  widthMm: DEFAULT_LABEL_WIDTH_MM,
  heightMm: 12,
});
