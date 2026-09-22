import { useStudioTheme } from "./ThemeProvider";

/** Latte (light) and Mocha (dark), matching the Catppuccin flavors. */
export function ThemeToggle() {
  const { theme, setTheme } = useStudioTheme();
  return (
    <div className="theme-toggle" role="group" aria-label="Color theme">
      <span className="theme-toggle-label">Theme</span>
      <div className="theme-toggle-options">
        <button
          type="button"
          className={theme === "latte" ? "active" : undefined}
          aria-pressed={theme === "latte"}
          title="Latte, light"
          onClick={() => setTheme("latte")}
        >
          <span className="theme-swatch is-latte" aria-hidden="true" />
          Latte
        </button>
        <button
          type="button"
          className={theme === "mocha" ? "active" : undefined}
          aria-pressed={theme === "mocha"}
          title="Mocha, dark"
          onClick={() => setTheme("mocha")}
        >
          <span className="theme-swatch is-mocha" aria-hidden="true" />
          Mocha
        </button>
      </div>
    </div>
  );
}
