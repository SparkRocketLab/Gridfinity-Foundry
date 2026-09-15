import { useEffect, useMemo, useRef, useState } from "react";
import {
  DocumentSession,
  autosizeInsertBinCommand,
  addInsertShapeCommand,
  addInsertTopTextCommand,
  setFingerNotchSlotCommand,
  setFingerNotchDiameterCommand,
  setFingerNotchDepthCommand,
  setToolTransformCommand,
  setTopTextSizeCommand,
} from "@gridfinity-studio/app-core";
import {
  applyTransform2D,
  type Feature,
  type StudioDocument,
  type Transform2D,
  type Vec2,
} from "@gridfinity-studio/document";
import {
  FINGER_NOTCH_DIAMETER_MM,
  POCKET_SHAPE_SIZE_DEFAULT_MM,
  TOP_TEXT_SIZE_DEFAULT_MM,
  clampFingerNotchDiameterMm,
  clampTopTextSizeMm,
  fingerNotchByMovingEnd,
  fingerNotchDepthMm,
  fingerNotchDiameterMm,
  fingerNotchEndLocals,
  fingerNotchFromSegment,
  fingerNotchLengthMm,
  fingerNotchPoints,
  isBuiltinPocketShape,
  isTopText,
  isTopTextFontReady,
  ensureTopTextMetricsFont,
  pocketDepthFromProfile,
  pocketShapeSizeFromOutline,
  type FingerNotchEnd,
  type PocketShapeKind,
} from "@gridfinity-studio/gridfinity";
import type { InsertMode } from "./InsertWorkflowTabs";
import type { InsertDispatch } from "./useInsertPhotoSession";

type BinShell = Extract<Feature, { kind: "binShell" }>;

export type UseInsertLayoutSessionArgs = {
  session: DocumentSession;
  doc: StudioDocument;
  dispatch: InsertDispatch;
  setDoc: (doc: StudioDocument) => void;
  mode: InsertMode;
  selectedToolId: string | null;
  setSelectedToolId: (id: string | null) => void;
  setSelectedVertex: (vertex: null) => void;
  layoutPocketDepth: number;
  bin: BinShell | null | undefined;
  active: boolean;
};

export function useInsertLayoutSession({
  session,
  doc,
  dispatch,
  setDoc,
  mode,
  selectedToolId,
  setSelectedToolId,
  setSelectedVertex,
  layoutPocketDepth,
  bin,
  active,
}: UseInsertLayoutSessionArgs) {
  const topTextInputRef = useRef<HTMLInputElement>(null);
  const focusTopTextRef = useRef(false);
  const layoutDragRef = useRef(false);
  const notchDrawStartRef = useRef<Vec2 | null>(null);
  const [drawingNotch, setDrawingNotch] = useState(false);
  const [drawPreview, setDrawPreview] = useState<{ a: Vec2; b: Vec2 } | null>(
    null,
  );
  const [notchDraft, setNotchDraft] = useState<{
    diameterMm: number;
    depthMm: number;
  } | null>(null);

  const cancelNotchDraw = () => {
    notchDrawStartRef.current = null;
    setDrawPreview(null);
    setDrawingNotch(false);
    setNotchDraft(null);
  };

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (isTopTextFontReady()) {
        return;
      }
      try {
        const response = await fetch("/fonts/Overpass-Regular.ttf");
        if (!response.ok) {
          return;
        }
        await ensureTopTextMetricsFont(await response.arrayBuffer());
        if (cancelled) {
          return;
        }
        // Rebuild outlines with real glyph metrics once the font is warm.
        for (const tool of session.Document.tools) {
          if (!isTopText(tool)) {
            continue;
          }
          const sizeMm =
            tool.topText?.sizeMm ?? TOP_TEXT_SIZE_DEFAULT_MM;
          session.dispatch(setTopTextSizeCommand(tool.id, sizeMm));
        }
        setDoc(session.Document);
      } catch {
        // Approximate bounds remain until the font loads.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session, setDoc]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!active || mode !== "layout") {
        return;
      }
      if ((event.target as HTMLElement | null)?.tagName === "INPUT") {
        return;
      }
      if (drawingNotch && event.key === "Escape") {
        event.preventDefault();
        cancelNotchDraw();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, mode, drawingNotch]);

  useEffect(() => {
    if (mode !== "layout") {
      cancelNotchDraw();
    }
  }, [mode]);

  const selected = doc.tools.find((t) => t.id === selectedToolId);
  const selectedNotchDiameter =
    selected?.builtinShape === "fingerNotch"
      ? fingerNotchDiameterMm(selected.outlines[0]?.points ?? [])
      : FINGER_NOTCH_DIAMETER_MM;
  const notchPreview = useMemo(() => {
    if (!drawPreview) {
      return null;
    }
    const diameter = notchDraft?.diameterMm ?? FINGER_NOTCH_DIAMETER_MM;
    const slot = fingerNotchFromSegment(drawPreview.a, drawPreview.b, diameter);
    return fingerNotchPoints(diameter, slot.lengthMm).map((p) =>
      applyTransform2D(p, slot.transform),
    );
  }, [drawPreview, notchDraft?.diameterMm]);
  const notchHandles = useMemo(() => {
    if (!selected || selected.builtinShape !== "fingerNotch" || drawingNotch) {
      return [];
    }
    const length = fingerNotchLengthMm(selected.outlines[0]?.points ?? []);
    const diameter = fingerNotchDiameterMm(selected.outlines[0]?.points ?? []);
    const ends = fingerNotchEndLocals(length, diameter);
    return [
      { id: "minus", point: applyTransform2D(ends.minus, selected.transform) },
      { id: "plus", point: applyTransform2D(ends.plus, selected.transform) },
    ];
  }, [selected, drawingNotch]);
  const editingNotch =
    drawingNotch && notchDraft
      ? notchDraft
      : selected?.builtinShape === "fingerNotch"
        ? {
            diameterMm: selectedNotchDiameter,
            depthMm: pocketDepthFromProfile(
              selected.depthProfile,
              fingerNotchDepthMm(layoutPocketDepth),
            ),
          }
        : null;

  const editingPocketShape =
    selected && isBuiltinPocketShape(selected)
      ? {
          kind: selected.builtinShape as PocketShapeKind,
          ...pocketShapeSizeFromOutline(
            selected.builtinShape as PocketShapeKind,
            selected.outlines[0]?.points ?? [],
          ),
          cutDepthMm: pocketDepthFromProfile(
            selected.depthProfile,
            layoutPocketDepth,
          ),
        }
      : null;

  const editingTopText =
    selected && isTopText(selected)
      ? {
          content: selected.topText?.content ?? selected.name,
          sizeMm: clampTopTextSizeMm(
            selected.topText?.sizeMm ?? TOP_TEXT_SIZE_DEFAULT_MM,
          ),
        }
      : null;

  useEffect(() => {
    if (!editingTopText || !focusTopTextRef.current) {
      return;
    }
    focusTopTextRef.current = false;
    const input = topTextInputRef.current;
    if (!input) {
      return;
    }
    input.focus();
    input.select();
  }, [editingTopText, selectedToolId]);

  const setEditingNotchDiameter = (diameterMm: number) => {
    const diameter = clampFingerNotchDiameterMm(diameterMm);
    if (drawingNotch) {
      setNotchDraft((draft) =>
        draft ? { ...draft, diameterMm: diameter } : draft,
      );
      return;
    }
    if (!selected || selected.builtinShape !== "fingerNotch") {
      return;
    }
    dispatch(setFingerNotchDiameterCommand(selected.id, diameter), {
      coalesce: true,
    });
  };

  const setEditingNotchDepth = (depthMm: number) => {
    const depth = Math.max(0.4, depthMm);
    if (drawingNotch) {
      setNotchDraft((draft) => (draft ? { ...draft, depthMm: depth } : draft));
      return;
    }
    if (!selected || selected.builtinShape !== "fingerNotch") {
      return;
    }
    dispatch(setFingerNotchDepthCommand(selected.id, depth), { coalesce: true });
  };

  const addTopText = () => {
    cancelNotchDraw();
    const result = dispatch(addInsertTopTextCommand());
    const added = result.tools.filter((tool) => isTopText(tool)).at(-1);
    if (added) {
      focusTopTextRef.current = true;
      setSelectedToolId(added.id);
    }
  };

  const addFingerNotch = () => {
    if (drawingNotch) {
      cancelNotchDraw();
      return;
    }
    setSelectedToolId(null);
    setNotchDraft({
      diameterMm: FINGER_NOTCH_DIAMETER_MM,
      depthMm: fingerNotchDepthMm(layoutPocketDepth),
    });
    setDrawingNotch(true);
    setDrawPreview(null);
  };

  const addPocketShape = (kind: PocketShapeKind) => {
    cancelNotchDraw();
    const result = dispatch(
      addInsertShapeCommand(kind, {
        depthMm: layoutPocketDepth,
        sizeMm: POCKET_SHAPE_SIZE_DEFAULT_MM,
      }),
    );
    const created = result.tools
      .filter((tool) => isBuiltinPocketShape(tool))
      .find((tool) => !doc.tools.some((existing) => existing.id === tool.id));
    if (created) {
      setSelectedToolId(created.id);
    }
  };

  const finishNotchDraw = (world: Vec2) => {
    const start = notchDrawStartRef.current;
    const draft = notchDraft;
    notchDrawStartRef.current = null;
    setDrawPreview(null);
    setDrawingNotch(false);
    setNotchDraft(null);
    if (!start) {
      return;
    }
    const diameter = draft?.diameterMm ?? FINGER_NOTCH_DIAMETER_MM;
    const slot = fingerNotchFromSegment(start, world, diameter);
    const next = dispatch(
      addInsertShapeCommand("fingerNotch", {
        lengthMm: slot.lengthMm,
        transform: slot.transform,
        diameterMm: diameter,
        depthMm: draft?.depthMm ?? fingerNotchDepthMm(layoutPocketDepth),
      }),
    );
    const added = next.tools.find(
      (tool) => !doc.tools.some((existing) => existing.id === tool.id),
    );
    if (added) {
      setSelectedToolId(added.id);
    }
    if (bin && !bin.customGrid) {
      dispatch(autosizeInsertBinCommand());
    }
  };

  const rotateSelected = () => {
    if (!selected) {
      return;
    }
    dispatch(
      setToolTransformCommand(selected.id, {
        ...selected.transform,
        rotationDeg: selected.transform.rotationDeg + 90,
      }),
      { coalesce: true },
    );
  };

  const onMove = (id: string, transform: Transform2D) => {
    dispatch(setToolTransformCommand(id, transform), {
      coalesce: layoutDragRef.current,
    });
    layoutDragRef.current = true;
  };

  const onMoveEnd = () => {
    layoutDragRef.current = false;
    if (bin && !bin.customGrid) {
      dispatch(autosizeInsertBinCommand());
    }
  };

  const onDrawStart = (world: Vec2) => {
    notchDrawStartRef.current = world;
    setDrawPreview({ a: world, b: world });
  };

  const onDrawMove = (world: Vec2) => {
    const start = notchDrawStartRef.current;
    if (!start) {
      return;
    }
    setDrawPreview({ a: start, b: world });
  };

  const onHandleMove = (id: string, world: Vec2) => {
    if (!selected || selected.builtinShape !== "fingerNotch") {
      return;
    }
    const diameter = fingerNotchDiameterMm(
      selected.outlines[0]?.points ?? [],
    );
    const slot = fingerNotchByMovingEnd(
      fingerNotchLengthMm(selected.outlines[0]?.points ?? []),
      selected.transform,
      id as FingerNotchEnd,
      world,
      diameter,
    );
    dispatch(
      setFingerNotchSlotCommand(selected.id, slot.lengthMm, slot.transform),
      { coalesce: layoutDragRef.current },
    );
    layoutDragRef.current = true;
  };

  const onHandleMoveEnd = () => {
    layoutDragRef.current = false;
    if (bin && !bin.customGrid) {
      dispatch(autosizeInsertBinCommand());
    }
  };

  const clearSelectionAfterDelete = () => {
    setSelectedToolId(null);
    setSelectedVertex(null);
    cancelNotchDraw();
  };

  return {
    selected,
    drawingNotch,
    notchPreview,
    notchHandles,
    editingNotch,
    editingPocketShape,
    editingTopText,
    topTextInputRef,
    cancelNotchDraw,
    setEditingNotchDiameter,
    setEditingNotchDepth,
    addTopText,
    addFingerNotch,
    addPocketShape,
    finishNotchDraw,
    rotateSelected,
    onMove,
    onMoveEnd,
    onDrawStart,
    onDrawMove,
    onHandleMove,
    onHandleMoveEnd,
    clearSelectionAfterDelete,
  };
}
