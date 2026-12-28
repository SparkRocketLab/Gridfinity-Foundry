---
title: Agents
description: Install the Gridfinity Foundry MCP server and call it from an agent.
order: 8
---

# Agents

An MCP client can design bins, baseplates, and pocketed inserts, then write STL, STEP, 3MF, and SolidCraft. The server speaks standard input and output. It has no port. The desktop app can stay closed.

Designs live in a JSON file you choose. The library inside the app stays in that app.

## Install

Install Gridfinity Foundry. The installer includes `gridfinity-foundry-mcp`, and Node is inside that command.

Open the app and choose **Gridfinity Foundry → Connect AI assistants…**. That writes a `gridfinity-foundry` server into the assistants already on this computer:

- Cursor, when `~/.cursor` exists, in `~/.cursor/mcp.json`
- Claude Desktop, when its config folder exists

The `command` is the full path of the launcher, so it does not need to be on `PATH`. An entry whose command or arguments were edited is left alone. Setup does not start the assistant. The app does not rewrite these files when it opens.

`setup --dry-run` prints the same report and writes nothing.

The same step from a terminal:

```bash
"/Applications/Gridfinity Foundry.app/Contents/Resources/mcp/gridfinity-foundry-mcp" setup
```

On Windows the launcher is `mcp\gridfinity-foundry-mcp.cmd` in the folder that contains the program. On a Linux deb or rpm it is `/usr/lib/Gridfinity Foundry/mcp/gridfinity-foundry-mcp`. Flatpak uses a different command:

```bash
flatpak run --command=gridfinity-foundry-mcp com.sparkrocketlab.GridfinityFoundry setup
```

Run setup again after you move the app.

## Run

The assistant starts the launcher. With no arguments it is the server, on standard input and output. There is no port and no URL. The desktop window can stay closed.

The first tool that rebuilds a solid loads OpenCascade inside that process. Later calls in that process reuse it.

## Development

From a clone of this repo, with Node.js 20 or later:

```bash
npm install
npm run mcp:build
```

That build compiles the document model, grid math, geometry kernel, exporters, commands, and the server. Point the client at the built file, and set the working directory to the repo root so document paths resolve there.

```json
{
  "mcpServers": {
    "gridfinity-foundry": {
      "command": "node",
      "args": ["/absolute/path/to/Gridfinity-Foundry/apps/mcp/dist/index.js"],
      "cwd": "/absolute/path/to/Gridfinity-Foundry"
    }
  }
}
```

In Cursor, put that object in `.cursor/mcp.json` inside the repo, or in `~/.cursor/mcp.json`. Replace both paths with the clone on this computer.

`node apps/mcp/dist/index.js setup` writes that node command into the same client files. `npm run mcp` builds and then starts the server. Run `node apps/mcp/dist/index.js` in a terminal and it waits for a client, with no banner. Stop it with Control-C.

After you pull new code, run `npm run mcp:build` again before the client reconnects.

## A session

Pass `path` on every tool. Relative paths use the server working directory. The server creates missing parent folders.

`create_document` writes the file. `configure_bin`, `configure_baseplate`, and `add_pocket_shape` read it, change it, and write it back. `describe_document` reports sizes and kernel diagnostics. `export_model` writes the mesh or solid beside the JSON, or to `outputPath`.

A 2 by 1 by 6 bin with magnets:

1. `create_document` with `path` `designs/socket-bin.json` and `kind` `bin`.
2. `configure_bin` with that path, `unitsX` 2, `unitsY` 1, `heightUnits` 6, and `magnets` true.
3. `export_model` with that path and `format` `stl`.

The server writes `designs/socket-bin.json` and `designs/bin-2x1x6u.stl`. `describe_document` on the same path reports a footprint of 83.5 by 41.5 mm and a height of 42 mm. One grid cell is 42 mm. One height unit is 7 mm.

The first call that rebuilds a solid loads OpenCascade. Later calls in that process reuse it.

## Tools

Each tool returns JSON. A failure returns the reason as text.

### create_document

Writes a new file.

| Argument | Meaning |
| --- | --- |
| path | Document JSON to create. |
| kind | `bin` starts a 2 by 1 by 6 bin. `baseplate` starts a 3 by 2 baseplate. `insert` starts a cutout bin for pockets. |
| title | Optional design name. |
| overwrite | Optional. Replace an existing file. |

Returns the document summary: id, title, grid pitch, features, and pockets.

### open_document

Reads a document and returns the same summary. An older schema is upgraded and written back. The summary then includes `migrated: true`.

| Argument | Meaning |
| --- | --- |
| path | Document JSON to read. |

### configure_bin

Changes the bin. Omitted fields stay as they are. A file with no bin gains a 2 by 1 by 6 bin first.

| Argument | Meaning |
| --- | --- |
| path | Document JSON. |
| unitsX, unitsY | Grid cells. |
| occupiedCells | Occupied `{ col, row }` cells inside that grid. Omit for a full rectangle. Cells must stay 4-connected. Pass `null` to restore a full rectangle. |
| heightUnits | Height in 7 mm units. |
| gridSizeMm | Grid pitch in millimeters. 42 is the standard. Unit counts stay put. |
| wallThicknessMm, interiorWallThicknessMm | Outer wall and divider thickness. |
| compartmentsX, compartmentsY | Divider grid. 1 means one compartment. |
| binStyle | `normal` or `lightweight`. |
| lipDesign | `default` or `none`. |
| magnets | Magnet sockets in the base. |
| labelSlot, labelStyle, labelLengthMm | Label ledge. `labelStyle` is `tape12` or `printed`. Length 0 spans the compartment side. |
| frontSide | `south`, `north`, `east`, or `west`. |
| fingerScoop, fingerScoopSide, fingerScoopLengthMm, fingerScoopOffsetMm, fingerScoopRadiusMm | Floor scoop. |

Returns the updated summary, including footprint and height in millimeters.

### configure_baseplate

Changes the baseplate. Omitted fields stay as they are. A file with no baseplate gains a 3 by 2 plate first. `gridSizeMm` is the pitch for the whole document.

| Argument | Meaning |
| --- | --- |
| path | Document JSON. |
| gridSizeMm, unitsX, unitsY | Pitch and grid cells. |
| magnets, screws | Magnet sockets, or M3 screw holes at cell corners. |
| ultralight | Skeleton walls between cell corners. |
| interconnects, peanutExtraCount | Peanut sockets, plus extra printed peanut keys. |
| splitToBuildPlate, buildPlateWidthMm, buildPlateDepthMm | Split the plate across the bed. |
| spacerWestMm, spacerEastMm, spacerSouthMm, spacerNorthMm | Extra rim around the grid. |

Returns the updated summary, including plate width and depth in millimeters.

### add_pocket_shape

Adds one pocket. A file with no bin gains a cutout bin first. The bin height follows the pocket depth.

| Argument | Meaning |
| --- | --- |
| path | Document JSON. |
| kind | `circle`, `square`, `rectangle`, `hexagon`, or `fingerNotch`. |
| sizeMm | Circle, square, or hexagon size. |
| widthMm, heightMm | Rectangle width and depth in the layout. |
| depthMm | Pocket depth. |
| diameterMm, lengthMm | Finger notch size. |
| xMm, yMm | Pocket center. Pass both, or neither to center the pocket. |

Returns the updated summary. The new pocket is in `pockets`, with its id, name, depth, and center.

### describe_document

Returns the summary plus `diagnostics`, `meshCount`, and `solidCount`.

| Argument | Meaning |
| --- | --- |
| path | Document JSON. |
| evaluate | Rebuild the solid and collect kernel diagnostics. Defaults to true. `false` returns sizes only. |

### export_model

Writes a print file or a SolidCraft model. STL, STEP, and SolidCraft with several separate parts come back as a zip, and `zipped` is true. 3MF stays one file.

| Argument | Meaning |
| --- | --- |
| path | Document JSON. |
| format | `stl`, `step`, `bambu-3mf`, `prusa-3mf`, or `solidcraft`. |
| outputPath | Optional file to write. Omit it and the export lands beside the JSON. |
| filament | `PLA` or `PETG`, written into 3MF project settings. |

Returns `path`, `documentPath`, `format`, `filename`, `bytes`, `zipped`, and `diagnostics`.

## What this server covers

Bins, baseplates, and shaped pockets. STL, STEP, Bambu Studio 3MF, Prusa 3MF, and SolidCraft.

Photo tracing, the Three.js window, and the in-app library stay in the app. A 3D cutout document can still export when the STL or STEP sits beside the JSON. This server reads and writes the document JSON path you pass. The library zip remains a whole-library archive.
