import { offsetPolygon, translate } from './geometry/outline';
import type { PartDef, Vec2 } from './geometry/types';
import type { Params } from './params';

export interface PlacedPart {
  name: string;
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
const GAP = 2;

function bbox(poly: Vec2[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of poly) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y);
    x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}

/** A kerf-compensated part normalised to [0, w] × [0, h]. */
type Item = PlacedPart & { w: number; h: number };

/** Rotate a quarter turn CCW and shift back into [0, h] × [0, w]. */
const rotate = (it: Item): Item => {
  const r = (poly: Vec2[]) => poly.map(([x, y]): Vec2 => [it.h - y, x]);
  return { name: it.name, outline: r(it.outline), holes: it.holes.map(r), w: it.h, h: it.w };
};

const moveTo = (it: Item, x: number, y: number): PlacedPart => ({
  name: it.name,
  outline: translate(it.outline, x, y),
  holes: it.holes.map((h) => translate(h, x, y)),
});

/**
 * Kerf-compensate every part and shelf-pack the copies onto sheets.
 * Outlines grow by (kerf - fit)/2; holes shrink by the same amount.
 * Parts that fit neither way round get a sheet of their own, sized to the part, and are listed in `oversize`.
 */
export function layoutSheets(parts: PartDef[], p: Params): { sheets: Sheet[]; oversize: string[] } {
  const k = (p.kerf - p.fit) / 2;
  const usableW = p.sheetW - 2 * MARGIN;
  const usableH = p.sheetH - 2 * MARGIN;
  const fits = (w: number, h: number) => w <= usableW && h <= usableH;
  const oversize: string[] = [];
  const sheets: Sheet[] = [];
  const items: Item[] = [];

  for (const part of parts) {
    if (part.noCut) continue;
    const outline = offsetPolygon(part.shape.outline, k);
    const b = bbox(outline);
    let it: Item = {
      name: part.name,
      outline: translate(outline, -b.x0, -b.y0),
      holes: part.shape.holes.map((h) => translate(offsetPolygon(h, -k), -b.x0, -b.y0)),
      w: b.w,
      h: b.h,
    };
    const fitsA = fits(it.w, it.h);
    const fitsB = fits(it.h, it.w);
    if (!fitsA && !fitsB) {
      oversize.push(part.name);
      for (let i = 0; i < part.instances.length; i++) {
        sheets.push({ w: it.w + 2 * MARGIN, h: it.h + 2 * MARGIN, oversize: true, parts: [moveTo(it, MARGIN, MARGIN)] });
      }
      continue;
    }
    // Prefer landscape (short rows pack better) when both ways fit
    if (!fitsA || (fitsB && it.h > it.w)) it = rotate(it);
    for (let i = 0; i < part.instances.length; i++) items.push(it);
  }

  items.sort((a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || b.w * b.h - a.w * a.h);

  // Shelf packing: first fit over every open sheet, trying both orientations in the current row, then a new row.
  type Open = { sheet: Sheet; cx: number; cy: number; rowH: number };
  const open: Open[] = [];

  const tryPlace = (o: Open, it: Item): boolean => {
    const roomAt = (x: number, y: number) => [false, true].find((turn) => (turn ? fits(x + it.h, y + it.w) : fits(x + it.w, y + it.h)));
    let turn = roomAt(o.cx, o.cy);
    if (turn === undefined) {
      const ny = o.cy + o.rowH + GAP;
      turn = roomAt(0, ny);
      if (turn === undefined) return false;
      Object.assign(o, { cx: 0, cy: ny, rowH: 0 });
    }
    if (turn) it = rotate(it);
    o.sheet.parts.push(moveTo(it, MARGIN + o.cx, MARGIN + o.cy));
    o.cx += it.w + GAP;
    o.rowH = Math.max(o.rowH, it.h);
    return true;
  };

  for (const it of items) {
    if (open.some((o) => tryPlace(o, it))) continue;
    const o: Open = { sheet: { w: p.sheetW, h: p.sheetH, oversize: false, parts: [] }, cx: 0, cy: 0, rowH: 0 };
    sheets.push(o.sheet);
    open.push(o);
    tryPlace(o, it);
  }

  // Regular sheets first, the oversized one-offs after
  sheets.sort((a, b) => Number(a.oversize) - Number(b.oversize));
  return { sheets, oversize };
}
