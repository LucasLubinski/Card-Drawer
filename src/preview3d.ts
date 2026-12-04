import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Annotation, Dim, Note } from './annotations';
import type { PartDef, PartKind, Placement } from './geometry/types';
import type { Dims } from './params';

const COLORS: Record<PartKind, number> = {
  cabinet: 0xd8b98a,
  drawer: 0xe8d3a8,
  divider: 0xb98656,
  card: 0x34507f,
  bin: 0x9fc3d8,
  marker: 0xe5484d,
};
const DIM_COLOR = 0x1f6feb;

interface Entry {
  mesh: THREE.Mesh;
  lines: THREE.LineSegments;
  part: PartDef;
  inst: Placement;
  base: THREE.Matrix4;
  slide: number;
}

interface Label {
  el: HTMLDivElement;
  anchor: THREE.Object3D;
}

/** Extrudes each flat part by the material thickness, places it, and overlays edit annotations. */
export class Preview3D {
  private renderer = new THREE.WebGLRenderer({ antialias: true });
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(35, 1, 1, 20000);
  private controls: OrbitControls;
  private group = new THREE.Group();
  private partsGroup = new THREE.Group();
  private annGroup = new THREE.Group();
  private drawerAnnGroup = new THREE.Group();
  private labelLayer = document.createElement('div');
  private labels: Label[] = [];
  private entries: Entry[] = [];
  private geoms: { dispose(): void }[] = [];
  private annDisposables: { dispose(): void }[] = [];
  private framed = false;
  /** Faded-edge opacity relative to the faded-part opacity (stronger on the dark background). */
  private ghostEdgeScale = 0.65;

  private pullOut = 0;
  private ann: Annotation | null = null;
  private focusSlide = 0;
  /** Drawers the user clicked open, by cell index. */
  private openCells = new Set<number>();
  private cellCount = 0;
  private openPull = 0;
  private raycaster = new THREE.Raycaster();

  private materials: Record<PartKind, THREE.Material>;
  private hiMat = new THREE.MeshStandardMaterial({ color: 0xffb36b, emissive: 0x6b3000, roughness: 0.7, side: THREE.DoubleSide });
  private ghostMat = new THREE.MeshStandardMaterial({ color: 0xd8c4a4, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
  private edgeMat = new THREE.LineBasicMaterial({ color: 0x5b4126, transparent: true, opacity: 0.55 });
  private ghostEdgeMat = new THREE.LineBasicMaterial({ color: 0x5b4126, transparent: true, opacity: 0.1, depthWrite: false });
  private markerEdgeMat = new THREE.LineBasicMaterial({ color: 0x9b1c1f });
  private dimMat = new THREE.LineBasicMaterial({ color: DIM_COLOR, depthTest: false, transparent: true });

  constructor(private el: HTMLElement) {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.appendChild(this.renderer.domElement);
    this.labelLayer.className = 'label-layer';
    el.appendChild(this.labelLayer);

    this.scene.background = new THREE.Color(0xeef0f3);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8577, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(600, 1200, 900);
    this.scene.add(sun);
    this.group.add(this.partsGroup, this.annGroup, this.drawerAnnGroup);
    this.scene.add(this.group);

    const mat = (color: number, roughness = 0.85) => new THREE.MeshStandardMaterial({ color, roughness, side: THREE.DoubleSide });
    this.materials = {
      cabinet: mat(COLORS.cabinet),
      drawer: mat(COLORS.drawer),
      divider: mat(COLORS.divider),
      card: mat(COLORS.card, 0.5),
      // Clear plastic tackle bins: see-through so the shelves stay visible
      bin: new THREE.MeshStandardMaterial({ color: COLORS.bin, roughness: 0.3, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }),
      // Warning markers stay bright whatever else is faded
      marker: new THREE.MeshBasicMaterial({ color: COLORS.marker, transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
    };

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.setupPicking();

    new ResizeObserver(() => this.resize()).observe(el);
    this.resize();
    const loop = () => {
      requestAnimationFrame(loop);
      this.animate();
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
      this.placeLabels();
    };
    loop();
  }

  setTheme(dark: boolean) {
    (this.scene.background as THREE.Color).set(dark ? 0x1a1e25 : 0xeef0f3);
    // Faded parts' outlines: dark brown vanishes on the dark background, so lighten them
    this.ghostEdgeMat.color.set(dark ? 0xd8c4a4 : 0x5b4126);
    this.ghostEdgeScale = dark ? 1.1 : 0.65;
    this.setGhostOpacity(this.ghostMat.opacity);
  }

  private resize() {
    const w = this.el.clientWidth;
    const h = this.el.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Rebuild part geometry. Slides snap to their targets so edits don't re-animate. */
  update(parts: PartDef[], dims: Dims, t: number, cellCount: number) {
    this.geoms.forEach((d) => d.dispose());
    this.geoms = [];
    this.entries = [];
    this.partsGroup.clear();
    if (cellCount !== this.cellCount) this.openCells.clear();
    this.cellCount = cellCount;
    this.openPull = Math.round(dims.dd * 0.7);

    for (const part of parts) {
      const shape = new THREE.Shape(part.shape.outline.map(([x, y]) => new THREE.Vector2(x, y)));
      for (const h of part.shape.holes) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
      const geom = new THREE.ExtrudeGeometry(shape, { depth: part.depth ?? t, bevelEnabled: false });
      const edges = new THREE.EdgesGeometry(geom, 25);
      this.geoms.push(geom, edges);

      for (const inst of part.instances) {
        const base = new THREE.Matrix4().makeBasis(new THREE.Vector3(...inst.u), new THREE.Vector3(...inst.v), new THREE.Vector3(...inst.n));
        base.setPosition(...inst.origin);
        const mesh = new THREE.Mesh(geom, this.materials[part.kind]);
        const lines = new THREE.LineSegments(edges, this.edgeMat);
        mesh.matrixAutoUpdate = false;
        lines.matrixAutoUpdate = false;
        this.partsGroup.add(mesh, lines);
        const e: Entry = { mesh, lines, part, inst, base, slide: 0 };
        mesh.userData.entry = e;
        e.slide = this.targetSlide(e);
        this.setMatrix(e);
        this.entries.push(e);
      }
    }
    this.focusSlide = this.focusTarget();
    this.applyStyle();

    this.group.position.set(-dims.W / 2, -dims.H / 2, -dims.D / 2);
    if (!this.framed) {
      const r = Math.max(dims.W, dims.H, dims.D) * 2.3;
      this.camera.position.set(r * 0.75, r * 0.55, r * 1.05);
      this.controls.target.set(0, 0, 0);
      this.framed = true;
    }
  }

  /** Set the global pull-out and the active edit annotation (null = none). */
  setView(pullOut: number, ann: Annotation | null) {
    this.pullOut = pullOut;
    this.ann = ann;
    this.buildAnnotation();
    this.applyStyle();
  }

  resetView() {
    this.framed = false;
  }

  /** How see-through the non-highlighted parts are while editing (0..1). */
  setGhostOpacity(o: number) {
    this.ghostMat.opacity = o;
    this.ghostEdgeMat.opacity = Math.min(1, o * this.ghostEdgeScale);
  }

  // ----- drawer sliding -----

  /** Slide for one drawer: the furthest of the global pull-out, a click-open, and the edit-hint focus. */
  private cellTarget(cell: number | undefined): number {
    let s = this.pullOut;
    if (cell === undefined) return s;
    if (this.openCells.has(cell)) s = Math.max(s, this.openPull);
    if (this.ann?.focusCell === cell) s = Math.max(s, this.ann.focusPull ?? 0);
    return s;
  }

  private targetSlide(e: Entry): number {
    return e.part.kind === 'cabinet' ? 0 : this.cellTarget(e.inst.cell);
  }

  private focusTarget(): number {
    return this.cellTarget(this.ann?.focusCell);
  }

  // ----- click a drawer to open/close it -----

  private pick(ev: PointerEvent): Entry | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.entries.map((e) => e.mesh), false);
    for (const h of hits) {
      const e = h.object.userData.entry as Entry;
      if (e.inst.cell !== undefined) return e;
      if (e.mesh.material !== this.ghostMat) return null; // a solid cabinet panel is in the way
    }
    return null;
  }

  private setupPicking() {
    const el = this.renderer.domElement;
    let down: { x: number; y: number } | null = null;
    let hoverQueued = false;
    let lastMove: PointerEvent | null = null;

    el.addEventListener('pointerdown', (ev) => {
      down = ev.button === 0 ? { x: ev.clientX, y: ev.clientY } : null;
    });
    el.addEventListener('pointerup', (ev) => {
      // A click is a press and release without moving; anything more is an orbit drag
      if (!down || Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 4) return;
      down = null;
      const e = this.pick(ev);
      if (!e || e.inst.cell === undefined) return;
      const c = e.inst.cell;
      if (this.openCells.has(c)) this.openCells.delete(c);
      else this.openCells.add(c);
    });
    el.addEventListener('pointermove', (ev) => {
      if (ev.buttons) return;
      lastMove = ev;
      if (hoverQueued) return;
      hoverQueued = true;
      requestAnimationFrame(() => {
        hoverQueued = false;
        if (lastMove) el.style.cursor = this.pick(lastMove) ? 'pointer' : '';
      });
    });
  }

  private setMatrix(e: Entry) {
    for (const o of [e.mesh, e.lines]) {
      o.matrix.copy(e.base);
      o.matrix.elements[14] += e.slide;
    }
  }

  private animate() {
    const step = (cur: number, target: number) => (Math.abs(target - cur) < 0.05 ? target : cur + (target - cur) * 0.18);
    for (const e of this.entries) {
      const target = this.targetSlide(e);
      if (e.slide !== target) {
        e.slide = step(e.slide, target);
        this.setMatrix(e);
      }
    }
    this.focusSlide = step(this.focusSlide, this.focusTarget());
    const o = this.ann?.drawerOrigin;
    if (o) this.drawerAnnGroup.position.set(o[0], o[1], o[2] + this.focusSlide);
  }

  // ----- highlighting -----

  private applyStyle() {
    const hl = this.ann?.highlight;
    for (const e of this.entries) {
      if (e.part.kind === 'marker') {
        e.mesh.material = this.materials.marker;
        e.lines.material = this.markerEdgeMat;
        e.mesh.renderOrder = 2; // after the faded parts, so it shows through them
        continue;
      }
      const on = hl ? hl(e.part, e.inst) : null;
      e.mesh.material = on === null ? this.materials[e.part.kind] : on ? this.hiMat : this.ghostMat;
      e.lines.material = on === false ? this.ghostEdgeMat : this.edgeMat;
      e.mesh.renderOrder = on === false ? 1 : 0;
    }
  }

  // ----- dimension lines & labels -----

  private buildAnnotation() {
    this.annDisposables.forEach((d) => d.dispose());
    this.annDisposables = [];
    this.annGroup.clear();
    this.drawerAnnGroup.clear();
    this.labels.forEach((l) => l.el.remove());
    this.labels = [];

    const a = this.ann;
    if (!a) return;
    a.dims?.forEach((d) => this.addDim(d, this.annGroup));
    a.notes?.forEach((n) => this.addNote(n, this.annGroup));
    a.drawerDims?.forEach((d) => this.addDim(d, this.drawerAnnGroup));
    a.drawerNotes?.forEach((n) => this.addNote(n, this.drawerAnnGroup));

    if (a.card) {
      const geo = new THREE.PlaneGeometry(a.card.w, a.card.h);
      const edges = new THREE.EdgesGeometry(geo);
      const mat = new THREE.MeshBasicMaterial({ color: DIM_COLOR, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false });
      this.annDisposables.push(geo, edges, mat);
      const card = new THREE.Mesh(geo, mat);
      const outline = new THREE.LineSegments(edges, this.dimMat);
      for (const o of [card, outline]) {
        o.position.set(...a.card.center);
        o.renderOrder = 998;
        this.drawerAnnGroup.add(o);
      }
    }
  }

  private addDim(d: Dim, parent: THREE.Object3D) {
    const A = new THREE.Vector3(...d.a);
    const B = new THREE.Vector3(...d.b);
    const off = new THREE.Vector3(...d.off);
    const A2 = A.clone().add(off);
    const B2 = B.clone().add(off);
    const len = A2.distanceTo(B2);
    const dir = B2.clone().sub(A2).normalize();
    const side = off.clone().normalize();
    const s = Math.min(5, Math.max(1, len * 0.2));
    const pts: THREE.Vector3[] = [
      // extension lines (start a little off the feature, overshoot the dimension line slightly)
      A.clone().addScaledVector(side, 2), A2.clone().addScaledVector(side, 3),
      B.clone().addScaledVector(side, 2), B2.clone().addScaledVector(side, 3),
      // dimension line
      A2, B2,
      // arrowheads
      A2, A2.clone().addScaledVector(dir, s).addScaledVector(side, s * 0.45),
      A2, A2.clone().addScaledVector(dir, s).addScaledVector(side, -s * 0.45),
      B2, B2.clone().addScaledVector(dir, -s).addScaledVector(side, s * 0.45),
      B2, B2.clone().addScaledVector(dir, -s).addScaledVector(side, -s * 0.45),
    ];
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    this.annDisposables.push(geo);
    const lines = new THREE.LineSegments(geo, this.dimMat);
    lines.renderOrder = 999;
    parent.add(lines);

    const anchor = new THREE.Object3D();
    // Sit the label just beyond the dimension line so short rulers stay visible
    anchor.position.copy(A2).add(B2).multiplyScalar(0.5).addScaledVector(side, 9);
    parent.add(anchor);
    this.addLabel(d.label, anchor, 'dim');
  }

  private addNote(n: Note, parent: THREE.Object3D) {
    const anchor = new THREE.Object3D();
    anchor.position.set(...n.at);
    parent.add(anchor);
    this.addLabel(n.text, anchor, 'note');
  }

  private addLabel(text: string, anchor: THREE.Object3D, cls: string) {
    const el = document.createElement('div');
    el.className = `label3d ${cls}`;
    el.textContent = text;
    this.labelLayer.append(el);
    this.labels.push({ el, anchor });
  }

  private placeLabels() {
    if (!this.labels.length) return;
    const w = this.el.clientWidth;
    const h = this.el.clientHeight;
    const v = new THREE.Vector3();
    for (const l of this.labels) {
      l.anchor.getWorldPosition(v).project(this.camera);
      const hidden = v.z > 1;
      l.el.style.display = hidden ? 'none' : '';
      if (!hidden) l.el.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -50%)`;
    }
  }
}
