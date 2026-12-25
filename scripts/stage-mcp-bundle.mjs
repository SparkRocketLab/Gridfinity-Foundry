import { execFileSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  MCP_BUNDLE_PACKAGES,
  assertLinkedStudioPackages,
  assertVendorMatchesWorkspace,
  bundleLinksAndHashesMatch,
  linkStudioPackages,
  workspacePackageHashes,
} from "./mcpBundle.mjs";

const NODE_VERSION = "22.24.0";

function run(file, args, options = {}) {
  execFileSync(file, args, {
    ...options,
    shell: process.platform === "win32" && file === "npm",
  });
}

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputDir = path.join(repoRoot, "apps/desktop/src-tauri/resources/mcp");
const cacheDir = path.join(repoRoot, "apps/desktop/src-tauri/resources/.cache");

function nodeTarget() {
  const { platform, arch } = process;
  if (platform === "darwin" && arch === "arm64") {
    return { id: "darwin-arm64", binary: path.join("bin", "node"), name: "node" };
  }
  if (platform === "darwin" && arch === "x64") {
    return { id: "darwin-x64", binary: path.join("bin", "node"), name: "node" };
  }
  if (platform === "linux" && arch === "x64") {
    return { id: "linux-x64", binary: path.join("bin", "node"), name: "node" };
  }
  if (platform === "win32" && arch === "x64") {
    return { id: "win-x64", binary: "node.exe", name: "node.exe" };
  }
  throw new Error(
    `No bundled Node ${NODE_VERSION} for ${platform} ${arch}. The installer targets macOS Apple Silicon, Windows x64, and Linux x64.`,
  );
}

function stampText() {
  const lines = [NODE_VERSION, process.platform, process.arch];
  const hashes = workspacePackageHashes(repoRoot);
  for (const [index, { rel }] of MCP_BUNDLE_PACKAGES.entries()) {
    lines.push(`${rel}:${hashes[index].hash}`);
  }
  return `${lines.join("\n")}\n`;
}

function archiveName(target) {
  const base = `node-v${NODE_VERSION}-${target.id}`;
  return target.id.startsWith("win-") ? `${base}.zip` : `${base}.tar.gz`;
}

async function downloadNode(target) {
  mkdirSync(cacheDir, { recursive: true });
  const archive = path.join(cacheDir, archiveName(target));
  if (!existsSync(archive)) {
    const url = `https://nodejs.org/dist/v${NODE_VERSION}/${archiveName(target)}`;
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Could not download ${url} (${response.status}).`);
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    writeFileSync(archive, bytes);
  }
  const extracted = path.join(cacheDir, `node-v${NODE_VERSION}-${target.id}`);
  if (!existsSync(path.join(extracted, target.binary))) {
    rmSync(extracted, { recursive: true, force: true });
    mkdirSync(extracted, { recursive: true });
    execFileSync(
      "tar",
      ["-xf", archive, "-C", extracted, "--strip-components=1", "--no-same-owner"],
      { stdio: "inherit" },
    );
  }
  return path.join(extracted, target.binary);
}

function copyPackage(rel, name, vendorRoot) {
  const source = path.join(repoRoot, rel);
  const destination = path.join(vendorRoot, name);
  mkdirSync(destination, { recursive: true });
  cpSync(path.join(source, "package.json"), path.join(destination, "package.json"));
  cpSync(path.join(source, "dist"), path.join(destination, "dist"), {
    recursive: true,
  });
  const assets = path.join(source, "assets");
  if (existsSync(assets)) {
    cpSync(assets, path.join(destination, "assets"), { recursive: true });
  }
  const pkg = JSON.parse(readFileSync(path.join(destination, "package.json"), "utf8"));
  delete pkg.devDependencies;
  delete pkg.scripts;
  if (pkg.dependencies) {
    for (const dep of Object.keys(pkg.dependencies)) {
      if (dep.startsWith("@gridfinity-studio/")) {
        pkg.dependencies[dep] = `file:../${dep.slice("@gridfinity-studio/".length)}`;
      }
    }
  }
  writeFileSync(path.join(destination, "package.json"), `${JSON.stringify(pkg, null, 2)}\n`);
}

function pruneMultiWasm(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      pruneMultiWasm(full);
      continue;
    }
    if (entry.name.startsWith("replicad_multi.")) {
      rmSync(full);
    }
  }
}

function localizeSymlinks(directory, root) {
  const rootPrefix = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) {
      const target = readlinkSync(full);
      const absolute = path.resolve(path.dirname(full), target);
      const inside = absolute === root || absolute.startsWith(rootPrefix);
      if (!inside) {
        rmSync(full);
        cpSync(absolute, full, { recursive: true, verbatimSymlinks: true });
        if (lstatSync(full).isDirectory()) {
          localizeSymlinks(full, root);
        }
        continue;
      }
      const relative = path.relative(path.dirname(full), absolute);
      if (relative !== target) {
        rmSync(full);
        symlinkSync(relative, full);
      }
      continue;
    }
    if (entry.isDirectory()) {
      localizeSymlinks(full, root);
    }
  }
}

function writeLaunchers(directory, nodeName) {
  const entry = path
    .join("node_modules", "@gridfinity-studio", "mcp", "dist", "index.js")
    .split(path.sep)
    .join("/");
  const unix = `#!/bin/sh
set -e
SOURCE=$0
while [ -L "$SOURCE" ]; do
  LINK_DIR=$(CDPATH= cd -- "$(dirname "$SOURCE")" && pwd)
  TARGET=$(readlink "$SOURCE")
  case $TARGET in
    /*) SOURCE=$TARGET ;;
    *) SOURCE=$LINK_DIR/$TARGET ;;
  esac
done
HERE=$(CDPATH= cd -- "$(dirname "$SOURCE")" && pwd)
export GRIDFINITY_FOUNDRY_MCP_BIN="$HERE/gridfinity-foundry-mcp"
exec "$HERE/${nodeName}" "$HERE/${entry}" "$@"
`;
  writeFileSync(path.join(directory, "gridfinity-foundry-mcp"), unix, { mode: 0o755 });
  chmodSync(path.join(directory, "gridfinity-foundry-mcp"), 0o755);
  const windows = `@echo off
setlocal
set "HERE=%~dp0"
set "GRIDFINITY_FOUNDRY_MCP_BIN=%~dp0gridfinity-foundry-mcp.cmd"
"%HERE%${nodeName}" "%HERE%${entry.replaceAll("/", "\\")}" %*
`;
  writeFileSync(path.join(directory, "gridfinity-foundry-mcp.cmd"), windows);
}

async function stageBundle() {
  const target = nodeTarget();
  run("npm", ["run", "build", "-w", "@gridfinity-studio/mcp"], {
    cwd: repoRoot,
    stdio: "inherit",
  });

  const stamp = stampText();
  const stampFile = path.join(outputDir, ".stamp");
  const launcherName =
    process.platform === "win32" ? "gridfinity-foundry-mcp.cmd" : "gridfinity-foundry-mcp";
  if (
    existsSync(stampFile) &&
    readFileSync(stampFile, "utf8") === stamp &&
    existsSync(path.join(outputDir, launcherName)) &&
    existsSync(path.join(outputDir, target.name)) &&
    bundleLinksAndHashesMatch(repoRoot, outputDir)
  ) {
    process.stdout.write(`MCP bundle is up to date at ${outputDir}\n`);
    return;
  }

  const stage = path.join(tmpdir(), `gridfinity-foundry-mcp-${process.pid}`);
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(stage, { recursive: true });

  try {
    const vendor = path.join(stage, "vendor");
    mkdirSync(vendor, { recursive: true });
    for (const { rel, name } of MCP_BUNDLE_PACKAGES) {
      copyPackage(rel, name, vendor);
    }
    assertVendorMatchesWorkspace(repoRoot, vendor);
    writeFileSync(
      path.join(stage, "package.json"),
      `${JSON.stringify(
        {
          name: "gridfinity-foundry-mcp-bundle",
          private: true,
          dependencies: {
            "@gridfinity-studio/mcp": "file:./vendor/mcp",
          },
        },
        null,
        2,
      )}\n`,
    );
    run(
      "npm",
      ["install", "--omit=dev", "--no-audit", "--no-fund", "--ignore-scripts"],
      {
        cwd: stage,
        stdio: "inherit",
        env: {
          ...process.env,
          npm_config_update_notifier: "false",
          npm_config_install_links: "false",
        },
      },
    );
    pruneMultiWasm(path.join(stage, "node_modules"));
    localizeSymlinks(path.join(stage, "node_modules"), stage);
    linkStudioPackages(stage);
    assertLinkedStudioPackages(stage);
    assertVendorMatchesWorkspace(repoRoot, vendor);
    const nodeBinary = await downloadNode(target);
    cpSync(nodeBinary, path.join(stage, target.name));
    if (process.platform !== "win32") {
      chmodSync(path.join(stage, target.name), 0o755);
    }
    writeLaunchers(stage, target.name);
    writeFileSync(path.join(stage, ".stamp"), stamp);
    rmSync(outputDir, { recursive: true, force: true });
    mkdirSync(path.dirname(outputDir), { recursive: true });
    cpSync(stage, outputDir, { recursive: true, verbatimSymlinks: true });
    assertVendorMatchesWorkspace(repoRoot, path.join(outputDir, "vendor"));
    assertLinkedStudioPackages(outputDir);
    process.stdout.write(`Staged MCP bundle at ${outputDir}\n`);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

const invokedDirectly =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  await stageBundle();
}
