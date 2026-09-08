import type { LengthUnit } from "../units";

export type StudioProduct = "baseplate" | "inserts" | "box" | "collection";

export type StudioScreen = "home" | StudioProduct;

export type WorkspaceChrome = {
  canUndo: boolean;
  canRedo?: boolean;
  canExport: boolean;
  showExport?: boolean;
  showHistory?: boolean;
  onUndo: () => void;
  onRedo?: () => void;
  onExport: (format: "stl" | "step") => void | Promise<void>;
  extraActions?: React.ReactNode;
  tabs?: React.ReactNode;
};

export type ProductWorkspaceProps = {
  lengthUnit: LengthUnit;
  onLengthUnitChange: (unit: LengthUnit) => void;
  product: StudioProduct;
  onProductChange: (product: StudioProduct) => void;
  onChromeChange: (chrome: WorkspaceChrome) => void;
  active: boolean;
};
