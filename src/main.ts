import './style.css';
import { annotate } from './annotations';
import { sheetDxf } from './export/dxf';
import { sheetSvg } from './export/svg';
import { buildModel, type Fix, type Model } from './geometry/model';
import { layoutSheets, type Sheet } from './layout';
import { SheetEditor, type Format } from './sheetEditor';
import { BIN_PRESETS, DEFAULTS, MATERIALS, VIEW_KEYS, matchBin, matchMaterial, normalize, type Params, type StorageMode } from './params';
import { Preview3D } from './preview3d';
import { fmt, fromUnit, roundIn, toUnit, type Unit } from './units';

// ----- control definitions -----

type NumKey = { [K in keyof Params]: Params[K] extends number ? K : never }[keyof Params];
type SelKey = 'sideStyle' | 'frontDisplay' | 'pullStyle' | 'knobPlace' | 'unit' | 'sheetUnit' | 'binFacing';

interface Base {
  label: string;
  hint: string;
  show?: (p: Params) => boolean;
}
type Ctl =
  | (Base & {
      type: 'range'; key: NumKey; min: number; max: number; step: number; unit?: string;
      locked?: (p: Params) => boolean;
      sheet?: boolean;
      /** Value to show instead of the stored one while an automatic mode decides it. */
      auto?: (p: Params) => number | undefined;
      /** Called before the first edit in auto mode, to switch to a manual mode starting from the auto value. */
      takeOver?: (p: Params) => void;
      /** Another key that gets the same value (e.g. front/back sections while linked). */
      link?: (p: Params) => NumKey[];
    })
  | (Base & { type: 'select'; key: SelKey; options: [string, string][] })
  | (Base & { type: 'toggle'; key: 'lockDivider' | 'knobPlate' | 'magnets' })
  | (Base & { type: 'chain'; key: 'lockSections' | 'lockLip'; on: string; off: string })
  | (Base & { type: 'material' })
  | (Base & { type: 'binPreset' });

const range = (key: NumKey, label: string, min: number, max: number, step: number, unit: string | undefined, hint: string, extra: Partial<Ctl> = {}): Ctl =>
  ({ type: 'range', key, label, min, max, step, unit, hint, ...extra }) as Ctl;

const shapedOnly = (p: Params) => p.sideStyle === 'shaped';
const fullOnly = (p: Params) => p.frontDisplay === 'full';
const hasKnob = (p: Params) => p.pullStyle === 'knob' || p.pullStyle === 'both';
// Knob sliders: in the auto positions they show where the hole ended up; dragging one switches to Custom
const autoKnob = (p: Params) => p.knobPlace !== 'custom';
/** Where the knob hole is, or would be when it can't be cut. */
const knobAt = () => model.drawer.knob ?? model.drawer.knobBlocked;
const knobTakeOver = (p: Params) => {
  const k = knobAt();
  if (k) Object.assign(p, { knobY: +k.y.toFixed(2), knobX: +(k.x - model.dims.dw / 2).toFixed(2) });
  p.knobPlace = 'custom';
};

/** `mode`: the group only shows for that storage mode. */
const GROUPS: { title: string; mode?: StorageMode; ctls: Ctl[] }[] = [
  { title: 'Units', ctls: [
    { type: 'select', key: 'unit', label: 'Show sizes in', hint: 'Display only. Cut files are always in millimetres.', options: [['mm', 'Millimetres (mm)'], ['cm', 'Centimetres (cm)'], ['in', 'Inches (in)']] },
  ] },
  { title: 'Grid', ctls: [
    range('rows', 'Rows', 1, 8, 1, undefined, 'How many drawers (or bins) high. Each extra row adds a shelf.'),
    range('cols', 'Columns', 1, 8, 1, undefined, 'How many drawers (or bins) across. Each extra column adds a partition.'),
  ] },
  { title: 'Bins', mode: 'bins', ctls: [
    { type: 'binPreset', label: 'Bin size', hint: 'Fills in the bin length, width and height from the listed size. Measure your own bins: real sizes vary a little, and a handle or latch lip that sticks out counts.' },
    range('binL', 'Bin length', 100, 600, 0.5, 'mm', 'Outside length of one bin (its long side), including any lip.'),
    range('binW', 'Bin width', 60, 400, 0.5, 'mm', 'Outside width of one bin (its short side), including any lip.'),
    range('binH', 'Bin height', 20, 200, 0.5, 'mm', 'Outside height of one bin with the lid closed.'),
    { type: 'select', key: 'binFacing', label: 'Bin direction', hint: 'Short end out: bins slide in lengthwise, like the racks Plano sells (narrow, deep cabinet). Long side out: a wider, shallower cabinet, but each shelf spans further.', options: [['narrow', 'Short end out (slide in lengthwise)'], ['wide', 'Long side out']] },
    range('binSideGap', 'Side clearance', 0, 15, 0.5, 'mm', 'Total side-to-side room between a bin and its opening, so it slides easily.'),
    range('binTopGap', 'Space above bin', 0, 40, 1, 'mm', 'Room between the top of a bin and the shelf above, to lift it out.'),
    range('binBackGap', 'Space behind bin', 0, 40, 1, 'mm', 'Room between the back of a bin and the cabinet back. The bin fronts sit flush with the cabinet front.'),
  ] },
  { title: 'Cards', mode: 'cards', ctls: [
    range('cardW', 'Card width (sleeved)', 55, 100, 0.5, 'mm', 'Width of one sleeved card. Sets the drawer width.'),
    range('cardH', 'Card height (sleeved)', 80, 130, 0.5, 'mm', 'Height of one sleeved card standing up. Sets the cell height.'),
    range('cardPlay', 'Side play', 0, 10, 0.5, 'mm', 'Extra room beside the cards so they are easy to flip through.'),
  ] },
  { title: 'Drawer', mode: 'cards', ctls: [
    range('drawerDepth', 'Drawer depth', 80, 500, 5, 'mm', 'Outside front-to-back length of a drawer. The cabinet depth follows.'),
    range('drawerHeight', 'Wall height', 25, 140, 1, 'mm', 'Height of the drawer front, back and walls (with shaped sides: the tall ends).'),
    range('drawerGap', 'Drawer clearance', 0.5, 5, 0.25, 'mm', 'Total side-to-side gap between a drawer and its opening.'),
    range('headroom', 'Headroom above cards', 0, 30, 1, 'mm', 'Space between the tallest card or divider and the shelf above.'),
    { type: 'select', key: 'sideStyle', label: 'Side shape', hint: 'Shaped sides dip down in the middle so you can reach the cards.', options: [['flat', 'Flat'], ['shaped', 'Shaped (low middle)']] },
    range('lowWall', 'Low wall height', 15, 120, 1, 'mm', 'Wall height in the middle section, where the dividers sit.', { show: shapedOnly }),
    range('backLen', 'Back section', 5, 200, 1, 'mm', 'Length of the tall section at the back of the drawer.', { show: shapedOnly, link: (p: Params) => (p.lockSections ? ['frontLen'] : []) }),
    { type: 'chain', key: 'lockSections', label: 'Lock front to back', on: 'Front and back linked', off: 'Front and back separate', hint: 'Click the chain to link the front and back sections. While linked, moving either slider moves both.', show: shapedOnly },
    range('frontLen', 'Front section', 5, 200, 1, 'mm', 'Length of the tall section at the front of the drawer.', { show: shapedOnly, link: (p: Params) => (p.lockSections ? ['backLen'] : []) }),
    range('filletR', 'Curve radius', 0, 30, 0.5, 'mm', 'Radius of the rounded step between the tall and low sections.', { show: shapedOnly }),
  ] },
  { title: 'Drawer front', mode: 'cards', ctls: [
    { type: 'select', key: 'frontDisplay', label: 'Display card', hint: 'Show one card through a window in the front. A ledge and a backer behind the front hold it; set the slot depth below.', options: [['none', 'None (blank front)'], ['art', 'Art window'], ['full', 'Full card']] },
    range('windowLipTop', 'Window lip, top', 0.5, 40, 0.5, 'mm', 'How far the frame overlaps the top edge of the card. Bigger = more wood above the opening.', { show: fullOnly, link: (p: Params) => (p.lockLip ? ['windowLip', 'windowLipBottom'] : []) }),
    range('windowLip', 'Window lip, sides', 0.5, 25, 0.5, 'mm', 'How far the frame overlaps the left and right edges of the card. Bigger = narrower opening.', { show: fullOnly, link: (p: Params) => (p.lockLip ? ['windowLipTop', 'windowLipBottom'] : []) }),
    range('windowLipBottom', 'Window lip, bottom', 0.5, 40, 0.5, 'mm', 'How far the frame overlaps the bottom edge of the card. Bigger = more wood below the opening.', { show: fullOnly, link: (p: Params) => (p.lockLip ? ['windowLip', 'windowLipTop'] : []) }),
    { type: 'chain', key: 'lockLip', label: 'Link window lips', on: 'All lips linked', off: 'Lips set separately', hint: 'Click the chain to link the top, side and bottom lips. While linked, moving any of them moves all three. Linking again copies the side lip to the top and bottom.', show: fullOnly },
    range('windowR', 'Window corner radius', 0, 15, 0.5, 'mm', 'Rounds the window corners. Real cards have about a 3 mm radius.', { show: fullOnly }),
    range('slotGap', 'Card slot depth', 0.5, 40, 0.1, 'mm', 'How far the backer sits behind the front: the space the display card goes in. Default is one sheet thickness. Make it deeper to fit extra layers such as clear acrylic, a toploader or a light panel.', { show: (p: Params) => p.frontDisplay !== 'none' }),
    { type: 'select', key: 'pullStyle', label: 'Pull', hint: 'Finger slot, a bolt hole for a knob, or both.', options: [['slot', 'Finger slot'], ['knob', 'Knob hole'], ['both', 'Slot + knob'], ['none', 'None']] },
    range('knobD', 'Knob hole', 2, 10, 0.1, 'mm', 'Bolt hole diameter. M3 bolt: 3.2 mm, M4: 4.2 mm.', { show: hasKnob }),
    { type: 'select', key: 'knobPlace', label: 'Knob position', hint: 'Auto top sits just under the finger slot (or the top edge), auto bottom just above the window (or the bottom edge), center halfway between. Custom lets you set it.', options: [['top', 'Auto top'], ['center', 'Center'], ['bottom', 'Auto bottom'], ['custom', 'Custom']], show: hasKnob },
    range('knobY', 'Knob height', 5, 140, 0.5, 'mm', 'Height of the hole centre above the bottom of the drawer front. In an auto position this shows where the hole is; moving it switches to Custom.', { show: hasKnob, auto: (p: Params) => (autoKnob(p) ? knobAt()?.y : undefined), takeOver: knobTakeOver }),
    range('knobX', 'Knob side offset', -40, 40, 0.5, 'mm', 'Sideways offset from the centre of the front. 0 = centred. In an auto position the hole is centred; moving it switches to Custom.', { show: hasKnob, auto: (p: Params) => (autoKnob(p) ? 0 : undefined), takeOver: knobTakeOver }),
    { type: 'toggle', key: 'knobPlate', label: 'Inner front plate', hint: 'A plate the size of the inside of the front (between the side joints, on the drawer bottom) that you glue on behind it. It doubles the front, backs the knob bolt, and closes off the magnet pockets so magnets can hold swappable face panels. Blank front only.', show: (p: Params) => p.frontDisplay === 'none' },
    { type: 'toggle', key: 'magnets', label: 'Magnet pockets', hint: 'Four holes through the front, near the corners. With the inner plate glued behind, each becomes a pocket as deep as the material (3 mm sheet fits 3 mm thick magnets).', show: (p: Params) => p.frontDisplay === 'none' && p.knobPlate },
    range('magnetD', 'Magnet diameter', 2, 20, 0.1, 'mm', 'Pocket diameter. Measure your magnets; add about 0.1 mm for a snug press fit, more if you will glue them.', { show: (p: Params) => p.frontDisplay === 'none' && p.knobPlate && p.magnets }),
    range('magnetInset', 'Magnet inset', 3, 40, 0.5, 'mm', 'Distance from the inside edges of the front (side joints, drawer bottom, top edge) to each magnet centre.', { show: (p: Params) => p.frontDisplay === 'none' && p.knobPlate && p.magnets }),
  ] },
  { title: 'Dividers', mode: 'cards', ctls: [
    range('dividerHeight', 'Divider height', 20, 140, 1, 'mm', 'Height of the dividers from the drawer floor. Taller than the cards leaves room for labels.', { locked: (p: Params) => p.lockDivider }),
    { type: 'toggle', key: 'lockDivider', label: 'Match wall height', hint: 'Lock the divider tops flush with the walls where the notches are.' },
    range('dividerR', 'Divider corner radius', 0, 30, 0.5, 'mm', 'Rounds the top corners of the dividers. 0 = square. Only the part standing above the notch ears can be rounded, so it is hidden while the dividers match the wall height.', { show: (p: Params) => !p.lockDivider }),
    range('slotPitch', 'Notch pitch', 5, 80, 1, 'mm', 'Spacing between divider notches along the drawer sides.'),
    range('slotMargin', 'End margin', 1, 60, 1, 'mm', 'Minimum distance from each end of the notch area to the nearest notch.'),
    range('notchDepth', 'Notch depth', 3, 30, 0.5, 'mm', 'How far the notches cut down from the top of the drawer sides.'),
    range('dividersPerDrawer', 'Dividers per drawer', 0, 20, 1, undefined, 'How many dividers to cut for each drawer.'),
  ] },
  { title: 'Material & fit', ctls: [
    { type: 'material', label: 'Material preset', hint: 'Fills in thickness, kerf and clearance. Starting points only: measure your sheet and cut a test joint.' },
    range('t', 'Thickness', 1.5, 8, 0.1, 'mm', 'Sheet material thickness. Measure your actual sheet with calipers.'),
    range('kerf', 'Kerf', 0, 0.5, 0.01, 'mm', 'Width of material the laser burns away. Only changes the cut files.'),
    range('fit', 'Joint clearance', -0.2, 0.4, 0.01, 'mm', 'Positive loosens joints, negative tightens them. Only changes the cut files.'),
    range('fingerW', 'Finger width', 4, 40, 0.5, 'mm', 'Target width of each finger joint tab. Actual width is adjusted to fit evenly.'),
  ] },
  { title: 'Sheet', ctls: [
    { type: 'select', key: 'sheetUnit', label: 'Sheet size in', hint: 'Display only, for the sheet size. Cut files are always in millimetres.', options: [['mm', 'Millimetres (mm)'], ['cm', 'Centimetres (cm)'], ['in', 'Inches (in)'], ['ft', 'Feet (ft)']] },
    range('sheetW', 'Sheet width', 150, 1500, 10, 'mm', 'Width of the sheets you cut from (or the laser bed).', { sheet: true }),
    range('sheetH', 'Sheet height', 150, 1500, 10, 'mm', 'Height of the sheets you cut from (or the laser bed).', { sheet: true }),
  ] },
  { title: 'View', ctls: [
    range('pullOut', 'Pull out', 0, 400, 5, 'mm', 'Preview only. Slides every drawer (or bin) out. You can also click one to slide it.'),
    range('ghostOpacity', 'Faded parts opacity', 0, 0.8, 0.01, undefined, 'How visible the other parts are while you edit a setting.'),
  ] },
];

// ----- state -----

const STORE = 'card-drawer-params-v1';
function loadSaved(): Partial<Params> {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? '{}');
  } catch {
    return {}; // corrupt save: start from the defaults
  }
}
const params: Params = { ...DEFAULTS, ...loadSaved() };
normalize(params);

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;
const preview = new Preview3D($('#view3d'));
let model: Model = buildModel(params);

// ----- theme (a view preference: own storage key, not undoable, survives Reset) -----

const THEME_STORE = 'card-drawer-theme';
function applyTheme(dark: boolean) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const b = $<HTMLButtonElement>('#theme');
  b.textContent = dark ? '☀' : '☾';
  b.title = b.ariaLabel = dark ? 'Light mode' : 'Dark mode';
  preview.setTheme(dark);
}
applyTheme(document.documentElement.dataset.theme === 'dark');
$('#theme').addEventListener('click', () => {
  const dark = document.documentElement.dataset.theme !== 'dark';
  localStorage.setItem(THEME_STORE, dark ? 'dark' : 'light');
  applyTheme(dark);
});

// ----- undo / redo (design settings only; view settings are skipped) -----

const history: string[] = [];
let hi = -1;
const snapshot = () => {
  const s: Partial<Params> = { ...params };
  VIEW_KEYS.forEach((k) => delete s[k]);
  return JSON.stringify(s);
};
function commit() {
  const s = snapshot();
  if (history[hi] === s) return;
  history.splice(hi + 1);
  history.push(s);
  if (history.length > 200) history.shift();
  hi = history.length - 1;
  updateUndoButtons();
}
function go(delta: number) {
  const ni = hi + delta;
  if (ni < 0 || ni >= history.length) return;
  hi = ni;
  Object.assign(params, JSON.parse(history[hi]));
  afterChange(false);
  updateUndoButtons();
}
function updateUndoButtons() {
  $<HTMLButtonElement>('#undo').disabled = hi <= 0;
  $<HTMLButtonElement>('#redo').disabled = hi >= history.length - 1;
}
$('#undo').addEventListener('click', () => go(-1));
$('#redo').addEventListener('click', () => go(1));
window.addEventListener('keydown', (ev) => {
  if (!(ev.ctrlKey || ev.metaKey)) return;
  if ((document.activeElement as HTMLInputElement | null)?.type === 'number') return; // let the field undo its own typing
  const k = ev.key.toLowerCase();
  const onSheets = $('#sheets').classList.contains('active'); // there, undo/redo moves parts first
  if (k === 'z' && !ev.shiftKey) { ev.preventDefault(); if (!(onSheets && editor.undo())) go(-1); }
  else if (k === 'y' || (k === 'z' && ev.shiftKey)) { ev.preventDefault(); if (!(onSheets && editor.redo())) go(1); }
});

// ----- active control (hover > focus > fix flash) → 3D annotation -----

let hoverKey: keyof Params | null = null;
let focusKey: keyof Params | null = null;
let flashKey: keyof Params | null = null;
let flashTimer = 0;
const rows = new Map<keyof Params, HTMLDivElement>();

const activeKey = () => hoverKey ?? focusKey ?? flashKey;
function setHover(k: keyof Params | null) { hoverKey = k; refreshAnnotation(); }
function setFocus(k: keyof Params | null) { focusKey = k; refreshAnnotation(); }
function flash(k: keyof Params) {
  flashKey = k;
  clearTimeout(flashTimer);
  flashTimer = window.setTimeout(() => { flashKey = null; refreshAnnotation(); }, 3500);
  refreshAnnotation();
}

function refreshAnnotation() {
  const k = activeKey();
  rows.forEach((row, key) => row.classList.toggle('active', key === k));
  preview.setGhostOpacity(params.ghostOpacity);
  preview.setView(params.pullOut, k ? annotate(k, params, model) : null);
}

// ----- info tooltips (float above the page so rows never change size) -----

const tip = Object.assign(document.createElement('div'), { className: 'tip', role: 'tooltip', id: 'tip' });
tip.hidden = true;
document.body.append(tip);
let tipOwner: HTMLElement | null = null;

function showTip(icon: HTMLElement, text: string) {
  tipOwner = icon;
  tip.textContent = text;
  tip.hidden = false;
  icon.setAttribute('aria-describedby', 'tip');
  const r = icon.getBoundingClientRect();
  const w = tip.offsetWidth, h = tip.offsetHeight, pad = 8;
  const left = Math.min(Math.max(pad, r.left + r.width / 2 - w / 2), window.innerWidth - w - pad);
  const below = r.bottom + 6 + h <= window.innerHeight - pad;
  tip.style.left = `${left}px`;
  tip.style.top = `${below ? r.bottom + 6 : r.top - 6 - h}px`;
}
function hideTip(icon?: HTMLElement) {
  if (icon && tipOwner !== icon) return;
  tipOwner?.removeAttribute('aria-describedby');
  tipOwner = null;
  tip.hidden = true;
}

function infoIcon(label: string, text: string) {
  const i = Object.assign(document.createElement('span'), { className: 'info', textContent: 'i', tabIndex: 0, role: 'button' });
  i.setAttribute('aria-label', `About ${label}`);
  i.addEventListener('pointerenter', () => showTip(i, text));
  i.addEventListener('pointerleave', () => hideTip(i));
  i.addEventListener('focus', () => showTip(i, text));
  i.addEventListener('blur', () => hideTip(i));
  // Tap to toggle (touch), and never let a click reach a wrapping <label> (it would flip the checkbox)
  i.addEventListener('click', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    if (tipOwner === i && ev.pointerType !== 'mouse') hideTip(); else showTip(i, text);
  });
  return i;
}
window.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') hideTip(); });
$('#sidebar').addEventListener('scroll', () => hideTip(), { passive: true });

const labelText = (text: string, icon: HTMLElement) => {
  const span = Object.assign(document.createElement('span'), { className: 'lt' });
  span.append(text, icon);
  return span;
};

// ----- controls -----

/** Per-slider display unit picked by clicking its unit label (view only; cleared when a global unit changes). */
const unitOverride = new Map<NumKey, Unit>();
const UNIT_CYCLE: Unit[] = ['mm', 'cm', 'in'];
const SHEET_UNIT_CYCLE: Unit[] = ['mm', 'cm', 'in', 'ft'];

const CHAIN_LINKED = '<svg viewBox="0 0 16 30" width="13" height="24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="1" width="8" height="15" rx="4"/><rect x="4" y="14" width="8" height="15" rx="4"/></svg>';
const CHAIN_BROKEN = '<svg viewBox="0 0 16 30" width="13" height="24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="1" width="8" height="11" rx="4"/><rect x="4" y="18" width="8" height="11" rx="4"/><path d="M2 14.5 h3 M11 15.5 h3" stroke-width="1.5"/></svg>';

const syncers: (() => void)[] = [];
const controls = $('#controls');

function makeRow(key: keyof Params | null, c: Ctl) {
  const row = document.createElement('div');
  row.className = `ctl ctl-${c.type}`;
  const hint = infoIcon(c.label, c.hint);
  if (key) {
    rows.set(key, row);
    row.addEventListener('pointerenter', () => setHover(key));
    row.addEventListener('pointerleave', () => setHover(null));
    row.addEventListener('focusin', () => setFocus(key));
    row.addEventListener('focusout', () => setFocus(null));
  }
  return { row, hint };
}

for (const g of GROUPS) {
  const fs = document.createElement('fieldset');
  fs.innerHTML = `<legend>${g.title}</legend>`;
  for (const c of g.ctls) {
    let sync: () => void;
    let row: HTMLDivElement;

    if (c.type === 'range') {
      const made = makeRow(c.key, c);
      row = made.row;
      row.innerHTML = `<label><small></small></label>`;
      const small = row.querySelector('small')!;
      small.before(labelText(c.label, made.hint));
      // Lengths are stored in mm and shown in the chosen unit; clicking the unit label cycles it
      const length = c.unit === 'mm';
      const cycle = c.sheet ? SHEET_UNIT_CYCLE : UNIT_CYCLE;
      const unitOf = (): Unit => (!length ? 'mm' : unitOverride.get(c.key) ?? (c.sheet ? params.sheetUnit : params.unit));
      if (length) {
        Object.assign(small, { className: 'unit', tabIndex: 0, role: 'button' });
        const next = () => {
          const cur = unitOf();
          const n = cycle[(cycle.indexOf(cur) + 1) % cycle.length];
          if (n === (c.sheet ? params.sheetUnit : params.unit)) unitOverride.delete(c.key);
          else unitOverride.set(c.key, n);
          sync();
        };
        small.addEventListener('click', next);
        small.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); next(); }
        });
      }
      const r = Object.assign(document.createElement('input'), { type: 'range', min: c.min, max: c.max, step: c.step });
      const n = Object.assign(document.createElement('input'), { type: 'number', min: c.min, max: c.max, step: c.step });
      const view = VIEW_KEYS.includes(c.key);
      const set = (shown: number, record: boolean) => {
        if (!Number.isFinite(shown)) return;
        const v = length ? +fromUnit(shown, unitOf()).toFixed(4) : shown;
        if (c.auto?.(params) !== undefined) c.takeOver?.(params);
        params[c.key] = v;
        for (const other of c.link?.(params) ?? []) params[other] = v;
        afterChange(view);
        if (record && !view) commit();
      };
      r.addEventListener('input', () => set(parseFloat(r.value), false));
      r.addEventListener('change', () => set(parseFloat(r.value), true)); // release = one undo step
      n.addEventListener('change', () => set(parseFloat(n.value), true));
      row.append(r, n);
      sync = () => {
        const u = unitOf();
        small.textContent = c.unit ? u : '';
        if (length) {
          small.title = `Show in ${cycle[(cycle.indexOf(u) + 1) % cycle.length]}`;
          small.classList.toggle('override', unitOverride.has(c.key));
        }
        const auto = c.auto?.(params);
        const value = auto ?? params[c.key];
        row.classList.toggle('auto', auto !== undefined);
        if (length) {
          const step = u === 'mm' ? String(c.step) : 'any';
          Object.assign(r, { min: toUnit(c.min, u), max: toUnit(c.max, u), step });
          Object.assign(n, { min: roundIn(c.min, u), max: roundIn(c.max, u), step });
          r.value = String(toUnit(value, u));
          n.value = String(roundIn(value, u));
        } else {
          r.value = n.value = String(value);
        }
        const locked = c.locked?.(params) ?? false;
        r.disabled = n.disabled = locked;
        row.classList.toggle('locked', locked);
      };
    } else if (c.type === 'select') {
      const made = makeRow(c.key, c);
      row = made.row;
      row.innerHTML = `<label></label>`;
      row.querySelector('label')!.append(labelText(c.label, made.hint));
      const s = document.createElement('select');
      for (const [v, l] of c.options) s.append(new Option(l, v));
      s.addEventListener('change', () => {
        (params[c.key] as string) = s.value;
        if (c.key === 'unit' || c.key === 'sheetUnit') unitOverride.clear();
        afterChange(false);
        commit();
      });
      row.append(s);
      sync = () => { s.value = params[c.key]; };
    } else if (c.type === 'toggle') {
      const made = makeRow(c.key, c);
      row = made.row;
      const lab = document.createElement('label');
      lab.className = 'toggle';
      const cb = Object.assign(document.createElement('input'), { type: 'checkbox' });
      lab.append(cb, labelText(c.label, made.hint));
      cb.addEventListener('change', () => {
        params[c.key] = cb.checked;
        afterChange(false);
        commit();
      });
      row.append(lab);
      sync = () => { cb.checked = params[c.key]; };
    } else if (c.type === 'chain') {
      const made = makeRow(c.key, c);
      row = made.row;
      const btn = Object.assign(document.createElement('button'), { type: 'button', className: 'chain' });
      btn.setAttribute('aria-label', c.label);
      const text = Object.assign(document.createElement('span'), { className: 'chain-text' });
      btn.addEventListener('click', () => {
        params[c.key] = !params[c.key];
        afterChange(false);
        commit();
      });
      const lt = labelText('', made.hint);
      lt.prepend(text);
      row.append(btn, lt);
      sync = () => {
        const on = params[c.key];
        btn.innerHTML = on ? CHAIN_LINKED : CHAIN_BROKEN;
        btn.setAttribute('aria-pressed', String(on));
        btn.title = on ? 'Click to unlink' : 'Click to link';
        text.textContent = on ? c.on : c.off;
        row.classList.toggle('linked', on);
      };
    } else {
      // Preset dropdowns: pick one to fill in several values; shows "Custom" once they no longer match
      const bin = c.type === 'binPreset';
      const like = bin ? 'binL' : 't'; // highlights like this key but doesn't own it
      const made = makeRow(like, c);
      rows.delete(like);
      row = made.row;
      row.innerHTML = `<label></label>`;
      row.querySelector('label')!.append(labelText(c.label, made.hint));
      const s = document.createElement('select');
      for (const m of bin ? BIN_PRESETS : MATERIALS) s.append(new Option(m.label, m.id));
      const custom = new Option('Custom', 'custom');
      custom.disabled = true;
      s.append(custom);
      s.addEventListener('change', () => {
        if (bin) {
          const b = BIN_PRESETS.find((b) => b.id === s.value);
          if (!b) return;
          Object.assign(params, { binL: b.L, binW: b.W, binH: b.H });
        } else {
          const m = MATERIALS.find((m) => m.id === s.value);
          if (!m) return;
          Object.assign(params, { t: m.t, kerf: m.kerf, fit: m.fit });
        }
        afterChange(false);
        commit();
      });
      row.append(s);
      sync = () => { s.value = bin ? matchBin(params) : matchMaterial(params); };
    }

    const show = c.show;
    syncers.push(() => {
      sync();
      if (show) row.hidden = !show(params);
    });
    fs.append(row);
  }
  const mode = g.mode;
  if (mode) syncers.push(() => { fs.hidden = params.mode !== mode; });
  controls.append(fs);
}

// Storage mode switch at the top of the sidebar
const SUBTITLE: Record<StorageMode, string> = {
  cards: 'Laser-cut modular card catalog',
  bins: 'Laser-cut rack for Plano tackle bins',
};
document.querySelectorAll<HTMLButtonElement>('.mode-switch button').forEach((b) => {
  const m = b.dataset.mode as StorageMode;
  b.addEventListener('click', () => {
    if (params.mode === m) return;
    params.mode = m;
    afterChange(false);
    commit();
  });
  syncers.push(() => {
    b.setAttribute('aria-pressed', String(params.mode === m));
    if (params.mode === m) $('#subtitle').textContent = SUBTITLE[m];
  });
});

function syncControls() {
  syncers.forEach((s) => s());
}

$('#reset').addEventListener('click', () => {
  // Reset stays in the current mode (cards or bins)
  const keep = { ...Object.fromEntries(VIEW_KEYS.map((k) => [k, params[k]])), mode: params.mode };
  Object.assign(params, DEFAULTS, keep);
  preview.resetView();
  afterChange(false);
  commit();
});
$('#resetView').addEventListener('click', () => {
  preview.resetView();
  regen();
});

// ----- tabs -----

function showTab(id: string) {
  document.querySelectorAll('#tabs button, .pane').forEach((el) => el.classList.remove('active'));
  document.querySelector(`#tabs button[data-tab="${id}"]`)?.classList.add('active');
  $(`#${id}`).classList.add('active');
}
document.querySelectorAll<HTMLButtonElement>('#tabs button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab!)));

// ----- regen -----

let pending = 0;
let pendingView = true;
function afterChange(viewOnly: boolean) {
  normalize(params);
  syncControls();
  pendingView = pendingView && viewOnly;
  cancelAnimationFrame(pending);
  pending = requestAnimationFrame(() => {
    const v = pendingView;
    pendingView = true;
    regen(v);
  });
}

let shownMode = params.mode;
function regen(viewOnly = false) {
  localStorage.setItem(STORE, JSON.stringify(params));
  if (viewOnly) return refreshAnnotation();
  model = buildModel(params);
  syncControls(); // auto-positioned sliders show values from the new model
  if (params.mode !== shownMode) preview.resetView(); // the cabinet changes size a lot: frame it again
  shownMode = params.mode;
  preview.update(model.parts, model.dims, params.t, params.rows * params.cols);
  refreshAnnotation();

  const { dims } = model;
  const layout = layoutSheets(model.parts, params);
  const partCount = model.parts.filter((p) => !p.noCut).reduce((n, p) => n + p.instances.length, 0);
  const u = params.unit;
  statsText = `${roundIn(dims.W, u)} × ${roundIn(dims.H, u)} × ${fmt(dims.D, u)} · ${plural(params.rows * params.cols, params.mode === 'bins' ? 'bin' : 'drawer')} · ${partCount} parts`;

  renderWarnings(layout.oversize);
  editor.setAuto(layout.sheets, params.sheetW, params.sheetH);
  renderSheetBar();
}
let statsText = '';

function applyFix(fix: Fix) {
  hoverKey = null; // the button is about to disappear, so it never gets a pointerleave
  Object.assign(params, fix.patch);
  afterChange(false);
  commit();
  showTab('view3d');
  flash(fix.key);
}

function renderWarnings(oversize: string[]) {
  const box = $('#warnings');
  if (box.contains(document.querySelector('#warnings button.fix:hover'))) hoverKey = null;
  box.innerHTML = '';
  const list = [...model.warnings];
  if (oversize.length) list.push({ text: `Larger than the sheet: ${[...new Set(oversize)].join(', ')}. Use a bigger sheet or ${params.mode === 'bins' ? 'fewer columns or rows' : 'smaller drawers'}.` });
  for (const w of list) {
    const row = document.createElement('div');
    row.className = 'warning';
    row.append(Object.assign(document.createElement('span'), { textContent: `⚠ ${w.text}` }));
    if (w.fix) {
      const fix = w.fix;
      const b = Object.assign(document.createElement('button'), { className: 'fix', textContent: `Fix: ${fix.label}` });
      b.addEventListener('click', () => applyFix(fix));
      b.addEventListener('pointerenter', () => setHover(fix.key));
      b.addEventListener('pointerleave', () => setHover(null));
      row.append(b);
    }
    box.append(row);
  }
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const sheetSize = (w: number, h: number) => `${roundIn(w, params.sheetUnit)} × ${fmt(h, params.sheetUnit)}`;

const FORMATS: Record<Format, { make: (s: Sheet) => string; type: string }> = {
  svg: { make: sheetSvg, type: 'image/svg+xml' },
  dxf: { make: sheetDxf, type: 'application/dxf' },
};
const downloadSheet = (s: Sheet, i: number, f: Format) => download(`sheet-${i + 1}.${f}`, FORMATS[f].make(s), FORMATS[f].type);
const button = (textContent: string, onclick: () => void, className = '') =>
  Object.assign(document.createElement('button'), { textContent, onclick, className });

const editor = new SheetEditor($('#sheetList'), { download: downloadSheet, sizeLabel: sheetSize, changed: () => renderSheetBar() });

function renderSheetBar() {
  const { sheets } = editor;
  $('#stats').textContent = `${statsText} · ${plural(sheets.length, 'sheet')}`;
  const bar = $('#sheetBar');
  const big = sheets.filter((s) => s.oversize).length;
  const summary = `${plural(sheets.length - big, 'sheet')} at ${sheetSize(params.sheetW, params.sheetH)}${big ? ` + ${big} oversized` : ''}`;
  bar.innerHTML = `<span>${summary}, kerf ${fmt(params.kerf, params.unit)}, clearance ${fmt(params.fit, params.unit)} · files are in mm</span><span class="spacer"></span>`;
  bar.append(
    button('Download all (SVG)', () => sheets.forEach((s, i) => downloadSheet(s, i, 'svg')), 'primary'),
    button('Download all (DXF)', () => sheets.forEach((s, i) => downloadSheet(s, i, 'dxf'))),
  );
  const edit = Object.assign(document.createElement('div'), { className: 'edit-row' });
  const span = (className: string, text: string) => Object.assign(document.createElement('span'), { className, textContent: text });
  edit.append(span('hint', 'Drag a part to move it (hold Shift to stop snapping) · R or right-click rotates it · drop it on another sheet to move it there · Ctrl+Z undoes a move'));
  if (editor.wasReset) edit.append(span('reset-note', 'The parts changed, so the manual layout went back to automatic.'));
  if (editor.badCount) edit.append(span('bad-note', `⚠ ${plural(editor.badCount, 'part')} overlap or cross the sheet edge. Fix before cutting.`));
  if (editor.edited) edit.append(span('manual-tag', 'Manual layout'), button('Reset to auto layout', () => editor.reset()));
  bar.append(edit);
}

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

syncControls();
commit();
regen();
