import { mkdir, readFile, writeFile } from "node:fs/promises";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { resolveLauncher, runSetup, updateConfig } from "./setup.js";

let home: string;

afterEach(async () => {
  if (home) {
    await rm(home, { recursive: true, force: true });
  }
});

async function makeHome(): Promise<string> {
  home = await mkdtemp(path.join(tmpdir(), "gf-mcp-setup-"));
  return home;
}

describe("updateConfig", () => {
  it("adds a server beside ones already in the file", () => {
    const update = updateConfig(
      { mcpServers: { other: { command: "other" } } },
      { command: "/Apps/gridfinity-foundry-mcp" },
    );
    expect(update.action).toBe("add");
    if (update.action === "leave") {
      return;
    }
    expect(update.config.mcpServers).toEqual({
      other: { command: "other" },
      "gridfinity-foundry": { command: "/Apps/gridfinity-foundry-mcp" },
    });
  });

  it("updates a launcher path and leaves an edited command", () => {
    const moved = updateConfig(
      {
        mcpServers: {
          "gridfinity-foundry": { command: "/old/gridfinity-foundry-mcp" },
        },
      },
      { command: "/new/gridfinity-foundry-mcp" },
    );
    expect(moved.action).toBe("update");

    const edited = updateConfig(
      {
        mcpServers: {
          "gridfinity-foundry": {
            command: "/old/gridfinity-foundry-mcp",
            args: ["--extra"],
          },
        },
      },
      { command: "/new/gridfinity-foundry-mcp" },
    );
    expect(edited.action).toBe("leave");
  });

  it("replaces the flatpak command when setup runs from another install", () => {
    const update = updateConfig(
      {
        mcpServers: {
          "gridfinity-foundry": {
            command: "flatpak",
            args: [
              "run",
              "--command=gridfinity-foundry-mcp",
              "com.sparkrocketlab.GridfinityFoundry",
            ],
          },
        },
      },
      { command: "/Applications/gridfinity-foundry-mcp" },
    );
    expect(update.action).toBe("update");
  });

  it("treats a node invocation of this server as ours", () => {
    const update = updateConfig(
      {
        mcpServers: {
          "gridfinity-foundry": {
            command: "/usr/local/bin/node",
            args: ["/repo/apps/mcp/dist/index.js"],
          },
        },
      },
      { command: "/Applications/gridfinity-foundry-mcp" },
    );
    expect(update.action).toBe("update");
  });
});

describe("resolveLauncher", () => {
  it("records the bundled launcher, and the flatpak command inside Flatpak", () => {
    expect(
      resolveLauncher({
        bundledCommand: "/Applications/gridfinity-foundry-mcp",
        execPath: "/usr/local/bin/node",
        scriptPath: "/bundle/index.js",
        insideFlatpak: false,
      }),
    ).toEqual({ command: "/Applications/gridfinity-foundry-mcp" });
    expect(
      resolveLauncher({
        bundledCommand: "/app/lib/gridfinity-foundry-mcp/gridfinity-foundry-mcp",
        execPath: "/usr/bin/node",
        scriptPath: "/app/lib/gridfinity-foundry-mcp/node_modules/@gridfinity-studio/mcp/dist/index.js",
        insideFlatpak: true,
      }),
    ).toEqual({
      command: "flatpak",
      args: [
        "run",
        "--command=gridfinity-foundry-mcp",
        "com.sparkrocketlab.GridfinityFoundry",
      ],
    });
  });
});

describe("runSetup", () => {
  it("writes Cursor when that folder exists and skips a missing Claude folder", async () => {
    const directory = await makeHome();
    await mkdir(path.join(directory, ".cursor"));
    const report = await runSetup({
      command: "/Apps/gridfinity-foundry-mcp",
      home: directory,
      platform: "darwin",
      env: {},
    });
    expect(report).toContain(`wrote ${path.join(directory, ".cursor", "mcp.json")}`);
    expect(report).toContain("Claude Desktop: skipped, no config folder");
    const saved = JSON.parse(
      await readFile(path.join(directory, ".cursor", "mcp.json"), "utf8"),
    ) as { mcpServers: { "gridfinity-foundry": { command: string } } };
    expect(saved.mcpServers["gridfinity-foundry"].command).toBe(
      "/Apps/gridfinity-foundry-mcp",
    );
  });

  it("does not write files on a dry run and leaves an edited entry", async () => {
    const directory = await makeHome();
    const cursor = path.join(directory, ".cursor");
    await mkdir(cursor);
    const file = path.join(cursor, "mcp.json");
    const original = {
      mcpServers: {
        "gridfinity-foundry": { command: "/custom/tool", args: ["serve"] },
      },
    };
    await writeFile(file, `${JSON.stringify(original)}\n`, "utf8");
    const report = await runSetup({
      command: "/Apps/gridfinity-foundry-mcp",
      dryRun: true,
      home: directory,
      platform: "linux",
      env: {},
    });
    expect(report).toContain("would leave");
    expect(report).toContain("its command was edited");
    const saved = JSON.parse(await readFile(file, "utf8")) as typeof original;
    expect(saved).toEqual(original);
  });

  it("uses the Windows Claude config folder when it exists", async () => {
    const directory = await makeHome();
    const roaming = path.join(directory, "Roaming");
    await mkdir(path.join(roaming, "Claude"), { recursive: true });
    const report = await runSetup({
      command: "C:\\Program Files\\gridfinity-foundry-mcp.cmd",
      home: directory,
      platform: "win32",
      env: { APPDATA: roaming },
    });
    expect(report).toContain("Cursor: skipped, no config folder");
    const claudeFile = path.join(roaming, "Claude", "claude_desktop_config.json");
    expect(report).toContain(`wrote ${claudeFile}`);
    const saved = JSON.parse(await readFile(claudeFile, "utf8")) as {
      mcpServers: { "gridfinity-foundry": { command: string; args?: string[] } };
    };
    expect(saved.mcpServers["gridfinity-foundry"]).toEqual({
      command: "C:\\Program Files\\gridfinity-foundry-mcp.cmd",
    });
  });
});
