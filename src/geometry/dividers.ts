import { cleanPolygon } from './outline';
import type { Vec2 } from './types';

/**
 * Where the divider notches go along each drawer side.
 *
 * @param innerLength usable length inside the drawer, from the inner face of the back panel
 *                    to the inner face of the front panel (mm)
 * @param pitch       desired spacing between notch centres (mm)
 * @param margin      keep-out distance from each end wall to the nearest notch centre (mm)
 * @param slotWidth   width of one notch (= material thickness, mm)
 * @returns notch centre positions, measured from the inner back face (mm), ascending
 */
export function dividerSlotPositions(innerLength: number, pitch: number, margin: number, slotWidth: number): number[] {
  const span = innerLength - 2 * margin;
  // Need room for at least one notch, and pitch must leave material between notches
  if (span < 0 || pitch <= slotWidth) return [];
  const n = Math.floor(span / pitch) + 1;
  // Centre the run so leftover space is split evenly between front and back
  const start = margin + (span - (n - 1) * pitch) / 2;
  return Array.from({ length: n }, (_, i) => start + i * pitch);
}

/** Pick `count` slots spread evenly over the available ones (for the default 3D placement). */
export function spreadSlots(slots: number[], count: number): number[] {
  const n = Math.min(count, slots.length);
  return Array.from({ length: n }, (_, i) => slots[Math.floor(((i + 0.5) * slots.length) / n)]);
}

/** Largest top-corner radius that fits: only the part above the ears can be rounded. */
export function dividerCornerR(r: number, bodyW: number, height: number, earTop: number): number {
  return Math.max(0, Math.min(r, height - earTop, bodyW / 2));
}

/** Quarter arc around (cx, cy) from angle a0 to a1 (degrees), excluding the start point. */
function arc(cx: number, cy: number, r: number, a0: number, a1: number, steps = 8): Vec2[] {
  const pts: Vec2[] = [];
  for (let k = 1; k <= steps; k++) {
    const a = ((a0 + ((a1 - a0) * k) / steps) * Math.PI) / 180;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
}

/**
 * Divider in its own coordinates: x across the drawer (0 = 0.5 mm in from the inner left face),
 * y up from the drawer floor. Ears of width t hook into the notches cut down from the side tops.
 * `r` rounds the two top corners (clamped so the rounding stays above the ears).
 */
export function dividerOutline(bodyW: number, height: number, earBottom: number, earTop: number, t: number, r = 0): Vec2[] {
  const rr = dividerCornerR(r, bodyW, height, earTop);
  const top: Vec2[] = rr > 0
    ? [[bodyW, height - rr], ...arc(bodyW - rr, height - rr, rr, 0, 90), [rr, height], ...arc(rr, height - rr, rr, 90, 180)]
    : [[bodyW, height], [0, height]];
  return cleanPolygon([
    [0, 0],
    [bodyW, 0],
    [bodyW, earBottom],
    [bodyW + t, earBottom],
    [bodyW + t, earTop],
    [bodyW, earTop],
    ...top,
    [0, earTop],
    [-t, earTop],
    [-t, earBottom],
    [0, earBottom],
  ]);
}
