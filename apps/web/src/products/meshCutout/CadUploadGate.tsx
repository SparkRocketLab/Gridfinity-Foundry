import { useState, type DragEvent } from "react";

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
        <svg className="upload-gate-folder" viewBox="0 0 64 52" aria-hidden="true">
          <path
            d="M4 14.5 C4 11.5 6.4 9 9.5 9 H24 L29 14.5 H54.5 C57.6 14.5 60 16.9 60 19.9 V43.5 C60 46.5 57.6 49 54.5 49 H9.5 C6.4 49 4 46.5 4 43.5 Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinejoin="round"
          />
        </svg>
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
