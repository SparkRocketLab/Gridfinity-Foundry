import type { LengthUnit } from "../units";
import type { SavedLaunch } from "../persist/launch";
import type { InsertWorkflowChrome } from "../products/inserts/InsertWorkflowTabs";
import type { MeshCutoutWorkflowChrome } from "../products/meshCutout/MeshCutoutWorkflowTabs";

export type StudioProduct =
  | "baseplate"
  | "inserts"
  | "box"
  | "labels"
  | "collection"
  | "meshCutout";

export type StudioScreen = "home" | "about" | StudioProduct;

export type StudioExportFormat =
  | "stl"
  | "step"
  | "bambu-3mf"
  | "prusa-3mf"
  | "solidcraft"
  | "png";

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
  meshWorkflow?: MeshCutoutWorkflowChrome;
  projectTitle?: string;
  onSaveDesign?: (title: string) => Promise<void>;
};

export type ProductWorkspaceProps = {
  lengthUnit: LengthUnit;
  onChromeChange: (chrome: WorkspaceChrome) => void;
  active: boolean;
  saved?: SavedLaunch | null;
  buildPlateMm?: { widthMm: number; depthMm: number };
  onSaveError?: (message: string) => void;
};
