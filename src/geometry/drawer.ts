import { notchWall, type Dims, type Params } from '../params';
import { boxPanels, type Face } from './box';
import { dividerOutline, dividerSlotPositions, spreadSlots } from './dividers';
import { circle, fillProfile, panelOutline, rect, roundedRect, stadium, translate, type Seg } from './outline';
import { movePlacement, type PartDef, type Placement, type Vec2, type Vec3 } from './types';

const LABEL: Record<Face, string> = {
  bottom: 'bottom', top: 'top', left: 'side', right: 'side', back: 'back', front: 'front',
};

const GAP = 4; // wood left between features on the front
const LEDGE = 6; // target height of the ledge the display card stands on (made of flat layers of sheet)
/** Flat sheet layers stacked into the display ledge. */
export const ledgeLayers = (t: number) => Math.max(1, Math.round(LEDGE / t));
const PULL_H = 12;
const PLATE_GAP = 0.25; // side clearance so the inner plate drops in between the drawer sides

/** Rectangle in front-panel coordinates (x across, y up). */
export interface Box2 {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Knob {
  x: number;
  y: number;
  d: number;
}

/** Measurements other modules (annotations, warnings) need. */
export interface DrawerInfo {
  slots: number[];
  /** Wall height where the notches are cut. */
  wall: number;
  /** Notch region along the drawer, from the inner back face [start, end]. */
  region: [number, number];
  /** Space taken behind the front by the display card slot + backer, or the inner plate. */
  spacer: number;
  window?: Box2;
  pull?: Box2;
  /** Knob hole as cut. */
  knob?: Knob;
  /** Knob hole that can't be cut where it would go (no room, off the front, or over the window/slot). Shown in red in 3D, left out of the cut files. */
  knobBlocked?: Knob & { reason: string };
  /** Inner front plate, in front-panel coordinates. */
  plate?: Box2;
  /** Magnet pocket centres on the front (front-panel coordinates), with their diameter. */
  magnets?: { pts: Vec2[]; d: number };
  /** Front height needed to fit the window and the pull. */
  frontRequired: number;
  /** Height the display card stands at (its bottom edge). */
  cardBottom: number;
}

export interface DrawerResult {
  parts: PartDef[];
  info: DrawerInfo;
}

/** Why a custom knob hole can't be cut ('' = it can): it must sit on the front, clear of the window and finger slot. */
function customKnobClash(k: Knob, dw: number, dh: number, t: number, window?: Box2, pull?: Box2): string {
  const r = k.d / 2;
  if (k.y - r < t + 1 || k.y + r > dh - 1 || k.x - r < t + 1 || k.x + r > dw - t - 1) return 'is off the drawer front';
  const hits = (b?: Box2) => !!b && k.x + r > b.x0 - 1 && k.x - r < b.x1 + 1 && k.y + r > b.y0 - 1 && k.y - r < b.y1 + 1;
  if (hits(window)) return 'overlaps the display window';
  if (hits(pull)) return 'overlaps the finger slot';
  return '';
}

/** Lay out the front: display window (if any) at the bottom, pull features stacked from the top. */
function frontLayout(p: Params, d: Dims) {
  const { t } = p;
  const { dw, dh } = d;
  const cx = dw / 2;
  const holes: Vec2[][] = [];
  const cardBottom = t + ledgeLayers(t) * t;
  let window: Box2 | undefined;

  if (p.frontDisplay === 'full') {
    const side = p.windowLip;
    window = { x0: cx - p.cardW / 2 + side, x1: cx + p.cardW / 2 - side, y0: cardBottom + p.windowLipBottom, y1: cardBottom + p.cardH - p.windowLipTop };
    holes.push(roundedRect(window.x0, window.y0, window.x1, window.y1, p.windowR));
  } else if (p.frontDisplay === 'art') {
    // MTG art box as a fraction of the card: ~82% wide, ~44% tall, top ~12% down from the top edge
    const top = cardBottom + p.cardH * (1 - 0.116);
    const w = p.cardW * 0.825;
    window = { x0: cx - w / 2, x1: cx + w / 2, y0: top - p.cardH * 0.435, y1: top };
    holes.push(rect(window.x0, window.y0, window.x1, window.y1));
  }
  // Blank front when there's no display: features start just above the bottom joint
  const base = window ? window.y1 : t;

  // Pull features, top-down from the front's top edge
  let y = dh - GAP;
  let pull: Box2 | undefined;
  let knob: Knob | undefined;
  let knobBlocked: DrawerInfo['knobBlocked'];
  const items: number[] = [];
  if (p.pullStyle === 'slot' || p.pullStyle === 'both') {
    const pw = Math.min(36, dw - 2 * t - 10);
    pull = { x0: cx - pw / 2, x1: cx + pw / 2, y0: y - PULL_H, y1: y };
    holes.push(stadium(cx, y - PULL_H / 2, pw, PULL_H));
    items.push(PULL_H);
    y -= PULL_H + GAP;
  }
  if (p.pullStyle === 'knob' || p.pullStyle === 'both') {
    // Free band for the knob: above the window (or the bottom joint), below the finger slot (or the top edge).
    // Top/bottom hug either end of the band, center sits in its middle. Custom: height from the drawer
    // bottom plus a sideways offset from centre.
    const custom = p.knobPlace === 'custom';
    const r = p.knobD / 2;
    const bandLo = base + GAP;
    const bandHi = y; // already below the slot when there is one
    const ky =
      p.knobPlace === 'bottom' ? bandLo + r
      : p.knobPlace === 'center' ? (bandLo + bandHi) / 2
      : bandHi - r; // 'top'
    const at: Knob = custom ? { x: cx + p.knobX, y: p.knobY, d: p.knobD } : { x: cx, y: ky, d: p.knobD };
    // Never cut a hole where there's no wood: a blocked hole is only shown (in red) in 3D
    const reason = custom
      ? customKnobClash(at, dw, dh, t, window, pull)
      : bandHi - bandLo < p.knobD ? `has no room between the ${window ? 'display window' : 'bottom edge'} and the ${pull ? 'finger slot' : 'top edge'}` : '';
    if (reason) knobBlocked = { ...at, reason };
    else {
      knob = at;
      holes.push(circle(at.x, at.y, r));
    }
    if (!custom) items.push(p.knobD);
  }
  const pullStack = items.reduce((s, h) => s + h, 0) + Math.max(0, items.length - 1) * GAP;
  const frontRequired = base + GAP + pullStack + (items.length ? GAP : 0);

  // Inner front plate (blank front only): the inside of the front between the side joints, standing on
  // the drawer bottom, flush with the top. Glued on, it doubles the front and closes off the magnet pockets.
  // It gets the same through holes as the front (finger slot, knob), but not the magnet holes.
  let plate: Box2 | undefined;
  let plateHoles: Vec2[][] = [];
  let magnets: DrawerInfo['magnets'];
  if (p.knobPlate && !window) {
    plate = { x0: t + PLATE_GAP, x1: dw - t - PLATE_GAP, y0: t, y1: dh };
    plateHoles = holes.map((h) => translate(h, -plate!.x0, -plate!.y0));
    if (p.magnets) {
      const m = p.magnetInset;
      const pts: Vec2[] = [[t + m, t + m], [dw - t - m, t + m], [dw - t - m, dh - m], [t + m, dh - m]];
      for (const [x, y] of pts) holes.push(circle(x, y, p.magnetD / 2));
      magnets = { pts, d: p.magnetD };
    }
  }
  return { holes, window, pull, knob, knobBlocked, plate, plateHoles, magnets, frontRequired, cardBottom };
}

/** One drawer per cabinet cell: open-top finger-jointed box with divider notches in the side tops. */
export function drawerParts(p: Params, d: Dims): DrawerResult {
  const { t } = p;
  const { dw, dh, dd, innerW, cw, ch, D } = d;
  const shaped = p.sideStyle === 'shaped';
  const display = p.frontDisplay !== 'none';
  const wall = notchWall(p);
  const front = frontLayout(p, d);
  // Depth taken behind the front: card slot gap + backer, or the inner front plate
  const gap = p.slotGap;
  const spacer = display ? gap + t : front.plate ? t : 0;

  // Notch region (inner coords, from the inner back face)
  let r0 = 0;
  let r1 = dd - 2 * t - spacer;
  if (shaped) {
    r0 = Math.max(r0, p.backLen - t + p.filletR);
    r1 = Math.min(r1, dd - p.frontLen - t - p.filletR);
  }
  const slots = r1 > r0 ? dividerSlotPositions(r1 - r0, p.slotPitch, p.slotMargin, t).map((c) => c + r0) : [];

  // Side top edge (edge 2 runs from u=dd back to u=0, so s = dd - u): cutaway, then notches on top of it
  const cut = dh - wall;
  const sideFeats: Seg[] = [];
  if (shaped && cut > 0) sideFeats.push({ a: p.frontLen, b: dd - p.backLen, w: cut, r: p.filletR });
  for (const c of slots) {
    const u = t + c;
    sideFeats.push({ a: dd - u - t / 2, b: dd - u + t / 2, w: cut + p.notchDepth });
  }

  // Display backer: tabs on its sides and bottom lock into mortises in the drawer sides and bottom.
  // It sits `gap` behind the front (the card slot), so z ∈ [dd-2t-gap, dd-t-gap].
  const backerH = dh - t;
  const backerZ = dd - 2 * t - gap;
  const sideTabL = Math.min(12, backerH / 4);
  const bottomTabL = Math.min(12, innerW / 5);
  const sideTabYs = [0.3, 0.7].map((f) => backerH * f); // backer-local heights (from the drawer floor)
  const bottomTabXs = [0.25, 0.75].map((f) => innerW * f); // backer-local x (from the inner left face)
  const sideHoles: Vec2[][] = [];
  const bottomHoles: Vec2[][] = [];
  if (display) {
    for (const y of sideTabYs) sideHoles.push(rect(backerZ, t + y - sideTabL / 2, backerZ + t, t + y + sideTabL / 2));
    for (const x of bottomTabXs) bottomHoles.push(rect(t + x - bottomTabL / 2, backerZ, t + x + bottomTabL / 2, backerZ + t));
  }

  const faces: Face[] = ['bottom', 'left', 'right', 'back', 'front'];
  const panels = boxPanels(dw, dh, dd, t, faces, p.fingerW, {
    left: { edgeFeatures: { 2: sideFeats }, holes: sideHoles },
    right: { edgeFeatures: { 2: sideFeats }, holes: sideHoles },
    bottom: { holes: bottomHoles },
    front: { holes: front.holes },
  });

  // Drawer offsets, one per cell
  const offsets: Vec3[] = [];
  for (let r = 0; r < p.rows; r++) {
    for (let c = 0; c < p.cols; c++) {
      const x0 = t + c * (cw + t) + (cw - dw) / 2;
      const y0 = t + r * (ch + t);
      offsets.push([x0, y0, D - dd]);
    }
  }
  const perCell = (place: Placement): Placement[] => offsets.map((o, cell) => ({ ...movePlacement(place, o), cell }));
  const facing = (origin: Vec3): Placement => ({ origin, u: [1, 0, 0], v: [0, 1, 0], n: [0, 0, 1] });

  // Sides are identical, so merge left/right into one part with two instances per drawer
  const parts: PartDef[] = [];
  const byName = new Map<string, PartDef>();
  for (const pnl of panels) {
    const name = `Drawer ${LABEL[pnl.face]}`;
    const inst = perCell(pnl.place);
    const existing = byName.get(name);
    if (existing) existing.instances.push(...inst);
    else {
      const def: PartDef = { name, kind: 'drawer', shape: pnl.shape, instances: inst };
      byName.set(name, def);
      parts.push(def);
    }
  }

  // Display card slot: flat ledge layers glued on the drawer bottom between the front and the backer
  // (the card stands on them), plus the jointed backer `gap` behind the front
  if (display) {
    const w = innerW - 0.4;
    const x = t + 0.2;
    const layers = ledgeLayers(t);
    parts.push({
      name: 'Display ledge', kind: 'drawer',
      shape: { outline: rect(0, 0, w, Math.max(0.5, gap - 0.2)), holes: [] },
      instances: offsets.flatMap((o, cell) =>
        Array.from({ length: layers }, (_, i) => ({
          ...movePlacement({ origin: [x, t + i * t, dd - t - gap + 0.1], u: [1, 0, 0], v: [0, 0, 1], n: [0, 1, 0] }, o),
          cell,
        })),
      ),
    });
    // Backer body spans the inner width exactly; tabs (w = -t) stick out into the side and bottom mortises.
    // Edges walk CCW: 0 = bottom (s = x), 1 = right (s = y), 2 = top, 3 = left (s = H - y).
    const tab = (c: number, len: number): Seg => ({ a: c - len / 2, b: c + len / 2, w: -t });
    const outline = panelOutline(
      innerW,
      backerH,
      [
        fillProfile(0, innerW, bottomTabXs.map((x) => tab(x, bottomTabL))),
        fillProfile(0, backerH, sideTabYs.map((y) => tab(y, sideTabL))),
        fillProfile(0, innerW),
        fillProfile(0, backerH, sideTabYs.map((y) => tab(backerH - y, sideTabL))),
      ],
      [false, false, false, false],
      t,
    );
    // The backer doubles as the knob's backing plate, so it gets the bolt hole too
    const k = front.knob;
    const backerHoles = k && k.y - t > 0 && k.y - t < backerH ? [circle(k.x - t, k.y - t, k.d / 2)] : [];
    parts.push({
      name: 'Display backer', kind: 'drawer',
      shape: { outline, holes: backerHoles },
      instances: perCell(facing([t, t, backerZ])),
    });
    const cardT = 0.6;
    parts.push({
      name: 'Display card', kind: 'card', noCut: true, depth: cardT,
      shape: { outline: rect(-p.cardW / 2, 0, p.cardW / 2, p.cardH), holes: [] },
      instances: perCell(facing([dw / 2, front.cardBottom, dd - t - gap / 2 - cardT / 2])),
    });
  }

  // Blocked knob hole: a red marker on the face of the front (3D only)
  const kb = front.knobBlocked;
  if (kb) {
    parts.push({
      name: 'Knob hole (not cut)', kind: 'marker', noCut: true, depth: 0.6,
      shape: { outline: circle(kb.x, kb.y, kb.d / 2), holes: [] },
      instances: perCell({ origin: [0, 0, dd + 0.05], u: [1, 0, 0], v: [0, 1, 0], n: [0, 0, 1] }),
    });
  }

  // Inner front plate, glued inside the front
  if (front.plate) {
    const pl = front.plate;
    parts.push({
      name: 'Inner front plate', kind: 'drawer',
      shape: { outline: rect(0, 0, pl.x1 - pl.x0, pl.y1 - pl.y0), holes: front.plateHoles },
      instances: perCell(facing([pl.x0, pl.y0, dd - 2 * t])),
    });
  }

  // Dividers
  const chosen = spreadSlots(slots, p.dividersPerDrawer);
  if (chosen.length) {
    const earTop = wall - t;
    const earBottom = earTop - p.notchDepth;
    const outline = dividerOutline(innerW - 1, p.dividerHeight, earBottom, earTop, t, p.dividerR);
    const instances: Placement[] = offsets.flatMap((o, cell) =>
      chosen.map((c) => ({ ...facing([o[0] + t + 0.5, o[1] + t, o[2] + t + c - t / 2]), cell })),
    );
    parts.push({ name: 'Divider', kind: 'divider', shape: { outline, holes: [] }, instances });
  }

  return {
    parts,
    info: {
      slots, wall, region: [r0, r1], spacer,
      window: front.window, pull: front.pull, knob: front.knob, knobBlocked: front.knobBlocked, plate: front.plate, magnets: front.magnets,
      frontRequired: front.frontRequired, cardBottom: front.cardBottom,
    },
  };
}
