---
title: Bins
description: Size a Gridfinity bin, add magnets, a label ledge, a scoop, and dividers, then export STL, STEP, or 3MF.
order: 2
---

Choose **Bin** on the home screen, then **Create a bin**. The dock on the left is the design. The view on the right is a preview of the solid.

![A 2 by 1 by 6 bin in the editor, 83.5 by 41.5 by 42 mm](../screenshots/bin.png)

## Size

Width and depth are grid units, from 1 to 50. Height is height units, from 1 to 20. One grid unit is 42 mm, and the bin footprint leaves 0.5 mm of clearance, so a 1×1 bin is 41.5 mm on a side. One height unit is 7 mm, so six units is 42 mm tall. The line under the fields shows the outer size in the current unit.

**Edit cells** turns on a grid over the preview. Each occupied cell shows a minus button. Click it to drop that cell and leave an L, U, or other connected footprint. Empty cells inside the bounding grid show a plus button so a removed cell can come back. A removal that would split the bin into separate pieces stays disabled. Width and depth still describe the bounding rectangle. When the shape is not a full rectangle, the size line also shows the occupied cell count. Inner corners use the same radius as the outer corners, and the notch walls keep the 0.5 mm Gridfinity clearance so a neighboring bin can sit beside them. Dividers, labels, the scoop, magnets, the stacking lip, and split-to-build-plate follow the remaining cells.

## Shell

Style is **Normal**, **Lightweight**, or **Filled**. Wall thickness starts at 1.2 mm and can be set from 0.8 mm to 20 mm.

**Filled** leaves the interior solid. The outside is still a Gridfinity bin, including the base, magnet holes, and stacking lip. Export that solid and cut it in another CAD tool. Wall thickness, labels, the scoop, and dividers stay off while Filled is selected.

## Magnet holes

Turn on **Magnet holes** to add the corner pockets. The Gridfinity magnet is 6.5 mm across, and a thin floor stays under each pocket so a magnet does not fall through.

## Labels

**Labels** adds a ledge on one edge. Label edge is South, North, East, or West. Label style is **12 mm label** for tape, or **3D printed label** for a plate you print separately in [Labels](labels.md). Label length is the full side, or a custom length from 8 mm to 400 mm, centered on that side.

## Scoop

**Scoop** cuts a finger radius into a wall so you can reach the contents. Scoop edge picks the wall. If a label ledge is on, the scoop starts on the opposite edge. Radius is the size of that cut.

## Dividers

**Dividers** splits the opening into compartments. Compartments X and Compartments Y each run from 1 to 12. Interior wall is the divider thickness, starting at 0.8 mm. Turning dividers off returns the bin to a single opening.

## Stacking lip

**Default** keeps the lip that lets another bin stack on top. **None** leaves the rim off.

## Preview and export

Bin color starts from the base color in Preferences. The button stays quiet until the solid is ready.

- **STL.** A mesh for a slicer.
- **STEP.** A solid for another CAD tool.
- **Bambu 3MF.** A Bambu Studio project with the bin on the bed, the filament from Preferences, and the bin in the bin color.
- **Prusa 3MF.** A PrusaSlicer project with the same filament and bin color.
- **SolidCraft.** A parametric model. Grid, units, height, wall, floor, dividers, labels, scoops, and top text stay editable. Occupied cells stay in an irregular bin. Magnet holes and the stacking lip match the bin. A filled bin keeps the cavity cut suppressed, ready to turn on in the timeline. Split bins write a zip of segment designs.

The filament setting is written into the 3MF. It does not change the bin. A message about the bin not fitting stays in the app. It is a geometry note, and it is not sent anywhere.
