import type { Unit } from './units';

export type FrontDisplay = 'none' | 'art' | 'full';
export type PullStyle = 'slot' | 'knob' | 'both' | 'none';
export type SideStyle = 'flat' | 'shaped';
export type KnobPlace = 'top' | 'center' | 'bottom' | 'custom';
/** What the cabinet holds: card drawers, or store-bought tackle bins sliding on the shelves. */
export type StorageMode = 'cards' | 'bins';
/** Bin orientation in the cabinet: short end facing out (narrow openings) or long side facing out. */
export type BinFacing = 'narrow' | 'wide';

export interface Params {
  mode: StorageMode;
  rows: number;
  cols: number;
  // bins (mode 'bins'): outside size of one bin, and the room around it in its opening
  binL: number;
  binW: number;
  binH: number;
  binFacing: BinFacing;
  /** Total side-to-side clearance between a bin and its opening. */
  binSideGap: number;
  /** Space between the top of a bin and the shelf above. */
  binTopGap: number;
  /** Space between the back of a bin and the cabinet back. */
  binBackGap: number;
  // cards
  cardW: number;
  cardH: number;
  cardPlay: number;
  // drawer
  drawerDepth: number;
  drawerHeight: number;
  drawerGap: number;
  headroom: number;
  sideStyle: SideStyle;
  lowWall: number;
  backLen: number;
  frontLen: number;
  /** Shaped sides: front section length follows the back section. */
  lockSections: boolean;
  filletR: number;
  // front
  frontDisplay: FrontDisplay;
  /** Full-card window: frame overlap on each side, and corner radius. */
  windowLip: number;
  /** Window lip at the top and bottom of the card (windowLip is the side lip). */
  windowLipTop: number;
  windowLipBottom: number;
  /** All window lips move together (top and bottom follow the side lip). */
  lockLip: boolean;
  windowR: number;
  /** Display card slot: gap between the back of the front and the backer (mm). */
  slotGap: number;
  pullStyle: PullStyle;
  knobD: number;
  knobPlace: KnobPlace;
  /** Custom knob position: height of the hole centre from the drawer bottom, and sideways offset from centre. */
  knobY: number;
  knobX: number;
  /** Inner front plate: fills the inside of the front between the joints (glued on; blank front only). */
  knobPlate: boolean;
  /** Magnet pockets: holes through the front at the 4 corners, closed off behind by the inner plate. */
  magnets: boolean;
  magnetD: number;
  /** Magnet centre distance from the inner edges of the front (inner side faces, floor, top edge). */
  magnetInset: number;
  // dividers
  dividerHeight: number;
  lockDivider: boolean;
  /** Radius of the divider top corners (only the part above the notch ears can be rounded). */
  dividerR: number;
  slotPitch: number;
  slotMargin: number;
  notchDepth: number;
  dividersPerDrawer: number;
  // material
  t: number;
  kerf: number;
  fit: number;
  fingerW: number;
  // sheet
  sheetW: number;
  sheetH: number;
  // view (not part of the design: not undoable)
  pullOut: number;
  ghostOpacity: number;
  /** Display unit for the design (mm / cm / in). */
  unit: Unit;
  /** Display unit for sheet material size (mm / cm / in / ft). */
  sheetUnit: Unit;
}

export const DEFAULTS: Params = {
  mode: 'cards',
  rows: 3,
  cols: 4,
  binL: 355.6,
  binW: 231.9,
  binH: 50.8,
  binFacing: 'narrow',
  binSideGap: 4,
  binTopGap: 6,
  binBackGap: 5,
  cardW: 67,
  cardH: 92,
  cardPlay: 3,
  drawerDepth: 250,
  drawerHeight: 60,
  drawerGap: 1.5,
  headroom: 4,
  sideStyle: 'flat',
  lowWall: 35,
  backLen: 45,
  frontLen: 30,
  lockSections: false,
  filletR: 8,
  frontDisplay: 'none',
  windowLip: 3,
  windowLipTop: 3,
  windowLipBottom: 3,
  lockLip: true,
  windowR: 3,
  slotGap: 3,
  pullStyle: 'slot',
  knobD: 4.2,
  knobPlace: 'top',
  knobY: 40,
  knobX: 0,
  knobPlate: false,
  magnets: true,
  magnetD: 6,
  magnetInset: 8,
  dividerHeight: 98,
  lockDivider: false,
  dividerR: 0,
  slotPitch: 20,
  slotMargin: 15,
  notchDepth: 10,
  dividersPerDrawer: 4,
  t: 3,
  kerf: 0.15,
  fit: 0.05,
  fingerW: 12,
  sheetW: 600,
  sheetH: 400,
  pullOut: 0,
  ghostOpacity: 0.16,
  unit: 'mm',
  sheetUnit: 'mm',
};

/** View-only settings: excluded from undo history and kept on "Reset to defaults". */
export const VIEW_KEYS: (keyof Params)[] = ['pullOut', 'ghostOpacity', 'unit', 'sheetUnit'];

export interface Material {
  id: string;
  label: string;
  t: number;
  kerf: number;
  fit: number;
}

/** Starting points only. Real sheets vary: measure thickness with calipers and cut a test joint. */
export const MATERIALS: Material[] = [
  { id: 'birch3', label: 'Birch plywood 3 mm', t: 3, kerf: 0.15, fit: 0.05 },
  { id: 'mdf3', label: 'MDF 3 mm', t: 3, kerf: 0.18, fit: 0.03 },
  { id: 'acrylic3', label: 'Cast acrylic 3 mm', t: 3, kerf: 0.12, fit: 0.08 },
  { id: 'birch6', label: 'Birch plywood 6 mm', t: 6, kerf: 0.2, fit: 0.05 },
];

export interface BinPreset {
  id: string;
  label: string;
  L: number;
  W: number;
  H: number;
}

/** Listed (nominal) sizes. Real bins vary a little: measure yours, including any lid latch or handle lip. */
export const BIN_PRESETS: BinPreset[] = [
  { id: '3700', label: 'Plano StowAway 3700 (14 × 9.13 × 2 in)', L: 355.6, W: 231.9, H: 50.8 },
  { id: '3700deep', label: 'Plano 3700 Deep (14 × 9.13 × 3.25 in)', L: 355.6, W: 231.9, H: 82.6 },
];

export function matchBin(p: Params): string {
  const b = BIN_PRESETS.find((b) => b.L === p.binL && b.W === p.binW && b.H === p.binH);
  return b ? b.id : 'custom';
}

export function matchMaterial(p: Params): string {
  const m = MATERIALS.find((m) => m.t === p.t && m.kerf === p.kerf && m.fit === p.fit);
  return m ? m.id : 'custom';
}

/** Height of the drawer side wall where the divider notches are cut. */
export function notchWall(p: Params): number {
  return p.sideStyle === 'shaped' ? Math.min(p.lowWall, p.drawerHeight) : p.drawerHeight;
}

/** Apply derived values (e.g. the divider lock). Call before building. */
export function normalize(p: Params): void {
  // Older saves used 'auto' for what is now 'top'
  if ((p.knobPlace as string) === 'auto') p.knobPlace = 'top';
  if (p.lockSections) p.frontLen = p.backLen;
  if (p.lockLip) p.windowLipTop = p.windowLipBottom = p.windowLip;
  if (p.lockDivider) p.dividerHeight = +(notchWall(p) - p.t).toFixed(2);
}

export interface Dims {
  /** Drawer inner width (card + play). */
  innerW: number;
  /** Drawer outer width / height / depth. */
  dw: number;
  dh: number;
  dd: number;
  /** Cabinet cell inner width / height. */
  cw: number;
  ch: number;
  /** Cabinet outer size. */
  W: number;
  H: number;
  D: number;
}

export function computeDims(p: Params): Dims {
  const { t } = p;
  if (p.mode === 'bins') {
    // One bin per opening; the "drawer" sizes are the bin's outside size as it sits in the cabinet
    const across = p.binFacing === 'narrow' ? p.binW : p.binL;
    const deep = p.binFacing === 'narrow' ? p.binL : p.binW;
    const cw = across + p.binSideGap;
    const ch = p.binH + p.binTopGap;
    const D = deep + t + p.binBackGap;
    const W = 2 * t + p.cols * cw + (p.cols - 1) * t;
    const H = 2 * t + p.rows * ch + (p.rows - 1) * t;
    return { innerW: across, dw: across, dh: p.binH, dd: deep, cw, ch, W, H, D };
  }
  const innerW = p.cardW + p.cardPlay;
  const dw = innerW + 2 * t;
  const dh = p.drawerHeight;
  const dd = p.drawerDepth;
  const cw = dw + p.drawerGap;
  const ch = t + Math.max(p.cardH, p.dividerHeight, dh - t) + p.headroom;
  const D = dd + t + 1;
  const W = 2 * t + p.cols * cw + (p.cols - 1) * t;
  const H = 2 * t + p.rows * ch + (p.rows - 1) * t;
  return { innerW, dw, dh, dd, cw, ch, W, H, D };
}
