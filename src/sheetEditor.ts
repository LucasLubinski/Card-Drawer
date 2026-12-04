import type { Vec2 } from './geometry/types';
import { GAP, MARGIN, badParts, offSheet, partsOverlap, place, type PlacedPart, type Shape, type Sheet } from './layout';

/**
 * The Cut sheets tab: shows the packed sheets and lets the user drag parts around by hand.
 * Drag to move (snaps to the margin and to neighbours, Shift to turn snapping off),
 * R or right-click to rotate, drop on another sheet (or the "new sheet" card) to move it there.
 * Manual edits survive rebuilds as long as the parts and their sizes stay the same.
 */

export type Format = 'svg' | 'dxf';
export interface EditorHooks {
  download(s: Sheet, i: number, f: Format): void;
  sizeLabel(w: number, h: number): string;
  /** Sheets or edit state changed (summary bar, stats). */
  changed(): void;
}

type Saved = { edited: boolean; sheets: { w: number; h: number; oversize: boolean; parts: { id: string; rot: number; x: number; y: number }[] }[] };

interface Drag {
  part: PlacedPart;
  from: number;
  /** Sheet index under the pointer, 'new' over the new-sheet card, null over nothing. */
  host: number | 'new' | null;
  el: SVGPathElement;
  /** Pointer position minus the part corner, in mm. */
  grab: Vec2;
  start: Vec2;
  moved: boolean;
  cur: PlacedPart;
  last: PointerEvent;
  lastPt: Vec2 | null;
}

const f = (n: number) => (Math.round(n * 100) / 100).toString();
const pathD = (p: PlacedPart, H: number) =>
  [p.outline, ...p.holes].map((poly) => 'M' + poly.map(([x, y]) => `${f(x)},${f(H - y)}`).join('L') + 'Z').join('');

const signature = (sheets: Sheet[], w: number, h: number) =>
  `${w}x${h}|` + sheets.flatMap((s) => s.parts.map((p) => `${p.id}:${p.shape.w.toFixed(2)}x${p.shape.h.toFixed(2)}`)).sort().join(',');

export class SheetEditor {
  sheets: Sheet[] = [];
  /** The layout differs from the automatic one. */
  edited = false;
  /** The last rebuild changed the parts and threw manual edits away. */
  wasReset = false;
  private auto: Sheet[] = [];
  private sig = '';
  private sheetW = 0;
  private sheetH = 0;
  private undoStack: Saved[] = [];
  private redoStack: Saved[] = [];
  private bad: Set<string>[] = [];
  private drag: Drag | null = null;
  private hover: { sheet: number; id: string } | null = null;
  private frame = 0;

  constructor(private list: HTMLElement, private hooks: EditorHooks) {
    list.addEventListener('pointerdown', (ev) => this.down(ev));
    list.addEventListener('contextmenu', (ev) => {
      const hit = this.partAt(ev.target);
      if (!hit) return;
      ev.preventDefault();
      if (!this.drag) this.rotateInPlace(hit.sheet, hit.id);
    });
    list.addEventListener('pointerover', (ev) => { this.hover = this.partAt(ev.target); });
    list.addEventListener('pointerleave', () => { this.hover = null; });
    window.addEventListener('pointermove', (ev) => {
      if (!this.drag) return;
      this.drag.last = ev;
      cancelAnimationFrame(this.frame);
      this.frame = requestAnimationFrame(() => this.move());
    });
    window.addEventListener('pointerup', () => this.up());
    window.addEventListener('pointercancel', () => this.cancel());
    window.addEventListener('keydown', (ev) => {
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      if (ev.key === 'Escape' && this.drag) { this.cancel(); return; }
      if (ev.key !== 'r' && ev.key !== 'R') return;
      if (this.drag?.moved) { ev.preventDefault(); this.rotateDragged(); }
      else if (this.hover && !this.drag && this.list.offsetParent) { ev.preventDefault(); this.rotateInPlace(this.hover.sheet, this.hover.id); }
    });
  }

  /** New automatic layout after a rebuild. Manual edits are kept if the parts are the same. */
  setAuto(auto: Sheet[], sheetW: number, sheetH: number) {
    const sig = signature(auto, sheetW, sheetH);
    this.wasReset = false;
    if (this.edited && sig === this.sig) {
      // Same parts, maybe different holes: put the new shapes where the user left them
      const shapes = new Map(auto.flatMap((s) => s.parts.map((p): [string, Shape] => [p.id, p.shape])));
      this.sheets = this.sheets.map((s) => ({ ...s, parts: s.parts.map((p) => place(p.id, shapes.get(p.id)!, p.rot, p.x, p.y)) }));
    } else {
      if (this.edited) this.wasReset = true;
      this.sheets = auto;
      this.edited = false;
      this.undoStack = [];
      this.redoStack = [];
    }
    this.auto = auto;
    this.sig = sig;
    this.sheetW = sheetW;
    this.sheetH = sheetH;
    this.cancelDrag();
    this.render();
  }

  /** Go back to the automatic layout (undoable). */
  reset() {
    if (!this.edited) return;
    this.record();
    this.sheets = this.auto;
    this.edited = false;
    this.changed();
  }

  undo(): boolean { return this.step(this.undoStack, this.redoStack); }
  redo(): boolean { return this.step(this.redoStack, this.undoStack); }
  get canUndo() { return this.undoStack.length > 0; }

  /** Number of parts that overlap another part or cross the sheet margin. */
  get badCount() { return this.bad.reduce((n, s) => n + s.size, 0); }

  // ----- history -----

  private save(): Saved {
    return {
      edited: this.edited,
      sheets: this.sheets.map((s) => ({ w: s.w, h: s.h, oversize: s.oversize, parts: s.parts.map(({ id, rot, x, y }) => ({ id, rot, x, y })) })),
    };
  }

  private load(st: Saved) {
    const shapes = new Map(this.auto.flatMap((s) => s.parts.map((p): [string, Shape] => [p.id, p.shape])));
    this.sheets = st.sheets.map((s) => ({ ...s, parts: s.parts.map((p) => place(p.id, shapes.get(p.id)!, p.rot, p.x, p.y)) }));
    this.edited = st.edited;
  }

  private record() {
    this.undoStack.push(this.save());
    if (this.undoStack.length > 200) this.undoStack.shift();
    this.redoStack = [];
  }

  private step(from: Saved[], to: Saved[]): boolean {
    const st = from.pop();
    if (!st) return false;
    to.push(this.save());
    this.load(st);
    this.changed();
    return true;
  }

  private changed() {
    this.wasReset = false;
    this.render();
    this.hooks.changed();
  }

  // ----- rendering -----

  render() {
    this.bad = this.sheets.map(badParts);
    this.list.innerHTML = '';
    this.sheets.forEach((s, i) => {
      const card = document.createElement('div');
      card.className = 'sheet';
      const head = document.createElement('header');
      head.innerHTML = `<strong>Sheet ${i + 1}</strong>`;
      if (s.oversize) {
        card.classList.add('oversize');
        head.append(note('oversize-note', `⚠ ${this.hooks.sizeLabel(s.w, s.h)}: larger than your sheet`));
      }
      const bad = this.bad[i].size;
      if (bad) {
        card.classList.add('has-bad');
        head.append(note('bad-note', `⚠ ${bad} ${bad === 1 ? 'part overlaps or crosses' : 'parts overlap or cross'} the edge`));
      }
      head.append(button('SVG', () => this.hooks.download(s, i, 'svg')), button('DXF', () => this.hooks.download(s, i, 'dxf')));
      card.append(head);
      card.insertAdjacentHTML('beforeend', this.svg(s, i));

      const counts = new Map<string, number>();
      s.parts.forEach((p) => counts.set(p.name, (counts.get(p.name) ?? 0) + 1));
      const legend = note('parts', [...counts].map(([n, c]) => `${c}× ${n}`).join(' · '));
      card.append(legend);
      this.list.append(card);
    });
    const add = document.createElement('div');
    add.className = 'sheet new-sheet';
    add.dataset.newsheet = '';
    add.textContent = 'Drop a part here to start a new sheet';
    this.list.append(add);
  }

  private svg(s: Sheet, i: number): string {
    const parts = s.parts
      .map((p) => `<path class="part${this.bad[i].has(p.id) ? ' bad' : ''}" data-id="${p.id}" d="${pathD(p, s.h)}"><title>${p.name}</title></path>`)
      .join('');
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" data-sheet="${i}" viewBox="-2 -2 ${f(s.w + 4)} ${f(s.h + 4)}" preserveAspectRatio="xMidYMid meet">` +
      `<rect class="stock" x="0" y="0" width="${f(s.w)}" height="${f(s.h)}"/>` +
      `<rect class="margin" x="${MARGIN}" y="${MARGIN}" width="${f(s.w - 2 * MARGIN)}" height="${f(s.h - 2 * MARGIN)}"/>` +
      `<g class="parts">${parts}</g></svg>`
    );
  }

  // ----- dragging -----

  private partAt(target: EventTarget | null): { sheet: number; id: string } | null {
    const el = target instanceof Element ? target.closest<SVGPathElement>('path.part') : null;
    const svg = el?.closest<SVGSVGElement>('svg[data-sheet]');
    return el && svg ? { sheet: Number(svg.dataset.sheet), id: el.dataset.id! } : null;
  }

  private find(sheet: number, id: string) {
    return this.sheets[sheet]?.parts.find((p) => p.id === id);
  }

  /** Pointer position in a sheet's mm coordinates (y up). */
  private toSheet(svg: SVGSVGElement, ev: PointerEvent, s: Sheet): Vec2 | null {
    const m = svg.getScreenCTM();
    if (!m) return null;
    const pt = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse());
    return [pt.x, s.h - pt.y];
  }

  private down(ev: PointerEvent) {
    if (ev.button !== 0 || this.drag) return;
    const hit = this.partAt(ev.target);
    const part = hit && this.find(hit.sheet, hit.id);
    if (!hit || !part) return;
    const el = (ev.target as Element).closest<SVGPathElement>('path.part')!;
    const pt = this.toSheet(el.ownerSVGElement!, ev, this.sheets[hit.sheet]);
    if (!pt) return;
    ev.preventDefault();
    this.drag = {
      part, from: hit.sheet, host: hit.sheet, el,
      grab: [pt[0] - part.x, pt[1] - part.y], start: [ev.clientX, ev.clientY],
      moved: false, cur: part, last: ev, lastPt: pt,
    };
  }

  private move() {
    const d = this.drag;
    if (!d) return;
    const ev = d.last;
    if (!d.moved) {
      if (Math.hypot(ev.clientX - d.start[0], ev.clientY - d.start[1]) < 4) return;
      d.moved = true;
      d.el.parentNode!.append(d.el); // draw on top
      d.el.classList.add('dragging');
      this.list.classList.add('dragging');
    }
    const under = document.elementsFromPoint(ev.clientX, ev.clientY);
    const svg = under.map((e) => e.closest<SVGSVGElement>('svg[data-sheet]')).find(Boolean) ?? null;
    const add = under.map((e) => e.closest<HTMLElement>('[data-newsheet]')).find(Boolean) ?? null;
    this.list.querySelector('.new-sheet')?.classList.toggle('over', !!add);
    d.el.classList.toggle('lost', !svg);
    if (!svg) {
      d.host = add ? 'new' : null;
      d.lastPt = null;
      return;
    }
    const host = Number(svg.dataset.sheet);
    const s = this.sheets[host];
    if (host !== d.host) svg.querySelector('g.parts')!.append(d.el);
    d.host = host;
    const pt = this.toSheet(svg, ev, s);
    if (!pt) return;
    d.lastPt = pt;
    let x = pt[0] - d.grab[0], y = pt[1] - d.grab[1];
    if (!ev.shiftKey) [x, y] = this.snap(s, d.part.id, x, y, d.cur.w, d.cur.h, 8 / (svg.getScreenCTM()?.a || 1));
    d.cur = place(d.part.id, d.part.shape, d.cur.rot, x, y);
    d.el.setAttribute('d', pathD(d.cur, s.h));
    d.el.classList.toggle('bad', this.clashes(s, d.cur));
  }

  /** Move the box edges onto the margin or a neighbour (GAP apart, or aligned) when within tol mm. */
  private snap(s: Sheet, id: string, x: number, y: number, w: number, h: number, tol: number): Vec2 {
    const xs = [MARGIN, s.w - MARGIN - w], ys = [MARGIN, s.h - MARGIN - h];
    for (const o of s.parts) {
      if (o.id === id) continue;
      const besideY = y < o.y + o.h + GAP + tol && o.y < y + h + GAP + tol;
      const besideX = x < o.x + o.w + GAP + tol && o.x < x + w + GAP + tol;
      if (besideY) xs.push(o.x + o.w + GAP, o.x - GAP - w);
      if (besideX) ys.push(o.y + o.h + GAP, o.y - GAP - h);
      xs.push(o.x, o.x + o.w - w);
      ys.push(o.y, o.y + o.h - h);
    }
    const near = (v: number, cands: number[]) => {
      let best = v, bd = tol;
      for (const c of cands) if (Math.abs(c - v) < bd) { bd = Math.abs(c - v); best = c; }
      return best;
    };
    return [near(x, xs), near(y, ys)];
  }

  private clashes(s: Sheet, p: PlacedPart) {
    return offSheet(p, s) || s.parts.some((o) => o.id !== p.id && partsOverlap(p, o));
  }

  private rotateDragged() {
    const d = this.drag!;
    const cx = d.cur.x + d.cur.w / 2, cy = d.cur.y + d.cur.h / 2;
    const r = place(d.part.id, d.part.shape, d.cur.rot + 1, cx - d.cur.h / 2, cy - d.cur.w / 2);
    d.cur = r;
    if (d.lastPt) d.grab = [d.lastPt[0] - r.x, d.lastPt[1] - r.y];
    else d.grab = [r.w / 2, r.h / 2];
    this.move();
  }

  private rotateInPlace(sheet: number, id: string) {
    const s = this.sheets[sheet];
    const p = this.find(sheet, id);
    if (!s || !p) return;
    const clamp = (v: number, lo: number, hi: number) => (hi < lo ? v : Math.min(Math.max(v, lo), hi));
    const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
    const x = clamp(cx - p.h / 2, MARGIN, s.w - MARGIN - p.h);
    const y = clamp(cy - p.w / 2, MARGIN, s.h - MARGIN - p.w);
    this.record();
    this.sheets = this.sheets.map((sh, i) => (i !== sheet ? sh : { ...sh, parts: sh.parts.map((q) => (q === p ? place(id, p.shape, p.rot + 1, x, y) : q)) }));
    this.edited = true;
    this.changed();
    this.hover = { sheet, id };
  }

  private up() {
    const d = this.drag;
    if (!d) return;
    cancelAnimationFrame(this.frame);
    this.move();
    this.drag = null;
    this.list.classList.remove('dragging');
    if (!d.moved) return;
    if (d.host === null) { this.render(); return; }
    this.record();
    const sheets = this.sheets.map((s) => ({ ...s, parts: s.parts.filter((p) => p.id !== d.part.id) }));
    if (d.host === 'new') {
      const big = d.cur.w > this.sheetW - 2 * MARGIN || d.cur.h > this.sheetH - 2 * MARGIN;
      sheets.push({
        w: big ? d.cur.w + 2 * MARGIN : this.sheetW, h: big ? d.cur.h + 2 * MARGIN : this.sheetH, oversize: big,
        parts: [place(d.part.id, d.part.shape, d.cur.rot, MARGIN, MARGIN)],
      });
    } else {
      sheets[d.host].parts.push(d.cur);
    }
    this.sheets = sheets.filter((s) => s.parts.length);
    this.edited = true;
    this.changed();
  }

  private cancelDrag() {
    cancelAnimationFrame(this.frame);
    this.drag = null;
    this.list.classList.remove('dragging');
  }

  private cancel() {
    if (!this.drag) return;
    this.cancelDrag();
    this.render();
  }
}

function note(className: string, textContent: string) {
  return Object.assign(document.createElement('span'), { className, textContent });
}
function button(textContent: string, onclick: () => void) {
  return Object.assign(document.createElement('button'), { textContent, onclick });
}
