import type { Dims, Params } from '../params';
import { boxPanels, type Face } from './box';
import { fillProfile, panelOutline, rect, translate, type Seg } from './outline';
import type { PartDef, Vec2 } from './types';

const LABEL: Record<Face, string> = {
  bottom: 'bottom', top: 'top', left: 'left side', right: 'right side', back: 'back', front: 'front',
};

/**
 * Cabinet = open-front finger-jointed box, plus an egg-crate grid of shelves (horizontal)
 * and partitions (vertical). Shelves slot from the back, partitions from the front; both
 * have tabs that pass through mortises in the outer walls.
 */
export function cabinetParts(p: Params, d: Dims): PartDef[] {
  const { t, rows, cols } = p;
  const { W, H, D, cw, ch } = d;

  const xs = Array.from({ length: cols - 1 }, (_, i) => t + (i + 1) * cw + i * t); // partition left faces
  const ys = Array.from({ length: rows - 1 }, (_, j) => t + (j + 1) * ch + j * t); // shelf bottom faces
  const colCenters = Array.from({ length: cols }, (_, c) => t + c * (cw + t) + cw / 2);
  const rowCenters = Array.from({ length: rows }, (_, r) => t + r * (ch + t) + ch / 2);
  const zm = (t + D) / 2; // where shelf slot meets partition slot

  const tabL = Math.min(15, cw / 3, ch / 3);
  const half = tabL / 2;
  const nZ = Math.max(2, Math.round((D - t) / 80));
  const zTabs = Array.from({ length: nZ }, (_, i) => t + ((D - t) * (i + 0.5)) / nZ);

  // Mortises in outer walls
  const sideHoles: Vec2[][] = ys.flatMap((y) => zTabs.map((z) => rect(z - half, y, z + half, y + t)));
  const tbHoles: Vec2[][] = xs.flatMap((x) => zTabs.map((z) => rect(x, z - half, x + t, z + half)));
  const backHoles: Vec2[][] = [
    ...ys.flatMap((y) => colCenters.map((cx) => rect(cx - half, y, cx + half, y + t))),
    ...xs.flatMap((x) => rowCenters.map((cy) => rect(x, cy - half, x + t, cy + half))),
  ];

  const faces: Face[] = ['bottom', 'top', 'left', 'right', 'back'];
  const box = boxPanels(W, H, D, t, faces, p.fingerW, {
    left: { holes: sideHoles },
    right: { holes: sideHoles },
    bottom: { holes: tbHoles },
    top: { holes: tbHoles },
    back: { holes: backHoles },
  });

  const parts: PartDef[] = box.map((b) => ({
    name: `Cabinet ${LABEL[b.face]}`,
    kind: 'cabinet',
    shape: b.shape,
    instances: [b.place],
  }));

  const tab = (c: number): Seg => ({ a: c - half, b: c + half, w: -t });

  if (ys.length) {
    // Shelf body: x∈[t, W-t], z∈[t, D] → body-local u = x - t, v = z - t
    const Lu = W - 2 * t;
    const Lv = D - t;
    const e0 = fillProfile(0, Lu, [
      ...colCenters.map((cx) => tab(cx - t)),
      ...xs.map((x) => ({ a: x - t, b: x, w: zm - t })), // slots open from the back
    ]);
    const e1 = fillProfile(0, Lv, zTabs.map((z) => tab(z - t)));
    const e2 = fillProfile(0, Lu);
    const e3 = fillProfile(0, Lv, zTabs.map((z) => tab(Lv - (z - t))));
    const outline = translate(panelOutline(Lu, Lv, [e0, e1, e2, e3], [false, false, false, false], t), t, t);
    parts.push({
      name: 'Shelf',
      kind: 'cabinet',
      shape: { outline, holes: [] },
      instances: ys.map((y) => ({ origin: [0, y, 0], u: [1, 0, 0], v: [0, 0, 1], n: [0, 1, 0] })),
    });
  }

  if (xs.length) {
    // Partition body: z∈[t, D], y∈[t, H-t] → body-local u = z - t, v = y - t
    const Lu = D - t;
    const Lv = H - 2 * t;
    const e0 = fillProfile(0, Lu, zTabs.map((z) => tab(z - t)));
    const e1 = fillProfile(0, Lv, ys.map((y) => ({ a: y - t, b: y, w: D - zm }))); // slots open from the front
    const e2 = fillProfile(0, Lu, zTabs.map((z) => tab(Lu - (z - t))));
    const e3 = fillProfile(0, Lv, rowCenters.map((cy) => tab(Lv - (cy - t))));
    const outline = translate(panelOutline(Lu, Lv, [e0, e1, e2, e3], [false, false, false, false], t), t, t);
    parts.push({
      name: 'Partition',
      kind: 'cabinet',
      shape: { outline, holes: [] },
      instances: xs.map((x) => ({ origin: [x, 0, 0], u: [0, 0, 1], v: [0, 1, 0], n: [1, 0, 0] })),
    });
  }

  return parts;
}
