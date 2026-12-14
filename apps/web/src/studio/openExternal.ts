type TauriInvoke = <T>(
  command: string,
  args?: Record<string, unknown>,
) => Promise<T>;

export function tauriInvoke(): TauriInvoke | null {
  if (typeof window === "undefined") {
    return null;
  }
  const internals = (
    window as Window & { __TAURI_INTERNALS__?: { invoke?: TauriInvoke } }
  ).__TAURI_INTERNALS__;
  if (!internals || typeof internals.invoke !== "function") {
    return null;
  }
  return internals.invoke.bind(internals);
}

/**
 * Open a URL in the system browser when the desktop shell is present.
 * In a normal browser, `window.open` runs before the first await so a click
 * still counts as the user gesture.
 */
export function openExternal(url: string): Promise<void> {
  const invoke = tauriInvoke();
  if (!invoke) {
    window.open(url, "_blank", "noopener,noreferrer");
    return Promise.resolve();
  }
  return invoke("plugin:opener|open_url", { url }).then(
    () => undefined,
    () => {
      window.open(url, "_blank", "noopener,noreferrer");
      return undefined;
    },
  );
}
