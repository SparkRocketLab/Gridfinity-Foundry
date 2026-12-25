import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  MCP_BUNDLE_PACKAGES,
  assertLinkedStudioPackages,
  assertVendorMatchesWorkspace,
  packageContentHash,
} from "./mcpBundle.mjs";

const temps = [];

function tempDir() {
  const dir = mkdtempSync(path.join(tmpdir(), "mcp-bundle-"));
  temps.push(dir);
  return dir;
}

function writePackage(root, name, files) {
  const dir = path.join(root, name);
  mkdirSync(path.join(dir, "dist"), { recursive: true });
  writeFileSync(path.join(dir, "package.json"), `${JSON.stringify({ name })}\n`);
  for (const [rel, contents] of Object.entries(files)) {
    const full = path.join(dir, rel);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, contents);
  }
  return dir;
}

afterEach(() => {
  while (temps.length > 0) {
    rmSync(temps.pop(), { recursive: true, force: true });
  }
});

describe("MCP bundle packages", () => {
  it("stages the workspace MCP packages, including geometry", () => {
    assert.deepEqual(
      MCP_BUNDLE_PACKAGES.map((entry) => entry.name),
      ["mcp", "app-core", "document", "exporters", "geometry", "gridfinity"],
    );
  });
});

describe("packageContentHash", () => {
  it("changes when a nested geometry file changes", () => {
    const root = tempDir();
    const pkg = writePackage(root, "geometry", {
      "dist/index.js": "export const a = 1;\n",
      "dist/insert/meshCutters.js": "export const cut = 1;\n",
    });
    const before = packageContentHash(pkg);
    writeFileSync(
      path.join(pkg, "dist/insert/meshCutters.js"),
      "export const cut = 2;\n",
    );
    assert.notEqual(packageContentHash(pkg), before);
  });
});

describe("assertVendorMatchesWorkspace", () => {
  it("accepts vendor copies whose hashes match the workspace packages", () => {
    const workspace = tempDir();
    const vendor = tempDir();
    for (const { rel, name } of MCP_BUNDLE_PACKAGES) {
      writePackage(workspace, rel, { "dist/index.js": `${name}\n` });
      writePackage(vendor, name, { "dist/index.js": `${name}\n` });
    }
    assertVendorMatchesWorkspace(workspace, vendor);
  });

  it("rejects a vendor geometry copy that drifted from the workspace package", () => {
    const workspace = tempDir();
    const vendor = tempDir();
    for (const { rel, name } of MCP_BUNDLE_PACKAGES) {
      writePackage(workspace, rel, { "dist/index.js": `${name}\n` });
      writePackage(vendor, name, { "dist/index.js": `${name}\n` });
    }
    writeFileSync(
      path.join(vendor, "geometry", "dist", "index.js"),
      "stale geometry\n",
    );
    assert.throws(
      () => assertVendorMatchesWorkspace(workspace, vendor),
      /geometry/,
    );
  });
});

describe("assertLinkedStudioPackages", () => {
  it("accepts node_modules studio packages that resolve to vendor", () => {
    const bundle = tempDir();
    const vendor = path.join(bundle, "vendor");
    const modules = path.join(bundle, "node_modules", "@gridfinity-studio");
    mkdirSync(modules, { recursive: true });
    for (const { name } of MCP_BUNDLE_PACKAGES) {
      writePackage(vendor, name, { "dist/index.js": `${name}\n` });
      symlinkSync(
        path.join("..", "..", "vendor", name),
        path.join(modules, name),
      );
    }
    assertLinkedStudioPackages(bundle);
  });

  it("rejects a second geometry copy under node_modules", () => {
    const bundle = tempDir();
    const vendor = path.join(bundle, "vendor");
    const modules = path.join(bundle, "node_modules", "@gridfinity-studio");
    mkdirSync(modules, { recursive: true });
    for (const { name } of MCP_BUNDLE_PACKAGES) {
      writePackage(vendor, name, { "dist/index.js": `${name}\n` });
      if (name === "geometry") {
        writePackage(modules, name, { "dist/index.js": "copied geometry\n" });
        continue;
      }
      symlinkSync(
        path.join("..", "..", "vendor", name),
        path.join(modules, name),
      );
    }
    assert.throws(() => assertLinkedStudioPackages(bundle), /geometry/);
  });
});
