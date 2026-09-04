import { useMemo, useState } from "react";
import {
  DocumentSession,
  setTitleCommand,
} from "@gridfinity-studio/app-core";
import { createEmptyDocument } from "@gridfinity-studio/document";
import {
  buildBaseplateFeature,
  buildBinShellFeature,
  footprintMm,
  heightMm,
} from "@gridfinity-studio/gridfinity";
import { createGeometryKernel } from "@gridfinity-studio/geometry";
import { SUPPORTED_EXPORT_FORMATS } from "@gridfinity-studio/exporters";

export function App() {
  const session = useMemo(
    () =>
      new DocumentSession(
        createEmptyDocument({ title: "Gridfinity Studio" }),
      ),
    [],
  );
  const [doc, setDoc] = useState(session.Document);
  const [kernelMessage, setKernelMessage] = useState<string | null>(null);

  const demoBin = useMemo(
    () =>
      buildBinShellFeature({
        unitsX: 2,
        unitsY: 2,
        heightUnits: 6,
        id: "demo-bin",
      }),
    [],
  );
  const demoBaseplate = useMemo(
    () =>
      buildBaseplateFeature({
        unitsX: 3,
        unitsY: 2,
        id: "demo-baseplate",
      }),
    [],
  );

  const binFootprint =
    demoBin.kind === "binShell"
      ? footprintMm(demoBin.unitsX, demoBin.unitsY)
      : null;
  const binHeight =
    demoBin.kind === "binShell" ? heightMm(demoBin.heightUnits) : null;

  const rename = () => {
    setDoc(session.dispatch(setTitleCommand("My First Layout")));
  };

  const undo = () => {
    setDoc(session.undo());
  };

  const evaluateStub = async () => {
    const kernel = createGeometryKernel();
    const result = await kernel.evaluate(doc);
    setKernelMessage(
      result.diagnostics[0]?.message ?? "Evaluation complete",
    );
  };

  return (
    <div className="shell">
      <header className="hero">
        <p className="eyebrow">Local-first parametric CAD</p>
        <h1>Gridfinity Studio</h1>
        <p className="lede">
          Document-driven Gridfinity design. Geometry evaluates in a worker;
          the viewport never owns the source of truth.
        </p>
      </header>

      <main className="panel">
        <section>
          <h2>Active document</h2>
          <p>
            <span className="label">Title</span> {doc.meta.title}
          </p>
          <p>
            <span className="label">Schema</span> v{doc.schemaVersion}
          </p>
          <p>
            <span className="label">Grid</span> {doc.gridfinity.gridSizeMm} mm
            · height unit {doc.gridfinity.heightUnitMm} mm
          </p>
          <div className="actions">
            <button type="button" onClick={rename}>
              Rename project
            </button>
            <button type="button" onClick={undo} disabled={!session.CanUndo}>
              Undo
            </button>
            <button type="button" onClick={() => void evaluateStub()}>
              Evaluate geometry
            </button>
          </div>
          {kernelMessage ? <p className="note">{kernelMessage}</p> : null}
        </section>

        <section>
          <h2>Parametric preview (math only)</h2>
          <ul>
            <li>
              Bin {demoBin.kind === "binShell" ? `${demoBin.unitsX}×${demoBin.unitsY}×${demoBin.heightUnits}U` : ""}{" "}
              → {binFootprint?.widthMm.toFixed(1)} ×{" "}
              {binFootprint?.depthMm.toFixed(1)} × {binHeight?.toFixed(1)} mm
            </li>
            <li>
              Baseplate{" "}
              {demoBaseplate.kind === "baseplate"
                ? `${demoBaseplate.unitsX}×${demoBaseplate.unitsY}`
                : ""}
            </li>
            <li>Export targets: {SUPPORTED_EXPORT_FORMATS.join(", ")}</li>
          </ul>
        </section>
      </main>
    </div>
  );
}
