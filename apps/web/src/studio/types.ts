import type { LengthUnit } from "../units";
import type { InsertWorkflowChrome } from "../products/inserts/InsertWorkflowTabs";

export type StudioProduct = "baseplate" | "inserts" | "box" | "labels" | "collection";

export type StudioScreen = "home" | StudioProduct;

export type StudioExportFormat = "stl" | "step" | "png";

export type WorkspaceChrome = {
  canUndo: boolean;
  canRedo?: boolean;
  canExport: boolean;
  showExport?: boolean;
  showHistory?: boolean;
  showUnits?: boolean;
  exportFormats?: StudioExportFormat[];
  onUndo: () => void;
  onRedo?: () => void;
  onExport: (format: StudioExportFormat) => void | Promise<void>;
  insertWorkflow?: InsertWorkflowChrome;
};

export type ProductWorkspaceProps = {
  lengthUnit: LengthUnit;
  onChromeChange: (chrome: WorkspaceChrome) => void;
  active: boolean;
};
