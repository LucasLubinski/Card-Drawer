import { dividerCornerR, spreadSlots } from './geometry/dividers';
import type { Model } from './geometry/model';
import { fingerProfile } from './geometry/outline';
import type { PartDef, Placement, Vec3 } from './geometry/types';
import type { Params } from './params';
import { fmt, roundIn } from './units';

/** A dimension line from a to b, drawn displaced by `off` (direction and distance). */
export interface Dim {
  a: Vec3;
  b: Vec3;
  off: Vec3;
  label: string;
}

export interface Note {
  at: Vec3;
  text: string;
}

/**
 * What to show in 3D while a parameter is being edited.
 * `dims`/`notes` use cabinet coordinates. `drawer*` use the focus drawer's own coordinates
 * (x across, y up, z back→front, origin at its back-left-bottom corner) and slide with it.
 */
export interface Annotation {
  highlight?: (part: PartDef, inst: Placement) => boolean;
  focusCell?: number;
  focusPull?: number;
  drawerOrigin?: Vec3;
  dims?: Dim[];
  notes?: Note[];
  drawerDims?: Dim[];
  drawerNotes?: Note[];
  card?: { center: Vec3; w: number; h: number };
}

export function annotate(key: keyof Params, p: Params, model: Model): Annotation | null {
  const mm = (n: number) => fmt(n, p.unit);
  const { t, rows, cols } = p;
  const { W, H, D, cw, ch, dw, dh, dd, innerW } = model.dims;
  const info = model.drawer;
  const wall = info.wall;
  const [reg0, reg1] = info.region;

  // Focus drawer: top row, right-most column (closest to the default camera)
  const r = rows - 1;
  const c = cols - 1;
  const focusCell = r * cols + c;
  const cellX0 = t + c * (cw + t);
  const y0 = t + r * (ch + t);
  const drawerOrigin: Vec3 = [cellX0 + (cw - dw) / 2, y0, D - dd];
  const pulled = Math.round(dd * 0.75);

  const inFocus = (part: PartDef, inst: Placement) => part.kind !== 'cabinet' && inst.cell === focusCell;
  const drawerOnly = (part: PartDef, inst: Placement) => part.kind === 'drawer' && inst.cell === focusCell;
  const named = (...names: string[]) => (part: PartDef, inst: Placement) =>
    names.includes(part.name) && (inst.cell === undefined || inst.cell === focusCell);
  const sides = named('Drawer side');
  const frontParts = named('Drawer front', 'Display ledge', 'Display backer', 'Display card', 'Inner front plate');

  const focus = { focusCell, drawerOrigin };
  const card = { center: [t + innerW / 2, t + p.cardH / 2, dd - t - 20] as Vec3, w: p.cardW, h: p.cardH };
  const chosen = spreadSlots(info.slots, p.dividersPerDrawer);
  const top = [W / 2, H + 30, D / 2] as Vec3;
  const shaped = p.sideStyle === 'shaped';
  const kb = info.knobBlocked;
  const knobBlockedNote: Note[] | undefined = kb && [{ at: [kb.x, kb.y + kb.d / 2 + 10, dd + 2], text: `Knob hole not cut: it ${kb.reason}` }];

  // Bin mode: the focus "drawer" is the bin in the top-right opening (dw/dh/dd are its size)
  const binOnly = (part: PartDef, inst: Placement) => part.kind === 'bin' && inst.cell === focusCell;
  const narrow = p.binFacing === 'narrow';

  switch (key) {
    case 'binL':
    case 'binW': {
      // The long side runs front to back when the narrow end faces out
      const deep = (key === 'binL') === narrow;
      const v = key === 'binL' ? p.binL : p.binW;
      return {
        ...focus, focusPull: pulled, highlight: binOnly,
        drawerDims: [deep
          ? { a: [dw, dh, 0], b: [dw, dh, dd], off: [18, 0, 0], label: `bin ${key === 'binL' ? 'length' : 'width'} ${mm(v)}` }
          : { a: [0, dh, dd], b: [dw, dh, dd], off: [0, 16, 0], label: `bin ${key === 'binL' ? 'length' : 'width'} ${mm(v)}` }],
      };
    }
    case 'binH':
      return {
        ...focus, focusPull: pulled, highlight: binOnly,
        drawerDims: [{ a: [dw, 0, dd], b: [dw, dh, dd], off: [16, 0, 0], label: `bin height ${mm(dh)}` }],
      };
    case 'binFacing':
      return {
        ...focus, focusPull: 0, highlight: binOnly,
        notes: [{ at: [W / 2, H + 30, D], text: narrow ? 'Short end out: bins slide in lengthwise' : 'Long side out: wider, shallower cabinet' }],
        dims: [{ a: [W, H, 0], b: [W, H, D], off: [18, 0, 0], label: `cabinet ${mm(D)} deep` }],
      };
    case 'binSideGap':
      return {
        ...focus, focusPull: 0, highlight: binOnly,
        dims: [{ a: [cellX0, y0, D], b: [cellX0 + cw, y0, D], off: [0, -14, 0], label: `opening ${mm(cw)} · ${mm(p.binSideGap)} clearance` }],
      };
    case 'binTopGap':
      return {
        ...focus, focusPull: 0, highlight: binOnly,
        dims: [{ a: [cellX0 + cw, y0 + dh, D], b: [cellX0 + cw, y0 + ch, D], off: [14, 0, 0], label: `space above ${mm(p.binTopGap)}` }],
      };
    case 'binBackGap':
      return {
        ...focus, focusPull: 0, highlight: (part) => part.name === 'Cabinet back' || part.kind === 'bin',
        dims: [{ a: [cellX0 + cw, y0 + ch, t], b: [cellX0 + cw, y0 + ch, D - dd], off: [14, 0, 0], label: `space behind ${mm(p.binBackGap)}` }],
      };
    case 'mode':
      return null;
    case 'rows':
      return {
        highlight: rows > 1 ? named('Shelf') : undefined,
        dims: [{ a: [W, 0, D], b: [W, H, D], off: [24, 0, 0], label: `${rows} rows · ${mm(H)}` }],
      };
    case 'cols':
      return {
        highlight: cols > 1 ? named('Partition') : undefined,
        dims: [{ a: [0, H, D], b: [W, H, D], off: [0, 24, 0], label: `${cols} columns · ${mm(W)}` }],
      };
    case 'cardW': {
      const [cx, , cz] = card.center;
      return {
        ...focus, focusPull: pulled, card, highlight: drawerOnly,
        drawerDims: [{ a: [cx - p.cardW / 2, t + p.cardH, cz], b: [cx + p.cardW / 2, t + p.cardH, cz], off: [0, 12, 0], label: `card ${mm(p.cardW)}` }],
      };
    }
    case 'cardH': {
      const [cx, , cz] = card.center;
      const right = cx + p.cardW / 2;
      return {
        ...focus, focusPull: pulled, card, highlight: drawerOnly,
        drawerDims: [{ a: [right, t, cz], b: [right, t + p.cardH, cz], off: [dw - right + 14, 0, 0], label: `card ${mm(p.cardH)}` }],
      };
    }
    case 'cardPlay':
      return {
        ...focus, focusPull: pulled, card, highlight: drawerOnly,
        drawerDims: [{ a: [t, dh, dd], b: [t + innerW, dh, dd], off: [0, 14, 0], label: `${mm(innerW)} inside = card + ${mm(p.cardPlay)} play` }],
      };
    case 'drawerDepth':
      return {
        ...focus, focusPull: pulled, highlight: drawerOnly,
        drawerDims: [{ a: [dw, dh, 0], b: [dw, dh, dd], off: [18, 0, 0], label: `drawer ${mm(dd)} deep` }],
      };
    case 'drawerHeight':
      return {
        ...focus, focusPull: pulled, highlight: drawerOnly,
        drawerDims: [{ a: [dw, 0, dd], b: [dw, dh, dd], off: [16, 0, 0], label: `${shaped ? 'front & back' : 'walls'} ${mm(dh)}` }],
      };
    case 'drawerGap':
      return {
        ...focus, focusPull: 0, highlight: drawerOnly,
        dims: [{ a: [cellX0, y0, D], b: [cellX0 + cw, y0, D], off: [0, -14, 0], label: `opening ${mm(cw)}` }],
        drawerDims: [{ a: [0, dh, dd], b: [dw, dh, dd], off: [0, 14, 0], label: `drawer ${mm(dw)} · ${mm(p.drawerGap)} clearance` }],
      };
    case 'headroom': {
      const tallest = y0 + t + Math.max(p.cardH, p.dividerHeight, dh - t);
      return {
        ...focus, focusPull: 0, card, highlight: inFocus,
        dims: [{ a: [cellX0 + cw, tallest, D], b: [cellX0 + cw, y0 + ch, D], off: [14, 0, 0], label: `headroom ${mm(p.headroom)}` }],
      };
    }
    case 'sideStyle':
      return {
        ...focus, focusPull: pulled, highlight: sides,
        drawerNotes: [{ at: [dw, dh + 22, dd / 2], text: shaped ? 'Shaped sides: tall ends, low middle' : 'Flat sides: one wall height' }],
      };
    case 'lowWall':
      return {
        ...focus, focusPull: pulled, highlight: sides,
        drawerDims: [{ a: [dw, 0, dd / 2], b: [dw, wall, dd / 2], off: [16, 0, 0], label: `low wall ${mm(wall)}` }],
      };
    case 'backLen':
      return {
        ...focus, focusPull: pulled, highlight: sides,
        drawerDims: [{ a: [dw, dh, 0], b: [dw, dh, p.backLen], off: [0, 12, 0], label: `back ${mm(p.backLen)}` }],
      };
    case 'lockSections':
      return {
        ...focus, focusPull: pulled, highlight: sides,
        drawerDims: [
          { a: [dw, dh, 0], b: [dw, dh, p.backLen], off: [0, 12, 0], label: `back ${mm(p.backLen)}` },
          { a: [dw, dh, dd - p.frontLen], b: [dw, dh, dd], off: [0, 12, 0], label: `front ${mm(p.frontLen)}${p.lockSections ? ' · locked' : ''}` },
        ],
      };
    case 'frontLen':
      return {
        ...focus, focusPull: pulled, highlight: sides,
        drawerDims: [{ a: [dw, dh, dd - p.frontLen], b: [dw, dh, dd], off: [0, 12, 0], label: `front ${mm(p.frontLen)}` }],
      };
    case 'filletR':
      return {
        ...focus, focusPull: pulled, highlight: sides,
        drawerNotes: [
          { at: [dw, wall + (dh - wall) / 2, p.backLen], text: `radius ${mm(p.filletR)}` },
          { at: [dw, wall + (dh - wall) / 2, dd - p.frontLen], text: `radius ${mm(p.filletR)}` },
        ],
      };
    case 'frontDisplay': {
      const w = info.window;
      if (!w) return { ...focus, focusPull: 0, highlight: frontParts, drawerNotes: [{ at: [dw / 2, dh + 20, dd], text: 'No display window' }] };
      return {
        ...focus, focusPull: Math.round(dd * 0.35), highlight: frontParts,
        drawerDims: [
          { a: [w.x0, w.y1, dd], b: [w.x1, w.y1, dd], off: [0, 10, 0], label: `window ${mm(w.x1 - w.x0)}` },
          { a: [w.x1, w.y0, dd], b: [w.x1, w.y1, dd], off: [dw - w.x1 + 12, 0, 0], label: mm(w.y1 - w.y0) },
        ],
      };
    }
    case 'windowLip':
    case 'windowLipTop':
    case 'windowLipBottom':
    case 'lockLip':
    case 'windowR': {
      const w = info.window;
      if (!w) return null;
      const cx0 = (dw - p.cardW) / 2;
      const cardTop = info.cardBottom + p.cardH;
      const all = key === 'lockLip' || p.lockLip;
      const lipDims: Dim[] = [];
      if (all || key === 'windowLip') lipDims.push({ a: [cx0, w.y1, dd], b: [w.x0, w.y1, dd], off: [0, 12, 0], label: `side ${mm(p.windowLip)}` });
      if (all || key === 'windowLipTop') lipDims.push({ a: [w.x1, w.y1, dd], b: [w.x1, cardTop, dd], off: [14, 0, 0], label: `top ${mm(p.windowLipTop)}` });
      if (all || key === 'windowLipBottom') lipDims.push({ a: [w.x1, info.cardBottom, dd], b: [w.x1, w.y0, dd], off: [14, 0, 0], label: `bottom ${mm(p.windowLipBottom)}` });
      return {
        ...focus, focusPull: 0, highlight: frontParts,
        drawerDims: key === 'windowR' ? [] : [
          ...lipDims,
          { a: [w.x0, w.y1, dd], b: [w.x1, w.y1, dd], off: [0, 24, 0], label: `opening ${mm(w.x1 - w.x0)} × ${mm(w.y1 - w.y0)}` },
        ],
        drawerNotes: key === 'windowR' ? [{ at: [w.x1, w.y1, dd + 2], text: `corner radius ${mm(p.windowR)}` }] : undefined,
      };
    }
    case 'slotGap': {
      if (p.frontDisplay === 'none') return null;
      const zf = dd - t;
      return {
        ...focus, focusPull: Math.round(dd * 0.35), highlight: named('Drawer front', 'Display ledge', 'Display backer', 'Display card'),
        drawerDims: [{ a: [dw, dh, zf - p.slotGap], b: [dw, dh, zf], off: [0, 12, 0], label: `slot ${mm(p.slotGap)}` }],
      };
    }
    case 'knobPlace':
    case 'knobY':
    case 'knobX': {
      const k = info.knob ?? kb;
      if (!k) return null;
      const drawerDims: Dim[] = [{ a: [dw, 0, dd], b: [dw, k.y, dd], off: [14, 0, 0], label: `height ${mm(k.y)}` }];
      if (key === 'knobX') drawerDims.push({ a: [dw / 2, k.y, dd], b: [k.x, k.y, dd], off: [0, -12, 0], label: `offset ${mm(k.x - dw / 2)}` });
      return { ...focus, focusPull: 0, highlight: named('Drawer front', 'Inner front plate', 'Display backer'), drawerDims, drawerNotes: knobBlockedNote };
    }
    case 'knobPlate': {
      const pl = info.plate;
      if (!pl) return { ...focus, focusPull: 0, highlight: frontParts, drawerNotes: [{ at: [dw / 2, dh + 20, dd], text: 'Inner plate is off' }] };
      return {
        ...focus, focusPull: Math.round(dd * 0.35), highlight: named('Drawer front', 'Inner front plate'),
        drawerDims: [
          { a: [pl.x0, pl.y1, dd - t], b: [pl.x1, pl.y1, dd - t], off: [0, 10, 0], label: `plate ${mm(pl.x1 - pl.x0)} × ${mm(pl.y1 - pl.y0)}` },
        ],
      };
    }
    case 'magnets':
    case 'magnetD':
    case 'magnetInset': {
      const m = info.magnets;
      if (!m) return { ...focus, focusPull: 0, highlight: frontParts, drawerNotes: [{ at: [dw / 2, dh + 20, dd], text: 'No magnet pockets' }] };
      const [x, y] = m.pts[0];
      const drawerDims: Dim[] = [
        { a: [t, y, dd], b: [x, y, dd], off: [0, -10, 0], label: `inset ${mm(p.magnetInset)}` },
        { a: [x - m.d / 2, y, dd], b: [x + m.d / 2, y, dd], off: [0, 10, 0], label: `⌀ ${mm(m.d)}` },
      ];
      return {
        ...focus, focusPull: 0, highlight: named('Drawer front', 'Inner front plate'), drawerDims,
        drawerNotes: [{ at: [dw / 2, dh + 20, dd], text: `${m.pts.length} pockets, ${mm(t)} deep (front thickness)` }],
      };
    }
    case 'pullStyle':
    case 'knobD': {
      const k = info.knob ?? kb;
      const pl = info.pull;
      const drawerDims: Dim[] = [];
      if (k) drawerDims.push({ a: [k.x - k.d / 2, k.y, dd], b: [k.x + k.d / 2, k.y, dd], off: [0, -14, 0], label: `hole Ø${mm(k.d)}` });
      if (pl && key === 'pullStyle') drawerDims.push({ a: [pl.x0, pl.y1, dd], b: [pl.x1, pl.y1, dd], off: [0, 10, 0], label: `slot ${mm(pl.x1 - pl.x0)}` });
      return {
        ...focus, focusPull: 0, highlight: frontParts, drawerDims,
        drawerNotes: drawerDims.length ? knobBlockedNote : [{ at: [dw / 2, dh + 20, dd], text: 'No pull' }],
      };
    }
    case 'dividerHeight':
    case 'lockDivider': {
      if (!chosen.length) return { ...focus, focusPull: pulled, highlight: drawerOnly, drawerNotes: [{ at: [dw / 2, dh + 20, dd / 2], text: 'No dividers placed' }] };
      const z = t + chosen[chosen.length - 1];
      return {
        ...focus, focusPull: pulled, highlight: named('Divider'),
        drawerDims: [{ a: [dw, t, z], b: [dw, t + p.dividerHeight, z], off: [16, 0, 0], label: `divider ${mm(p.dividerHeight)}${p.lockDivider ? ' · locked' : ''}` }],
      };
    }
    case 'dividerR': {
      if (!chosen.length) return { ...focus, focusPull: pulled, highlight: drawerOnly, drawerNotes: [{ at: [dw / 2, dh + 20, dd / 2], text: 'No dividers placed' }] };
      const z = t + chosen[chosen.length - 1];
      const earTop = wall - t;
      const rr = dividerCornerR(p.dividerR, innerW - 1, p.dividerHeight, earTop);
      const text = p.dividerHeight <= earTop + 0.01
        ? "Dividers don't stand above the notch line, so there is nothing to round"
        : rr < p.dividerR - 0.01 ? `corner radius ${mm(rr)} (max that fits above the notches)` : `corner radius ${mm(rr)}`;
      return { ...focus, focusPull: pulled, highlight: named('Divider'), drawerNotes: [{ at: [t + innerW - 1, t + p.dividerHeight + 6, z], text }] };
    }
    case 'slotPitch': {
      const s = info.slots;
      if (s.length < 2) return { ...focus, focusPull: pulled, highlight: sides, drawerNotes: [{ at: [dw, dh + 15, dd / 2], text: 'Fewer than 2 notches fit' }] };
      const i = Math.floor(s.length / 2) - 1;
      return {
        ...focus, focusPull: pulled, highlight: sides,
        drawerDims: [{ a: [dw, wall, t + s[i]], b: [dw, wall, t + s[i + 1]], off: [0, 14, 0], label: `pitch ${mm(p.slotPitch)} · ${s.length} notches` }],
      };
    }
    case 'slotMargin':
      return {
        ...focus, focusPull: pulled, highlight: sides,
        drawerDims: [
          { a: [dw, wall, t + reg0], b: [dw, wall, t + reg0 + p.slotMargin], off: [0, 14, 0], label: `margin ${mm(p.slotMargin)}` },
          { a: [dw, wall, t + reg1 - p.slotMargin], b: [dw, wall, t + reg1], off: [0, 14, 0], label: `margin ${mm(p.slotMargin)}` },
        ],
      };
    case 'notchDepth': {
      if (!info.slots.length) return { ...focus, focusPull: pulled, highlight: sides };
      const z = t + info.slots[info.slots.length - 1];
      return {
        ...focus, focusPull: pulled, highlight: sides,
        drawerDims: [{ a: [dw, wall - p.notchDepth, z], b: [dw, wall, z], off: [16, 0, 0], label: `notch ${mm(p.notchDepth)}` }],
      };
    }
    case 'dividersPerDrawer':
      return {
        ...focus, focusPull: pulled, highlight: named('Divider'),
        drawerNotes: [{ at: [dw / 2, Math.max(dh, t + p.dividerHeight) + 18, dd / 2], text: `${chosen.length} dividers · ${info.slots.length} notches` }],
      };
    case 't':
      return {
        highlight: (part) => part.kind === 'cabinet',
        dims: [{ a: [W - t, H, D], b: [W, H, D], off: [0, 18, 0], label: `${mm(t)} material` }],
      };
    case 'fingerW': {
      const seg = fingerProfile(t, D - t, p.fingerW, t, true)[0];
      return {
        highlight: named('Cabinet top', 'Cabinet right side'),
        dims: [{ a: [W, H, seg.a], b: [W, H, seg.b], off: [0, 16, 0], label: `finger ${mm(seg.b - seg.a)}` }],
      };
    }
    case 'kerf':
      return { notes: [{ at: top, text: `Kerf ${mm(p.kerf)}: cut files only. Outlines grow by half the kerf, holes shrink by half` }] };
    case 'fit':
      return { notes: [{ at: top, text: `Clearance ${mm(p.fit)}: cut files only. Bigger = looser joints` }] };
    case 'sheetW':
    case 'sheetH':
      return { notes: [{ at: top, text: `Sheet ${roundIn(p.sheetW, p.sheetUnit)} × ${fmt(p.sheetH, p.sheetUnit)}: see the Cut sheets tab` }] };
    case 'unit':
      return { notes: [{ at: top, text: `Sizes shown in ${p.unit}. Cut files stay in mm` }] };
    case 'sheetUnit':
      return { notes: [{ at: top, text: `Sheet size shown in ${p.sheetUnit}. Cut files stay in mm` }] };
    case 'pullOut':
      return {
        highlight: (part) => part.kind !== 'cabinet',
        ...(p.pullOut > 0
          ? { dims: [{ a: [drawerOrigin[0] + dw, y0, D], b: [drawerOrigin[0] + dw, y0, D + p.pullOut], off: [16, 0, 0], label: `pulled out ${mm(p.pullOut)}` }] }
          : { notes: [{ at: [W / 2, H + 30, D], text: `Drag to slide all ${p.mode === 'bins' ? 'bins' : 'drawers'} out, or click one` }] }),
      };
    case 'ghostOpacity':
      return { ...focus, focusPull: pulled, highlight: inFocus };
    default:
      return null;
  }
}
