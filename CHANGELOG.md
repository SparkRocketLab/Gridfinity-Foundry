# 0.3.0

December 27, 2026

A bin can drop cells and keep an L, U, or other connected footprint. Preferences now store the default body and insert colors, and those colors go into 3MF exports. SolidCraft models keep more of the design editable, including a 3D cutout cavity.

## Bins

- **Edit cells** turns on a grid over the preview. Drop a cell to leave an L, U, or other connected footprint, or put a removed cell back. A removal that would split the bin into separate pieces stays disabled.
- Width and depth still describe the bounding rectangle. When the shape is not a full rectangle, the size line also shows the occupied cell count.
- Inner corners use the same radius as the outer corners. Notch walls keep the 0.5 mm Gridfinity clearance so a neighboring bin can sit beside them.
- Dividers, labels, the scoop, magnets, the stacking lip, and split-to-build-plate follow the remaining cells.
- Export a SolidCraft model of an irregular bin. The occupied cells stay in the design.

## Baseplates

- A screw-only plate STEP keeps the M3 countersink.

## Photo cutouts and 3D cutouts

- Photo tracing uses the ONNX Runtime files that ship with the studio. The app does not load that runtime from the network.
- A 3D cutout STEP download is a B-rep solid when the cavity boolean succeeds. If that cut or the clearance offset cannot complete, Foundry writes a faceted STEP from the preview mesh and says so.
- If an insert boolean cannot be applied, the export stops instead of writing a solid that skipped the cut.
- Export a SolidCraft model of a 3D cutout. The STL or STEP is imported and a clearance cavity is cut, including the Z-sweep that opens the burial. A 2D cutout stays a silhouette pocket.

## SolidCraft

- A bin SolidCraft model keeps grid, units, height, wall, floor, dividers, labels, scoops, and top text editable. Split bins write a zip of segment designs.
- A baseplate SolidCraft model keeps columns, rows, grid pitch, edge spacers, magnet pockets, screw holes, ultralight walls, and peanut keys editable. Split plates write a zip of segment designs. Screw-only plates keep the countersink.
- A photo cutout SolidCraft model keeps each traced pocket editable.

## Preferences

- **Base color** is the default body color for bins, baseplates, photo cutouts, and 3D cutouts.
- **Insert color** is the default cutout-floor color.
- A new design starts from those colors. Bambu and Prusa 3MF files use the colors currently selected in the open design. On a photo cutout or a 3D cutout, only the pocket floors are painted, in the insert color.

## Agents

- `configure_bin` accepts occupied cells, so an agent can design an L, U, or other connected footprint.
- The server writes SolidCraft models, including a 3D cutout with the neighboring CAD file.

## Installers

- macOS Apple Silicon (macOS 11 or later), Windows 10 or later, and Linux x86_64 (deb, rpm, AppImage, and Flatpak).
- This release is unsigned. macOS and Windows ask you to confirm the app the first time it opens.

# 0.2.0

December 13, 2026

Photo cutouts and 3D cutouts now export the same 3MF and SolidCraft files as bins. The installer includes an agent command, so Cursor or Claude Desktop can design and export without the studio open.

## Bins

- A filled bin is a solid blank for cutting in another CAD tool.
- Export a Bambu Studio 3MF or a Prusa 3MF. Preferences writes the filament into the project.
- Export a SolidCraft model. Grid, units, height, wall, and floor stay editable. A filled bin keeps the cavity cut suppressed.

## Baseplates

- Export a SolidCraft socket plate. Columns, rows, grid pitch, and edge spacers stay editable.
- Printer presets include the Prusa CORE One beds.

## Photo cutouts and 3D cutouts

- Export a Bambu Studio 3MF or a Prusa 3MF of the insert.
- Export a SolidCraft model. Traced pockets stay editable. A 3D cutout pocket follows the model's footprint. The exact 3D surface stays in the STL, STEP, and 3MF.
- The manual walks through a peeler traced from a photo and a whistle loaded from a model.

## Preferences

- Length fields can show millimeters or inches. A saved design keeps its own sizes.

## Agents

- The installer includes `gridfinity-foundry-mcp`. Node is inside that command.
- **Connect AI assistants…** writes that command into Cursor and Claude Desktop when those apps are already installed. An entry you have edited is left alone.
- The server designs bins, baseplates, and pocket shapes, then writes STL, STEP, and 3MF. The library inside the app stays in the app.

## Installers

- macOS Apple Silicon (macOS 11 or later), Windows 10 or later, and Linux x86_64 (deb, rpm, AppImage, and Flatpak).
- This release is unsigned. macOS and Windows ask you to confirm the app the first time it opens.
- Installers are larger than 0.1.0 because they include Node and the geometry kernel for the agent command.

# 0.1.0

December 12, 2026

First public release of [Gridfinity Foundry](https://sparkrocketlab.com/software/gridfinity-foundry/). Design bins, baseplates, photo cutouts, 3D cutouts, and labels on your computer. Saved designs stay in a library on that computer.

## Bins

- Open Gridfinity bins. Width, depth, and height are units: 42 mm across, and 7 mm of height.
- Normal or lightweight shell, with a wall thickness you set.
- Magnet holes, a stacking lip, dividers, a finger scoop, and a label ledge for 12 mm tape or a printed label.
- Export STL or STEP.

## Baseplates

- Size a grid by columns and rows, or by the inside of a drawer.
- Ultralightweight, lightweight, magnet, or screw-hole plates.
- Drawer fit leaves clearance, or fills the drawer with edge spacers.
- Split a plate across the printer bed. Presets include Bambu Lab and Prusa beds, or a custom size.
- Connector peanuts along the edges, including extra peanuts when a plate is split.
- Export STL, STEP, a Bambu Studio 3MF, or a Prusa 3MF.

## Photo cutouts

- Photograph tools on a Letter or A4 sheet and cut pockets in a bin. Photos can be JPEG, PNG, HEIC, and the other common image types.
- Calibrate the sheet from its corners, trace tools, and set pocket depth, floor thickness, and offset.
- Circle, square, rectangle, and hexagon pockets, a finger notch, and raised rim text.
- Export STL or STEP.

## 3D cutouts

- Load an STL, STEP, or STP model and cut a cavity that clears it.
- Choose which face points down. A 3D cut buries half the model height. A 2D outline cuts a flat-floored pocket.
- Clearance expands the cavity. Pocket offset sinks the model deeper.
- Export STL or STEP.

## Labels

- Fastener, resistor, and general labels, with an optional QR line.
- Tape labels are 9 mm or 12 mm tall. A printed plate is sized to the bin wall.
- Fastener labels cover metric and imperial catalogs.
- Tape exports PNG. A plate exports STL.

## Library

- Save stores a design on this computer. The same name updates the open design. A new name stores another one.
- Export library writes the library to one zip. Import library reads that zip back.
- Preferences remember the filament written into 3MF files, the default printer bed, the theme, and the length unit.
- An unexpected failure can open a report you paste into a GitHub issue. The app does not send that report itself.

## Installers

- macOS Apple Silicon (macOS 11 or later), Windows 10 or later, and Linux x86_64 (deb, rpm, AppImage, and Flatpak).
- This release is unsigned. macOS and Windows ask you to confirm the app the first time it opens.

Gridfinity Foundry is MIT licensed. Open CASCADE Technology, used by the geometry kernel, stays under the LGPL-2.1.
