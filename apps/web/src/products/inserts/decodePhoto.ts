export function isHeicFile(file: File): boolean {
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return (
    type.includes("heic") ||
    type.includes("heif") ||
    /\.(heic|heif|hiec|heics)$/.test(name)
  );
}

async function loadImageFromUrl(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () =>
      reject(
        new Error(
          "This image format cannot be displayed. Try JPEG or PNG, or a converted HEIC.",
        ),
      );
    img.src = url;
  });
  return img;
}

async function heicToJpeg(file: File): Promise<Blob> {
  try {
    const mod = await import("heic2any");
    const heic2any = mod.default;
    const converted = await heic2any({
      blob: file,
      toType: "image/jpeg",
      quality: 0.92,
    });
    const jpeg = Array.isArray(converted) ? converted[0] : converted;
    if (!jpeg) {
      throw new Error("HEIC conversion produced no image");
    }
    return jpeg;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Could not convert this HEIC photo (${message}). Export JPEG from Photos and try again.`,
    );
  }
}

export type DecodedPhoto = {
  blob: Blob;
  mimeType: string;
  width: number;
  height: number;
  objectUrl: string;
  source: CanvasImageSource;
};

async function decodeSource(
  blob: Blob,
): Promise<{ source: CanvasImageSource; objectUrl: string; width: number; height: number }> {
  const objectUrl = URL.createObjectURL(blob);
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(blob, {
        imageOrientation: "from-image",
      });
      return { source: bitmap, objectUrl, width: bitmap.width, height: bitmap.height };
    } catch {
      try {
        const bitmap = await createImageBitmap(blob);
        return { source: bitmap, objectUrl, width: bitmap.width, height: bitmap.height };
      } catch {
        // Fall through to HTMLImageElement.
      }
    }
  }
  try {
    const img = await loadImageFromUrl(objectUrl);
    return {
      source: img,
      objectUrl,
      width: img.naturalWidth,
      height: img.naturalHeight,
    };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
}

export function rasterizeForVision(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  maxSide = 720,
): { width: number; height: number; data: Uint8ClampedArray; scaleX: number; scaleY: number } | null {
  if (typeof document === "undefined" || sourceWidth < 1 || sourceHeight < 1) {
    return null;
  }
  try {
    const scale = Math.min(1, maxSide / Math.max(sourceWidth, sourceHeight));
    const width = Math.max(1, Math.round(sourceWidth * scale));
    const height = Math.max(1, Math.round(sourceHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) {
      return null;
    }
    ctx.drawImage(source, 0, 0, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);
    return {
      width: imageData.width,
      height: imageData.height,
      data: imageData.data,
      scaleX: sourceWidth / width,
      scaleY: sourceHeight / height,
    };
  } catch {
    return null;
  }
}

/**
 * Decode a user photo into something the canvas can draw.
 * iPhone HEIC/HEIF (and the common .hiec misspelling) are converted to JPEG
 * in the browser — Chrome and Firefox cannot display HEIC natively.
 */
export async function decodePhotoBlob(
  blob: Blob,
  mimeType = blob.type || "image/jpeg",
): Promise<DecodedPhoto> {
  const decoded = await decodeSource(blob);
  return {
    blob,
    mimeType,
    width: decoded.width,
    height: decoded.height,
    objectUrl: decoded.objectUrl,
    source: decoded.source,
  };
}

export async function decodePhotoFile(file: File): Promise<DecodedPhoto> {
  let blob: Blob = file;
  let mimeType = file.type || "image/jpeg";
  if (isHeicFile(file)) {
    blob = await heicToJpeg(file);
    mimeType = "image/jpeg";
  }
  const decoded = await decodeSource(blob);
  return {
    blob,
    mimeType,
    width: decoded.width,
    height: decoded.height,
    objectUrl: decoded.objectUrl,
    source: decoded.source,
  };
}

export function closePhotoSource(source: CanvasImageSource | null | undefined): void {
  if (source && typeof ImageBitmap !== "undefined" && source instanceof ImageBitmap) {
    source.close();
  }
}
