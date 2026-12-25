import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import path from "node:path";

export const MCP_BUNDLE_PACKAGES = [
  { rel: "apps/mcp", name: "mcp" },
  { rel: "packages/app-core", name: "app-core" },
  { rel: "packages/document", name: "document" },
  { rel: "packages/exporters", name: "exporters" },
  { rel: "packages/geometry", name: "geometry" },
  { rel: "packages/gridfinity", name: "gridfinity" },
];

function walkFiles(directory, files = []) {
  if (!existsSync(directory)) {
    return files;
  }
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, files);
      continue;
    }
    if (entry.isFile()) {
      files.push(full);
    }
  }
  return files;
}

/** Hash the compiled package files that the MCP bundle actually ships. */
export function packageContentHash(packageDir) {
  const hash = createHash("sha256");
  for (const sub of ["dist", "assets"]) {
    const root = path.join(packageDir, sub);
    for (const file of walkFiles(root).sort()) {
      hash.update(path.relative(packageDir, file).split(path.sep).join("/"));
      hash.update("\0");
      hash.update(readFileSync(file));
      hash.update("\0");
    }
  }
  return hash.digest("hex");
}

export function workspacePackageHashes(repoRoot) {
  return MCP_BUNDLE_PACKAGES.map(({ rel, name }) => ({
    name,
    hash: packageContentHash(path.join(repoRoot, rel)),
  }));
}

export function assertVendorMatchesWorkspace(repoRoot, vendorRoot) {
  for (const { rel, name } of MCP_BUNDLE_PACKAGES) {
    const workspaceHash = packageContentHash(path.join(repoRoot, rel));
    const vendorHash = packageContentHash(path.join(vendorRoot, name));
    if (workspaceHash !== vendorHash) {
      throw new Error(
        `Vendored ${name} does not match the workspace package ${rel}.`,
      );
    }
  }
}

function studioModulePath(bundleRoot, name) {
  return path.join(bundleRoot, "node_modules", "@gridfinity-studio", name);
}

export function assertLinkedStudioPackages(bundleRoot) {
  for (const { name } of MCP_BUNDLE_PACKAGES) {
    const linked = studioModulePath(bundleRoot, name);
    const vendor = path.join(bundleRoot, "vendor", name);
    if (!existsSync(linked) || !existsSync(vendor)) {
      throw new Error(`MCP bundle is missing ${name}.`);
    }
    if (realpathSync(linked) !== realpathSync(vendor)) {
      throw new Error(
        `MCP bundle has a second ${name} copy under node_modules.`,
      );
    }
  }
}

/** Point every studio package in node_modules at the matching vendor copy. */
export function linkStudioPackages(bundleRoot) {
  const modules = path.join(bundleRoot, "node_modules", "@gridfinity-studio");
  mkdirSync(modules, { recursive: true });
  for (const { name } of MCP_BUNDLE_PACKAGES) {
    const linked = studioModulePath(bundleRoot, name);
    const vendor = path.join(bundleRoot, "vendor", name);
    if (existsSync(linked) && realpathSync(linked) === realpathSync(vendor)) {
      continue;
    }
    rmSync(linked, { recursive: true, force: true });
    const relative = path.relative(path.dirname(linked), vendor);
    symlinkSync(
      relative,
      linked,
      process.platform === "win32" ? "junction" : "dir",
    );
  }
}

export function bundleLinksAndHashesMatch(repoRoot, bundleRoot) {
  try {
    if (!existsSync(path.join(bundleRoot, "vendor"))) {
      return false;
    }
    assertVendorMatchesWorkspace(repoRoot, path.join(bundleRoot, "vendor"));
    assertLinkedStudioPackages(bundleRoot);
    return true;
  } catch {
    return false;
  }
}
