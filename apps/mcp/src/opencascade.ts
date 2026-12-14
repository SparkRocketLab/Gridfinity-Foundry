import { createRequire } from "node:module";
import { setOC } from "replicad";
import opencascade from "replicad-opencascadejs";
import { isOpenCascadeReady } from "@gridfinity-studio/geometry";

const require = createRequire(import.meta.url);

let started: Promise<void> | null = null;
let stderrLine = Buffer.alloc(0);

/** OpenCascade writes STEP transfer logs to stdout. MCP reserves stdout for JSON-RPC. */
function writeKernelByte(byte: number): void {
  const next = Buffer.from([byte & 0xff]);
  stderrLine = Buffer.concat([stderrLine, next]);
  if (byte === 10) {
    process.stderr.write(stderrLine);
    stderrLine = Buffer.alloc(0);
  }
}

function writeKernelLine(text: string): void {
  process.stderr.write(text.endsWith("\n") ? text : `${text}\n`);
}

/**
 * Load OpenCascade WASM once for this process.
 * Same bootstrap as the geometry Vitest helper, without Vite's `?url` import.
 */
export function ensureOpenCascade(): Promise<void> {
  if (isOpenCascadeReady()) {
    return Promise.resolve();
  }
  if (!started) {
    const wasmPath = require.resolve("replicad-opencascadejs/wasm");
    const pending = opencascade({
      locateFile: () => wasmPath,
      print: writeKernelLine,
      printErr: writeKernelLine,
      stdout: writeKernelByte,
      stderr: writeKernelByte,
    })
      .then((oc) => {
        setOC(oc);
      })
      .catch((error: unknown) => {
        if (started === pending) {
          started = null;
        }
        throw error;
      });
    started = pending;
  }
  return started;
}
