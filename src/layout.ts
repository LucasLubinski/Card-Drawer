import { offsetPolygon, translate } from './geometry/outline';
import type { PartDef, Vec2 } from './geometry/types';
import type { Params } from './params';

/** A kerf-compensated part in its cut orientation, normalised to [0, w] × [0, h]. */
export interface Shape {
  name: string;
  outline: Vec2[];
  holes: Vec2[][];
  w: number;
  h: number;
}

/** One copy of a part on a sheet: `shape` turned `rot` quarter turns CCW, its bounding box's corner at (x, y). */
export interface PlacedPart {
  /** Stable across rebuilds with the same parameters: "<part index>.<copy>". */
  id: string;
  name: string;
  shape: Shape;
  rot: number;
  x: number;
  y: number;
  /** Size after rotation. */
  w: number;
  h: number;
  outline: Vec2[];
  holes: Vec2[][];
}

export interface Sheet {
  w: number;
  h: number;
  /** A single part too big for the chosen sheet, on a sheet sized to fit it. */
  oversize: boolean;
  parts: PlacedPart[];
}

/** Keep-out border around each sheet, and the gap between neighbouring parts (mm). */
export const MARGIN = 5;
export const GAP = 2;

function bbox(poly: Vec2[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of poly) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y);
    x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}

/** Turn a normalised shape `rot` quarter turns CCW, keeping it in [0, w] × [0, h]. */
function orient(s: Shape, rot: number): Shape {
  rot = ((rot % 4) + 4) % 4;
  if (rot === 0) return s;
  const { w, h } = s;
  const f = rot === 1 ? ([x, y]: Vec2): Vec2 => [h - y, x]
    : rot === 2 ? ([x, y]: Vec2): Vec2 => [w - x, h - y]
    : ([x, y]: Vec2): Vec2 => [y, w - x];
  const odd = rot % 2 === 1;
  return { name: s.name, outline: s.outline.map(f), holes: s.holes.map((hl) => hl.map(f)), w: odd ? h : w, h: odd ? w : h };
}

/** Put a copy of `shape` on a sheet, turned `rot` quarter turns, with its bounding box corner at (x, y). */
export function place(id: string, shape: Shape, rot: number, x: number, y: number): PlacedPart {
  const o = orient(shape, rot);
  return {
    id, name: shape.name, shape, rot: ((rot % 4) + 4) % 4, x, y, w: o.w, h: o.h,
    outline: translate(o.outline, x, y),
    holes: o.holes.map((hl) => translate(hl, x, y)),
  };
}

// ----- MaxRects bin packing -----

interface Rect { x: number; y: number; w: number; h: number }
type Heuristic = 'shortSide' | 'area' | 'bottomLeft';

/** Free space of one sheet as a list of maximal (overlapping) empty rectangles. */
class Bin {
  free: Rect[];
  constructor(w: number, h: number) { this.free = [{ x: 0, y: 0, w, h }]; }

  /** Best spot for a w × h box (either way round), or null. Lower score is better. */
  find(w: number, h: number, how: Heuristic): { x: number; y: number; turn: boolean; s1: number; s2: number } | null {
    let best: { x: number; y: number; turn: boolean; s1: number; s2: number } | null = null;
    for (const f of this.free) {
      for (const turn of [false, true]) {
        const bw = turn ? h : w, bh = turn ? w : h;
        if (bw > f.w + 1e-9 || bh > f.h + 1e-9) continue;
        const dw = f.w - bw, dh = f.h - bh;
        const [s1, s2] = how === 'shortSide' ? [Math.min(dw, dh), Math.max(dw, dh)]
          : how === 'area' ? [f.w * f.h - bw * bh, Math.min(dw, dh)]
          : [f.y + bh, f.x];
        if (!best || s1 < best.s1 - 1e-9 || (s1 < best.s1 + 1e-9 && s2 < best.s2)) best = { x: f.x, y: f.y, turn, s1, s2 };
      }
    }
    return best;
  }

  /** Mark r as used: split every free rectangle it touches, then drop rectangles inside others. */
  use(r: Rect) {
    const out: Rect[] = [];
    for (const f of this.free) {
      if (r.x >= f.x + f.w || r.x + r.w <= f.x || r.y >= f.y + f.h || r.y + r.h <= f.y) { out.push(f); continue; }
      if (r.x > f.x) out.push({ x: f.x, y: f.y, w: r.x - f.x, h: f.h });
      if (r.x + r.w < f.x + f.w) out.push({ x: r.x + r.w, y: f.y, w: f.x + f.w - r.x - r.w, h: f.h });
      if (r.y > f.y) out.push({ x: f.x, y: f.y, w: f.w, h: r.y - f.y });
      if (r.y + r.h < f.y + f.h) out.push({ x: f.x, y: r.y + r.h, w: f.w, h: f.y + f.h - r.y - r.h });
    }
    const inside = (a: Rect, b: Rect) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
    this.free = out.filter((a, i) => !out.some((b, j) => j !== i && inside(a, b) && (!inside(b, a) || j < i)));
  }
}

type Item = { id: string; shape: Shape };
type Packed = { sheets: { parts: PlacedPart[]; extent: number }[] };

const ORDERS: ((s: Shape) => number)[] = [
  (s) => s.w * s.h,
  (s) => Math.max(s.w, s.h),
  (s) => s.w + s.h,
  (s) => Math.min(s.w, s.h),
];
const HEURISTICS: Heuristic[] = ['shortSide', 'area', 'bottomLeft'];

/**
 * Pack items onto as few sheets as possible: each item goes on the first sheet with room, at the
 * spot the heuristic likes best. Each box is grown by GAP so neighbours keep their distance.
 */
function pack(items: Item[], usableW: number, usableH: number, how: Heuristic): Packed {
  const bins: { bin: Bin; parts: PlacedPart[]; extent: number }[] = [];
  for (const it of items) {
    const w = it.shape.w + GAP, h = it.shape.h + GAP;
    let b: (typeof bins)[number] | undefined;
    let s: ReturnType<Bin['find']> = null;
    for (const o of bins) {
      s = o.bin.find(w, h, how);
      if (s) { b = o; break; }
    }
    if (!b || !s) {
      b = { bin: new Bin(usableW + GAP, usableH + GAP), parts: [], extent: 0 };
      bins.push(b);
      s = b.bin.find(w, h, how)!;
    }
    b.bin.use({ x: s.x, y: s.y, w: s.turn ? h : w, h: s.turn ? w : h });
    const pp = place(it.id, it.shape, s.turn ? 1 : 0, MARGIN + s.x, MARGIN + s.y);
    b.parts.push(pp);
    b.extent = Math.max(b.extent, (pp.x + pp.w) * (pp.y + pp.h));
  }
  return { sheets: bins };
}

/**
 * Kerf-compensate every part and pack the copies onto sheets.
 * Outlines grow by (kerf - fit)/2; holes shrink by the same amount.
 * Several sort orders and placement rules are tried; the result with the fewest sheets wins,
 * then the one whose last sheet is most compact (leaving the biggest offcut).
 * Parts that fit neither way round get a sheet of their own, sized to the part, and are listed in `oversize`.
 */
export function layoutSheets(parts: PartDef[], p: Params): { sheets: Sheet[]; oversize: string[] } {
  const k = (p.kerf - p.fit) / 2;
  const usableW = p.sheetW - 2 * MARGIN;
  const usableH = p.sheetH - 2 * MARGIN;
  const fits = (w: number, h: number) => (w <= usableW && h <= usableH) || (h <= usableW && w <= usableH);
  const oversize: string[] = [];
  const big: Sheet[] = [];
  const items: Item[] = [];

  parts.forEach((part, pi) => {
    if (part.noCut) return;
    const outline = offsetPolygon(part.shape.outline, k);
    const b = bbox(outline);
    const shape: Shape = {
      name: part.name,
      outline: translate(outline, -b.x0, -b.y0),
      holes: part.shape.holes.map((h) => translate(offsetPolygon(h, -k), -b.x0, -b.y0)),
      w: b.w,
      h: b.h,
    };
    const ok = fits(shape.w, shape.h);
    if (!ok) oversize.push(part.name);
    part.instances.forEach((_, i) => {
      const id = `${pi}.${i}`;
      if (ok) items.push({ id, shape });
      else big.push({ w: shape.w + 2 * MARGIN, h: shape.h + 2 * MARGIN, oversize: true, parts: [place(id, shape, 0, MARGIN, MARGIN)] });
    });
  });

  let best: Packed | null = null;
  const score = (r: Packed) => [r.sheets.length, r.sheets.at(-1)?.extent ?? 0];
  for (const order of ORDERS) {
    const sorted = [...items].sort((a, b) => order(b.shape) - order(a.shape) || b.shape.w * b.shape.h - a.shape.w * a.shape.h);
    for (const how of HEURISTICS) {
      const r = pack(sorted, usableW, usableH, how);
      const [n, e] = score(r);
      if (!best || n < score(best)[0] || (n === score(best)[0] && e < score(best)[1] - 1e-6)) best = r;
    }
  }

  const sheets: Sheet[] = (best?.sheets ?? []).map((s) => ({ w: p.sheetW, h: p.sheetH, oversize: false, parts: s.parts }));
  // Regular sheets first, the oversized one-offs after
  return { sheets: [...sheets, ...big], oversize };
}

// ----- checking a (hand-edited) layout -----

type Box = { x0: number; y0: number; x1: number; y1: number };
const partBox = (p: PlacedPart): Box => ({ x0: p.x, y0: p.y, x1: p.x + p.w, y1: p.y + p.h });
const boxesMeet = (a: Box, b: Box, e = 1e-6) => a.x0 < b.x1 - e && b.x0 < a.x1 - e && a.y0 < b.y1 - e && b.y0 < a.y1 - e;

function inPoly(poly: Vec2[], [px, py]: Vec2): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const inMaterial = (p: PlacedPart, pt: Vec2) => inPoly(p.outline, pt) && !p.holes.some((h) => inPoly(h, pt));

/** A point just inside the part, next to the middle of its longest outline edge. */
function probe(p: PlacedPart): Vec2 {
  const o = p.outline;
  let bi = 0, bl = -1, area2 = 0;
  for (let i = 0; i < o.length; i++) {
    const [x0, y0] = o[i], [x1, y1] = o[(i + 1) % o.length];
    area2 += x0 * y1 - x1 * y0;
    const l = Math.hypot(x1 - x0, y1 - y0);
    if (l > bl) { bl = l; bi = i; }
  }
  const [x0, y0] = o[bi], [x1, y1] = o[(bi + 1) % o.length];
  const s = (area2 > 0 ? 1 : -1) * 0.05 / (bl || 1); // inward = left of the edge for a CCW outline
  return [(x0 + x1) / 2 - (y1 - y0) * s, (y0 + y1) / 2 + (x1 - x0) * s];
}

/** Edges of all contours that reach into box b. */
function edgesNear(p: PlacedPart, b: Box): [Vec2, Vec2][] {
  const out: [Vec2, Vec2][] = [];
  for (const poly of [p.outline, ...p.holes]) {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], c = poly[(i + 1) % poly.length];
      if (Math.max(a[0], c[0]) < b.x0 || Math.min(a[0], c[0]) > b.x1 || Math.max(a[1], c[1]) < b.y0 || Math.min(a[1], c[1]) > b.y1) continue;
      out.push([a, c]);
    }
  }
  return out;
}

const cross = (o: Vec2, a: Vec2, b: Vec2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

/** True when the two parts share material. Touching edges don't count; a part sitting inside another's hole is fine. */
export function partsOverlap(a: PlacedPart, b: PlacedPart): boolean {
  const ba = partBox(a), bb = partBox(b);
  if (!boxesMeet(ba, bb)) return false;
  const both: Box = { x0: Math.max(ba.x0, bb.x0), y0: Math.max(ba.y0, bb.y0), x1: Math.min(ba.x1, bb.x1), y1: Math.min(ba.y1, bb.y1) };
  const ea = edgesNear(a, both), eb = edgesNear(b, both);
  const E = 1e-7;
  for (const [p, q] of ea) {
    for (const [r, s] of eb) {
      const d1 = cross(p, q, r), d2 = cross(p, q, s), d3 = cross(r, s, p), d4 = cross(r, s, q);
      if (d1 * d2 < -E && d3 * d4 < -E) return true;
    }
  }
  return inMaterial(b, probe(a)) || inMaterial(a, probe(b));
}

/** True when the part reaches into the keep-out border or off the sheet. */
export const offSheet = (p: PlacedPart, s: Sheet) =>
  p.x < MARGIN - 1e-6 || p.y < MARGIN - 1e-6 || p.x + p.w > s.w - MARGIN + 1e-6 || p.y + p.h > s.h - MARGIN + 1e-6;

/** Ids of parts that overlap another part or leave the usable area. */
export function badParts(s: Sheet): Set<string> {
  const bad = new Set<string>();
  s.parts.forEach((p, i) => {
    if (offSheet(p, s)) bad.add(p.id);
    for (let j = 0; j < i; j++) {
      if (partsOverlap(p, s.parts[j])) { bad.add(p.id); bad.add(s.parts[j].id); }
    }
  });
  return bad;
}
