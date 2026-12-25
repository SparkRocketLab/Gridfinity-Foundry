---
title: 3D cutouts
description: Load an STL or STEP model, choose the face that sits in the bin, and cut a clearance cavity.
order: 5
---

Choose **3D Cutout** on the home screen. The steps are Upload, Orient, Layout, and Preview. Orient and Layout open after a model is loaded. Preview opens after the layout can be cut.

## Upload

The file is an STL, a STEP, or an STP. The dock shows the model's width, depth, and height after it loads. **Replace model** swaps in another file.

## Orient

Pick the face that points down into the bin: Front, Back, Left, Right, Top, or Bottom. The preview updates as you pick. **Use this face** continues to Layout. **Change face** comes back to this step later.

For the whistle shown here, select **Bottom**. Check the ring end in the solid preview before choosing **Use this face**.

![Whistle model with the bottom face selected in Orient](../screenshots/whistle-orient.png)

## Layout

Position the model on the bin. Clearance expands the cavity around it.

- **3D mesh** cuts the solid shape. Half the model height is buried. Pocket offset sinks it deeper than that and raises the print height.
- **2D outline** uses the silhouette and extrudes it down to a flat pocket floor.

**Rotate 90°** turns the model on the bin without moving it back to the auto-place position. **Auto-place** packs it again.

Clearance is the same set as a photo cutout: None is 0 mm, Small is 1.5 mm, Medium is 3 mm, and Large is 4.5 mm, on every side. Pocket offset runs from 0 mm to 40 mm. The print height is shown in millimeters and in height units.

Lip Design and the bin size follow the same ideas as a [photo cutout](cutouts.md): a stacking lip, and a bin tall enough for the cavity.

### Fit the whistle in a 1 × 2 bin

Choose **3D mesh** and **Small** clearance. This adds 1.5 mm on each side. Leave **Pocket offset** at 0 mm to keep half the whistle above the insert. Check the ring end for space along the bin wall.

![Whistle positioned in the bin with 1.5 mm of clearance on every side](../screenshots/whistle-layout.png)

## Preview and export

Orbit the pocket to inspect the recess around the ring. If the fit looks too tight, increase **Clearance** in Layout. Increase **Pocket offset** only if you want the whistle to sit deeper.

![Preview of the whistle cavity in a 1 × 2 Gridfinity bin](../screenshots/whistle-preview.png)

Bin color and Insert color start from Preferences. You can change them for this design.

- **STL.** A mesh for a slicer.
- **STEP.** A solid for SolidWorks and other CAD tools. A 3D STEP source is cut as a B-rep solid when that boolean succeeds. If the B-rep cut or clearance offset cannot complete, Foundry writes a faceted STEP from the preview mesh. An STL source is sewn into a solid when OpenCascade can import it; otherwise the download stays faceted.
- **Bambu 3MF.** A Bambu Studio project with the cutout on the bed, the filament from Preferences, the body in the bin color, and only the pocket floor painted in the insert color.
- **Prusa 3MF.** A PrusaSlicer project with the same filament and floor paint.
- **SolidCraft.** A parametric model. Grid, units, height, placement, and clearance stay editable. A 3D cutout imports the STL or STEP and cuts the cavity, including the Z-sweep that opens the burial. A 2D cutout stays a silhouette pocket. The imported mesh itself is not a parametric feature. SolidCraft cuts a solid.

The filament setting is written into the 3MF. It does not change the cutout.
