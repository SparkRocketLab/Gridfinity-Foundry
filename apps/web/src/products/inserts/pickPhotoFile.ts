/** Extension list only — never `image/*`, which makes phones offer the camera. */
export const PHOTO_UPLOAD_ACCEPT =
  ".jpg,.jpeg,.png,.gif,.webp,.bmp,.tif,.tiff,.heic,.heif,.hiec,.HEIC,.HEIF,.HIEC";

const PHOTO_EXTENSIONS = [
  ".jpg",
  ".jpeg",
  ".png",
  ".gif",
  ".webp",
  ".bmp",
  ".tif",
  ".tiff",
  ".heic",
  ".heif",
  ".hiec",
  ".heics",
];

/**
 * iOS/Android map image accepts (including `.jpg`) onto a chooser that includes
 * Take Photo. Omitting accept opens the file picker instead.
 */
export function photoInputShouldOmitAccept(
  userAgent = typeof navigator === "undefined" ? "" : navigator.userAgent,
  maxTouchPoints = typeof navigator === "undefined" ? 0 : navigator.maxTouchPoints,
): boolean {
  if (/iPhone|iPad|iPod|Android/i.test(userAgent)) {
    return true;
  }
  // iPadOS 13+ reports as Macintosh.
  return maxTouchPoints > 1 && /Macintosh/i.test(userAgent);
}

export function configurePhotoFileInput(
  input: HTMLInputElement,
  omitAccept = photoInputShouldOmitAccept(),
): void {
  input.removeAttribute("capture");
  if (omitAccept) {
    input.removeAttribute("accept");
  } else {
    input.setAttribute("accept", PHOTO_UPLOAD_ACCEPT);
  }
}

export function isLikelyPhotoFile(file: File): boolean {
  if (file.type.toLowerCase().startsWith("image/")) {
    return true;
  }
  const name = file.name.toLowerCase();
  return PHOTO_EXTENSIONS.some((ext) => name.endsWith(ext));
}
