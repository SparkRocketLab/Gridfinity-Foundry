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
