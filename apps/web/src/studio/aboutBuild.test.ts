import { describe, expect, it } from "vitest";
import { describeBuild } from "./aboutBuild";

describe("describeBuild", () => {
  it("names the desktop system", () => {
    expect(
      describeBuild(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
        true,
      ),
    ).toEqual({ system: "macOS", runtime: "Desktop app" });
    expect(describeBuild("Windows NT 10.0", true).system).toBe("Windows");
    expect(describeBuild("X11; Linux x86_64", false)).toEqual({
      system: "Linux",
      runtime: "Browser",
    });
  });

  it("does not call Android a Linux machine", () => {
    expect(describeBuild("Linux; Android 14", false).system).toBe("Android");
  });
});
