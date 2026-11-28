import { fillProfile, fingerProfile, panelOutline, type Seg } from './outline';
import type { Part2D, Placement, Vec2 } from './types';

export type Face = 'left' | 'right' | 'bottom' | 'top' | 'back' | 'front';

/** Who owns shared corners, and who gets the male fingers on a shared edge. */
const PRIORITY: Record<Face, number> = { left: 3, right: 3, bottom: 2, top: 2, back: 1, front: 1 };

export interface FaceExtras {
  /** Extra features on flat (unjoined) edges, keyed by edge index 0..3. */
  edgeFeatures?: Partial<Record<number, Seg[]>>;
  holes?: Vec2[][];
}

export interface BoxPanel {
  face: Face;
  shape: Part2D;
  place: Placement;
}

/**
 * Box occupies x∈[0,W] (left→right), y∈[0,H] (up), z∈[0,D] (back→front).
 * Every panel is the full outer size of its face; thickness goes inward.
 */
function faceInfo(face: Face, W: number, H: number, D: number) {
  switch (face) {
    case 'bottom':
    case 'top': {
      const top = face === 'top';
      return {
        Lu: W, Lv: D,
        nb: ['back', 'right', 'front', 'left'] as Face[],
        place: { origin: [0, top ? H : 0, 0], u: [1, 0, 0], v: [0, 0, 1], n: [0, top ? -1 : 1, 0] } as Placement,
      };
    }
    case 'left':
    case 'right': {
      const right = face === 'right';
      return {
        Lu: D, Lv: H,
        nb: ['bottom', 'front', 'top', 'back'] as Face[],
        place: { origin: [right ? W : 0, 0, 0], u: [0, 0, 1], v: [0, 1, 0], n: [right ? -1 : 1, 0, 0] } as Placement,
      };
    }
    case 'back':
    case 'front': {
      const front = face === 'front';
      return {
        Lu: W, Lv: H,
        nb: ['bottom', 'right', 'top', 'left'] as Face[],
        place: { origin: [0, 0, front ? D : 0], u: [1, 0, 0], v: [0, 1, 0], n: [0, 0, front ? -1 : 1] } as Placement,
      };
    }
  }
}

export function boxPanels(
  W: number,
  H: number,
  D: number,
  t: number,
  faces: Face[],
  fingerW: number,
  extras: Partial<Record<Face, FaceExtras>> = {},
): BoxPanel[] {
  const present = new Set(faces);
  return faces.map((face) => {
    const info = faceInfo(face, W, H, D);
    const pr = PRIORITY[face];
    const cut = [0, 1, 2, 3].map((k) =>
      [info.nb[(k + 3) % 4], info.nb[k]].some((f) => present.has(f) && PRIORITY[f] > pr),
    );
    const profiles = [0, 1, 2, 3].map((k) => {
      const L = k % 2 === 0 ? info.Lu : info.Lv;
      const nb = info.nb[k];
      if (present.has(nb)) return fingerProfile(t, L - t, fingerW, t, pr > PRIORITY[nb]);
      return fillProfile(t, L - t, extras[face]?.edgeFeatures?.[k] ?? []);
    });
    return {
      face,
      shape: { outline: panelOutline(info.Lu, info.Lv, profiles, cut, t), holes: extras[face]?.holes ?? [] },
      place: info.place,
    };
  });
}
