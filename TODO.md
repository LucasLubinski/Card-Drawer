# Configurator TODO

Collect features here first, then build them together in one pass (some depend on others).

## Planned
<!-- Add features here. One line each; note any dependency, e.g. "(needs: presets)". -->

## Needs checking on a real cut
- Plano 3700 sizes are the listed ones (14 x 9.13 x 2 in, Deep 3.25 in); measure a real bin, including the latch/handle lip
- Art window size/position is estimated from MTG card proportions (~82% × 44% of the card, ~12% from the top); check against a real card
- Material preset kerf/clearance values are starting points; cut a test joint per material
- Display card slot depth is now adjustable (default 3 mm); a sleeved card is ~0.6 mm, so check how loose the default feels

## Ideas (not agreed yet)
- Kerf test coupon: a small piece with a few joint sizes to cut before committing a whole sheet
- Card-size presets (sleeved MTG, unsleeved, Pokémon, Yu-Gi-Oh!, double-sleeved)
- Stackable modules: interlocking top/bottom so cabinets stack, as the Etsy listing advertises
- Divider label tabs (raised tab instead of a full-width top edge)
- Download all sheets as one .zip instead of separate files
- Assembly guide: step order plus a numbered parts list

## Done
- Parametric cabinet, drawers, adjustable dividers with finger joints
- Kerf and joint clearance compensation
- 3D preview with drawer pull-out
- SVG / DXF export per sheet
- Edit hints: ruler and highlight for the control being edited
- Click a drawer in 3D to slide it out / back (click vs. orbit drag told apart by a 4px move threshold; combines with the pull-out slider and edit hints by taking the furthest)
- Divider height lock ("Match wall height"): divider height = wall at the notches − thickness; slider disabled while locked
- Fix buttons on warnings: apply the fix as one undo step, switch to 3D, and flash the edit hint for the changed setting
- Material presets (birch ply 3/6 mm, MDF 3 mm, cast acrylic 3 mm); dropdown shows "Custom" after a manual change
- Undo/redo (buttons, Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z); slider drag = one step; view settings excluded; history not saved across reloads
- Faded-parts opacity slider (View section)
- Display front card: art window or full-card window; spacer strip + backer glued behind the front form the card slot; card shown in 3D
- Knob option: pull = finger slot / knob hole / both / none, hole diameter setting (3D knob model later removed on request)
- Knob position: Auto (stacked below the slot) or Custom (height from the drawer bottom + sideways offset); warns if the hole is off the front or overlaps the window/slot
- Knob backing plate (blank front only): small plate glued inside the front, sized to stay clear of the finger slot; with a display card the backer gets the bolt hole instead
- Full-card window settings: window lip (one width all round) and corner radius
- Display "None" is now a blank front: label window removed
- Shaped drawer sides: tall back and front sections, low middle wall, rounded steps (arc-aware outline + kerf); notches sit in the low section
- Info icons: every control has an ⓘ next to its label; hover/focus/tap shows the description in a floating tooltip (no more rows growing on hover)
- Dark mode toggle (☾/☀ next to the title); follows the system setting until clicked, then remembered
- Divider corner radius: rounds the divider top corners (0 = square), clamped to the part above the notch ears; hidden while "Match wall height" is on
- Lock front to back is now a chain icon between the Back/Front section sliders; while linked, dragging either slider moves both
- Knob height / side offset sliders stay visible in the auto positions (marked AUTO, showing where the hole is); dragging one switches to Custom from that spot
- Click a slider's unit label to cycle that slider mm → cm → in (sheet sliders also ft); changing "Show sizes in" / "Sheet size in" resets them
- Backing plate replaced by an "Inner front plate": the inside of the front (between the side joints, on the drawer bottom, flush top), glued behind it, with the slot/knob holes; optional magnet pockets (4 corners, diameter + inset) through the front, closed off by the plate, for swappable face panels
- Card slot depth setting (`slotGap`, art/full): backer sits that far behind the front; the vertical spacer strip became flat ledge layers on the drawer bottom so any depth works; warns under 2.5 mm (thin wood next to the front joint)
- Fix: auto knob positions no longer cut a hole inside the window or above the front when there's no room; the hole is left out and the front-height warning says so
- Full-card window lip split into top / sides / bottom sliders with a chain to link all three (linked by default; relinking copies the side lip to top and bottom)
- A knob hole that can't be cut (auto position with no room, or custom off the front / over the window or slot) is left out of the cut files and shown as a red marker on the front in 3D, with a warning saying why
- Cut sheets: oversized one-off sheets (part bigger than the chosen sheet) are flagged with their size and listed last; sheet summary counts them separately
- Divider notches stay square on shaped sides (fillets only on the S-steps)
- Better sheet packing: MaxRects with several sort orders and placement rules, best result kept (default 12 → 10 sheets, fill ~63% → ~76%)
- Cut sheets editor: drag parts (snaps to margin and neighbours, Shift to turn off), R or right-click to rotate, drop on another sheet or a new one, overlaps and margin crossings shown red, Ctrl+Z/Ctrl+Y, Reset to auto layout; edits are kept until a part changes size
- Plano bin rack mode: Card drawers / Plano bins switch at the top of the sidebar; rows x columns of bins, 3700 and 3700 Deep presets, short end or long side out, side/top/back clearance, shelf-sag warning
