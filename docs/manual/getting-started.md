---
title: Getting started
description: Install Gridfinity Foundry, open a design from the home screen, and save it in the local library.
order: 1
---

## Install

Download the package for this computer from the [downloads page](https://sparkrocketlab.com/software/gridfinity-foundry/download/). Version 0.2.0 is unsigned, so the first launch asks you to confirm the app.

- macOS, Apple Silicon: open the disk image and drag Gridfinity Foundry to Applications. If Gatekeeper blocks it, right-click the app, choose Open, then Open again. If macOS says the app is damaged, run `xattr -cr "/Applications/Gridfinity Foundry.app"` and open it again.
- Windows: run the installer. If SmartScreen says Windows protected your PC, choose More info, then Run anyway. The installer uses Microsoft Edge WebView2 and downloads it when Windows does not already have it.
- Linux: the deb is for Ubuntu 22.04 and newer Debian-family systems, the rpm is for Fedora and other RPM systems, the AppImage is a single file, and the Flatpak installs for your user. Each one needs WebKitGTK 4.1, except the Flatpak, which uses the GNOME runtime from Flathub. Commands are on the downloads page and in the [README](../../README.md#install).

## The home screen

Five cards start a new design.

- **Bin.** An open Gridfinity bin.
- **Baseplate.** A grid the bins sit on.
- **Cutout.** A fitted insert from a photograph.
- **3D Cutout.** A cavity from an STL or STEP model.
- **Labels.** Tape and printed labels.

Designs you have saved are listed under the cards, and again when you open a card that already has work. Rename asks for a new name. Delete asks you to confirm.

## Save, undo, and units

Inside a design, Save asks for a name and stores it in the library on this computer. The shortcut is Command-S on macOS and Control-S on Windows and Linux.

Undo is Command-Z, or Control-Z. Redo is Shift-Command-Z, or Shift-Control-Z. Both are also buttons in the top bar. They stay out of the way while you are typing in a field.

The top bar switches length fields between millimeters and inches. Preferences stores that choice, and it starts in millimeters. Gridfinity itself is defined in millimeters: one grid unit is 42 mm, and one height unit is 7 mm.

## The menu

The menu in the top bar has three items.

- **Import library.** Reads a library zip back into the app.
- **Export library.** Writes every saved design to one zip.
- **Preferences.** Filament (PLA or PETG) is written into Bambu and Prusa 3MF files and does not change the model. Base color and Insert color are the starting preview colors for a new design. 3MF files use the colors currently selected in that design. Units chooses millimeters or inches for length fields. Default printer is the bed used when a new design splits to the build plate. Saved designs keep their own bed size. Theme switches the app between light and dark.

The name in the top bar, next to the mark, returns to the home screen.
