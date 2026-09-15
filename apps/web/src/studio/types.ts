import type { LengthUnit } from "../units";
import type { InsertWorkflowChrome } from "../products/inserts/InsertWorkflowTabs";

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
  insertWorkflow?: InsertWorkflowChrome;
};

export type ProductWorkspaceProps = {
  lengthUnit: LengthUnit;
  onChromeChange: (chrome: WorkspaceChrome) => void;
  active: boolean;
};
