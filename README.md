# Gridfinity Foundry

Parametric Gridfinity design that runs on your computer. Draw bins and baseplates, fit inserts from a photo or a 3D model, and print labels. Designs stay in a local library.

[Spark Rocket Lab](https://sparkrocketlab.com/software/gridfinity-foundry/) publishes Gridfinity Foundry. Downloads, the manual, and the feature list are on that page.

Notes for 0.3.0 are in [CHANGELOG.md](CHANGELOG.md).

The desktop app is a [Tauri](https://v2.tauri.app/) shell around the studio. The same studio runs in a browser while you are developing it.

## Printed kitchen drawer inserts

<img src="docs/screenshots/printed-brushes.jpg" alt="Two basting brushes in a printed bin with the bristles facing opposite ends" width="48%"> <img src="docs/screenshots/printed-spatula.jpg" alt="Spatula in a fitted drawer insert with a finger notch across the handle" width="48%">

The two brushes sit head to tail so each wide brush head fits beside a narrow handle. The notch under the spatula leaves room to lift it out.

## Two ways to fit a tool

**[Start with a photo](docs/manual/cutouts.md).** Put a peeler on a sheet of paper. Use the four corners to scale the photo, refine the outline, and put a finger notch where you grip the tool. The example fits a 2 × 6 bin.

![Vegetable peeler outline traced on a photograph scaled with a sheet of Letter paper](docs/screenshots/photo-trace.png)

![Preview of the fitted insert with the finger notch crossing the peeler pocket](docs/screenshots/photo-preview.png)

**[Start with a 3D model](docs/manual/3d-cutouts.md).** Choose which face points down and set the clearance. The whistle below sits halfway into a 1 × 2 bin with 1.5 mm of room on each side.

![Whistle model with the bottom face selected in Orient](docs/screenshots/whistle-orient.png)

![Preview of the whistle cavity in a 1 × 2 Gridfinity bin](docs/screenshots/whistle-preview.png)

## The studio

<img src="docs/screenshots/home.png" alt="Home screen. Choose a bin, baseplate, photo cutout, 3D cutout, or labels." width="900">

<img src="docs/screenshots/bin.png" alt="A 2 by 1 by 6 bin, 83.5 by 41.5 by 42 millimeters." width="440">
<img src="docs/screenshots/baseplate.png" alt="A 3 by 2 lightweight baseplate, 126 by 84 millimeters." width="440">

<img src="docs/screenshots/labels.png" alt="An M3 by 12 millimeter DIN 912 label for 12 millimeter tape." width="900">

## Manual

The manual is in [docs/manual](docs/manual/index.md). Spark Rocket Lab publishes the same pages at <https://sparkrocketlab.com/software/gridfinity-foundry/docs/>.

## Install

Download the latest release: [SparkRocketLab/Gridfinity-Foundry releases](https://github.com/SparkRocketLab/Gridfinity-Foundry/releases/latest).

| System | File on the release |
| --- | --- |
| macOS, Apple Silicon (macOS 11 or later) | Disk image ending in `_aarch64.dmg` |
| Windows 10 or later | Installer ending in `_x64-setup.exe` |
| Linux, x86_64 | `.deb`, `.rpm`, `.AppImage`, or `gridfinity-foundry.flatpak` |

This release is unsigned. macOS Gatekeeper and Windows SmartScreen ask you to confirm the app the first time you open it.

### macOS

Open the disk image and drag **Gridfinity Foundry** to Applications. The first launch needs a confirmation: right-click the app, choose **Open**, then **Open** again. On recent macOS you can also use **System Settings → Privacy & Security → Open Anyway**.

If macOS says the app is damaged, clear the download quarantine and open it again:

```bash
xattr -cr "/Applications/Gridfinity Foundry.app"
```

### Windows

Run the installer. If SmartScreen says Windows protected your PC, choose **More info**, then **Run anyway**. The installer uses Microsoft Edge WebView2 and downloads it when Windows does not already have it.

### Linux

The `.deb` is built for Ubuntu 22.04 and newer Debian-family systems. It depends on WebKitGTK 4.1. Release file names use a period where the product name has a space (`Gridfinity.Foundry_0.3.0_amd64.deb`). Install it from the folder where you downloaded it:

```bash
sudo apt install ./Gridfinity.Foundry_*_amd64.deb
```

The `.rpm` is for Fedora and other RPM systems. It depends on WebKitGTK 4.1:

```bash
sudo dnf install ./Gridfinity.Foundry-*-1.x86_64.rpm
```

The AppImage expects WebKitGTK on the machine. Install it, then run the image:

```bash
sudo apt install libwebkit2gtk-4.1-0 libgtk-3-0
chmod +x ./Gridfinity.Foundry_*_amd64.AppImage
./Gridfinity.Foundry_*_amd64.AppImage
```

The Flatpak bundle is `gridfinity-foundry.flatpak`. It uses the GNOME runtime from Flathub, and it can read your home folder and downloads:

```bash
flatpak remote-add --user --if-not-exists flathub https://flathub.org/repo/flathub.flatpakrepo
flatpak install --user ./gridfinity-foundry.flatpak
flatpak run com.sparkrocketlab.GridfinityFoundry
```

## What you can make

- **Bin.** Open Gridfinity bins with magnets and a label ledge, or a filled blank for your own CAD. Drop cells to leave an L, U, or other connected footprint. Export STL, STEP, a Bambu Studio 3MF, a Prusa 3MF, or a SolidCraft model.
- **Baseplate.** A grid sized to a drawer, split across the build plate, with connector peanuts. Export STL, STEP, a Bambu Studio 3MF, a Prusa 3MF, or a SolidCraft model.
- **Cutout.** Photograph tools and cut a fitted insert. Export STL, STEP, a Bambu Studio 3MF, a Prusa 3MF, or a SolidCraft model.
- **3D Cutout.** Load an STL or STEP model and cut a clearance cavity. Export STL, STEP, a Bambu Studio 3MF, a Prusa 3MF, or a SolidCraft model.
- **Labels.** Fastener and bin labels for 9 mm and 12 mm tape, or a printable plate. Export PNG or STL.

**Preferences** stores the filament (PLA or PETG) written into 3MF exports, the default base and insert colors, the default printer bed, the theme, and the length unit. Saved designs keep their own bed size.

**Export library** writes the library to one zip. **Import library** reads that zip back. Both are in the app menu.

## Report a problem

An unexpected crash opens a report in the app. **File report** copies that text and opens the [bug report form](https://github.com/SparkRocketLab/Gridfinity-Foundry/issues/new?template=bug_report.yml). Sign in with your own GitHub account, paste the report, and submit it. The app does not send the report by itself. You can delete anything you do not want public before pasting.

A bin that does not fit, or any other ordinary geometry message, stays in the app and is not a bug report.

## Development

Node.js 20 or later. The desktop shell also needs [Rust](https://rustup.rs/). Linux and Windows builds need the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for that system, including WebKitGTK on Linux.

```bash
npm install
npm run dev
```

The studio opens at <http://localhost:5173>.

Agents can design bins, baseplates, and pocketed inserts, then export STL, STEP, and 3MF, without opening the studio. The installed app includes `gridfinity-foundry-mcp`. Install steps and the tool list are in [docs/manual/agents.md](docs/manual/agents.md). From this repo, `npm run mcp:build` builds the server for development, and a client launches it with `node apps/mcp/dist/index.js`.

```bash
npm test
npm run build
npm run desktop:dev
```

`npm run desktop:build` produces an unsigned Apple Silicon `.dmg` on an Apple Silicon Mac. The file lands under `apps/desktop/src-tauri/target/`. On Windows or Linux, build the shell for the machine you are on:

```bash
npm run tauri -w @gridfinity-studio/desktop -- build
```

## Architecture

Meshes and Three.js scenes are previews. The document is the source of truth.

| Layer | Package | Role |
| --- | --- | --- |
| Document model | `@gridfinity-studio/document` | Versioned project schema |
| Gridfinity domain | `@gridfinity-studio/gridfinity` | Grid math and parametric features |
| Geometry kernel | `@gridfinity-studio/geometry` | Open Cascade WASM worker |
| Exporters | `@gridfinity-studio/exporters` | STL, 3MF, and STEP |
| Vision | `@gridfinity-studio/vision` | Photo calibrate, measure, and trace |
| App core | `@gridfinity-studio/app-core` | Commands, undo, and layout |
| Web client | `apps/web` | React and Vite studio |
| Desktop shell | `apps/desktop` | Tauri window around the studio |
| Agent server | `apps/mcp` | Stdio MCP server over the same documents and exporters |

Geometry evaluation runs in a Web Worker on the machine.

```
apps/web
apps/desktop
apps/mcp
packages/document
packages/gridfinity
packages/geometry
packages/exporters
packages/vision
packages/app-core
```

## License

Gridfinity Foundry is [MIT](LICENSE.md).

The geometry kernel includes Open CASCADE Technology under the LGPL-2.1. That license stays on Open Cascade. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
