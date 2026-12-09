// path-planner.js — draw robot paths in the top-down view.
// Waypoints: add (click), move (drag), delete (right-click / Delete), set heading (drag the
// lime handle or [ / ] keys), curved or straight segments, undo/redo.
import * as THREE from 'three';
import { boxPoly, FIELD_HALF } from './physics.js';
import { textSprite } from './scene.js';

export const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));

/* ---------- path maths ---------- */

function catmull(p0, p1, p2, p3, t) {
  // centripetal Catmull-Rom (alpha = 0.5) avoids loops and cusps
  const tj = (a, b) => Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]), 0.5) || 1e-4;
  const t0 = 0, t1 = t0 + tj(p0, p1), t2 = t1 + tj(p1, p2), t3 = t2 + tj(p2, p3);
  const tt = t1 + (t2 - t1) * t;
  const lerp = (a, b, ta, tb) => [((tb - tt) * a[0] + (tt - ta) * b[0]) / (tb - ta), ((tb - tt) * a[1] + (tt - ta) * b[1]) / (tb - ta)];
  const A1 = lerp(p0, p1, t0, t1), A2 = lerp(p1, p2, t1, t2), A3 = lerp(p2, p3, t2, t3);
  const B1 = lerp(A1, A2, t0, t2), B2 = lerp(A2, A3, t1, t3);
  return lerp(B1, B2, t1, t2);
}

// Returns [{x, z, h, d, wp}] every ~step inches. h = target heading at that point.
export function samplePath(path, step = 1) {
  const W = path.waypoints;
  if (W.length < 2) return W.map(w => ({ x: w.x, z: w.z, h: w.h ?? 0, d: 0, wp: 0 }));
  const raw = [];
  for (let i = 0; i < W.length - 1; i++) {
    const p1 = [W[i].x, W[i].z], p2 = [W[i + 1].x, W[i + 1].z];
    const p0 = i > 0 ? [W[i - 1].x, W[i - 1].z] : [2 * p1[0] - p2[0], 2 * p1[1] - p2[1]];
    const p3 = i + 2 < W.length ? [W[i + 2].x, W[i + 2].z] : [2 * p2[0] - p1[0], 2 * p2[1] - p1[1]];
    const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const n = Math.max(2, Math.ceil(len / step) * (path.curved ? 2 : 1));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const p = path.curved && W.length > 2 ? catmull(p0, p1, p2, p3, t) : [p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t];
      raw.push({ x: p[0], z: p[1], seg: i, t });
    }
  }
  raw.push({ x: W[W.length - 1].x, z: W[W.length - 1].z, seg: W.length - 2, t: 1 });
  // cumulative distance
  let d = 0;
  raw.forEach((p, i) => { if (i) d += Math.hypot(p.x - raw[i - 1].x, p.z - raw[i - 1].z); p.d = d; });
  // distance of each waypoint along the path
  const wpD = W.map((w, i) => (i === 0 ? 0 : raw.find(p => p.seg === i - 1 && p.t === 1)?.d ?? raw.filter(p => p.seg === i)[0]?.d ?? d));
  for (let i = 1; i < W.length; i++) { const first = raw.find(p => p.seg === i); wpD[i] = first ? first.d : d; }
  // headings: interpolate between waypoints that have one (shortest way round)
  const keyed = W.map((w, i) => (w.h == null ? null : { d: wpD[i], h: w.h })).filter(Boolean);
  if (!keyed.length) keyed.push({ d: 0, h: 0 });
  for (const p of raw) {
    let a = keyed[0], b = keyed[keyed.length - 1];
    for (let k = 0; k < keyed.length - 1; k++) if (p.d >= keyed[k].d && p.d <= keyed[k + 1].d) { a = keyed[k]; b = keyed[k + 1]; break; }
    if (p.d <= keyed[0].d) { a = b = keyed[0]; }
    if (p.d >= keyed[keyed.length - 1].d) { a = b = keyed[keyed.length - 1]; }
    const f = b.d > a.d ? (p.d - a.d) / (b.d - a.d) : 0;
    p.h = a.h + wrapAngle(b.h - a.h) * f;
    p.wp = p.seg;
  }
  return raw;
}

// Check every few inches whether the robot footprint would overlap a structure.
export function checkPath(samples, world, robotSize) {
  const issues = [];
  let lastBad = -99;
  samples.forEach((s, i) => {
    if (i % 3 && i !== samples.length - 1) return;
    const hit = world.poseBlocked(boxPoly(s.x, s.z, robotSize, robotSize, s.h));
    s.blocked = !!hit;
    if (hit && s.d - lastBad > 6) { issues.push({ d: s.d, x: s.x, z: s.z, what: hit }); }
    if (hit) lastBad = s.d;
  });
  // spread blocked flag to neighbours that weren't tested
  for (let i = 0; i < samples.length; i++) if (samples[i].blocked === undefined) samples[i].blocked = !!(samples[i - (i % 3)]?.blocked);
  return issues;
}

export function newPath(season, name, start) {
  return {
    id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    name, season, curved: true,
    waypoints: start ? [{ x: start.x, z: start.z, h: start.h }] : [],
    updated: Date.now(),
  };
}

/* ---------- editor ---------- */

export class PathEditor {
  constructor({ scene, rig, dom, world, robotSize, onChange }) {
    this.scene = scene; this.rig = rig; this.dom = dom; this.world = world;
    this.robotSize = robotSize; this.onChange = onChange;
    this.group = new THREE.Group();
    this.group.renderOrder = 5;
    scene.add(this.group);
    this.path = null;
    this.sel = -1;
    this.undoStack = []; this.redoStack = [];
    this.active = false;
    this.ray = new THREE.Raycaster();
    this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.drag = null;
    this.bind();
  }

  setActive(v) { this.active = v; this.group.visible = v || this.showWhilePlaying; }
  setPath(p) { this.path = p; this.sel = p && p.waypoints.length ? p.waypoints.length - 1 : -1; this.undoStack = []; this.redoStack = []; this.redraw(); }

  snapshot() {
    this.undoStack.push(JSON.stringify(this.path));
    if (this.undoStack.length > 100) this.undoStack.shift();
    this.redoStack = [];
  }
  undo() { if (!this.undoStack.length) return; this.redoStack.push(JSON.stringify(this.path)); this.restore(this.undoStack.pop()); }
  redo() { if (!this.redoStack.length) return; this.undoStack.push(JSON.stringify(this.path)); this.restore(this.redoStack.pop()); }
  restore(json) { const p = JSON.parse(json); Object.assign(this.path, p); this.sel = Math.min(this.sel, this.path.waypoints.length - 1); this.changed(); }

  changed() { this.path.updated = Date.now(); this.redraw(); this.onChange && this.onChange(this.path); }

  fieldPoint(e) {
    const r = this.dom.getBoundingClientRect();
    const v = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(v, this.rig.camera);
    const p = new THREE.Vector3();
    if (!this.ray.ray.intersectPlane(this.plane, p)) return null;
    return p;
  }

  hitWaypoint(p) {
    if (!this.path) return -1;
    let best = -1, bd = 5;
    this.path.waypoints.forEach((w, i) => { const d = Math.hypot(w.x - p.x, w.z - p.z); if (d < bd) { bd = d; best = i; } });
    return best;
  }

  hitHandle(p) {
    if (this.sel < 0 || !this.path) return false;
    const w = this.path.waypoints[this.sel];
    const h = w.h ?? 0;
    const hx = w.x - Math.sin(h) * 14, hz = w.z - Math.cos(h) * 14;
    return Math.hypot(hx - p.x, hz - p.z) < 4;
  }

  bind() {
    const d = this.dom;
    const H = FIELD_HALF - 2;
    const clamp = v => Math.max(-H, Math.min(H, v));
    d.addEventListener('pointerdown', e => {
      if (!this.active || !this.path || this.rig.mode !== 'top') return;
      const p = this.fieldPoint(e); if (!p) return;
      if (e.button === 2) { // right-click deletes a waypoint
        const i = this.hitWaypoint(p);
        if (i >= 0) { this.snapshot(); this.path.waypoints.splice(i, 1); this.sel = Math.min(this.sel, this.path.waypoints.length - 1); this.changed(); }
        return;
      }
      if (Math.abs(p.x) > FIELD_HALF || Math.abs(p.z) > FIELD_HALF) return;
      if (this.hitHandle(p)) { this.snapshot(); this.drag = { kind: 'heading' }; d.setPointerCapture(e.pointerId); return; }
      const i = this.hitWaypoint(p);
      if (i >= 0) { this.sel = i; this.snapshot(); this.drag = { kind: 'move', moved: false }; d.setPointerCapture(e.pointerId); this.redraw(); this.onChange && this.onChange(this.path); return; }
      // add a waypoint: after the selected one (or at the end)
      this.snapshot();
      const at = this.sel >= 0 && this.sel < this.path.waypoints.length - 1 && e.altKey ? this.sel + 1 : this.path.waypoints.length;
      const prev = this.path.waypoints[at - 1];
      const wp = { x: clamp(p.x), z: clamp(p.z), h: null };
      if (!this.path.waypoints.length) wp.h = 0;
      else if (at === this.path.waypoints.length) {
        // new end pose: face along the segment, and the old end becomes a pass-through point
        wp.h = Math.atan2(-(wp.x - prev.x), -(wp.z - prev.z));
        if (this.path.waypoints.length > 1 && prev.autoH) prev.h = null;
        wp.autoH = true;
      }
      this.path.waypoints.splice(at, 0, wp);
      this.sel = at;
      this.changed();
    });
    d.addEventListener('pointermove', e => {
      if (!this.drag || !this.path) return;
      const p = this.fieldPoint(e); if (!p) return;
      const w = this.path.waypoints[this.sel];
      if (this.drag.kind === 'move') { w.x = clamp(p.x); w.z = clamp(p.z); this.drag.moved = true; }
      else { w.h = Math.atan2(-(p.x - w.x), -(p.z - w.z)); w.autoH = false; }
      this.redraw();
    });
    const up = () => {
      if (!this.drag) return;
      if (this.drag.kind === 'move' && !this.drag.moved) this.undoStack.pop();
      this.drag = null; this.changed();
    };
    d.addEventListener('pointerup', up); d.addEventListener('pointercancel', up);
    d.addEventListener('contextmenu', e => { if (this.active) e.preventDefault(); });
    window.addEventListener('keydown', e => {
      if (!this.active || !this.path) return;
      const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === 'z' && !e.shiftKey) { e.preventDefault(); this.undo(); }
      else if ((e.ctrlKey || e.metaKey) && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); this.redo(); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && this.sel >= 0) { e.preventDefault(); this.deleteSelected(); }
      else if (e.key === '[' || e.key === ']') { this.rotateSelected(e.key === '[' ? 15 : -15); }
    });
  }

  deleteSelected() {
    if (this.sel < 0) return;
    this.snapshot(); this.path.waypoints.splice(this.sel, 1);
    this.sel = Math.min(this.sel, this.path.waypoints.length - 1); this.changed();
  }

  rotateSelected(deg) {
    if (this.sel < 0) return;
    this.snapshot();
    const w = this.path.waypoints[this.sel];
    w.h = wrapAngle((w.h ?? 0) + deg * Math.PI / 180); w.autoH = false; this.changed();
  }

  clearHeading() {
    if (this.sel <= 0 || this.sel >= this.path.waypoints.length - 1) return; // start/end always keep a heading
    this.snapshot(); this.path.waypoints[this.sel].h = null; this.changed();
  }

  redraw() {
    const g = this.group;
    while (g.children.length) { const c = g.children.pop(); c.geometry?.dispose?.(); }
    this.samples = null; this.issues = [];
    if (!this.path) return;
    const W = this.path.waypoints;
    const y = 0.4;
    if (W.length >= 2) {
      this.samples = samplePath(this.path);
      this.issues = checkPath(this.samples, this.world, this.robotSize);
      // path ribbon, red where the robot footprint would hit something
      let run = [], runBad = this.samples[0].blocked;
      const flush = bad => {
        if (run.length < 2) return;
        const geo = new THREE.BufferGeometry().setFromPoints(run.map(s => new THREE.Vector3(s.x, y, s.z)));
        g.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color: bad ? 0xff3030 : 0xd4ff1a, linewidth: 2, depthTest: false })));
        // thick ribbon (line width is 1px on most GPUs)
        const pts = run.map(s => new THREE.Vector3(s.x, y, s.z));
        const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0);
        const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(2, pts.length), 0.6, 6, false),
          new THREE.MeshBasicMaterial({ color: bad ? 0xff3030 : 0xd4ff1a, depthTest: false, transparent: true, opacity: 0.95 }));
        tube.renderOrder = 6; g.add(tube);
      };
      for (const s of this.samples) {
        if (s.blocked !== runBad) { run.push(s); flush(runBad); run = [s]; runBad = s.blocked; } else run.push(s);
      }
      flush(runBad);
      // footprint ghosts every ~24 in so the robot's swept area is visible
      const ghostMat = new THREE.LineBasicMaterial({ color: 0xffb27a, transparent: true, opacity: 0.35, depthTest: false });
      let next = 0;
      for (const s of this.samples) {
        if (s.d < next) continue; next = s.d + 24;
        const poly = boxPoly(s.x, s.z, this.robotSize, this.robotSize, s.h);
        g.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(poly.map(p => new THREE.Vector3(p[0], y, p[1]))), ghostMat));
      }
    }
    W.forEach((w, i) => {
      const isEnd = i === 0 || i === W.length - 1;
      const color = i === this.sel ? 0xffffff : i === 0 ? 0x34d17a : i === W.length - 1 ? 0xff4d4d : 0xd4ff1a;
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(isEnd ? 3.2 : 2.6, isEnd ? 3.2 : 2.6, 0.4, 24),
        new THREE.MeshBasicMaterial({ color, depthTest: false }));
      disc.position.set(w.x, y + 0.3, w.z); disc.renderOrder = 7; g.add(disc);
      const lbl = textSprite(i === 0 ? 'START' : i === W.length - 1 ? 'END' : String(i), { size: 3.2, bg: 'rgba(0,0,0,0.7)' });
      lbl.position.set(w.x + 5, 2, w.z - 5); g.add(lbl);
      if (w.h != null) {
        const len = i === this.sel ? 14 : 9;
        const hx = w.x - Math.sin(w.h) * len, hz = w.z - Math.cos(w.h) * len;
        g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(w.x, y + 0.5, w.z), new THREE.Vector3(hx, y + 0.5, hz)]),
          new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false })));
        if (i === this.sel) {
          const knob = new THREE.Mesh(new THREE.SphereGeometry(1.8, 12, 8), new THREE.MeshBasicMaterial({ color: 0xd4ff1a, depthTest: false }));
          knob.position.set(hx, y + 0.5, hz); knob.renderOrder = 8; g.add(knob);
        }
        if (isEnd) {
          const poly = boxPoly(w.x, w.z, this.robotSize, this.robotSize, w.h);
          g.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(poly.map(p => new THREE.Vector3(p[0], y, p[1]))),
            new THREE.LineBasicMaterial({ color: i === 0 ? 0x34d17a : 0xff4d4d, depthTest: false })));
        }
      }
    });
  }

  length() { return this.samples ? this.samples[this.samples.length - 1].d : 0; }
}
