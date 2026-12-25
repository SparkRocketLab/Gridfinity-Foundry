---
title: Library and files
description: Save designs on this computer, move the library as a zip, and see what each export format keeps.
order: 7
---

## The library

Save writes the open design into the library on this computer. The home screen lists recent designs, and each product card lists its own. Rename and Delete are on those rows. Delete asks before it removes the design.

Nothing in the library is uploaded. To move it to another computer, use the menu.

- **Export library** writes every saved design to one zip.
- **Import library** reads that zip back.

## Preferences

Preferences is in the same menu.

- **Filament** is PLA or PETG. It is written into Bambu and Prusa 3MF files. The model itself does not change.
- **Base color** is the default body color for bins, baseplates, photo cutouts, and 3D cutouts. It starts as gray.
- **Insert color** is the default cutout-floor color. It starts as white.
- **Units** is millimeters or inches. Length fields and the top bar use this choice. It starts in millimeters. Dimensions are stored in millimeters, and inches are a display of those values.
- **Default printer** is the bed a new design uses when you split to the build plate. The presets are the Bambu Lab and Prusa beds listed in [Baseplates](baseplates.md), or a custom bed from 50 mm to 1000 mm. Saved designs keep the bed they already have.
- **Theme** is light or dark.

## What an export contains

- **STL** is a mesh of the solid for a slicer. Bins, baseplates, photo cutouts, 3D cutouts, and printed label plates can all write one.
- **STEP** is the same solid for SolidWorks and other CAD tools. Label plates do not write STEP. They write STL.
- **Bambu 3MF** and **Prusa 3MF** are for bins, baseplates, photo cutouts, and 3D cutouts. A bin, a photo cutout, or a 3D cutout is one object on the bed. A split plate becomes one plate, or one bed, per segment. The file carries the filament from Preferences. The body uses the color currently selected in the design and is left unpainted. On a photo cutout or a 3D cutout, only the pocket floors are painted, in the insert color currently selected in the design.
- **SolidCraft** is a parametric model of a bin, a baseplate, a photo cutout, or a 3D cutout. Open it in SolidCraft and edit the named dimensions. A 3D cutout keeps the imported model and cuts a clearance cavity.
- **PNG** is a tape label, at 9 mm or 12 mm tall.

The theme and the length unit are not in the STL or STEP. Preview color changes stay in the open design. Bambu and Prusa 3MF files keep the colors used at export.

## When something goes wrong

A bin that does not fit, or any other ordinary geometry message, stays on the screen. It is not a bug report.

An unexpected crash opens a report in the app. **File report** copies that text and opens the [bug report form](https://github.com/SparkRocketLab/Gridfinity-Foundry/issues/new?template=bug_report.yml). Sign in with your GitHub account, paste the report, and submit it. The app does not send the report by itself. Delete anything you do not want public before pasting.

## License

Gridfinity Foundry is [MIT licensed](https://github.com/SparkRocketLab/Gridfinity-Foundry/blob/main/LICENSE.md). The geometry kernel includes Open CASCADE Technology under the LGPL-2.1. That license stays on Open Cascade. The notices are in [THIRD_PARTY_NOTICES.md](https://github.com/SparkRocketLab/Gridfinity-Foundry/blob/main/THIRD_PARTY_NOTICES.md).
