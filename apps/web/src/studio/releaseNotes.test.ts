import { describe, expect, it } from "vitest";
import changelog from "../../../../CHANGELOG.md?raw";
import {
  DOCS_URL,
  ISSUE_CHOOSER_URL,
  PRODUCT_SITE_URL,
} from "./links";
import { inlineText, parseInline, parseReleaseNotes } from "./releaseNotes";

describe("parseReleaseNotes", () => {
  it("keeps headings, paragraphs, lists, bold text, and http links", () => {
    const blocks = parseReleaseNotes(
      [
        "# 0.1.0",
        "",
        "First public release of [Gridfinity Foundry](https://sparkrocketlab.com/software/gridfinity-foundry/).",
        "",
        "## Bins",
        "",
        "- **Open** bins",
        "- Export STL",
        "",
        "See [javascript](javascript:alert(1)) later.",
      ].join("\n"),
    );

    expect(blocks.map((block) => block.kind)).toEqual([
      "heading",
      "paragraph",
      "heading",
      "list",
      "paragraph",
    ]);
    expect(blocks[0]).toMatchObject({ level: 1 });
    expect(inlineText(blocks[0]!.kind === "heading" ? blocks[0].text : [])).toBe(
      "0.1.0",
    );
    const intro = blocks[1];
    expect(intro?.kind).toBe("paragraph");
    if (intro?.kind === "paragraph") {
      expect(intro.text).toContainEqual({
        kind: "link",
        text: "Gridfinity Foundry",
        href: "https://sparkrocketlab.com/software/gridfinity-foundry/",
      });
    }
    const list = blocks[3];
    expect(list?.kind).toBe("list");
    if (list?.kind === "list") {
      expect(list.items[0]).toContainEqual({ kind: "strong", text: "Open" });
    }
    expect(parseInline("[javascript](javascript:alert(1))")).toEqual([
      { kind: "text", text: "[javascript](javascript:alert(1))" },
    ]);
  });

  it("reads the current notes and keeps 0.1.0", () => {
    const blocks = parseReleaseNotes(changelog);
    const headings = blocks
      .filter((block) => block.kind === "heading")
      .map((block) => inlineText(block.text));
    expect(headings[0]).toBe("0.3.0");
    expect(headings).toContain("0.2.0");
    expect(headings).toContain("0.1.0");
    expect(headings).toEqual(
      expect.arrayContaining([
        "Bins",
        "Baseplates",
        "Photo cutouts",
        "3D cutouts",
        "SolidCraft",
        "Preferences",
        "Agents",
        "Labels",
        "Library",
        "Installers",
      ]),
    );
    expect(changelog).toContain(PRODUCT_SITE_URL);
    expect(DOCS_URL).toBe(
      "https://sparkrocketlab.com/software/gridfinity-foundry/docs/",
    );
    expect(ISSUE_CHOOSER_URL).toBe(
      "https://github.com/SparkRocketLab/Gridfinity-Foundry/issues/new/choose",
    );
  });
});
