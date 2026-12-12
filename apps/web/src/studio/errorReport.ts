import { version as appVersion } from "../../package.json";

/** Public issue form. People paste the report after signing in with their own account. */
export const GITHUB_NEW_ISSUE_URL =
  "https://github.com/SparkRocketLab/Gridfinity-Design-Studio/issues/new?template=bug_report.yml";

const BREADCRUMB_LIMIT = 8;
const DUPLICATE_WINDOW_MS = 1500;

const SCREEN_LABELS: Record<string, string> = {
  home: "Home",
  baseplate: "Baseplate",
  inserts: "Cutout",
  box: "Bin",
  labels: "Labels",
  collection: "Collection",
  meshCutout: "3D Cutout",
};

export type ErrorReportContext = {
  version: string;
  platform: string;
  screen: string;
  breadcrumbs: readonly string[];
};

export type ErrorReport = {
  text: string;
};

type ErrorReportListener = (report: ErrorReport) => void;

let screen = "home";
const breadcrumbs: string[] = [];
let listener: ErrorReportListener | null = null;
let pending: ErrorReport | null = null;
let lastDeliveryKey = "";
let lastDeliveryAt = 0;
let globalReportingInstalled = false;

export function shortenHomePaths(text: string): string {
  return text
    .replace(/[A-Za-z]:\\Users\\[^\\\s]+/g, "~")
    .replace(/\/Users\/[^/\s]+/g, "~")
    .replace(/\/home\/[^/\s]+/g, "~");
}

export function noteStudioScreen(next: string): void {
  const label = SCREEN_LABELS[next] ?? next;
  if (next === screen && breadcrumbs.length > 0) {
    return;
  }
  screen = next;
  const entry = `Opened ${label}`;
  if (breadcrumbs[breadcrumbs.length - 1] === entry) {
    return;
  }
  breadcrumbs.push(entry);
  if (breadcrumbs.length > BREADCRUMB_LIMIT) {
    breadcrumbs.shift();
  }
}

export function resetErrorReportTrailForTests(): void {
  screen = "home";
  breadcrumbs.length = 0;
  lastDeliveryKey = "";
  lastDeliveryAt = 0;
  pending = null;
}

export function currentErrorReportContext(): ErrorReportContext {
  return {
    version: appVersion,
    platform: describePlatform(),
    screen,
    breadcrumbs: [...breadcrumbs],
  };
}

export function buildErrorReport(
  error: unknown,
  source: string,
  context: ErrorReportContext,
): string {
  const described = describeError(error);
  const trail =
    context.breadcrumbs.length > 0 ? context.breadcrumbs.join("\n") : "(none)";
  const stack = described.stack ? `\nStack:\n${described.stack}` : "";
  return shortenHomePaths(
    [
      "Gridfinity Foundry error report",
      `Version: ${context.version}`,
      `Platform: ${context.platform}`,
      `Screen: ${context.screen}`,
      `Source: ${source}`,
      "",
      "Trail:",
      trail,
      "",
      "Error:",
      described.message,
      stack,
    ].join("\n"),
  );
}

export function presentErrorReport(details: {
  source: string;
  error: unknown;
}): void {
  const described = describeError(details.error);
  const key = `${details.source}\n${described.message}`;
  const now = Date.now();
  if (key === lastDeliveryKey && now - lastDeliveryAt < DUPLICATE_WINDOW_MS) {
    return;
  }
  lastDeliveryKey = key;
  lastDeliveryAt = now;
  const report = {
    text: buildErrorReport(
      details.error,
      details.source,
      currentErrorReportContext(),
    ),
  };
  if (listener) {
    listener(report);
  } else {
    pending = report;
  }
}

export function subscribeErrorReports(next: ErrorReportListener): () => void {
  listener = next;
  if (pending) {
    const queued = pending;
    pending = null;
    next(queued);
  }
  return () => {
    if (listener === next) {
      listener = null;
    }
  };
}

export function installGlobalErrorReporting(): void {
  if (globalReportingInstalled || typeof window === "undefined") {
    return;
  }
  globalReportingInstalled = true;
  window.addEventListener("error", (event) => {
    presentErrorReport({
      source: "window",
      error: event.error ?? event.message,
    });
  });
  window.addEventListener("unhandledrejection", (event) => {
    presentErrorReport({
      source: "unhandled rejection",
      error: event.reason,
    });
  });
}

export async function fileErrorReport(
  text: string,
): Promise<"copied" | "copy-failed"> {
  // Open before any await so the browser still treats this as the click.
  const opened = openIssuePage();
  const copied = (await copyErrorReport(text)) ? "copied" : "copy-failed";
  await opened;
  return copied;
}

export async function copyErrorReport(text: string): Promise<boolean> {
  if (copyWithSelection(text)) {
    return true;
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function copyWithSelection(text: string): boolean {
  if (typeof document === "undefined") {
    return false;
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.top = "0";
  area.style.left = "0";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.focus();
  area.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  }
  area.remove();
  return copied;
}

export async function takePendingNativeCrash(): Promise<string | null> {
  const invoke = tauriInvoke();
  if (!invoke) {
    return null;
  }
  const text = await invoke<string | null>("take_pending_crash_report");
  if (!text || !text.trim()) {
    return null;
  }
  return text;
}

function describeError(error: unknown): { message: string; stack?: string } {
  if (error instanceof Error) {
    return {
      message: error.message || error.name || "Unknown error",
      stack: error.stack,
    };
  }
  if (typeof error === "string") {
    return { message: error || "Unknown error" };
  }
  if (error == null) {
    return { message: "Unknown error" };
  }
  try {
    return { message: JSON.stringify(error) };
  } catch {
    return { message: "Unknown error" };
  }
}

function describePlatform(): string {
  if (typeof navigator === "undefined") {
    return "unknown";
  }
  const platform = navigator.platform || "";
  const agent = navigator.userAgent || "";
  if (platform && agent) {
    return `${platform} — ${agent}`;
  }
  return platform || agent || "unknown";
}

async function openIssuePage(): Promise<void> {
  const invoke = tauriInvoke();
  if (invoke) {
    try {
      await invoke("plugin:opener|open_url", { url: GITHUB_NEW_ISSUE_URL });
      return;
    } catch {
      // Fall through to a normal window open.
    }
  }
  window.open(GITHUB_NEW_ISSUE_URL, "_blank", "noopener,noreferrer");
}

type TauriInvoke = <T>(
  command: string,
  args?: Record<string, unknown>,
) => Promise<T>;

function tauriInvoke(): TauriInvoke | null {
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
