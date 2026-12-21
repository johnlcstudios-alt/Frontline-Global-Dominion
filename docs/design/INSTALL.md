# Installation & Running Guide

## Prerequisites
- **Node.js** 20+ (verified with `v24.11.0`)
- **npm** 10+ (verified with `11.6.1`)
- Any modern WebGL2-capable browser (Chrome, Edge, Firefox)

## Quick Start (Development)
```bash
npm install
npm run dev
```
Open the local URL printed by Vite (default `http://localhost:5173`).

## Production Build & XAMPP Hosting
```bash
npm run build
npm run preview
```
The built static bundle outputs to `dist/` with relative asset paths so it can also be served directly from XAMPP Apache at:
`http://localhost/FRONTLINE/Frontline-Global-Dominion/dist/`

## Regenerating the `.vox` Voxel Asset Library
```bash
npm run vox
```
This uses Node.js only to write 122 real binary MagicaVoxel v150 `.vox` files into `assets/vox/` and updates `assets/vox/manifest.json`.

## Windows Desktop Executable (`.exe`)
A single-file native Windows launcher (`WebView2` + embedded `dist.zip`) is output to:
```text
release/Frontline-Global-Dominion.exe
```
- **Run:** Double-click `release/Frontline-Global-Dominion.exe` (press `F11` for fullscreen).
- **Rebuild `.exe`:**
```bash
npm run build:exe
```
Requires **.NET 8 Desktop Runtime** and **Microsoft Edge WebView2 Runtime** (pre-installed on Windows 11).

## Running Automated Tests
```bash
npm test
```

## Controls Summary
| Input | Action |
|---|---|
| `LMB` / Drag | Select unit / box select |
| `Shift + LMB` | Add/toggle unit selection |
| `Double-click LMB` | Select all visible units of same type |
| `RMB` | Move / Attack / Gather / Repair / Capture |
| `A + LMB` | Attack-Move |
| `H` / `S` / `P` / `G` | Hold / Stop / Patrol / Guard |
| `Ctrl + 1–9` / `1–9` | Assign / Recall control group |
| `WASD` / Arrows / Edge | Pan camera |
| `Mouse Wheel` | Zoom camera |
| `Q` / `E` or `MMB Drag` | Rotate / tilt camera |
| `Space` | Pause / Resume match |
| `ESC` | Cancel command / Back / Menu |
