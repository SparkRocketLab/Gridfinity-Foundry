type ReturnHotkeyEvent = {
  key: string;
  repeat?: boolean;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  isComposing?: boolean;
  target?: EventTarget | null;
};

function closestOf(
  target: EventTarget | null | undefined,
  selector: string,
): boolean {
  const node = target as { closest?: (value: string) => unknown } | null;
  return typeof node?.closest === "function" && Boolean(node.closest(selector));
}

export function shouldAddLabelOnReturn(event: ReturnHotkeyEvent): boolean {
  if (event.key !== "Enter" || event.repeat) {
    return false;
  }
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) {
    return false;
  }
  if (event.isComposing) {
    return false;
  }
  if (closestOf(event.target, "textarea, [contenteditable='true']")) {
    return false;
  }
  if (
    closestOf(
      event.target,
      "button, [role='button'], [role='radio'], select, option",
    )
  ) {
    return false;
  }
  if (closestOf(event.target, ".label-picker-menu, .label-picker")) {
    return false;
  }
  return true;
}
