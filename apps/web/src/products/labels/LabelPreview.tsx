import { useEffect, useId, useMemo, useState } from "react";
import {
  ensureLabelPlateFont,
  layoutLabelPlateText,
  LABEL_PLATE_TEXT_MIN_MM,
} from "@gridfinity-studio/geometry";
import type { LabelContent } from "@gridfinity-studio/labels";
import { hardwareImageUrl } from "./HardwareIcons";
import { detailLine, labelBoxes, noteLine, qrMatrixFor } from "./labelRender";

type LabelPreviewProps = {
  content: LabelContent | null;
  compact?: boolean;
};

export function LabelPreview({ content, compact = false }: LabelPreviewProps) {
  const clipId = `label-text-${useId().replace(/:/g, "")}`;
  const isPlate = content?.media === "plate";
  const [plateFontReady, setPlateFontReady] = useState(false);

  useEffect(() => {
    if (!isPlate) {
      return;
    }
    let cancelled = false;
    void ensureLabelPlateFont().then(() => {
      if (!cancelled) {
        setPlateFontReady(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isPlate]);

  const boxes = content && !isPlate ? labelBoxes(content) : null;
  const plateLayout = useMemo(() => {
    if (!content || !isPlate) {
      return null;
    }
    void plateFontReady;
    return layoutLabelPlateText({
      title: content.title,
      subtitle: content.subtitle,
      note: content.note,
      qr: content.qr ? qrMatrixFor(content.qr) : null,
      alongMm: content.widthMm,
      depthMm: content.heightMm,
    });
  }, [content, isPlate, plateFontReady]);

  const qr = useMemo(
    () => (content?.qr ? qrMatrixFor(content.qr) : null),
    [content?.qr],
  );
  const cell = boxes?.qr && qr ? boxes.qr.size / qr.size : 0;
  const plateQr =
    plateLayout && content?.qr && qr
      ? {
          x: content.widthMm - plateLayout.pad - Math.min(
            content.heightMm - plateLayout.pad * 2,
            content.widthMm * 0.28,
            7.2,
          ),
          y: plateLayout.pad,
          size: Math.min(
            content.heightMm - plateLayout.pad * 2,
            content.widthMm * 0.28,
            7.2,
          ),
        }
      : null;
  const plateCell = plateQr && qr ? plateQr.size / qr.size : 0;
  const radius = content?.cornerRadiusMm ?? 0;

  return (
    <div
      className={
        compact
          ? `label-stage is-compact${isPlate ? " is-plate" : ""}`
          : `label-stage${isPlate ? " is-plate" : ""}`
      }
    >
      {content && (boxes || plateLayout) ? (
        <div className="label-stage-card">
          <svg
            className={
              isPlate ? "label-preview-svg is-plate" : "label-preview-svg"
            }
            viewBox={`0 0 ${content.widthMm} ${content.heightMm}`}
            overflow="hidden"
            role="img"
            aria-label={`${content.title}${content.subtitle ? `, ${content.subtitle}` : ""}${content.note ? `, ${content.note}` : ""}`}
          >
            <defs>
              {!isPlate && boxes ? (
                <clipPath id={clipId}>
                  <rect
                    x={boxes.title.x}
                    y="0"
                    width={boxes.title.width}
                    height={content.heightMm}
                  />
                </clipPath>
              ) : null}
            </defs>
            <rect
              x="0"
              y="0"
              width={content.widthMm}
              height={content.heightMm}
              rx={radius}
              ry={radius}
              fill={isPlate ? "#e8edf3" : "#fff"}
            />
            <rect
              x={isPlate ? 0.2 : 0.11}
              y={isPlate ? 0.2 : 0.11}
              width={content.widthMm - (isPlate ? 0.4 : 0.22)}
              height={content.heightMm - (isPlate ? 0.4 : 0.22)}
              rx={Math.max(0, radius - (isPlate ? 0.2 : 0))}
              ry={Math.max(0, radius - (isPlate ? 0.2 : 0))}
              fill="none"
              stroke={isPlate ? "#64748b" : "#475569"}
              strokeWidth={isPlate ? 0.35 : 0.22}
            />
            {!isPlate && boxes?.icon && content.icon ? (
              <image
                href={
                  content.iconHref ??
                  hardwareImageUrl(content.icon, content.standardId)
                }
                x={boxes.icon.x}
                y={boxes.icon.y}
                width={boxes.icon.width}
                height={boxes.icon.height}
                preserveAspectRatio="xMidYMid meet"
              />
            ) : null}
            {isPlate && plateLayout
              ? plateLayout.lines.map((line, index) => (
                  <text
                    key={`${line.text}-${index}`}
                    x={line.x}
                    y={line.y + line.height * 0.82}
                    fontSize={line.sizeMm}
                    fontWeight={index === 0 ? 700 : 500}
                    fontFamily='Overpass, "Source Sans 3", "Segoe UI", sans-serif'
                    fill="#1e293b"
                  >
                    {line.text}
                  </text>
                ))
              : null}
            {!isPlate && boxes ? (
              <g clipPath={`url(#${clipId})`}>
                <text
                  x={boxes.title.x}
                  y={boxes.title.y}
                  fontSize={boxes.title.size}
                  fontWeight={700}
                  fontFamily='Source Sans 3, "Segoe UI", sans-serif'
                  fill="#111"
                  textLength={Math.max(1, boxes.title.width - 0.12)}
                  lengthAdjust="spacingAndGlyphs"
                >
                  {content.title}
                </text>
                {boxes.detail ? (
                  <text
                    x={boxes.detail.x}
                    y={boxes.detail.y}
                    fontSize={boxes.detail.size}
                    fontWeight={500}
                    fontFamily='Source Sans 3, "Segoe UI", sans-serif'
                    fill="#333"
                  >
                    {detailLine(content)}
                  </text>
                ) : null}
                {boxes.note ? (
                  <text
                    x={boxes.note.x}
                    y={boxes.note.y}
                    fontSize={boxes.note.size}
                    fontWeight={500}
                    fontFamily='Source Sans 3, "Segoe UI", sans-serif'
                    fill="#333"
                  >
                    {noteLine(content)}
                  </text>
                ) : null}
              </g>
            ) : null}
            {!isPlate && boxes?.qr && qr
              ? qr.data.flatMap((row, y) =>
                  row.map((on, x) =>
                    on ? (
                      <rect
                        key={`${x}-${y}`}
                        x={boxes.qr!.x + x * cell}
                        y={boxes.qr!.y + y * cell}
                        width={cell}
                        height={cell}
                        fill="#111"
                      />
                    ) : null,
                  ),
                )
              : null}
            {isPlate && plateQr && qr
              ? qr.data.flatMap((row, y) =>
                  row.map((on, x) =>
                    on ? (
                      <rect
                        key={`p-${x}-${y}`}
                        x={plateQr.x + x * plateCell}
                        y={plateQr.y + y * plateCell}
                        width={plateCell}
                        height={plateCell}
                        fill="#111"
                      />
                    ) : null,
                  ),
                )
              : null}
          </svg>
          {compact ? null : (
            <p className="label-stage-meta">
              {isPlate
                ? `${content.widthMm.toFixed(1)} × ${content.heightMm.toFixed(1)} × ${(content.thicknessMm ?? 1.2).toFixed(1)} mm plate · ≥${LABEL_PLATE_TEXT_MIN_MM} mm Overpass`
                : `Width: ${content.widthMm}mm · Height: ${content.heightMm}mm`}
            </p>
          )}
        </div>
      ) : (
        <div className="label-stage-empty">
          <p className="label-stage-kicker">Ready to design</p>
          <p>Adjust the settings in the sidebar to preview your label.</p>
        </div>
      )}
    </div>
  );
}
