---
title: Baseplates
description: Size a Gridfinity baseplate to a drawer, split it across the printer bed, and export STL, STEP, or 3MF.
order: 3
---

Choose **Baseplate** on the home screen. The plate is the grid bins click into. The Dimensions section at the bottom of the dock shows the plate size as you change it.

![A 3 by 2 lightweight baseplate, 126 by 84 mm](../screenshots/baseplate.png)

## Style

Style picks how much plastic is in the plate, and how bins attach.

- **Ultralightweight.** Thin walls between the sockets.
- **Lightweight.** A light frame with more material at the corners.
- **Magnets.** Magnet pockets in the corners of each cell.
- **Screw holes.** M3 clearance holes with a countersink.

Plate color starts from the base color in Preferences. You can change it for this design.

## Grid

**Size by drawer** takes the inside width and depth of the drawer, from 10 mm to 2000 mm. Columns and rows then follow the drawer, and you cannot type them by hand.

**Undersize** leaves 1.5 mm of clearance on each side so the plate drops in. **Exact** fills the drawer. When there is leftover room, **Width spacers** and **Depth spacers** put that room on the edges. The sliders split it left and right, or front and back.

With Size by drawer off, Columns and Rows are the grid, from 1 to 50. A 3×2 plate at the standard 42 mm pitch is 126 × 84 mm.

## Split to the build plate

**Split to build plate** breaks a plate that is larger than the printer into segments. The bed can be a preset or a custom size from 50 mm to 1000 mm on a side.

- Bambu Lab A1 mini, 180 × 180 mm
- Bambu Lab X1C / P1S / A1, 256 × 256 mm
- Bambu Lab H2S, 340 × 320 mm
- Bambu Lab H2D, 350 × 320 mm
- Prusa MK4 / MK4S, 250 × 210 mm
- Prusa CORE One / CORE One+, 250 × 220 mm
- Prusa CORE One L / CORE One L+, 300 × 300 mm
- Prusa XL / XL+, 360 × 360 mm

The default printer in Preferences is used for new designs. A design you have already saved keeps the bed it was given.

## Interconnects and grid pitch

**Interconnects** adds connector peanuts so segments lock together. Extra peanuts adds more of them along an edge. **Custom grid size** changes the pitch from the 42 mm default, anywhere from 10 mm to 100 mm in 0.5 mm steps. Turn it off to return to 42 mm.

## Export

Baseplates export five ways.

- **STL.** A mesh for a slicer.
- **STEP.** A solid for another CAD tool.
- **Bambu 3MF.** One plate per segment, with the filament from Preferences and the plate in the plate color.
- **Prusa 3MF.** One bed per segment, with the same filament and plate color.
- **SolidCraft.** A parametric socket plate. Columns, rows, grid pitch, edge spacers, magnet pockets, screw holes, ultralight walls, and peanut slots stay editable. Peanut keys are extra bodies. Split plates write a zip of segment designs. Screw-only plates keep the countersink. Foundry STEP of a screw-only plate includes the M3 through hole and the countersink. A plate with both magnets and screws matches the hole diameters and depths. SolidCraft can leave about 0.16% extra volume on a 2×1 hardware plate, and the leftover boolean of that difference does not close.

The filament setting is written into the 3MF. It does not change the plate.
