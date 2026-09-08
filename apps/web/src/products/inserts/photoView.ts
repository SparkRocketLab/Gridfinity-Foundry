export type PhotoView = {
  scale: number;
  panX: number;
  panY: number;
};

export const PHOTO_ZOOM_MIN = 0.02;
export const PHOTO_ZOOM_MAX = 32;
export const PHOTO_ZOOM_STEP = 1.25;

export function fitPhotoView(
  viewW: number,
  viewH: number,
  imageW: number,
  imageH: number,
  pad = 24,
): PhotoView {
  if (imageW < 1 || imageH < 1 || viewW < 1 || viewH < 1) {
    return { scale: 1, panX: 0, panY: 0 };
  }
  const usableW = Math.max(1, viewW - pad * 2);
  const usableH = Math.max(1, viewH - pad * 2);
  const scale = Math.min(
    PHOTO_ZOOM_MAX,
    Math.max(PHOTO_ZOOM_MIN, Math.min(usableW / imageW, usableH / imageH)),
  );
  return {
    scale,
    panX: (viewW - imageW * scale) / 2,
    panY: (viewH - imageH * scale) / 2,
  };
}

export function clampPhotoView(
  view: PhotoView,
  viewW: number,
  viewH: number,
  imageW: number,
  imageH: number,
): PhotoView {
  const scale = Math.min(PHOTO_ZOOM_MAX, Math.max(PHOTO_ZOOM_MIN, view.scale));
  const drawnW = imageW * scale;
  const drawnH = imageH * scale;
  const marginX = Math.min(80, viewW * 0.25);
  const marginY = Math.min(80, viewH * 0.25);
  const minPanX = marginX - drawnW;
  const maxPanX = viewW - marginX;
  const minPanY = marginY - drawnH;
  const maxPanY = viewH - marginY;
  return {
    scale,
    panX: Math.min(maxPanX, Math.max(minPanX, view.panX)),
    panY: Math.min(maxPanY, Math.max(minPanY, view.panY)),
  };
}

export function canvasToImage(view: PhotoView, canvasX: number, canvasY: number): {
  x: number;
  y: number;
} {
  return {
    x: (canvasX - view.panX) / view.scale,
    y: (canvasY - view.panY) / view.scale,
  };
}

export function zoomPhotoViewAt(
  view: PhotoView,
  factor: number,
  canvasX: number,
  canvasY: number,
  viewW: number,
  viewH: number,
  imageW: number,
  imageH: number,
): PhotoView {
  const image = canvasToImage(view, canvasX, canvasY);
  const scale = Math.min(
    PHOTO_ZOOM_MAX,
    Math.max(PHOTO_ZOOM_MIN, view.scale * factor),
  );
  return clampPhotoView(
    {
      scale,
      panX: canvasX - image.x * scale,
      panY: canvasY - image.y * scale,
    },
    viewW,
    viewH,
    imageW,
    imageH,
  );
}

export function panPhotoView(
  view: PhotoView,
  dx: number,
  dy: number,
  viewW: number,
  viewH: number,
  imageW: number,
  imageH: number,
): PhotoView {
  return clampPhotoView(
    { scale: view.scale, panX: view.panX + dx, panY: view.panY + dy },
    viewW,
    viewH,
    imageW,
    imageH,
  );
}

export function photoZoomPercent(scale: number): number {
  return Math.round(scale * 100);
}
