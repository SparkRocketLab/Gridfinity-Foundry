import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import pocketStackUrl from "./pocket-stack.png";

export function PocketStackTip({ label }: { label: string }) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const hideTimer = useRef(0);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });

  const show = () => {
    window.clearTimeout(hideTimer.current);
    const rect = btnRef.current?.getBoundingClientRect();
    if (rect) {
      setPos({ top: Math.max(12, rect.top - 24), left: rect.right + 10 });
    }
    setOpen(true);
  };

  const hide = () => {
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setOpen(false), 160);
  };

  return (
    <span className="field-tip">
      <button
        ref={btnRef}
        type="button"
        className="field-tip-btn"
        aria-label={`${label} diagram`}
        onMouseEnter={show}
        onFocus={show}
        onMouseLeave={hide}
        onBlur={hide}
      >
        i
      </button>
      {open
        ? createPortal(
            <span
              className="field-tip-pop"
              style={{ top: pos.top, left: pos.left }}
              role="tooltip"
              onMouseEnter={show}
              onMouseLeave={hide}
            >
              <img
                src={pocketStackUrl}
                alt="Cross-section: lip, pocket depth, pocket offset, and socket"
              />
            </span>,
            document.body,
          )
        : null}
    </span>
  );
}
