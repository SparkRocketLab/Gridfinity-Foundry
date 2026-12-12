import { describe, expect, it } from "vitest";
import {
  GITHUB_NEW_ISSUE_URL,
  buildErrorReport,
  noteStudioScreen,
  presentErrorReport,
  resetErrorReportTrailForTests,
  shortenHomePaths,
  subscribeErrorReports,
} from "./errorReport";

describe("shortenHomePaths", () => {
  it("replaces a macOS or Linux home directory", () => {
    expect(shortenHomePaths("failed at /Users/Nate/Models/bin.stl")).toBe(
      "failed at ~/Models/bin.stl",
    );
    expect(shortenHomePaths("open /home/nate/projects/part.step")).toBe(
      "open ~/projects/part.step",
    );
  });

  it("replaces a Windows user profile", () => {
    expect(shortenHomePaths("failed at C:\\Users\\Nate\\Models\\bin.stl")).toBe(
      "failed at ~\\Models\\bin.stl",
    );
  });
});

describe("buildErrorReport", () => {
  it("includes the failure, version, platform, screen, and breadcrumbs", () => {
    const text = buildErrorReport(new Error("kernel exploded"), "geometry evaluation", {
      version: "0.1.0",
      platform: "MacIntel — test",
      screen: "baseplate",
      breadcrumbs: ["Opened Home", "Opened Baseplate"],
    });

    expect(text).toContain("Version: 0.1.0");
    expect(text).toContain("Platform: MacIntel — test");
    expect(text).toContain("Screen: baseplate");
    expect(text).toContain("Source: geometry evaluation");
    expect(text).toContain("Opened Baseplate");
    expect(text).toContain("kernel exploded");
    expect(text).toContain("Stack:");
  });

  it("shortens home paths inside the error", () => {
    const text = buildErrorReport(
      new Error("could not read /Users/Nate/secret/part.stl"),
      "export",
      {
        version: "0.1.0",
        platform: "test",
        screen: "home",
        breadcrumbs: [],
      },
    );

    expect(text).toContain("~/secret/part.stl");
    expect(text).not.toContain("/Users/Nate");
  });
});

describe("presentErrorReport", () => {
  it("delivers one report when the same failure is raised twice in a row", () => {
    resetErrorReportTrailForTests();
    noteStudioScreen("baseplate");
    const seen: string[] = [];
    const stop = subscribeErrorReports((report) => {
      seen.push(report.text);
    });

    presentErrorReport({
      source: "react",
      error: new Error("render failed"),
    });
    presentErrorReport({
      source: "react",
      error: new Error("render failed"),
    });

    expect(seen).toHaveLength(1);
    expect(seen[0]).toContain("render failed");
    expect(seen[0]).toContain("Opened Baseplate");
    expect(GITHUB_NEW_ISSUE_URL).toBe(
      "https://github.com/SparkRocketLab/Gridfinity-Design-Studio/issues/new?template=bug_report.yml",
    );
    stop();
  });
});
