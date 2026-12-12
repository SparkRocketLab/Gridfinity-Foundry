# Gridfinity Foundry

AI-assisted parametric CAD for Gridfinity design and tool organization.

Web-first, local-first studio for generating baseplates, bins, labels, and custom inserts; tracing tools from photographs; arranging multi-tool layouts; and exporting manufacturing files (STL, 3MF, STEP, DXF, SVG, PDF). Desktop offline and mobile capture are planned as shells around the same core—not separate products.

## Architecture

**Meshes and Three.js scenes are never the source of truth.**

| Layer | Package | Role |
| --- | --- | --- |
| Document model | `@gridfinity-studio/document` | Versioned project schema (tools, depths, features, assets) |
| Gridfinity domain | `@gridfinity-studio/gridfinity` | Pure grid math and parametric feature builders |
| Geometry kernel | `@gridfinity-studio/geometry` | OpenCascade WASM worker (evaluate B-rep) |
| Exporters | `@gridfinity-studio/exporters` | STL / 3MF / STEP / DXF / SVG / PDF adapters |
| Vision / AI | `@gridfinity-studio/vision` | Photo calibrate, measure, trace → document patches |
| App core | `@gridfinity-studio/app-core` | Commands, undo/redo, layout packing, session services |
| Web client | `apps/web` | React + Vite PWA studio |

Evaluation runs client-side in a Web Worker. Cloud is optional (AI, sync, community). Future Tauri desktop and mobile capture reuse these packages.

## Monorepo

```
apps/web
apps/desktop
packages/document
packages/gridfinity
packages/geometry
packages/exporters
packages/vision
packages/app-core
```

## Development

```bash
npm install
npm run dev
```

Open the baseplate generator: set grid size (default 42 mm), columns, and rows. Preview updates live; use **Download STL** for a printable file.

```bash
npm test
npm run build
```

### Desktop (macOS Apple Silicon)

Requires [Rust](https://rustup.rs/) (`rustc` / `cargo`). Builds an unsigned `.app` / `.dmg` only for `aarch64-apple-darwin`.

```bash
npm run desktop:dev    # Vite + Tauri window
npm run desktop:build  # packages under apps/desktop/src-tauri/target/...
```

First open of an unsigned build: right-click the app → **Open** (Gatekeeper).

## License

MIT — see [LICENSE.md](LICENSE.md).
