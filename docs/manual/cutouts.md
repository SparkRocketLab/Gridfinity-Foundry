---
title: Photo cutouts
description: Photograph tools on a sheet of paper, trace them, and cut a fitted Gridfinity insert.
order: 4
---

Choose **Cutout** on the home screen. The top bar walks through three steps: Trace, Layout, and Preview. Preview stays unavailable until the traces are ready to cut.

## Photograph the tools

Put the tools on a Letter or A4 sheet and take a photo from above. The file can be JPEG, PNG, GIF, WebP, BMP, TIFF, or HEIC. Set **Paper size** to the sheet you used.

The editor has two modes, Paper and Tool. In Paper, click the four corners of the sheet, starting at the bottom left. That calibration is what turns pixels into millimeters. Until the corners are set, Find tools stays off.

In this example, a vegetable peeler sits on the paper. The four corners of a Letter sheet set the scale. Keep the whole sheet in view until you have marked them.

## Trace

![Vegetable peeler outline traced on a photograph scaled with a sheet of Letter paper](../screenshots/photo-trace.png)

**Find tools** looks for outlines on the page. **Add tool** starts a trace you click in yourself. Each tool has a name you can edit. A listed problem is a button: click it to select that outline.

**Set known length** is the check on the paper scale. Click two points on an outline, type the real distance, and Apply. That length is used for every trace. **Use paper size** drops the measurement and goes back to the sheet. **Remove point** deletes the selected vertex. **Delete tool** removes the whole outline.

Zoom in where the outline changes direction. Drag a point to follow the edge, click an edge to add a point, or choose **Remove point** and click a stray point. Check a known length before moving to Layout.

![Zoomed view of the peeler handle with individual points ready to edit](../screenshots/photo-detail.png)

## Layout

Layout is the bin those outlines will be cut into. Drag a tool to move it. **Auto-place** packs the traces.

- **Pocket depth** is how deep the cavity is, from 1 mm to 80 mm. **Pocket offset** is the solid floor under the cavity, from 0.4 mm to 20 mm. The line under them is the print height in millimeters and in height units.
- **Custom Overall Size** locks the bin to a grid width and length you type, from 1 to 50 units. Leave it off and the bin grows to fit the tools.
- **Custom Grid Size** changes the 42 mm pitch, from 10 mm to 100 mm.
- **Lip Design** is Default or None, the same stacking lip as a bin.
- **Split to build plate** uses the same bed sizes as a baseplate. The dock reports how many segments that bed will need.
- **Trace offset** grows every outline so the tool has room. None is 0 mm, Small is 1.5 mm, Medium is 3 mm, and Large is 4.5 mm.

## Shapes, notches, and text

Add Shapes puts extra cuts on the bin, alongside the traced tools.

- Circle, square, rectangle, and hexagon pockets. Size and cut depth are on the selected shape.
- **Finger notch** asks you to drag a slot across the bin. Escape cancels the drag. Diameter runs from 4 mm to 80 mm.
- **Text** raises letters on the top face. The text can be 48 characters, and the letter height runs from 5 mm to 60 mm.

Select a tool in the list to rotate or delete it. A collision is marked on that row.

### Make room to pick up the tool

In this 2 × 6 layout, the finger notch is 30 mm across and 18 mm deep. Drag it across the pocket where you would grip the tool. Check that the ends extend beyond the traced outline so your fingertips have room on both sides.

![2 × 6 insert layout with a 30 mm finger notch selected](../screenshots/photo-layout.png)

### Printed examples from a kitchen drawer

For a long utensil, position the notch where your fingers naturally reach the handle. In this printed insert, the notch crosses the spatula just behind the blade.

![Spatula in a fitted drawer insert with a finger notch across the handle](../screenshots/printed-spatula.jpg)

For two tools with wide heads, try rotating one by 180° with two clicks of **Rotate 90°**. The brushes below fit head to tail. Check that you can lift either brush without moving the other.

![Two basting brushes in a printed bin with the bristles facing opposite ends](../screenshots/printed-brushes.jpg)

## Preview and export

Orbit the insert and check where the notch meets the tool pocket. If the grip is hard to reach, go back to **Layout** and move the notch.

![Preview of the fitted insert with the finger notch crossing the peeler pocket](../screenshots/photo-preview.png)

Preview shows the bin and the insert. Bin color and Insert color start from Preferences. You can change them for this design.

- **STL.** A mesh for a slicer.
- **STEP.** A solid for SolidWorks and other CAD tools.
- **Bambu 3MF.** A Bambu Studio project with the insert on the bed, the filament from Preferences, the body in the bin color, and only the pocket floors painted in the insert color.
- **Prusa 3MF.** A PrusaSlicer project with the same filament and floor paint.
- **SolidCraft.** A parametric model. Grid, units, height, and each traced pocket stay editable. A pocket's depth, clearance, placement, and outline points are named dimensions. Split inserts write a zip of segment designs.

The filament setting is written into the 3MF. It does not change the insert.
