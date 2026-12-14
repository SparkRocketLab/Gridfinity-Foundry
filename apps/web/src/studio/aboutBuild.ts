export type BuildInfo = {
  system: string;
  runtime: string;
};

export function describeBuild(userAgent: string, desktop: boolean): BuildInfo {
  let system = "Unknown system";
  if (/Windows/i.test(userAgent)) {
    system = "Windows";
  } else if (/Mac/i.test(userAgent)) {
    system = "macOS";
  } else if (/Android/i.test(userAgent)) {
    system = "Android";
  } else if (/Linux|X11/i.test(userAgent)) {
    system = "Linux";
  }
  return {
    system,
    runtime: desktop ? "Desktop app" : "Browser",
  };
}
