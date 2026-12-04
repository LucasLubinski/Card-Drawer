import { computeDims, type Dims, type Params } from '../params';
import { fmt } from '../units';
import { cabinetParts } from './cabinet';
import { drawerParts, type Box2, type DrawerInfo } from './drawer';
import { rect } from './outline';
import type { PartDef, Placement } from './types';

/** A one-click fix: apply `patch`, then show the edit hint for `key`. */
export interface Fix {
  label: string;
  key: keyof Params;
  patch: Partial<Params>;
}

export interface Warning {
  text: string;
  fix?: Fix;
}

export interface Model {
  dims: Dims;
  parts: PartDef[];
  drawer: DrawerInfo;
  warnings: Warning[];
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Bin rack: the cabinet grid sized for bins, plus a 3D-only bin in every opening (nothing to cut but the cabinet). */
function buildBinModel(p: Params): Model {
  const dims = computeDims(p);
  const { t, rows, cols } = p;
  const { cw, ch, D, dw: bw, dh: bh, dd: bd } = dims;
  const L = (mm: number) => fmt(mm, p.unit);
  // Drawer info is not used in bin mode, but the edit hints and knob sliders expect one
  const info = drawerParts({ ...p, mode: 'cards' }, computeDims({ ...p, mode: 'cards' })).info;

  const wall = 2; // bin plastic, for the preview only
  const bottom: Placement[] = [];
  const ends: Placement[] = [];
  const sides: Placement[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = r * cols + c;
      const x0 = t + c * (cw + t) + (cw - bw) / 2;
      const y0 = t + r * (ch + t);
      const z0 = D - bd;
      bottom.push({ origin: [x0, y0, z0], u: [1, 0, 0], v: [0, 0, 1], n: [0, 1, 0], cell });
      ends.push({ origin: [x0, y0, z0], u: [1, 0, 0], v: [0, 1, 0], n: [0, 0, 1], cell });
      ends.push({ origin: [x0, y0, D - wall], u: [1, 0, 0], v: [0, 1, 0], n: [0, 0, 1], cell });
      sides.push({ origin: [x0, y0, z0], u: [0, 0, 1], v: [0, 1, 0], n: [1, 0, 0], cell });
      sides.push({ origin: [x0 + bw - wall, y0, z0], u: [0, 0, 1], v: [0, 1, 0], n: [1, 0, 0], cell });
    }
  }
  const bin = (name: string, w: number, h: number, instances: Placement[]): PartDef =>
    ({ name, kind: 'bin', noCut: true, depth: wall, shape: { outline: rect(0, 0, w, h), holes: [] }, instances });
  const parts = [
    ...cabinetParts(p, dims),
    bin('Bin', bw, bd, bottom),
    bin('Bin', bw, bh, ends),
    bin('Bin', bd, bh, sides),
  ];

  const warnings: Warning[] = [];
  // Shelves carry the bins on thin sheet; long unsupported spans sag
  if (cw > 100 * t) {
    warnings.push({
      text: `Each shelf spans ${L(cw)} between supports in ${L(t)} material, so it may sag under full bins. Thicker material helps${p.binFacing === 'wide' ? ', or turn the bins narrow end out' : ''}.`,
      fix: p.binFacing === 'wide' ? { label: 'Narrow end out', key: 'binFacing', patch: { binFacing: 'narrow' } } : undefined,
    });
  }
  if (p.binSideGap < 2) {
    warnings.push({
      text: `Only ${L(p.binSideGap)} of side clearance: bins may bind if your cut runs a little tight.`,
      fix: { label: `Set side clearance to ${L(4)}`, key: 'binSideGap', patch: { binSideGap: 4 } },
    });
  }
  if (p.fingerW < 2 * t) {
    const v = Math.ceil(3 * t);
    warnings.push({
      text: 'Finger width is under 2× material thickness, so the joints will be fragile.',
      fix: { label: `Set finger width to ${L(v)}`, key: 'fingerW', patch: { fingerW: v } },
    });
  }
  return { dims, parts, drawer: info, warnings };
}

export function buildModel(p: Params): Model {
  if (p.mode === 'bins') return buildBinModel(p);
  const dims = computeDims(p);
  const drawers = drawerParts(p, dims);
  const info = drawers.info;
  const parts = [...cabinetParts(p, dims), ...drawers.parts];
  const { t } = p;
  const warnings: Warning[] = [];
  const L = (mm: number) => fmt(mm, p.unit);
  // Shortest shaped-side front section that still holds the front (and the card slot or inner plate)
  const minFront = Math.ceil(t + info.spacer + p.filletR + 2);

  // Drawer front must fit the window plus the pull
  if (info.frontRequired > p.drawerHeight + 0.01) {
    const need = Math.ceil(info.frontRequired);
    warnings.push({
      text: `The drawer front needs ${L(need)} of height for the ${p.frontDisplay === 'none' ? 'pull' : 'display window and pull'}. It is ${L(p.drawerHeight)}.${info.knobBlocked && p.knobPlace !== 'custom' ? ' The knob hole (red) is left out of the cut files until it fits.' : ''}`,
      fix: { label: `Set wall height to ${L(need)}`, key: 'drawerHeight', patch: { drawerHeight: need } },
    });
  }

  // Display card slot: the backer mortises sit `gap` behind the front joint; a thin bridge there breaks
  if (p.frontDisplay !== 'none' && p.slotGap < 2.5) {
    warnings.push({
      text: `The card slot is ${L(p.slotGap)} deep, which leaves only ${L(p.slotGap)} of wood between the front joint and the backer slots in the drawer sides. It may break.`,
      fix: { label: `Set slot depth to ${L(t)}`, key: 'slotGap', patch: { slotGap: t } },
    });
  }

  // Full-card window must leave a real opening
  const win = info.window;
  if (p.frontDisplay === 'full' && win && (win.x1 - win.x0 < 10 || win.y1 - win.y0 < 10)) {
    warnings.push({
      text: 'Window lip is so wide the card window almost disappears.',
      fix: { label: `Set all window lips to ${L(3)}`, key: 'windowLip', patch: { windowLip: 3, windowLipTop: 3, windowLipBottom: 3 } },
    });
  }

  // Custom knob position that can't be cut (off the front, or over the window or finger slot)
  const k = info.knob;
  if (info.knobBlocked && p.knobPlace === 'custom') {
    warnings.push({
      text: `The knob hole ${info.knobBlocked.reason}, so it is left out of the cut files (shown in red).`,
      fix: { label: 'Use auto top knob position', key: 'knobY', patch: { knobPlace: 'top' } },
    });
  }
  // Magnet pockets: clear of each other, the finger slot, the knob hole and the front edges
  const mg = info.magnets;
  if (mg) {
    const r = mg.d / 2;
    const [[xl, yb], [xr], , [, yt]] = mg.pts;
    const boxHit = (b?: Box2) =>
      !!b && mg.pts.some(([x, y]) => x + r > b.x0 - 1 && x - r < b.x1 + 1 && y + r > b.y0 - 1 && y - r < b.y1 + 1);
    const knobHit = !!k && mg.pts.some(([x, y]) => Math.hypot(x - k.x, y - k.y) < r + k.d / 2 + 1);
    const clash =
      xr - xl < 2 * r + 2 || yt - yb < 2 * r + 2 ? 'overlap each other'
      : p.magnetInset - r < 1.5 ? 'are too close to the edge of the front'
      : boxHit(info.pull) ? 'overlap the finger slot'
      : knobHit ? 'overlap the knob hole'
      : '';
    if (clash) warnings.push({ text: `The magnet pockets ${clash}. Change the magnet inset or size.` });
  }

  // Shaped sides
  if (p.sideStyle === 'shaped') {
    if (p.lowWall >= p.drawerHeight) {
      const v = Math.round(p.drawerHeight * 0.6);
      warnings.push({
        text: 'Low wall is not lower than the wall height, so the sides have no cut-away.',
        fix: { label: `Set low wall to ${L(v)}`, key: 'lowWall', patch: { lowWall: v } },
      });
    }
    if (p.frontLen < minFront) {
      warnings.push({
        text: `Front section is too short to hold the front${info.spacer ? ' and display card slot' : ''}.`,
        // With the sections locked, the back section drives the front
        fix: p.lockSections
          ? { label: `Set both sections to ${L(minFront)}`, key: 'backLen', patch: { backLen: minFront } }
          : { label: `Set front section to ${L(minFront)}`, key: 'frontLen', patch: { frontLen: minFront } },
      });
    }
  }

  // Divider notches
  const [a, b] = info.region;
  const regionLen = b - a;
  if (!info.slots.length) {
    let fix: Fix | undefined;
    if (p.slotPitch <= t) {
      const v = Math.ceil(2 * t + 2);
      fix = { label: `Set notch pitch to ${L(v)}`, key: 'slotPitch', patch: { slotPitch: v } };
    } else if (regionLen > 2 && regionLen - 2 * p.slotMargin < 0) {
      const v = Math.max(1, Math.floor(regionLen / 2 - 1));
      fix = { label: `Set end margin to ${L(v)}`, key: 'slotMargin', patch: { slotMargin: v } };
    } else if (p.sideStyle === 'shaped' && regionLen <= 2) {
      const v = Math.round(p.drawerDepth * 0.15);
      fix = p.lockSections
        ? { label: `Shorten both sections to ${L(Math.max(v, minFront))}`, key: 'backLen', patch: { backLen: Math.max(v, minFront) } }
        : { label: `Shorten back/front sections to ${L(v)}`, key: 'backLen', patch: { backLen: v, frontLen: Math.max(v, minFront) } };
    }
    warnings.push({ text: 'No divider notches fit with the current settings.', fix });
  }
  if (p.notchDepth >= info.wall - 2 * t) {
    const v = Math.max(3, r1(info.wall - 2 * t - 1));
    warnings.push({
      text: 'Notch depth reaches the drawer floor.',
      fix: { label: `Set notch depth to ${L(v)}`, key: 'notchDepth', patch: { notchDepth: v } },
    });
  }
  if (p.dividerHeight < info.wall - t - 0.01) {
    warnings.push({
      text: 'Dividers are shorter than the drawer walls, so their ears cannot reach the notches.',
      fix: { label: 'Lock divider height to the walls', key: 'dividerHeight', patch: { lockDivider: true } },
    });
  }
  if (p.fingerW < 2 * t) {
    const v = Math.ceil(3 * t);
    warnings.push({
      text: 'Finger width is under 2× material thickness, so the joints will be fragile.',
      fix: { label: `Set finger width to ${L(v)}`, key: 'fingerW', patch: { fingerW: v } },
    });
  }

  return { dims, parts, drawer: info, warnings };
}
