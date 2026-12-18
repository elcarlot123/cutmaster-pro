# ElcarlotCUT PRO

Furniture Cutting System

Offline-capable sheet cutting planner for furniture production. The application is built with HTML, CSS, and vanilla JavaScript; project data stays in browser `localStorage` unless the user exports a backup.

## Run locally

Open `index.html` directly for basic use, or serve this folder over HTTP to enable the service worker and installable PWA:

```sh
python3 -m http.server 8080
```

Then open `http://localhost:8080`. GitHub Pages can serve the repository root without a build step.

## Features

- Indonesian responsive UI, light/dark theme, local project and material inventory.
- Editable part list, tabular CSV import/export, and paste from spreadsheets.
- Geometry-based 2D MaxRects packing with multiple fit/order trials, 90° rotation controls, sheet trim, and saw kerf clearance.
- Web Worker optimization with live progress and immediate cancellation.
- Guillotine packing mode with generated straight-cut sequence.
- Layout validation for placement count, sheet boundaries, overlaps, and kerf clearance.
- SVG/PNG diagram download, browser print/PDF, project JSON, CSV, full local backup/restore.
- Rectangular free-space extraction, remnant inventory, and remnant-first reuse in later optimizations.
- PWA cache for offline use after the first visit.

## Optimizer model

Dimensions are millimeters. The engine packs a part's actual width/length plus a kerf clearance envelope; the sheet's internal packing bin receives the matching outer-edge allowance so a part that exactly fits a trimmed sheet is still accepted. Rotations are only considered when a part allows rotation. A fixed-grain part is represented by disabling rotation (or setting its grain to `fixed`).

MaxRects is a 2D nesting heuristic, not a proof of globally minimal sheet count. Guillotine mode uses rectangular free-space splits and records its straight cuts. Kerf loss is computed from the allocated clearance envelopes; remnant regions are reported separately from unusable free space. Always verify blade, clamp, trim, grain, and machine constraints before cutting.

Remnant candidates are rectangular empty regions extracted from the actual placement geometry. They do not represent the entire unoccupied sheet area as a single usable piece.

## Tests

Requires Node.js 18 or later; the application itself has no runtime dependencies.

```sh
node --test tests/optimizer.test.js
```

## GitHub Pages

In repository settings, enable **Pages** and select the `main` branch with the repository root as the source. No build command or server-side component is required.

## Android app (Trusted Web Activity)

The Android build workflow creates APK/AAB artifacts only; it does not deploy to or change the GitHub Pages site. Pull requests and pushes to `main` build unsigned artifacts. Run **Build Android TWA** manually from the Actions tab for a signed build, after adding these repository secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, and `ANDROID_KEY_PASSWORD`. The key alias is `cutmasterpro`. Keep the keystore and passwords private and back up the keystore securely; future app updates must use the same signing key.

For the app to open fullscreen as a Trusted Web Activity, publish a Digital Asset Links file at `/.well-known/assetlinks.json` for the Pages site using the SHA-256 fingerprint of the signing certificate. This requires the Pages site to be enabled and the signing key to exist.

## Data

The app starts with example plywood/MDF inventory. Use **Reports & export → Backup JSON** before clearing browser storage or moving devices. Restoring a backup replaces the current local dataset.
