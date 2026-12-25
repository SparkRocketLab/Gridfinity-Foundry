import type {
  SolidCraftBlob,
  SolidCraftDocument,
  SolidCraftFeature,
  SolidCraftParam,
} from "./types.js";

export function lengthExpr(mm: number): string {
  const rounded = Number(mm.toFixed(4));
  return `${Object.is(rounded, -0) ? "0" : String(rounded)} mm`;
}

export function countExpr(value: number): string {
  return String(value);
}

export function cloneDocument(template: SolidCraftDocument): SolidCraftDocument {
  return JSON.parse(JSON.stringify(template)) as SolidCraftDocument;
}

export class SolidCraftBuilder {
  readonly doc: SolidCraftDocument;
  readonly blobs: SolidCraftBlob[] = [];
  private nextParam = 1;

  constructor(doc: SolidCraftDocument) {
    this.doc = doc;
    this.doc.features ??= [];
    this.doc.params ??= [];
    this.doc.next_id ??=
      this.doc.features.reduce((max, feature) => Math.max(max, feature.id ?? 0), 0) +
      1;
  }

  setName(name: string): void {
    this.doc.name = name;
  }

  param(name: string): SolidCraftParam {
    const found = this.doc.params.find((item) => item.name === name);
    if (!found) {
      throw new Error(`SolidCraft design is missing parameter ${name}`);
    }
    return found;
  }

  setParam(name: string, expr: string): void {
    this.param(name).expr = expr;
  }

  addParam(name: string, expr: string, unit: string, model = false): void {
    const existing = this.doc.params.find((item) => item.name === name);
    if (existing) {
      existing.expr = expr;
      existing.unit = unit;
      existing.model = model;
      return;
    }
    this.doc.params.push({ name, expr, unit, model });
  }

  takeDimName(): string {
    const name = `d${this.nextParam}`;
    this.nextParam += 1;
    return name;
  }

  feature(name: string): SolidCraftFeature {
    const found = this.doc.features.find((item) => item.name === name);
    if (!found) {
      throw new Error(`SolidCraft design is missing feature ${name}`);
    }
    return found;
  }

  setSuppressed(name: string, suppressed: boolean): void {
    this.feature(name).suppressed = suppressed;
  }

  takeFeatureId(): number {
    const used = this.doc.features.reduce(
      (max, feature) => Math.max(max, feature.id ?? 0),
      0,
    );
    const id = Math.max(this.doc.next_id ?? 1, used + 1);
    this.doc.next_id = id + 1;
    return id;
  }

  addFeature(feature: SolidCraftFeature): number {
    const id = feature.id ?? this.takeFeatureId();
    this.doc.features.push({ ...feature, id, suppressed: feature.suppressed ?? false });
    this.doc.next_id = Math.max(this.doc.next_id ?? 1, id + 1);
    return id;
  }

  addBlob(path: string, bytes: Uint8Array): void {
    if (!this.blobs.some((blob) => blob.path === path)) {
      this.blobs.push({ path, bytes });
    }
  }
}
