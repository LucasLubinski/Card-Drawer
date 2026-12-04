Written: 2026-11-28 03:02 CST

# Handoff: Laser-cut MTG card drawer configurator

## Goal
A browser-only web app that generates a laser-cut, finger-jointed card catalog cabinet: a grid of drawers with adjustable dividers for sleeved MTG cards, inspired by Etsy listings 4508875296 and 4613912182. The user sets parameters in a sidebar, sees a 3D preview, and downloads cut-ready SVG/DXF sheets. The work is making it intuitive, correct for real laser cutting, and adding drawer-front options.

## Current Status
Everything requested so far is built, passes `npx tsc --noEmit` and `npm run build`, and is checked with node geometry scripts. **This session's changes have not been clicked through in a browser**, because the browser-pane tools were not available. Nor has anything from the previous session after the dark mode. The project is now in git and on GitHub (private). The user committed the latest fix themselves, but it is **not pushed yet** (`ahead 1`). One open question is waiting on the user (see Open Questions). Nothing has been cut on a real laser.

## Git State
- **Branch:** `main`, tracking `origin/main` = https://github.com/LucasLubinski/Card-Drawer.git (private repo, owner LucasLubinski).
- **Last commit:** `199f5ac Fix rounded divider notches on shaped sides` (made by the user).
- **Earlier commits:**
  - `b6d3fdf` Card drawer configurator: parametric laser-cut MTG card cabinet… (the whole project, made by Claude)
  - `9f126bf` Initial commit (a one-line README.md that GitHub created; Claude rebased on top of it, no force push)
- **`git status`:** clean working tree; `## main...origin/main [ahead 1]`, so `199f5ac` still needs `git push`. This file (HANDOFF.md) will show as modified after this write.
- **Commit identity:** the global git config is "Lubie McLuberstein <lucas.lubinski@proton.me>" (the user's own setting; they were told).
- **`.gitignore`:** `node_modules/`, `dist/`, `.claude/settings.local.json`, `*.log`, `.DS_Store`, `Thumbs.db`.
- **Tools:** `gh` CLI is NOT installed. Pushing over HTTPS works through Git Credential Manager.

## Completed
**Stack:** Vite 8 + TypeScript 7 (native `tsc`) + three.js 0.187, all client-side. Geometry is pure functions in `src/geometry/` (no DOM or three.js imports).

**Cabinet** (`cabinet.ts`): an open-front finger-jointed box. Egg-crate shelves (slotted from the back) and partitions (slotted from the front), with tabs through mortises in the outer walls.

**Drawers** (`drawer.ts`): an open-top finger-jointed box per cell.
- **Sides:** flat, or "shaped" (tall back/front sections, low middle, filleted S-steps).
- **Lock front to back:** a chain button (`lockSections`).
- **Divider notches:** cut down from the side tops, in the low region only. Dividers have ears that hang in the notches.
- **Divider top corners:** rounding via `dividerR`, clamped to the part above the ears.

**Drawer front:**
- **Display:** none (blank) / art window / full card. The full card has 3 lips (top/sides/bottom) with a `lockLip` chain, plus `windowR`.
- **Card slot:** `slotGap` depth, a "Display ledge" made of flat layers, and a tabbed "Display backer".
- **Pull:** slot / knob / both / none.
- **Knob position:** Auto top / Center / Auto bottom / Custom. In auto positions the sliders are greyed and labelled AUTO, and dragging one switches to Custom.
- **Inner front plate** (`knobPlate`, blank front only) with magnet pockets (`magnets`, `magnetD`, `magnetInset`).

**Plano bin rack mode** (added 2026-12-04, browser-verified):
- `Params.mode: 'cards' | 'bins'`, switched by the `.mode-switch` buttons under the title (`index.html`, syncer in `main.ts`). Groups have an optional `mode` and their fieldset hides in the other mode. Reset keeps the mode. Changing mode re-frames the camera (`shownMode` in `regen`).
- Bin params: `binL`/`binW`/`binH` (outside size), `binFacing` narrow|wide, `binSideGap`, `binTopGap`, `binBackGap`. `BIN_PRESETS` + `matchBin` (3700 and 3700 Deep, listed sizes) use the same preset-dropdown code as the material (`type: 'binPreset'`).
- `computeDims` in bins mode: cell = bin + gaps, D = bin depth + t + back gap; dw/dh/dd = bin size, so sliding, `openPull` and annotations work unchanged.
- `buildBinModel` (`model.ts`): the normal `cabinetParts` + 3D-only `kind: 'bin'` parts (5 thin plastic walls per bin, `noCut`, with `cell`, so they slide and can be clicked). It still computes card `DrawerInfo` for `Model.drawer`, unused. Warnings: shelf span > 100·t (sag), side clearance < 2mm, finger width.
- Annotations: `binL/binW/binH/binFacing/binSideGap/binTopGap/binBackGap`.

**Joints and kerf:**
- `fingerProfile` uses an odd finger count, and the corner priority is sides > bottom/top > back/front (`box.ts`).
- Kerf/fit are applied as a polygon offset in `src/layout.ts`.

**Other features:**
- Undo/redo
- Material presets
- Units: display only, always mm internally
- Dark mode
- Info tooltips
- Warnings with Fix buttons
- Click a drawer in 3D to slide it out
- localStorage persistence (`card-drawer-params-v1`)
- `/todoadd` project skill

**This session:**
- **Sheet packing verified:** an 11-configuration script checked 150×150 to 1500×1500 sheets, portrait/landscape, kerf 0.5 and 1×1 to 5×6 grids. No overlaps, everything inside the 5mm margin, and the part counts match.
- **`src/layout.ts` rewritten more simply:**
  - uses the shared `translate` from `outline.ts` (the duplicate `shift` is gone)
  - one `tryPlace` path with `roomAt`
  - `rotate(it)` is called only when a part is actually placed rotated
  - `MARGIN` is now exported
- **Rotation bug fixed:** a part that fit only landscape but was taller than wide got pre-rotated into an orientation that didn't fit. The condition is now `!fitsA || (fitsB && it.h > it.w)`.
- **Oversized sheets:**
  - `Sheet.oversize: boolean`; oversized one-off sheets are sorted after the regular ones.
  - `renderSheets` shows "N sheets at W × H + M oversized", and each oversize card gets the `.sheet.oversize` style plus "⚠ size: larger than your sheet".
- **Knob holes that can't be cut** (the user asked for this instead of auto-moving the knob):
  - `frontLayout` sets `DrawerInfo.knobBlocked = {x, y, d, reason}` instead of cutting the hole.
  - This happens in two cases: an auto position whose band is smaller than knobD, and a custom position that `customKnobClash()` rejects (off the front, overlapping the window, or overlapping the slot).
  - A red 3D-only `marker` part, "Knob hole (not cut)", sits on the front face.
  - The front-height warning, or the custom knob warning, says the hole is left out (shown in red).
  - Annotations show the label "Knob hole not cut: it …".
  - The knob sliders use `knobAt()` = knob ?? knobBlocked.
  - The old `knobSkipped` field is gone.
- **Divider notches were rounded on shaped sides (fixed):**
  - Cause: `filletRadius()` in `outline.ts` used max(r) of both neighbours, so notches inside the filleted cut-away got rounded.
  - Now the deeper segment's `r` decides.
  - Verified that notches have 0 stray vertices (109 before) and the S-step curves are kept.
- **Cleanups (no behaviour change):**
  - `loadSaved()` in try/catch; merged `lengthUnit`/`length`; one `cycle` per slider
  - removed the duplicate material-row hover listener
  - `FORMATS`/`downloadSheet`/`button` helpers and `plural()` (main.ts)
  - removed `Model.slots` (use `model.drawer.slots`); one `minFront` and the `Box2` type (model.ts)
  - removed the unused `hardware` PartKind
  - fixed `setTheme` ghost-edge opacity being overwritten by `setGhostOpacity` (now `ghostEdgeScale`)
  - removed a redundant `Math.max` in `fingerProfile`

## In Progress
Nothing half-finished. Waiting for the user's answer on the window-overflow question below.

## Running Processes
None. The Vite dev server (port 5173) stopped on its own during this session (nothing was listening when checked). Restart with `npx vite --port 5173` (or the launch config `.claude/launch.json`, name `configurator`, `npx vite --port 5173 --strictPort`). URL: http://localhost:5173

## Background Work
None.

## Key Decisions
- **Architecture:**
  - Browser-only TypeScript, no backend (static hosting, instant preview). Python/FastAPI was rejected.
  - mm internally everywhere. Units only affect display (`src/units.ts`).
- **`normalize(p)`** (`params.ts`) runs before each build:
  - migrates `knobPlace 'auto'` → `'top'`
  - `lockSections` → frontLen = backLen
  - `lockLip` → top = bottom = windowLip
  - `lockDivider` → dividerHeight = notchWall − t
- **`VIEW_KEYS`** (`pullOut`, `ghostOpacity`, `unit`, `sheetUnit`) are not undoable and survive Reset.
- **Range ctl options in `main.ts`:**
  - `locked`
  - `auto(p)`: the value shown while auto
  - `takeOver(p)`: called before the first manual edit
  - `link(p)`: keys that get the same value
  - `sheet`: uses the sheet unit
- **`regen` calls `syncControls()` after `buildModel`**, because auto knob values come from the new model.
- **Front layout:** the window sits at the bottom (the card stands on the ledge), and the pull stack hangs from the top. `frontRequired` drives the "front needs X mm" warning.
- **Never cut a hole where there's no wood.** A blocked knob is shown as a red marker (`kind: 'marker'`, `noCut`). It is not moved automatically: the user explicitly chose a ghost over auto-moving.
- **`marker` parts in `preview3d.ts`:** they always use their own red `MeshBasicMaterial` + `markerEdgeMat`, skip highlight/ghosting, and use renderOrder 2.
- **Fillets:** a step between two edge segments takes the radius of the deeper one (`filletRadius` in `outline.ts`). Square notches must stay square, because the user cuts on a laser and needs crisp notches for the divider ears.
- **Packing:**
  - Shelf packing, first-fit, both orientations, MARGIN 5, GAP 2.
  - Parts bigger than the sheet get their own sheet sized to the part, flagged `oversize` and listed last.
  - Fill is only ~60% (a better packer is a TODO idea, not agreed yet).
- **Shaped sides:** the cutaway is a `Seg` with fillet `r` on side edge 2 (`s = dd − u`). Notches are listed after it, and the later feature wins in `fillProfile`.
- **Art window:** estimated MTG proportions (82% × 43.5% of the card, top 11.6% down). Unverified.
- **3D placement:** extrude along `n` (`makeBasis(u, v, n)`).

## Files Touched
This session:
- `src/layout.ts`: rewritten (see Completed); `Sheet.oversize`, exported `MARGIN`, rotation fix.
- `src/main.ts`: `loadSaved()`, unit-cycle cleanup, `knobAt()`, download/button helpers, oversize sheet labels, `plural()`.
- `src/style.css`: `.sheet.oversize`, `.sheet .oversize-note`.
- `src/geometry/drawer.ts`: `Knob` interface, `customKnobClash()`, `knobBlocked`, red marker part; `knobSkipped` removed.
- `src/geometry/model.ts`: no `Model.slots`; single `minFront`; uses `Box2`; knob warnings now rely on `knobBlocked`.
- `src/geometry/outline.ts`: `filletRadius` uses the deeper segment's radius; `fingerProfile` cleanup; `Seg.r` doc.
- `src/geometry/types.ts`: `PartKind` adds `'marker'`, removes `'hardware'`.
- `src/preview3d.ts`: marker material/edge material, `ghostEdgeScale`, removed `hardware` and the unused `Vec3` import.
- `src/annotations.ts`: `model.slots` → `info.slots`; knob cases fall back to `knobBlocked` and show `knobBlockedNote`.
- `.gitignore`: new.
- `TODO.md`: two Done entries (red knob marker, oversize sheets). The notch fix is not yet listed.

## Dead Ends
- **Python edit scripts inside a bash heredoc** fail when the content has `'`. This happened again this session ("unexpected EOF while looking for matching `''"). Write the script to the scratchpad with the Write tool and run `python <file>`.
- **Display backer mortises right behind the front** (~1.5mm bridge) are too fragile. The default slot depth is t, and there is a warning under 2.5mm.
- **Testing while the browser pane is hidden:** rAF is paused. Take a screenshot first.
- **Programmatic `element.focus()`** doesn't fire focusin while the pane is unfocused. Dispatch `new PointerEvent('pointerenter')` on the `.ctl` row instead.
- **`gh` CLI:** not installed, so don't try `gh repo create`. The repo already exists.

## Open Questions / Blockers
- **Window past the top of the front (unanswered, asked twice).** With Art or Full card and a wall that's too short (e.g. the default 60mm), the window hole extends past the top of the drawer front. From about 100–110mm the finger slot also overlaps the window. The "front needs X mm" warning shows, but the cut files are broken. Options offered:
  - (1) handle it like the knob: red marker, leave the slot out, keep the window below the top edge
  - (2) a "cut files broken until fixed" notice on the Cut sheets tab

  The packcheck "shaped+full+6mm" case FAILs ("hole outside outline") because of this.
- **Earlier, still unanswered:** should a blank front also get an adjustable gap behind it? Should the app generate swappable magnetic face panels?
- **Unverified until a real cut:** the art window size, the kerf/fit values, and how loose the 3mm card slot feels (`TODO.md` "Needs checking").

## Next Steps
1. Remind the user to `git push` (local `main` is 1 ahead), or push with their OK after committing this HANDOFF.md.
2. Get the answer on the window-overflow question and implement it in `frontLayout` (`src/geometry/drawer.ts`) and `model.ts`. Then rerun packcheck: all cases should pass.
3. Add "divider notches stay square on shaped sides" to `TODO.md` → Done.
4. Start `npx vite --port 5173` and click through in a browser:
   - red knob marker (Full card + Slot + knob at a 60mm wall; Custom knob over the window)
   - oversize sheet labels (sheet 300×200)
   - shaped-side notches
   - plus last session's unverified UI: divider radius, both chains, auto knob sliders → Custom, unit label cycling, inner plate + magnets, slot depth
5. Check `TODO.md` → Planned for new `/todoadd` items (the user works in batches: "work through the todo").
6. Ideas in `TODO.md` (not agreed): kerf test coupon, card-size presets, stackable modules, divider label tabs, zip download (fixes Chrome's multi-download prompt), better packing (current fill ~60%), assembly guide.

## Useful Commands
```powershell
npx tsc --noEmit
```
```powershell
npx vite --port 5173
```
```powershell
npm run build
```
- `npm run build` writes static files to `dist/`. They need a static server, not file://. A chunk-size warning from three.js is expected.
- **Geometry checks without a browser.** Scripts are in the scratchpad `C:\Users\Luke\AppData\Local\Temp\claude\000fd2d71197399a\1f263450-dc8a-49ce-ab33-c6e7038d15ba\scratchpad\`. They may be cleared; recreate them if missing.
  - `packcheck.ts`: packing correctness over 11 configs
  - `knobcheck.ts`: blocked-knob cases
  - `notchcheck.ts`: square notches
  - `frontcheck.ts`: window vs front height

  Build and run:
  ```
  npx esbuild <file>.ts --bundle --platform=node --outfile=<file>.js
  node <file>.js
  ```
  Each script imports from `F:/Claude Code/Laser Cut MTG/src/...` and does `buildModel({...DEFAULTS, ...patch})` after `normalize`.
- **In the browser:** `JSON.parse(localStorage.getItem('card-drawer-params-v1'))` shows the current params. To find a sidebar row: `[...document.querySelectorAll('.ctl')].find(r => r.querySelector('label')?.textContent.startsWith('<Label>'))`.
- **Another PC:** install Git + Node LTS (20.19+), then `git clone https://github.com/LucasLubinski/Card-Drawer.git`, `cd Card-Drawer`, `npm install`, `npx vite --port 5173`.
- **Sync:** `git pull` before work; `git add -A`, `git commit -m "…"`, `git push` after.
