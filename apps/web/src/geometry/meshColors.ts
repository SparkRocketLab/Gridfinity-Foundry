/** Default baseplate preview fill (theme accent blue, soft). */
export const DEFAULT_BASEPLATE_COLOR = "#dbe8fc";

/** Darken a hex color toward black for CAD-style edge lines. */
export function darkenHex(hex: string, factor = 0.55): string {
  const raw = hex.trim().replace(/^#/, "");
  const full =
    raw.length === 3
      ? raw
          .split("")
          .map((c) => c + c)
          .join("")
      : raw;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return "#333333";
  }
  const t = Math.min(1, Math.max(0, factor));
  const channel = (start: number) => {
    const value = Number.parseInt(full.slice(start, start + 2), 16);
    return Math.round(value * t)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${channel(0)}${channel(2)}${channel(4)}`;
}
