import type { Vec2 } from './types';

/**
 * One stretch of an edge profile. Along the edge from `a` to `b` (mm), the outline sits `w` mm
 * inward from the nominal edge line. w > 0 = notch/slot cut in, w < 0 = tab sticking out, 0 = flat.
 */
export interface Seg {
  a: number;
  b: number;
  w: number;
  /** Fillet radius for the steps into and out of this segment from shallower neighbours (0 = sharp). */
  r?: number;
}

const EPS = 1e-6;

/**
 * Covers [start, end] completely: the given features where they are, flat (w=0) everywhere else.
 * Where features overlap, the later one in the list wins.
 */
export function fillProfile(start: number, end: number, feats: Seg[] = []): Seg[] {
  const cuts = new Set<number>([start, end]);
  for (const f of feats) {
    const a = Math.max(start, f.a);
    const b = Math.min(end, f.b);
    if (b - a > EPS) {
      cuts.add(a);
      cuts.add(b);
    }
  }
  const xs = [...cuts].sort((p, q) => p - q);
  const out: Seg[] = [];
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i];
    const b = xs[i + 1];
    if (b - a < EPS) continue;
    const mid = (a + b) / 2;
    let f: Seg | undefined;
    for (const g of feats) if (mid > g.a && mid < g.b) f = g;
    const w = f ? f.w : 0;
    const r = f?.r ?? 0;
    const last = out[out.length - 1];
    if (last && Math.abs(last.w - w) < EPS && (last.r ?? 0) === r) last.b = b;
    else out.push({ a, b, w, r });
  }
  return out;
}

/**
 * Finger joint profile over [start, end]. Odd finger count, so the pattern is symmetric and the two
 * mating panels agree regardless of which direction each walks the edge.
 * male: even segments kept (tabs), odd cut. female: the inverse.
 */
export function fingerProfile(start: number, end: number, fingerW: number, t: number, male: boolean): Seg[] {
  const len = end - start;
  let n = Math.max(1, Math.floor(len / fingerW));
  if (n % 2 === 0) n -= 1;
  const seg = len / n;
  return Array.from({ length: n }, (_, i) => {
    const tab = i % 2 === 0;
    const kept = male ? tab : !tab;
    return { a: start + i * seg, b: start + (i + 1) * seg, w: kept ? 0 : t };
  });
}

/** Edge frames for a Lu x Lv rectangle walked CCW. Corner k is at the start of edge k. */
const FRAMES: { o: (Lu: number, Lv: number) => Vec2; d: Vec2; n: Vec2 }[] = [
  { o: () => [0, 0], d: [1, 0], n: [0, 1] },
  { o: (Lu) => [Lu, 0], d: [0, 1], n: [-1, 0] },
  { o: (Lu, Lv) => [Lu, Lv], d: [-1, 0], n: [0, -1] },
  { o: (_Lu, Lv) => [0, Lv], d: [0, -1], n: [1, 0] },
];

/**
 * Build a rectilinear panel outline from four edge profiles.
 * cornerCut[k]: the t x t square at corner k is removed (owned by a neighbouring panel).
 * Profiles are in each edge's own coordinate s (0..edge length, walking CCW).
 */
export function panelOutline(Lu: number, Lv: number, profiles: Seg[][], cornerCut: boolean[], t: number): Vec2[] {
  const pts: Vec2[] = [];
  for (let k = 0; k < 4; k++) {
    const L = k % 2 === 0 ? Lu : Lv;
    const f = FRAMES[k];
    const [ox, oy] = f.o(Lu, Lv);
    const cs = cornerCut[k];
    const ce = cornerCut[(k + 1) % 4];
    const prof = profiles[k];
    const loc: Vec2[] = [cs ? [t, t] : [0, 0]];
    if (prof.length) {
      if (!cs && prof[0].a > EPS) loc.push([prof[0].a, 0]);
      for (let i = 0; i < prof.length; i++) {
        const s = prof[i];
        const rIn = i > 0 ? filletRadius(prof[i - 1], s) : 0;
        const rOut = i < prof.length - 1 ? filletRadius(s, prof[i + 1]) : 0;
        if (rIn > 0) loc.push(...filletPoints(s.a, prof[i - 1].w, s.w, rIn));
        loc.push([s.a + rIn, s.w]);
        loc.push([s.b - rOut, s.w]);
      }
      const last = prof[prof.length - 1];
      if (!ce && last.b < L - EPS) loc.push([last.b, 0]);
    }
    for (const [s, w] of loc) pts.push([ox + f.d[0] * s + f.n[0] * w, oy + f.d[1] * s + f.n[1] * w]);
  }
  return cleanPolygon(pts);
}

/**
 * Radius for the step between two neighbouring segments, clamped so the arcs fit.
 * The deeper segment decides: a rounded cut-away stays rounded where it meets the flat edge, but a
 * square notch cut into the cut-away keeps square corners.
 */
function filletRadius(p: Seg, q: Seg): number {
  const r = (q.w > p.w ? q.r : p.r) ?? 0;
  if (r <= 0) return 0;
  return Math.max(0, Math.min(r, Math.abs(q.w - p.w) / 2, (p.b - p.a) / 2, (q.b - q.a) / 2));
}

/**
 * S-shaped rounded step at edge position `a`, from depth w0 to w1 (edge-local coords).
 * Convex arc around the outer corner, straight drop, concave arc into the new depth.
 * Excludes the end points (a-r, w0) and (a+r, w1), which the neighbouring segments emit.
 */
function filletPoints(a: number, w0: number, w1: number, r: number, steps = 8): Vec2[] {
  const dir = Math.sign(w1 - w0);
  const pts: Vec2[] = [];
  for (let k = 1; k <= steps; k++) {
    const th = (Math.PI / 2) * (k / steps);
    pts.push([a - r + r * Math.sin(th), w0 + dir * r - dir * r * Math.cos(th)]);
  }
  for (let k = 0; k < steps; k++) {
    const ph = (Math.PI / 2) * (k / steps);
    pts.push([a + r - r * Math.cos(ph), w1 - dir * r + dir * r * Math.sin(ph)]);
  }
  return pts;
}

export function circle(cx: number, cy: number, r: number, steps = 24): Vec2[] {
  return Array.from({ length: steps }, (_, i) => {
    const a = (2 * Math.PI * i) / steps;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as Vec2;
  });
}

/** Drop duplicate and collinear vertices. */
export function cleanPolygon(input: Vec2[]): Vec2[] {
  let pts = input.slice();
  let changed = true;
  while (changed && pts.length > 3) {
    changed = false;
    const out: Vec2[] = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const prev = out.length ? out[out.length - 1] : pts[pts.length - 1];
      if (Math.abs(p[0] - prev[0]) < EPS && Math.abs(p[1] - prev[1]) < EPS) {
        changed = true;
        continue;
      }
      out.push(p);
    }
    pts = out;
    const out2: Vec2[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i - 1 + pts.length) % pts.length];
      const b = pts[i];
      const c = pts[(i + 1) % pts.length];
      const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      if (Math.abs(cross) < EPS) {
        changed = true;
        continue;
      }
      out2.push(b);
    }
    pts = out2;
  }
  return pts;
}

function edgeNormal(a: Vec2, b: Vec2): Vec2 {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  return [dy / len, -dx / len]; // outward for a CCW polygon
}

/** Offset a CCW polygon outward by d (negative = inward). Mitred corners. */
export function offsetPolygon(poly: Vec2[], d: number): Vec2[] {
  if (Math.abs(d) < EPS) return poly;
  const n = poly.length;
  return poly.map((p, i) => {
    const n1 = edgeNormal(poly[(i - 1 + n) % n], p);
    const n2 = edgeNormal(p, poly[(i + 1) % n]);
    const k = d / (1 + n1[0] * n2[0] + n1[1] * n2[1]);
    return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k];
  });
}

export function translate(poly: Vec2[], dx: number, dy: number): Vec2[] {
  return poly.map(([x, y]) => [x + dx, y + dy]);
}

export function rect(x0: number, y0: number, x1: number, y1: number): Vec2[] {
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
}

/** Rectangle with rounded corners, CCW. r is clamped to fit; r = 0 gives a plain rectangle. */
export function roundedRect(x0: number, y0: number, x1: number, y1: number, r: number, steps = 6): Vec2[] {
  const rr = Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2);
  if (rr <= 0) return rect(x0, y0, x1, y1);
  const corners: [number, number, number][] = [
    [x1 - rr, y0 + rr, -90],
    [x1 - rr, y1 - rr, 0],
    [x0 + rr, y1 - rr, 90],
    [x0 + rr, y0 + rr, 180],
  ];
  const pts: Vec2[] = [];
  for (const [cx, cy, a0] of corners) {
    for (let k = 0; k <= steps; k++) {
      const a = ((a0 + (90 * k) / steps) * Math.PI) / 180;
      pts.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]);
    }
  }
  return pts;
}

/** Rounded slot (finger pull), CCW. */
export function stadium(cx: number, cy: number, w: number, h: number, steps = 10): Vec2[] {
  const r = h / 2;
  const half = Math.max(0, w / 2 - r);
  const pts: Vec2[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = -Math.PI / 2 + (Math.PI * i) / steps;
    pts.push([cx + half + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  for (let i = 0; i <= steps; i++) {
    const a = Math.PI / 2 + (Math.PI * i) / steps;
    pts.push([cx - half + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
}
