import { useId, useMemo } from "react";
import type { LabelContent } from "@gridfinity-studio/labels";
import { hardwareImageUrl } from "./HardwareIcons";
import { detailLine, labelBoxes, noteLine, qrMatrixFor } from "./labelRender";

type LabelPreviewProps = {
  content: LabelContent | null;
  compact?: boolean;
};

export function LabelPreview({ content, compact = false }: LabelPreviewProps) {
  const clipId = `label-text-${useId().replace(/:/g, "")}`;
  const boxes = content ? labelBoxes(content) : null;
  const qr = useMemo(
    () => (content?.qr ? qrMatrixFor(content.qr) : null),
    [content?.qr],
  );
  const cell = boxes?.qr && qr ? boxes.qr.size / qr.size : 0;

  return (
    <div className={compact ? "label-stage is-compact" : "label-stage"}>
      {content && boxes ? (
        <div className="label-stage-card">
          <svg
            className="label-preview-svg"
            viewBox={`0 0 ${content.widthMm} ${content.heightMm}`}
            overflow="hidden"
            role="img"
            aria-label={`${content.title}${content.subtitle ? `, ${content.subtitle}` : ""}${content.note ? `, ${content.note}` : ""}`}
          >
            <defs>
              <clipPath id={clipId}>
                <rect
                  x={boxes.title.x}
                  y="0"
                  width={boxes.title.width}
                  height={content.heightMm}
                />
              </clipPath>
            </defs>
            <rect
              x="0"
              y="0"
              width={content.widthMm}
              height={content.heightMm}
              fill="#fff"
            />
            <rect
              x="0.11"
              y="0.11"
              width={content.widthMm - 0.22}
              height={content.heightMm - 0.22}
              fill="none"
              stroke="#475569"
              strokeWidth="0.22"
            />
            {boxes.icon && content.icon ? (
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
            {boxes.qr && qr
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
          </svg>
          {compact ? null : (
            <p className="label-stage-meta">
              Width: {content.widthMm}mm · Height: {content.heightMm}mm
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
