export type SolidCraftParam = {
  name: string;
  expr: string;
  unit: string;
  model: boolean;
};

export type SolidCraftFeature = {
  id?: number;
  name?: string;
  suppressed?: boolean;
  type?: string;
  param_names?: string[];
  plane?: unknown;
  sketch?: unknown;
  profiles?: unknown;
  extent?: unknown;
  operation?: string;
  [key: string]: unknown;
};

export type SolidCraftComponent = {
  id: number;
  identification_color_index: number;
  name: string;
  parent: number;
};

export type SolidCraftOccurrence = {
  component: number;
  grounded: boolean;
  id: number;
  name: string;
  parent: number;
  transform: number[][];
  expressed_moves?: Array<{
    at: number[];
    grounded_ok: boolean;
    translate: string[];
  }>;
};

export type SolidCraftDocument = {
  format: string;
  name: string;
  units: string;
  params: SolidCraftParam[];
  features: SolidCraftFeature[];
  next_id?: number;
  next_component_color_index?: number;
  components?: SolidCraftComponent[];
  occurrences?: SolidCraftOccurrence[];
};

export type SolidCraftBlob = {
  path: string;
  bytes: Uint8Array;
};

export type SolidCraftWriteOptions = {
  assetBytes?: Record<string, ArrayBuffer | Uint8Array>;
  clipFootprintMm?: { widthMm: number; depthMm: number };
};

export type SolidCraftExport = {
  bytes: Uint8Array;
  zipped: boolean;
};

export type Vec2 = { x: number; y: number };
