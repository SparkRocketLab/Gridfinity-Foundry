/** Catppuccin flavor applied to the document. */
export type StudioTheme = "latte" | "mocha";

export const THEME_STORAGE_KEY = "gridfinity-studio-theme";

export function resolveTheme(
  stored: string | null,
  prefersDark: boolean,
): StudioTheme {
  if (stored === "latte" || stored === "mocha") {
    return stored;
  }
  return prefersDark ? "mocha" : "latte";
}

export function readStoredTheme(): StudioTheme | null {
  if (typeof localStorage === "undefined") {
    return null;
  }
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return stored === "latte" || stored === "mocha" ? stored : null;
  } catch {
    return null;
  }
}

export function readInitialTheme(): StudioTheme {
  if (typeof window === "undefined") {
    return "latte";
  }
  const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)")
    .matches ?? false;
  return resolveTheme(readStoredTheme(), prefersDark);
}

export function storeTheme(theme: StudioTheme): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    /* private mode and disabled storage keep the in-memory choice */
  }
}

const THEME_CHROME: Record<StudioTheme, string> = {
  latte: "#eff1f5",
  mocha: "#1e1e2e",
};

/** Paint `data-theme` and the browser chrome color before the next frame. */
export function applyTheme(theme: StudioTheme): void {
  if (typeof document === "undefined") {
    return;
  }
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme === "mocha" ? "dark" : "light";
  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute("content", THEME_CHROME[theme]);
}

/** Declared value of a theme custom property. Canvas and WebGL cannot see `var()`. */
export function themeColor(name: `--${string}`, fallback: string): string {
  if (typeof document === "undefined") {
    return fallback;
  }
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return value || fallback;
}
