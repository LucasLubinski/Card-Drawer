Written: 2026-11-28 02:05 CST

# Handoff: Laser-cut MTG card drawer configurator

## Goal
A browser-only web app that generates a laser-cut, finger-jointed card catalog cabinet: a cabinet grid with drawers and adjustable dividers for sleeved MTG cards, inspired by Etsy listings 4508875296 and 4613912182. The user sets parameters in a sidebar, sees a 3D preview, and downloads cut-ready SVG/DXF sheets. The ongoing work is making it intuitive and adding drawer-front and drawer-shape options.

## Current Status
Everything requested so far is built and passes the type-check (`npx tsc --noEmit`). Features added before the info-tooltip/dark-mode work were tested in the in-app browser pane. Everything after that was verified only with tsc, `vite build` and small esbuild + node geometry scripts, because the browser-pane tools were not available in this session. That covers the todo batch (divider radius, chain lock, auto knob sliders, unit-label cycling), the inner front plate + magnets, the card slot depth + knob-no-room fix, and the split window lips. **None of that UI has been clicked through in a browser yet.** `TODO.md` → Planned is empty. Nothing has been cut on a real laser. The user works in batches: they add items with `/todoadd`, then say "work through the todo". Small direct requests get built right away.

## Git State
Not a git repository (`git status` → "fatal: not a git repository"). Nothing is committed anywhere. Ask before running `git init`.

## Completed
- **Stack:** Vite + TypeScript (TS 7 native `tsc`) + three.js 0.187, all client-side. Geometry is pure functions in `src/geometry/` (no DOM or three.js imports).
- **Cabinet** (`cabinet.ts`): open-front finger-jointed box. Egg-crate shelves (slotted from the back) and partitions (slotted from the front), with tabs through mortises in the outer walls.
- **Drawers** (`drawer.ts`): open-top finger-jointed box per cell.
  - Side shape: flat, or "shaped (low middle)" with tall back/front sections, a low middle wall and filleted S-steps.
  - "Lock front to back" is a **chain button row** between the Back section and Front section sliders (ctl type `chain`, key `lockSections`). While linked, dragging either slider sets both (`link` option).
  - Divider notches are cut down from the side tops, only in the low/usable region. Dividers have ears that hang in the notches.
  - **Divider corner radius** `dividerR` (0 = square): rounds the top corners, clamped by `dividerCornerR` to the part above the ears (`earTop = wall − t`). The slider is hidden while `lockDivider` is on.
- **Drawer front:**
  - Display card: none (blank front) / art window / full card.
  - The full-card window has **three lips**: `windowLipTop`, `windowLip` (sides), `windowLipBottom`, plus a chain `lockLip` (default on) and the corner radius `windowR`.
  - **Card slot depth** `slotGap` (art/full only, default 3mm): the backer sits that far behind the front. The card stands on "Display ledge" flat layers (`ledgeLayers(t)` = round(6/t)) glued on the drawer bottom between the front and the backer. A warning appears under 2.5mm.
  - Pull: slot / knob hole / both / none, with knob hole diameter.
  - Knob position: Auto top / Center / Auto bottom / Custom.
    - Knob height/offset sliders are always visible when there is a knob. In auto positions they are greyed out with an "AUTO" tag, showing `model.drawer.knob`. Dragging one switches to Custom from that spot (`knobTakeOver`).
    - Auto with no room (front too short for the window + pull) → **no hole is cut**, `info.knobSkipped` is set, and the front-height warning says "The knob hole is left out until it fits." This fixed a bug where the hole was cut inside the window or above the front.
  - **Inner front plate** (toggle key `knobPlate`, blank front only): part "Inner front plate", the inside of the front (between the side joints with 0.25mm clearance, on the drawer bottom, flush top; 69.5 × 57 mm with defaults), glued behind the front. It gets the front's slot/knob holes.
  - **Magnet pockets** (`magnets`, default on when the plate is on; `magnetD` 6mm; `magnetInset` 8mm from the inner edges): 4 holes through the front near the corners. The plate closes them into blind pockets one thickness deep. There are warnings for overlaps with each other, the slot or the knob, and for being too close to the edge.
  - Display backer: tabs on the sides and bottom into mortises in the drawer sides and bottom. It gets the knob bolt hole when a display is on.
- **Joints and kerf:** `fingerProfile` uses an odd finger count, and corner-cube ownership follows the priority sides > bottom/top > back/front (`box.ts`). Kerf and fit are applied as a polygon offset in `layout.ts` (outlines grow, holes shrink by `(kerf − fit)/2`).
- **Sheet packing:** first-fit shelf packing across open sheets, trying both orientations. Export via SVG (`export/svg.ts`, mm units, holes first) and DXF R12 (`export/dxf.ts`).
- **3D preview** (`preview3d.ts`): orbit, click a drawer to slide it out/in (4px click-vs-drag threshold), a global pull-out slider and a faded-parts opacity slider. The display card is drawn in 3D. The knob model was removed on request.
- **Edit hints** (`annotations.ts`): hover or focus a control → the affected parts are highlighted, a blue ruler with a label is drawn, and the focus drawer (top-right cell) auto-slides. New cases: `dividerR`, `slotGap`, `knobPlate`, `magnets`/`magnetD`/`magnetInset`, `windowLipTop`/`windowLipBottom`/`lockLip`.
- **Info tooltips:** every control label has an ⓘ (`infoIcon`/`showTip` in `main.ts`, `.info`/`.tip` CSS). Hover, focus or tap shows the `hint` in one fixed-position tooltip, so rows never change height.
- **Dark mode:** a ☾/☀ button in the sidebar title row sets `data-theme` on `<html>`. Colours are CSS variables (`:root` / `:root[data-theme='dark']`). `Preview3D.setTheme(dark)` sets the scene background and the faded-edge colour. The choice is saved in localStorage `card-drawer-theme` (separate from params). With no saved choice it follows `prefers-color-scheme`. An inline script in `index.html` sets the theme before first paint.
- **Unit label cycling:** click a slider's unit (`small.unit`) to cycle that slider mm → cm → in (sheet sliders also ft). Stored in an in-memory `unitOverride` map (not saved) and cleared when "Show sizes in" / "Sheet size in" changes.
- **Warnings with Fix buttons** (`model.ts`): a fix applies a patch as one undo step, switches to the 3D tab, and flashes the edit hint for about 3.5s.
- **Material presets:** birch ply 3/6mm, MDF 3mm, cast acrylic 3mm. The dropdown shows "Custom" when values don't match a preset.
- **Undo/redo** (buttons, Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z). One slider drag is one step. View keys are excluded.
- **Units:** design mm/cm/in, sheet mm/cm/in/ft. Display only: stored in mm, cut files always in mm.
- **Persistence:** params saved in localStorage `card-drawer-params-v1`.
- **Project skill `/todoadd`** (`.claude/skills/todoadd/SKILL.md`): adds features to `TODO.md` → Planned without building them.

## In Progress
Nothing half-finished. The last change (split window lips with a chain) is complete and type-checked, but not browser-verified.

## Running Processes
- Vite dev server on port 5173: launch config `.claude/launch.json` (name `configurator`, `npx vite --port 5173 --strictPort`). It was running earlier via the browser pane and may still be up. Restart with `preview_start` name "configurator", or `npx vite --port 5173` in a terminal. URL: http://localhost:5173

## Background Work
None. Two forked sessions ("Etsy product images visibility (fork)") about GitHub Pages hosting ended without changes. The user may archive them.

## Key Decisions
- **Browser-only TypeScript, no backend.** The geometry is cheap 2D math, preview must be instant, and the app can be hosted statically. Python/FastAPI was rejected.
- **mm internally everywhere.** Units only affect display (`src/units.ts`: `toUnit`/`fromUnit`/`roundIn`/`fmt`).
- **`normalize(p)`** (`params.ts`) runs before each build:
  - migrates `knobPlace 'auto'` → `'top'`
  - `lockSections` → `frontLen = backLen`
  - `lockLip` → top = bottom = `windowLip` (relinking copies the side lip)
  - `lockDivider` → `dividerHeight = notchWall − t`
- **`VIEW_KEYS`** (`pullOut`, `ghostOpacity`, `unit`, `sheetUnit`) are not undoable and survive Reset. The theme and per-slider unit overrides are outside params entirely.
- **Range ctl options in `main.ts`:**
  - `locked`: disables the slider.
  - `auto(p)`: a value to display instead of the stored one; the row gets the `.auto` class.
  - `takeOver(p)`: called before the first edit while auto.
  - `link(p) → NumKey[]`: keys that get the same value.
  - `sheet`: uses the sheet unit.
- **The `chain` ctl** is generic: `key` (`lockSections` | `lockLip`) plus `on`/`off` text.
- **`regen` calls `syncControls()` after `buildModel`**, because auto knob values come from the new model.
- **Saved-setting compatibility:** `windowLip` is the side lip, so old saves keep their value. `knobPlate` keeps its key but now means the full inner front plate.
- **Display slot geometry:** backer z = dd − 2t − gap, `spacer` = gap + t (shrinks the notch region). `cardBottom` = t + ledgeLayers·t. The card in 3D is centred in the slot.
- **Front layout** (`frontLayout` in `drawer.ts`): the window sits at the bottom (the card stands on the ledge), and the pull stack hangs from the top (slot, then knob). The knob band runs from window/bottom + GAP to below the slot/top. `frontRequired` drives the "front needs X mm" warning and its fix.
- **Display "None" = blank front.** The label window was removed on request. Slot depth does not apply to None (asked the user; no answer yet).
- **Shaped sides:** the cutaway is a `Seg` with fillet radius `r` on the side's top edge (edge 2, `s = dd − u`). Notches are listed after it, and the later feature wins in `fillProfile`.
- **Art window** uses estimated MTG proportions (82% × 43.5% of the card, top 11.6% down). Not verified.
- **`dividerSlotPositions`:** the "centred" approach (as many notches as the pitch allows within the margins, leftover split evenly).
- **Placement convention:** the 3D extrude goes along `n` (`makeBasis(u, v, n)` in `preview3d.ts`). Flat parts use `u [1,0,0], v [0,0,1], n [0,1,0]` (as the cabinet shelves do).

## Files Touched
All created in earlier sessions (the folder was empty). This session changed:
- `index.html`: early theme script; title row with the `#theme` button.
- `src/main.ts`:
  - info tooltips, theme toggle
  - range options `auto`/`takeOver`/`link[]`, `chain` ctl, unit-label cycling (`unitOverride`, `UNIT_CYCLE`, `SHEET_UNIT_CYCLE`)
  - new controls (dividerR, slotGap, inner plate/magnets, 3 window lips + lockLip chain, knob sliders always shown)
  - `syncControls()` after `buildModel`
- `src/style.css`: theme variables + dark theme; `.info`/`.tip`; `.ctl.auto`; `small.unit`; `.ctl-chain`.
- `src/params.ts`: new params `dividerR`, `slotGap`, `windowLipTop`, `windowLipBottom`, `lockLip`, `magnets`, `magnetD`, `magnetInset`; `normalize` lip lock.
- `src/preview3d.ts`: `setTheme(dark)`.
- `src/geometry/dividers.ts`: `dividerCornerR`, `arc`, `dividerOutline(..., r)`.
- `src/geometry/drawer.ts`:
  - `ledgeLayers`, `PLATE_GAP`
  - `frontLayout` changes (3 lips, knob skip, inner plate + `plateHoles`, magnets)
  - `slotGap` backer/ledge/card placement, "Display ledge" part, "Inner front plate" part
  - `DrawerInfo.magnets`/`knobSkipped`
- `src/geometry/model.ts`: magnet clash warning, slot depth warning, knob-skipped text in the front-height warning, window-lip fix patches all 3 lips. The old "no room for backing plate" warning was removed.
- `src/annotations.ts`: new cases (see Completed); "Display ledge"/"Inner front plate" names in `frontParts`.
- `TODO.md`: items moved to Done; "Needs checking" slot entry updated.
- `HANDOFF.md`: this file.

## Dead Ends
- **Display card backer mortises right behind the front** (~1.5mm wood bridge next to the front joint) are too fragile. The default slot depth is t (3mm), and a warning appears under 2.5mm.
- **Testing while the browser pane is hidden:** rAF is paused, so regen/localStorage don't run until a frame renders. Take a screenshot first.
- **Programmatic `element.focus()`** doesn't fire focusin while the pane is unfocused. Dispatch `new PointerEvent('pointerenter')` on the `.ctl` row instead.
- **Stale console errors** from mid-edit hot reloads stay in the log. Check the `?t=` timestamps.
- **Python edit scripts inside a bash heredoc** that also contain `'` in JS strings broke bash parsing ("unexpected EOF while looking for matching `''"), and `\\'` inside a Python triple-quoted string wrote a broken JS string. Write the script to the scratchpad with the Write tool and run `python <file>`, and use double-quoted JS strings for text with apostrophes.

## Open Questions / Blockers
- Should "None" (blank front) also get an adjustable gap behind the front? That would turn the inner plate into a tabbed backer. Asked; no answer yet.
- Offered: generate swappable magnetic face panels with matching magnet positions. No answer yet.
- The art window size, the material kerf/fit values, and how loose the 3mm default card slot is are unverified (see `TODO.md` "Needs checking on a real cut").
- Nothing is in git. Ask before initialising.

## Next Steps
1. Open http://localhost:5173 (start the server if needed) and click through everything built since the dark mode:
   - divider radius
   - both chains (sections, window lips)
   - auto knob sliders → drag switches to Custom
   - unit label cycling
   - inner plate + magnets
   - slot depth
   - full card with a 60mm front (no knob hole + warning)

   Fix anything off. Then `document.querySelector('#reset').click()` if settings were changed.
2. Get the user's answers on the open questions above (None gap, magnetic face panels).
3. Check `TODO.md` → Planned for new `/todoadd` items and run the batch.
4. Ideas in `TODO.md`: kerf test coupon, card-size presets, stackable modules, divider label tabs, zip download, better packing, assembly guide.
5. After any change: `npx tsc --noEmit`, reload and verify in the browser.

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
- `npm run build` writes static files to `dist/`. They need a static server, not file://.
- Geometry check without a browser: write a `.ts` file in the scratchpad that imports `F:/Claude Code/Laser Cut MTG/src/geometry/model` and `.../src/params`, then `npx esbuild <file>.ts --bundle --platform=node --outfile=<file>.js` and `node <file>.js`. `buildModel({...DEFAULTS, ...patch})` after `normalize` gives `parts`, `drawer` info and `warnings`.
- In the browser: `JSON.parse(localStorage.getItem('card-drawer-params-v1'))` shows the current params. To find a sidebar row: `[...document.querySelectorAll('.ctl')].find(r => r.querySelector('label')?.textContent.startsWith('<Label>'))`.
