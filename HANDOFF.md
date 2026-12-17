Written: 2026-12-04 01:58 CST

# Handoff: Laser-cut storage cabinet configurator (MTG card drawers + Plano bin rack)

## Goal
A browser-only web app that generates laser-cut, finger-jointed storage cabinets and downloads cut-ready SVG/DXF sheets. It has two modes, picked by a switch at the top of the sidebar:
- **Card drawers:** a grid of drawers with adjustable dividers for sleeved MTG cards, inspired by Etsy listings 4508875296 and 4613912182.
- **Plano bins:** an open-front rack whose shelves hold store-bought Plano StowAway 3700 tackle bins, in rows × columns.

The user sets parameters in a sidebar and sees a live 3D preview. The ongoing work is making it intuitive and correct for real laser cutting.

## Current Status
- **Done:** everything requested is built, committed and pushed to GitHub. The working tree is clean and in sync with `origin/main`.
- **Last work this session:** the Plano bin rack mode. It was tested in the in-app browser pane: mode switching, presets, direction, hover rulers, Fix button, cut sheets and undo. Type-check and `npm run build` pass.
- **Committed alongside it:** a drag-to-arrange Cut sheets editor (`src/sheetEditor.ts`), made in an earlier session and found uncommitted. It type-checks and renders, but its drag/rotate interactions were **not** clicked through this session.
- **Open question:** the window-overflow question from earlier is still unanswered (see Open Questions).
- **No real cut yet:** nothing has been cut on a laser.

## Git State
- **Branch:** `main`, tracking `origin/main` = https://github.com/LucasLubinski/Card-Drawer.git (private, owner LucasLubinski).
- **Last commit:** `398e110 Add Plano bin rack mode and drag-to-arrange cut sheet editor` (pushed).
- **History:**
  - `398e110` bin mode + sheet editor
  - `199f5ac` Fix rounded divider notches on shaped sides (made by the user)
  - `b6d3fdf` the initial whole project
  - `9f126bf` Initial commit (README from GitHub)
- **`git status`:** `## main...origin/main`, clean. Writing this file makes HANDOFF.md show as modified.
- **Line endings:** files are LF in the working tree, and git warns "LF will be replaced by CRLF". This is harmless.
- **Tools:** the `gh` CLI is NOT installed. HTTPS push works via Git Credential Manager. Commit identity is the user's global git config.
- **`.gitignore`:** `node_modules/`, `dist/`, `.claude/settings.local.json`, `*.log`, `.DS_Store`, `Thumbs.db`.

## Completed
**Stack:**
- Vite 8 + TypeScript 7 (native `tsc`) + three.js 0.187, all client-side.
- Geometry is pure functions in `src/geometry/` (no DOM or three.js imports).

**Storage mode switch** (`Params.mode: 'cards' | 'bins'`):
- The `.mode-switch` buttons ("Card drawers" / "Plano bins") sit under the title in `index.html`, with click handlers and a syncer in `main.ts`. `#subtitle` text changes per mode (`SUBTITLE`).
- `GROUPS` entries have an optional `mode`, and the fieldset gets `hidden` in the other mode. In bins mode the Cards, Drawer, Drawer front and Dividers groups are hidden. The Bins group shows only in bins mode.
- "Reset to defaults" keeps the current mode.
- `regen()` tracks `shownMode` and calls `preview.resetView()` when the mode changes, so the camera re-frames.
- Stats read "N bins" or "N drawers". The oversize warning says "fewer columns or rows" in bins mode.

**Plano bin rack mode:**
- **Params** (`params.ts`):
  - `binL` (355.6), `binW` (231.9) and `binH` (50.8): outside size in mm.
  - `binFacing: 'narrow' | 'wide'`.
  - `binSideGap` 4 (total width clearance), `binTopGap` 6, `binBackGap` 5.
- **Presets:** `BIN_PRESETS` has `3700` (14 × 9.13 × 2 in) and `3700deep` (3.25 in tall). `matchBin(p)` returns 'custom' when the sizes don't match a preset.
  - The sidebar ctl type is `binPreset`. It shares the preset-dropdown branch in `main.ts` with `material`. Its hover highlights like `binL`.
- **`computeDims` in bins mode:**
  - across = binW (narrow) or binL (wide); deep = the other
  - cw = across + binSideGap
  - ch = binH + binTopGap
  - D = deep + t + binBackGap
  - dw/dh/dd = the bin size, so drawer sliding, `openPull` and the focus-cell annotations work unchanged
- **`buildBinModel(p)`** (`src/geometry/model.ts`), called by `buildModel` when `mode === 'bins'`:
  - Parts are the normal `cabinetParts(p, dims)` plus 3D-only bins: 3 PartDefs named "Bin" (`kind: 'bin'`, `noCut`, `depth` 2), giving 5 walls per bin, each with `cell` so they slide and are clickable.
  - Bin fronts are flush with the cabinet front.
  - It still computes card `DrawerInfo` (with `mode: 'cards'`) for `Model.drawer`, because annotations and knob sliders expect one. It is unused in bins mode.
  - Warnings:
    - shelf span `cw > 100·t` may sag. The fix "Narrow end out" appears only when facing is wide.
    - `binSideGap < 2`, with a fix to 4mm.
    - finger width < 2t.
- **Preview** (`preview3d.ts`): `COLORS.bin` 0x9fc3d8, a transparent (0.55) MeshStandardMaterial with depthWrite off. `PartKind` in `types.ts` now includes `'bin'`.
- **Annotations** (`annotations.ts`): cases for `binL`, `binW` (ruler along depth or width depending on facing), `binH`, `binFacing`, `binSideGap`, `binTopGap` and `binBackGap`, plus `mode` → null. The `binOnly` highlight uses the focus cell (top row, right column). The `pullOut` note text is mode-aware. The View slider is now labelled "Pull out".
- **Grid hints:** the Rows/Columns hints mention drawers or bins.
- **Verified:**
  - Default 3×4 bins gives 958.6 × 182.4 × 363.6 mm and 10 parts. The top, bottom, back and shelf are oversize on a 600×400 sheet, which is expected.
  - Wide facing gives 1453 mm wide and shows the sag warning.
  - The cut sheets contain only cabinet parts.

**Cut sheets editor** (`src/sheetEditor.ts`, class `SheetEditor`; made in an earlier session):
- It replaces the old static sheet list.
- **Interactions:**
  - drag a part to move it (snaps to the margin and neighbours; Shift disables snapping)
  - R or right-click rotates it
  - drop on another sheet, or on the "new sheet" card, to move it there
  - Ctrl+Z/Y on the Sheets tab undo part moves first (`editor.undo()/redo()`), then fall back to design undo
- **API:**
  - `main.ts` calls `editor.setAuto(layout.sheets, sheetW, sheetH)` in `regen`.
  - `renderSheetBar()` shows the edit row with the hint, "Manual layout" tag, "Reset to auto layout", the overlap warning (`editor.badCount`) and the reset note (`editor.wasReset`).
- **Persistence:** manual edits survive rebuilds while the parts' signature is unchanged. They are kept in memory only, not localStorage.
- **Exports used from `layout.ts`:** `GAP`, `MARGIN`, `badParts`, `offSheet`, `partsOverlap`, `place`, `PlacedPart`, `Shape`. `sheetPreviewSvg` was removed from `export/svg.ts`.

**Card drawer mode** (from earlier sessions):
- **Cabinet** (`cabinet.ts`): an open-front finger-jointed box. Egg-crate shelves (slotted from the back) and partitions (slotted from the front), with tabs through mortises in the outer walls. Used by both modes.
- **Drawers** (`drawer.ts`):
  - flat or shaped sides (`lockSections` chain)
  - divider notches in the low region; dividers with ears
  - `dividerR` corner rounding
- **Drawer front:**
  - display none/art/full, with 3 window lips + `lockLip` chain, and `windowR`
  - card slot `slotGap`, display ledge layers, tabbed display backer
  - pull slot/knob/both/none
  - knob position Auto top/Center/Auto bottom/Custom: AUTO-greyed sliders; dragging takes over as Custom
  - a knob hole that can't be cut becomes a red `marker` part ("Knob hole (not cut)", `knobBlocked`)
  - inner front plate (`knobPlate`) with magnet pockets
- **Joints and kerf:**
  - `fingerProfile` uses an odd finger count, with corner priority sides > bottom/top > back/front (`box.ts`).
  - Kerf/fit are a polygon offset in `layout.ts`.
  - Packing is shelf first-fit in both orientations. Oversize parts get their own flagged sheet.

**Shared features:**
- undo/redo (buttons, Ctrl+Z/Y/Shift+Z)
- material presets
- units are display-only (mm internally, cut files always in mm), with unit-label cycling per slider
- dark mode (☾/☀, localStorage `card-drawer-theme`)
- ⓘ info tooltips on every control
- warnings with Fix buttons
- click a drawer or bin in 3D to slide it
- params saved in localStorage `card-drawer-params-v1` (new keys fall back to `DEFAULTS`)
- the `/todoadd` project skill

## In Progress
Nothing half-finished. Everything is committed and pushed.

## Running Processes
- **Vite dev server on port 5173:** it was already running when this session started, probably from the user's VS Code terminal, PID 59900 at the time.
  - `preview_start` name "configurator" failed with "Found another Vite dev process for this project at http://localhost:5173/". Instead, the browser pane was opened with `preview_start` `{url: "http://localhost:5173"}`.
  - If nothing is listening, restart with `npx vite --port 5173`, or the launch config `.claude/launch.json` name `configurator`.

## Background Work
None.

## Key Decisions
**Architecture:**
- Browser-only TypeScript, no backend. Python/FastAPI was rejected.
- mm internally everywhere; `src/units.ts` handles display only.

**Bin mode:**
- **Reuse the card cabinet.** Bin mode reuses the card cabinet (`cabinetParts`) with full egg-crate shelves; only the cell sizing differs, in `computeDims`. Side rails instead of shelves were not built (a possible later option).
- **Bins are never cut.** They are 3D-only (`noCut`).
- **Bin fronts sit flush** with the cabinet front. The back gap goes behind the bin.
- **Default direction** is "Short end out" (narrow), like Plano's own racks. Long side out spans further, hence the sag warning at `cw > 100·t`.
- **Preset sizes are the listed ones.** The 4-pack listing says 1.75 in tall; 2 in was chosen as the safer size. The user must measure real bins.
- **Reset keeps the mode.** `mode` is a design key (undoable), not a VIEW_KEY.

**`normalize(p)`** (`params.ts`) runs before each build:
- migrates `knobPlace 'auto'` → 'top'
- `lockSections`
- `lockLip`
- `lockDivider`

**`VIEW_KEYS`** (`pullOut`, `ghostOpacity`, `unit`, `sheetUnit`) are not undoable and survive Reset.

**Range ctl options** in `main.ts`:
- `locked`, `auto(p)`, `takeOver(p)`, `link(p)`, `sheet`
- `GROUPS` entries take `mode?`

**Laser-cutting rules:**
- Never cut a hole where there's no wood. A blocked knob is a red marker; it is not auto-moved (the user's choice).
- Square notches stay square. In `filletRadius` the deeper segment's radius wins.

## Files Touched
This session:
- `index.html`: `#subtitle` id and the `.mode-switch` button group under the title.
- `src/params.ts`:
  - `StorageMode`, `BinFacing`
  - the `mode` + `bin*` params and defaults
  - `BinPreset`, `BIN_PRESETS`, `matchBin`
  - the bins branch in `computeDims`
- `src/geometry/model.ts`: `buildBinModel` and the dispatch in `buildModel`; imports `rect` and `Placement`.
- `src/geometry/types.ts`: `PartKind` gets `'bin'`.
- `src/preview3d.ts`: bin colour and transparent bin material.
- `src/main.ts`:
  - the `binPreset` ctl type, `binFacing` SelKey, the Bins group, and `mode` on groups with fieldset hiding
  - mode switch handlers and subtitle
  - Reset keeps the mode, `shownMode` re-frame
  - bins/drawers stats and mode-aware oversize text
  - "Pull out" label
- `src/annotations.ts`: bin cases, `binOnly`, and the mode-aware pullOut note.
- `src/style.css`: `.mode-switch` styles and `fieldset[hidden]`.
- `TODO.md`:
  - Done: bin rack mode
  - Needs checking: measure a real 3700 bin
- Committed from the earlier session (not written this session):
  - `src/sheetEditor.ts` (new)
  - the `src/layout.ts` rewrite and exports
  - the `src/export/svg.ts` preview removal
  - `main.ts` editor wiring
  - `.sheet`/edit-row CSS

## Dead Ends
- **Python edit scripts inside a bash heredoc** fail when the content contains `'`. Write the script to the scratchpad with the Write tool, then run `python <file>`. This worked all session.
- **`preview_start` name "configurator"** while the user's Vite is running fails with "Found another Vite dev process". Open the URL instead.
- **Reading state right after changes while the browser pane is hidden** gives stale results: rAF is paused, so regen and localStorage lag. Take a screenshot first, which ticks a frame, then read.
- **Programmatic `element.focus()`** doesn't fire focusin while the pane is unfocused. Dispatch `new PointerEvent('pointerenter')` on the `.ctl` row.
- **Display backer mortises right behind the front** (a ~1.5mm bridge) are too fragile. The default slot depth is t, with a warning under 2.5mm.
- **`gh` CLI:** not installed. Don't try `gh repo create` or `gh pr`.

## Open Questions / Blockers
- **Window past the top of the drawer front (asked twice, still unanswered).** With Art/Full card and a too-short wall (e.g. the default 60mm), the window hole extends past the top of the front. Around 100–110mm the finger slot overlaps the window. The "front needs X mm" warning shows, but the cut files are broken. Options offered:
  1. Like the knob: red marker, leave the slot out, clamp the window.
  2. A "cut files broken until fixed" notice on the Cut sheets tab.
- **Earlier, unanswered:**
  - Should a blank front get an adjustable gap behind it?
  - Should the app generate swappable magnetic face panels?
- **Bin mode follow-ups not discussed yet:**
  - side rails instead of full shelves (less material, but needs its own geometry)
  - more Plano sizes (3600/3500)
  - a front lip or stop so bins don't slide out
  - stackable racks
- **Unverified until a real cut:**
  - the real Plano 3700 size, including the latch/handle lip
  - the art window size
  - kerf/fit values
  - how loose the card slot is
  - These are listed in `TODO.md` → "Needs checking on a real cut".

## Next Steps
1. Ask the user what's next. If they say "work through the todo", check `TODO.md` → Planned for `/todoadd` items.
2. Get an answer on the window-overflow question, then implement it in `frontLayout` (`src/geometry/drawer.ts`) and `model.ts`. Rerun the packcheck script; all cases should pass.
3. Click through the Cut sheets editor in the browser pane, since it wasn't verified interactively:
   - drag within a sheet and between sheets
   - Shift (no snap), R / right-click rotate
   - the overlap warning
   - Reset to auto layout
   - Ctrl+Z on the Sheets tab
4. Click through older unverified UI in card mode:
   - red knob marker (Full card + Slot + knob at a 60mm wall)
   - oversize sheet labels (sheet 300×200)
   - divider radius, both chain buttons, auto knob sliders → Custom
   - unit-label cycling, inner plate + magnets, slot depth
5. After any change:
   - run `npx tsc --noEmit`
   - verify in the browser pane
   - put the user's settings back (they were in Card drawers mode with default card settings and the 3700 bin preset)
   - add a TODO.md Done line
   - commit only when asked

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
- `npm run build` writes to `dist/`. Serve it with a static server, not `file://`. A three.js chunk-size warning is expected.
- **Git:**
  - `git pull` before starting work.
  - `git add -A; git commit -m "..."; git push` to save and push. No attribution lines in commit messages.
- **Browser pane checks:**
  - Current params: `JSON.parse(localStorage.getItem('card-drawer-params-v1'))`.
  - Find a sidebar row: `[...document.querySelectorAll('.ctl')].find(r => r.textContent.startsWith('<Label>'))`.
  - Switch mode: `document.querySelector('[data-mode=bins]').click()`.
  - Set a select: assign `.value`, then dispatch `new Event('change')`.
- **Geometry check scripts** (from an earlier session; they may be cleared): `packcheck.ts`, `knobcheck.ts`, `notchcheck.ts` and `frontcheck.ts` in `C:\Users\Luke\AppData\Local\Temp\claude\000fd2d71197399a\1f263450-dc8a-49ce-ab33-c6e7038d15ba\scratchpad\`.
  - Build and run each one:
    ```
    npx esbuild <file>.ts --bundle --platform=node --outfile=<file>.js
    node <file>.js
    ```
  - Each one does `buildModel({...DEFAULTS, ...patch})` after `normalize`.
  - `packcheck.ts` was not in the listing this session. Recreate it if needed: build models over many configs and assert no overlaps or holes outside outlines.
- **Another PC:**
  - Install Git and Node LTS 20.19+.
  - `git clone https://github.com/LucasLubinski/Card-Drawer.git`, then `npm install`, then `npx vite --port 5173`.
