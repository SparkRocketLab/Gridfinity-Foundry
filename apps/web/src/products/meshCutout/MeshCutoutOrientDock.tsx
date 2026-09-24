import type { MeshLayoutFace } from "@gridfinity-studio/document";

const FACE_LABEL: Record<MeshLayoutFace, string> = {
  front: "Front",
  back: "Back",
  left: "Left",
  right: "Right",
  top: "Top",
  bottom: "Bottom",
};

type MeshCutoutOrientDockProps = {
  selectedFace: MeshLayoutFace | null;
  modelName: string | null;
  canContinue: boolean;
  onContinue: () => void;
};

export function MeshCutoutOrientDock({
  selectedFace,
  modelName,
  canContinue,
  onContinue,
}: MeshCutoutOrientDockProps) {
  return (
    <section>
      <h2>Orient</h2>
      <p className="hint">
        Pick which face points down into the bin. The solid preview updates as
        you select. Continue to layout when it looks right.
      </p>
      {modelName ? <p className="hint">Model: {modelName}</p> : null}
      <p className="hint">
        Selected:{" "}
        {selectedFace ? FACE_LABEL[selectedFace] : "None yet — choose a card"}
      </p>
      <button
        type="button"
        className="primary"
        disabled={!canContinue}
        onClick={onContinue}
      >
        Use this face
      </button>
    </section>
  );
}
