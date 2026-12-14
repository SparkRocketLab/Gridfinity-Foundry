import { existsSync } from "node:fs";
import { access, constants, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const SERVER_ID = "gridfinity-foundry";
const FLATPAK_APP_ID = "com.sparkrocketlab.GridfinityFoundry";
const FLATPAK_ARGS = [
  "run",
  "--command=gridfinity-foundry-mcp",
  FLATPAK_APP_ID,
] as const;

export type LauncherSpec = {
  command: string;
  args?: string[];
};

type ServerEntry = {
  command?: string;
  args?: string[];
} & Record<string, unknown>;

type ClientId = "cursor" | "claude-desktop";

type ClientTarget = {
  id: ClientId;
  label: string;
  directory: string;
  file: string;
};

export type SetupOptions = LauncherSpec & {
  dryRun?: boolean;
  home?: string;
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
};

function baseName(filePath: string): string {
  const normalized = filePath.replace(/\\/g, "/");
  const slash = normalized.lastIndexOf("/");
  return slash >= 0 ? normalized.slice(slash + 1) : normalized;
}

function isOurServerArg(arg: string): boolean {
  const normalized = arg.replace(/\\/g, "/");
  return (
    normalized.endsWith("/@gridfinity-studio/mcp/dist/index.js") ||
    normalized.endsWith("/apps/mcp/dist/index.js")
  );
}

function isOurEntry(entry: ServerEntry): boolean {
  if (typeof entry.command !== "string" || entry.command.length === 0) {
    return false;
  }
  const args = Array.isArray(entry.args) ? entry.args : [];
  const name = baseName(entry.command).toLowerCase();
  if (name === "flatpak") {
    return (
      args.length === FLATPAK_ARGS.length &&
      FLATPAK_ARGS.every((arg, index) => args[index] === arg)
    );
  }
  if (name === "gridfinity-foundry-mcp" || name === "gridfinity-foundry-mcp.cmd") {
    return args.length === 0;
  }
  if (name === "node" || name === "node.exe") {
    return args.length === 1 && typeof args[0] === "string" && isOurServerArg(args[0]);
  }
  return false;
}

export function resolveLauncher(input: {
  bundledCommand?: string;
  execPath: string;
  scriptPath: string;
  insideFlatpak?: boolean;
}): LauncherSpec {
  const insideFlatpak = input.insideFlatpak ?? existsSync("/.flatpak-info");
  if (insideFlatpak) {
    return { command: "flatpak", args: [...FLATPAK_ARGS] };
  }
  if (input.bundledCommand) {
    return { command: input.bundledCommand };
  }
  return { command: input.execPath, args: [input.scriptPath] };
}

function sameLauncher(entry: ServerEntry, desired: LauncherSpec): boolean {
  if (entry.command !== desired.command) {
    return false;
  }
  const current = Array.isArray(entry.args) ? entry.args : [];
  const next = desired.args ?? [];
  if (current.length !== next.length) {
    return false;
  }
  return current.every((arg, index) => arg === next[index]);
}

function desiredEntry(desired: LauncherSpec): ServerEntry {
  const entry: ServerEntry = { command: desired.command };
  if (desired.args && desired.args.length > 0) {
    entry.args = [...desired.args];
  }
  return entry;
}

export function clientTargets(
  home: string,
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv,
): ClientTarget[] {
  const claudeDirectory =
    platform === "win32"
      ? path.join(env.APPDATA ?? path.join(home, "AppData", "Roaming"), "Claude")
      : platform === "darwin"
        ? path.join(home, "Library", "Application Support", "Claude")
        : path.join(home, ".config", "Claude");
  return [
    {
      id: "cursor",
      label: "Cursor",
      directory: path.join(home, ".cursor"),
      file: path.join(home, ".cursor", "mcp.json"),
    },
    {
      id: "claude-desktop",
      label: "Claude Desktop",
      directory: claudeDirectory,
      file: path.join(claudeDirectory, "claude_desktop_config.json"),
    },
  ];
}

type ConfigUpdate =
  | { action: "add" | "update" | "unchanged"; config: Record<string, unknown> }
  | { action: "leave"; reason: string };

export function updateConfig(config: unknown, desired: LauncherSpec): ConfigUpdate {
  if (typeof config !== "object" || config === null || Array.isArray(config)) {
    return { action: "leave", reason: "the file is not a JSON object" };
  }
  const root = config as Record<string, unknown>;
  const servers = root.mcpServers;
  if (
    servers !== undefined &&
    (typeof servers !== "object" || servers === null || Array.isArray(servers))
  ) {
    return { action: "leave", reason: "mcpServers is not an object" };
  }
  const table = { ...((servers as Record<string, unknown> | undefined) ?? {}) };
  const current = table[SERVER_ID];
  if (current === undefined) {
    table[SERVER_ID] = desiredEntry(desired);
    return {
      action: "add",
      config: { ...root, mcpServers: table },
    };
  }
  if (typeof current !== "object" || current === null || Array.isArray(current)) {
    return {
      action: "leave",
      reason: "the gridfinity-foundry entry is not a command",
    };
  }
  const entry = current as ServerEntry;
  if (!isOurEntry(entry)) {
    return { action: "leave", reason: "its command was edited" };
  }
  if (sameLauncher(entry, desired)) {
    return { action: "unchanged", config: root };
  }
  table[SERVER_ID] = desiredEntry(desired);
  return {
    action: "update",
    config: { ...root, mcpServers: table },
  };
}

async function directoryExists(directory: string): Promise<boolean> {
  try {
    await access(directory, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

function line(label: string, text: string): string {
  return `${label}: ${text}`;
}

export async function runSetup(options: SetupOptions): Promise<string> {
  const home = options.home ?? process.env.HOME ?? process.env.USERPROFILE ?? "";
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const dryRun = options.dryRun === true;
  const desired: LauncherSpec = {
    command: options.command,
    ...(options.args && options.args.length > 0 ? { args: options.args } : {}),
  };
  const lines: string[] = [];
  for (const client of clientTargets(home, platform, env)) {
    if (!(await directoryExists(client.directory))) {
      lines.push(line(client.label, "skipped, no config folder"));
      continue;
    }
    let parsed: unknown = { mcpServers: {} };
    let existed = true;
    try {
      const text = await readFile(client.file, "utf8");
      try {
        parsed = JSON.parse(text);
      } catch {
        lines.push(
          line(
            client.label,
            `${dryRun ? "would leave" : "left"} ${client.file} alone because it is not JSON`,
          ),
        );
        continue;
      }
    } catch {
      existed = false;
    }
    const update = updateConfig(parsed, desired);
    if (update.action === "leave") {
      lines.push(
        line(
          client.label,
          `${dryRun ? "would leave" : "left"} ${client.file} alone because ${update.reason}`,
        ),
      );
      continue;
    }
    if (update.action === "unchanged") {
      lines.push(line(client.label, `${client.file} is already connected`));
      continue;
    }
    const verb = dryRun
      ? update.action === "add" && !existed
        ? "would write"
        : "would update"
      : update.action === "add" && !existed
        ? "wrote"
        : "updated";
    if (!dryRun) {
      await writeFile(
        client.file,
        `${JSON.stringify(update.config, null, 2)}\n`,
        "utf8",
      );
    }
    lines.push(line(client.label, `${verb} ${client.file}`));
  }
  return `${lines.join("\n")}\n`;
}
