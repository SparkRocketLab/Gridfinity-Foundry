import { useState, type DragEvent } from "react";

type PhotoUploadGateProps = {
  onBrowse: () => void;
  onFile: (file: File) => void;
  status?: string | null;
  error?: string | null;
};

function ExampleShot({
  ground,
  accent,
  variant,
}: {
  ground: string;
  accent: string;
  variant: 0 | 1 | 2 | 3 | 4;
}) {
  return (
    <svg className="upload-gate-shot" viewBox="0 0 120 120" aria-hidden="true">
      <rect width="120" height="120" fill={ground} />
      <rect x="42" y="14" width="48" height="64" fill="#f8f8f5" stroke="#ddd9cf" strokeWidth="1.2" />
      {variant === 0 ? (
        <>
          <rect x="12" y="78" width="52" height="9" rx="2" fill={accent} />
          <circle cx="22" cy="46" r="9" fill="none" stroke={accent} strokeWidth="3.2" />
        </>
      ) : null}
      {variant === 1 ? (
        <>
          <rect x="10" y="86" width="38" height="8" rx="2" fill={accent} />
          <path d="M18 34 h28 v8 h-10 v28 h-8 v-28 h-10 z" fill={accent} />
        </>
      ) : null}
      {variant === 2 ? (
        <>
          <rect x="16" y="82" width="28" height="14" rx="2" fill={accent} />
          <rect x="24" y="40" width="12" height="42" fill={accent} />
        </>
      ) : null}
      {variant === 3 ? (
        <>
          <rect x="14" y="88" width="44" height="7" rx="2" fill={accent} opacity="0.8" />
          <path d="M16 38 l36 8 -4 10 -36 -8 z" fill={accent} />
        </>
      ) : null}
      {variant === 4 ? (
        <>
          <rect x="70" y="86" width="36" height="8" rx="2" fill={accent} opacity="0.75" />
          <rect x="14" y="36" width="28" height="8" rx="2" fill={accent} />
          <rect x="24" y="28" width="8" height="36" fill={accent} />
        </>
      ) : null}
    </svg>
  );
}

export function PhotoUploadGate({
  onBrowse,
  onFile,
  status,
  error,
}: PhotoUploadGateProps) {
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
        aria-label="Browse files or drag and drop to upload"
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
      </div>
      <div className="upload-gate-examples" aria-hidden="true">
        <ExampleShot ground="#cfc9c0" accent="#7a6a58" variant={0} />
        <ExampleShot ground="#d7dde4" accent="#4d5b6a" variant={1} />
        <ExampleShot ground="#c45c4a" accent="#5c241c" variant={2} />
        <ExampleShot ground="#d8c3a3" accent="#6b4e32" variant={3} />
        <ExampleShot ground="#c5cdd4" accent="#3f4a56" variant={4} />
      </div>
      <p className="upload-gate-note">
        Make sure to include an 8 1/2&quot; × 11&quot; or A4 sheet of paper in the photo.
      </p>
      {status ? <p className="upload-gate-status">{status}</p> : null}
      {error ? <p className="error">{error}</p> : null}
    </div>
  );
}
