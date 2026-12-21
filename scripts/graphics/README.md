# Factory Empire graphics verification

Run the standard checks from the project root using Node 22 or newer.

```sh
npm ci
npm run lint
npm test
npm run build
```

The two browser checks use a separate Playwright installation and a local Chromium executable. They have no effect on the game's installed dependencies. On Linux, start the development server in one terminal.

```sh
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

In a second terminal, set up the optional tools and run the checks. Adjust the browser path for your system.

```sh
npm install --prefix ./work/browser-tools --no-save playwright
export NODE_PATH="$PWD/work/browser-tools/node_modules"
export CHROMIUM_PATH=/usr/bin/chromium
node scripts/graphics/rendercheck.cjs
node scripts/graphics/bench.cjs ./work/benchmark
```

The scripts open an isolated page on the Vite origin and import the game modules directly. They do not require a sign-in or a connection to a saved world. The renderer test checks all catalog entries at levels 1 and 5, all four rotations, ghosts, the graphics presets and overlays, stationary frames, motion and state immutability. Cargo draws check for exceptions. Visual review is still required.

## Benchmark protocol

Run the same copy of the benchmark against each revision by pointing the development server at that revision. Use the same browser, viewport and idle host. Each case produces a PNG. Three timed cases also write JSON with three runs of 14 warm-up frames and 72 measured frames each. Report the median of each field across runs. `fps` is based on animation-frame spacing. `avgCPU` measures wall time inside the drawing call, excluding asynchronous rasterization and presentation. The two 95th percentiles are measured in milliseconds. Use a third argument of `shots` to capture screenshots only.

The fixed map seed is IRONVALLEY. All scenes use a 1280 × 720 canvas, the balanced graphics preset, centre (48, 48) and rotation 0. The terrain case shows the grid at 1.12×. The factory scene places 138 objects at 1.8×. The level comparison shows five instances at 1.32×. The stress scene places 400 facilities and 1,200 conveyor tiles at 0.62×. These last three cases are hand-arranged renderer fixtures with a moving clock and fixed inventory positions. They exclude React and live production and are unsuitable for measuring end-to-end gameplay speed.

## Architecture

- `artDirection.ts` defines the materials, quality tiers and deterministic terrain detail.
- `industrial.ts` contains the isometric construction kit, a bounded rear-layer cache and the moving equipment pass. `cargo.ts` draws material families into the conveyor item cache.
- `visualMotion.ts` samples observed craft progress and production counters. Its weakly referenced state never enters a save. Upgrade visuals use wall time, so they can finish while the economy is paused.
- `cameraMotion.ts` tracks camera destinations without changing the saved camera shape. The renderer uses the simulation clock for world animation.
- `BuildingModel.tsx` reuses the same building renderer for previews. `Identity.tsx` and the CSS theme keep the interface consistent. The two local fonts have their license texts under `public/fonts`.

## Maritime models

Open `art/Maritime.blend` in Blender 4.3 or later. Each site is a separate named mesh asset. Eight meshes have a Lift shape key. The game uses transparent Cycles renders so it can share the same art across the menu and the isometric canvas. The model scales to the site footprint. The two islands share the regular railway and station renderers.

To regenerate the meshes and frames from the procedural source, run this from the repository root. This replaces the generated PNGs in `public/maritime` and creates `build/Maritime.blend`. Review the generated scene before copying it to `art/Maritime.blend`. Manual edits made in Blender are separate from the generator.

```sh
blender -b --factory-startup --python-exit-code 1 -P scripts/graphics/maritime.py
```

The orthographic camera looks down at 30 degrees. Each square render spans 15 normalized Blender units at 96 pixels per tile along the longest side, with the tile centre 11 units below its top edge. Keep these values in sync with `drawMaritimeModel`. The filenames derive from the English site keys. Frame zero is the menu image and the reduced-motion pose.

## Mainland industry

Open `art/Industry.blend` to inspect the eleven square plots. The quarry, extractor, cutter and crystal processor have a Lift shape key. Water intake pipes are drawn separately by the game to reach the actual shoreline. Both Blender generators use `blender_kit.py` for geometry, lighting and rendering.

Run `blender -b --factory-startup --python-exit-code 1 -P scripts/graphics/industry.py` from the repository root to regenerate `public/industry` and `build/Industry.blend`. Review the scene before copying it into `art`. The orthographic span and offset correspond to the projection in `src/engine/industryModels.ts`.
