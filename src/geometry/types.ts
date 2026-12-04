export type Vec2 = [number, number];
export type Vec3 = [number, number, number];

/** A flat part in its own 2D coordinates (mm). Outline and holes are CCW. Nominal size (no kerf). */
export interface Part2D {
  outline: Vec2[];
  holes: Vec2[][];
}

/**
 * Where a flat part sits in the 3D assembly.
 * 2D point (x, y) maps to origin + u*x + v*y; the material is extruded from there along n by thickness.
 */
export interface Placement {
  origin: Vec3;
  u: Vec3;
  v: Vec3;
  n: Vec3;
  /** For drawer parts: index of the cabinet cell (row * cols + col) this copy belongs to. */
  cell?: number;
}

/** `marker`: a 3D-only warning sign (e.g. a knob hole that can't be cut), never faded or highlighted. */
export type PartKind = 'cabinet' | 'drawer' | 'divider' | 'card' | 'bin' | 'marker';

export interface PartDef {
  name: string;
  kind: PartKind;
  shape: Part2D;
  /** Shown in 3D only (the display card, markers): not laser cut. */
  noCut?: boolean;
  /** Extrusion depth in 3D when different from the material thickness. */
  depth?: number;
  /** One entry per physical copy; quantity to cut = instances.length. */
  instances: Placement[];
}

export function movePlacement(p: Placement, d: Vec3): Placement {
  return { ...p, origin: [p.origin[0] + d[0], p.origin[1] + d[1], p.origin[2] + d[2]] };
}
