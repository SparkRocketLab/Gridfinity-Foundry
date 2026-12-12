import { useState, type DragEvent } from "react";
import { LucideIcon } from "../../studio/LucideIcon";

type CadUploadGateProps = {
  onBrowse: () => void;
  onFile: (file: File) => void;
  status?: string | null;
  error?: string | null;
};

export function CadUploadGate({
  onBrowse,
  onFile,
  status,
  error,
}: CadUploadGateProps) {
  const [hover, setHover] = useState(false);

  const takeFile = (fileList: FileList | null) => {
    const file = fileList?.[0];
    if (file) {
      onFile(file);
    }
  };

  const onDragEnter = (event: DragEvent) => {
    event.preventDefault();
    setHover(true);
  };

  const onDragOver = (event: DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setHover(true);
  };

  const onDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
      return;
    }
    setHover(false);
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setHover(false);
    takeFile(event.dataTransfer.files);
  };

  return (
    <div
      className="upload-gate"
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <div
        className={`upload-gate-drop${hover ? " is-hover" : ""}`}
        role="button"
        tabIndex={0}
        aria-label="Browse STL or STEP files or drag and drop to upload"
        onClick={onBrowse}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onBrowse();
          }
        }}
      >
        <LucideIcon name="folder" className="upload-gate-folder" />
        <p className="upload-gate-copy">
          <span className="upload-gate-browse">Browse Files</span>
          {" or drag and drop to upload"}
        </p>
        <p className="upload-gate-note">
          Upload an STL or STEP model. We inflate it by clearance and cut a
          matching cavity into a Gridfinity bin.
        </p>
      </div>
      {status ? <p className="upload-gate-status">{status}</p> : null}
      {error ? <p className="error">{error}</p> : null}
    </div>
  );
}
