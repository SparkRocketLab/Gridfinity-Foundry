const CAD_ACCEPT =
  ".stl,.step,.stp,model/stl,application/sla,application/step,model/step";

export function cadFileAcceptAttribute(): string {
  return CAD_ACCEPT;
}

export function isLikelyCadFile(file: File): boolean {
  const name = file.name.toLowerCase();
  if (
    name.endsWith(".stl") ||
    name.endsWith(".step") ||
    name.endsWith(".stp")
  ) {
    return true;
  }
  const mime = (file.type || "").toLowerCase();
  return (
    mime.includes("stl") ||
    mime.includes("step") ||
    mime.includes("sla") ||
    mime === "application/octet-stream"
  );
}

export function cadImportKind(file: File): "stl" | "step" | null {
  const name = file.name.toLowerCase();
  if (name.endsWith(".stl")) {
    return "stl";
  }
  if (name.endsWith(".step") || name.endsWith(".stp")) {
    return "step";
  }
  const mime = (file.type || "").toLowerCase();
  if (mime.includes("stl") || mime.includes("sla")) {
    return "stl";
  }
  if (mime.includes("step")) {
    return "step";
  }
  return null;
}

export function pickCadFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = CAD_ACCEPT;
    input.onchange = () => {
      const file = input.files?.[0] ?? null;
      resolve(file);
    };
    input.click();
  });
}
