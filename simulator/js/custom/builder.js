// custom/builder.js — the Custom Field Builder. Editing happens in the real Three.js view:
// click to select, drag to move (grid snap or free), drag the ring to rotate, drag the lime
// handles to resize, undo/redo, duplicate, delete, collision preview, and a property panel.
import * as THREE from 'three';
import { polyPoly, circlePoly } from '../physics.js';
import { LIBRARY, SHAPES, MATERIALS, BODIES, TRIGGER_ACTIONS, ZONE_ROLES, fromLibrary, normalizeObject, footprint, newId } from './objects.js';
import { SCENARIO_TYPES, loadTemplates, saveTemplate, deleteTemplate, MAX_OBJECTS } from './fields.js';
import { store } from '../storage.js';
import { el, esc, modal } from '../ui.js';

const rad = d => d * Math.PI / 180;
const LIME = 0xd4ff1a, RED = 0xff4d4d;

export class FieldBuilder {
  // ctl: { doc(), changed(), toast, setCamera(m), robot, world, layer, scene, rig, dom, view, panel, playScenario(), fieldTools(html) }
  constructor(ctl) {
    this.ctl = ctl;
    Object.assign(this, { scene: ctl.scene, rig: ctl.rig, dom: ctl.dom, view: ctl.view, layer: ctl.layer, world: ctl.world, robot: ctl.robot });
    this.active = false;
    this.sel = null;
    this.placing = null;
    this.drag = null;
    this.undoStack = []; this.redoStack = [];
    this.snap = store.get('buildSnap', 3);
    this.ray = new THREE.Raycaster();
    this.floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.handles = new THREE.Group(); this.handles.visible = false; this.scene.add(this.handles);
    const hm = new THREE.MeshBasicMaterial({ color: LIME, depthTest: false });
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 8, 64), new THREE.MeshBasicMaterial({ color: LIME, transparent: true, opacity: 0.8, depthTest: false }));
    this.ring.rotation.x = Math.PI / 2; this.ring.userData.handle = 'rot';
    this.knob = new THREE.Mesh(new THREE.SphereGeometry(1.6, 16, 10), hm); this.knob.userData.handle = 'rot';
    this.hx = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.6, 2.6), hm); this.hx.userData.handle = 'w';
    this.hz = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.6, 2.6), hm); this.hz.userData.handle = 'd';
    this.hh = new THREE.Mesh(new THREE.ConeGeometry(1.6, 3, 12), hm); this.hh.userData.handle = 'h';
    for (const m of [this.ring, this.knob, this.hx, this.hz, this.hh]) { m.renderOrder = 10; this.handles.add(m); }
    this.outline = new THREE.Box3Helper(new THREE.Box3(), LIME); this.outline.visible = false; this.scene.add(this.outline);
    this.footLine = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: LIME, depthTest: false }));
    this.footLine.renderOrder = 9; this.footLine.visible = false; this.scene.add(this.footLine);
    this.grid = new THREE.GridHelper(144, 24, 0x4b4f54, 0x3a3d40);
    this.grid.position.y = 0.06; this.grid.visible = false; this.scene.add(this.grid);
    this.bind();
  }

  get doc() { return this.ctl.doc(); }
  get objects() { return this.doc ? this.doc.objects : []; }
  obj(id) { return this.objects.find(o => o.id === id) || null; }

  setActive(on) {
    this.active = on;
    this.layer.editing = on;
    if (on) this.layer.reset();
    this.grid.visible = on && this.snap > 0;
    if (!on) { this.placing = null; this.drag = null; this.select(null, false); this.rig.lockFreeInput = false; }
  }

  /* ---------------- undo / redo ---------------- */

  snapshot() {
    this.undoStack.push(JSON.stringify(this.objects));
    if (this.undoStack.length > 80) this.undoStack.shift();
    this.redoStack = [];
  }
  restore(json) {
    const list = JSON.parse(json).map(normalizeObject);
    this.objects.splice(0, this.objects.length, ...list);
    this.layer.load(this.objects);
    if (this.sel && !this.obj(this.sel)) this.sel = null;
    this.select(this.sel, false);
    this.ctl.changed();
    this.renderPanel();
  }
  undo() { if (!this.undoStack.length) return this.ctl.toast('Nothing to undo.'); this.redoStack.push(JSON.stringify(this.objects)); this.restore(this.undoStack.pop()); }
  redo() { if (!this.redoStack.length) return this.ctl.toast('Nothing to redo.'); this.undoStack.push(JSON.stringify(this.objects)); this.restore(this.redoStack.pop()); }

  /* ---------------- object operations ---------------- */

  add(o, { place = true } = {}) {
    if (this.objects.length >= MAX_OBJECTS) { this.ctl.toast(`A field can hold up to ${MAX_OBJECTS} objects.`, 'warn'); return null; }
    this.snapshot();
    if (place) { const spot = this.freeSpot(o); o.x = spot[0]; o.z = spot[1]; } // start somewhere free; it then follows the pointer
    this.objects.push(o);
    this.layer.sync(o);
    this.select(o.id);
    if (place) { this.placing = o.id; this.ctl.toast(`Move the pointer and click on the field to place the ${o.name}. Esc cancels.`, 'ok', 3200); }
    this.ctl.changed();
    this.renderPanel();
    return o;
  }

  addKind(kind) { return this.add(fromLibrary(kind)); }

  // first spot (spiral from the centre) where the object does not overlap anything
  freeSpot(o) {
    for (let r = 0; r <= 60; r += 6) {
      const n = r === 0 ? 1 : Math.round(r);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r);
        if (!this.overlaps({ ...o, x, z }, o.id).length) return [x, z];
      }
    }
    return [0, 0];
  }

  remove(id = this.sel) {
    const o = this.obj(id); if (!o) return;
    this.snapshot();
    this.objects.splice(this.objects.indexOf(o), 1);
    this.layer.remove(id);
    if (this.placing === id) this.placing = null;
    this.select(null);
    this.ctl.changed();
    this.renderPanel();
    this.ctl.toast(`Deleted ${o.name}. Ctrl+Z to undo.`);
  }

  duplicate(id = this.sel) {
    const o = this.obj(id); if (!o) return;
    const c = normalizeObject({ ...JSON.parse(JSON.stringify(o)), id: newId(), name: (o.name + ' copy').slice(0, 40), x: o.x + 6, z: o.z + 6 });
    if (this.objects.length >= MAX_OBJECTS) return;
    this.snapshot();
    this.objects.push(c); this.layer.sync(c); this.select(c.id); this.ctl.changed(); this.renderPanel();
  }

  // apply a change to an object (keeps the same object reference)
  edit(id, patch, { snap = true, rebuild = true } = {}) {
    const o = this.obj(id); if (!o) return;
    if (snap) this.snapshot();
    const n = normalizeObject({ ...o, ...patch, goal: { ...o.goal, ...(patch.goal || {}) }, zone: { ...o.zone, ...(patch.zone || {}) }, mech: { ...o.mech, ...(patch.mech || {}) } });
    Object.assign(o, n);
    if (rebuild) this.layer.sync(o);
    else { const r = this.layer.get(o.id); if (r) { r.x = o.x; r.z = o.z; r.mesh.position.set(o.x, 0, o.z); r.mesh.rotation.y = rad(o.rot); } }
    this.updateSelection();
    this.ctl.changed();
  }

  /* ---------------- selection + preview ---------------- */

  select(id, render = true) {
    this.sel = id && this.obj(id) ? id : null;
    this.updateSelection();
    if (render) this.renderPanel();
  }

  overlaps(o, selfId) {
    const P = footprint(o, o.x, o.z, o.rot);
    const out = [];
    if (P.some(([x, z]) => Math.abs(x) > 72.01 || Math.abs(z) > 72.01)) out.push('outside the field walls');
    const solid = x => x.collide && !x.trigger && x.shape !== 'zone' && x.shape !== 'conveyor';
    if (solid(o)) {
      for (const b of this.objects) {
        if (b.id === selfId || !solid(b) || !b.visible) continue;
        if (polyPoly(P, footprint(b))) out.push(b.name);
      }
      for (const ob of this.world.obstacles) {
        if (ob.cid) continue;
        const hit = ob.kind === 'poly' ? polyPoly(P, ob.pts) : circlePoly(ob.x, ob.z, ob.r, P);
        if (hit) out.push(`official ${ob.name}`);
      }
      const rp = this.robot.poly();
      if (o.y < this.robot.height && polyPoly(P, rp)) out.push('the robot');
    }
    return [...new Set(out)];
  }

  updateSelection() {
    const o = this.sel && this.obj(this.sel);
    const r = o && this.layer.get(o.id);
    if (!o || !r) { this.handles.visible = false; this.outline.visible = false; this.footLine.visible = false; this.collisions = []; this.renderCollisions(); return; }
    r.mesh.updateMatrixWorld(true);
    this.outline.box.setFromObject(r.mesh); this.outline.visible = true;
    const P = footprint(o);
    this.footLine.geometry.dispose();
    this.footLine.geometry = new THREE.BufferGeometry().setFromPoints(P.map(([x, z]) => new THREE.Vector3(x, 0.25, z)));
    this.footLine.visible = true;
    this.collisions = this.overlaps(o, o.id);
    const col = this.collisions.length ? RED : LIME;
    this.outline.material.color.setHex(col); this.footLine.material.color.setHex(col);
    // handles in the object's local frame
    const R = Math.max(o.w, o.d) / 2 + 5;
    this.handles.position.set(o.x, 0.3, o.z);
    this.handles.rotation.set(0, rad(o.rot), 0);
    this.ring.scale.set(R, R, R);
    this.knob.position.set(0, 0, -R);
    this.hx.position.set(o.w / 2 + 2, 1.3, 0);
    this.hz.position.set(0, 1.3, o.d / 2 + 2);
    this.hh.position.set(0, o.y + o.h + 3, 0);
    this.hh.visible = this.rig.mode !== 'top';
    this.handles.visible = true;
    this.renderCollisions();
  }

  renderCollisions() {
    const box = this.ctl.panel.querySelector('.coll'); if (!box) return;
    box.innerHTML = this.collisions && this.collisions.length
      ? `<div class="warnbox">⚠ Overlaps: ${this.collisions.map(esc).join(', ')}. You can still place it here.</div>`
      : this.sel ? '<div class="okbox">✓ No overlaps.</div>' : '';
  }

  /* ---------------- pointer ---------------- */

  ndc(e) {
    const b = this.dom.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
  }
  floorPoint(e) {
    this.ray.setFromCamera(this.ndc(e), this.rig.camera);
    const p = new THREE.Vector3();
    return this.ray.ray.intersectPlane(this.floor, p) ? p : null;
  }
  pick(e) {
    // matrices are normally refreshed by the renderer; refresh them here so a pick right after an edit is exact
    this.handles.updateMatrixWorld(true); this.layer.group.updateMatrixWorld(true);
    this.ray.setFromCamera(this.ndc(e), this.rig.camera);
    if (this.handles.visible) {
      const h = this.ray.intersectObjects(this.handles.children.filter(m => m.visible), false)[0];
      if (h) return { handle: h.object.userData.handle };
    }
    const hits = this.ray.intersectObjects(this.layer.group.children, true);
    for (const h of hits) { let m = h.object; while (m && !m.userData.objId) m = m.parent; if (m && m.visible !== false) return { id: m.userData.objId }; }
    return null;
  }
  snapV(v, free) { const g = this.snap; return !g || free ? Math.round(v * 10) / 10 : Math.round(v / g) * g; }

  bind() {
    this.view.addEventListener('pointerdown', e => this.down(e), true);
    window.addEventListener('pointermove', e => this.move(e));
    window.addEventListener('pointerup', e => this.up(e));
    window.addEventListener('keydown', e => this.key(e), true);
  }

  down(e) {
    if (!this.active || e.target !== this.dom) return;
    if (this.placing) {
      const p = this.floorPoint(e), o = this.obj(this.placing);
      if (p && o) this.edit(o.id, { x: this.snapV(p.x, e.altKey), z: this.snapV(p.z, e.altKey) }, { snap: false, rebuild: false });
      this.placing = null; this.layer.rebuildColliders(); this.renderPanel();
      this.rig.lockFreeInput = true; this.drag = { kind: 'none' };
      return;
    }
    const hit = e.button === 0 ? this.pick(e) : null;
    if (!hit) {
      // empty space: in top view this deselects; in 3D the camera orbits (deselect on click without drag)
      this.downAt = { x: e.clientX, y: e.clientY };
      if (this.rig.mode === 'top') this.select(null);
      return;
    }
    this.rig.lockFreeInput = true;
    if (hit.id && hit.id !== this.sel) this.select(hit.id);
    const o = this.obj(this.sel); if (!o) return;
    const p = this.floorPoint(e);
    this.snapshot();
    this.drag = { kind: hit.handle || 'move', start: { ...o }, p0: p, y0: e.clientY, moved: false };
  }

  move(e) {
    if (!this.active) return;
    if (this.placing && !this.drag) {
      if (e.target !== this.dom) return;
      const p = this.floorPoint(e), o = this.obj(this.placing);
      if (p && o) this.edit(o.id, { x: this.snapV(p.x, e.altKey), z: this.snapV(p.z, e.altKey) }, { snap: false, rebuild: false });
      return;
    }
    const d = this.drag; if (!d || d.kind === 'none') return;
    const o = this.obj(this.sel); if (!o) return;
    const p = this.floorPoint(e);
    const s = d.start, free = e.altKey;
    d.moved = true;
    if (d.kind === 'move' && p && d.p0) {
      this.edit(o.id, { x: this.snapV(s.x + p.x - d.p0.x, free), z: this.snapV(s.z + p.z - d.p0.z, free) }, { snap: false, rebuild: false });
    } else if (d.kind === 'rot' && p) {
      // knob sits on local -z; facing the pointer gives the rotation
      let deg = Math.atan2(-(p.x - s.x), -(p.z - s.z)) * 180 / Math.PI;
      deg = free || !this.snap ? Math.round(deg) : Math.round(deg / 15) * 15;
      this.edit(o.id, { rot: deg }, { snap: false, rebuild: false });
    } else if ((d.kind === 'w' || d.kind === 'd') && p) {
      // resize with the opposite edge fixed
      const a = rad(s.rot), c = Math.cos(a), sn = Math.sin(a);
      const dx = p.x - s.x, dz = p.z - s.z;
      const local = d.kind === 'w' ? dx * c - dz * sn : dx * sn + dz * c;  // along local +x / +z
      const half0 = (d.kind === 'w' ? s.w : s.d) / 2;
      let size = this.snapV(Math.max(0.5, local - 2 + half0), free);
      size = Math.max(0.5, size);
      const shift = (size - 2 * half0) / 2;
      const ax = d.kind === 'w' ? [c, -sn] : [sn, c];
      this.edit(o.id, { [d.kind]: size, x: s.x + ax[0] * shift, z: s.z + ax[1] * shift }, { snap: false });
    } else if (d.kind === 'h') {
      const scale = Math.max(0.05, this.rig.camera.position.distanceTo(new THREE.Vector3(o.x, o.y, o.z)) / 600);
      const h = Math.max(0.1, (this.snap && !free) ? Math.round((s.h + (d.y0 - e.clientY) * scale) / 0.5) * 0.5 : s.h + (d.y0 - e.clientY) * scale);
      this.edit(o.id, { h }, { snap: false });
    }
  }

  up(e) {
    if (this.downAt && this.rig.mode !== 'top' && Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y) < 4 && this.active) this.select(null);
    this.downAt = null;
    const d = this.drag;
    this.drag = null;
    this.rig.lockFreeInput = false;
    if (!d || d.kind === 'none') return;
    if (!d.moved) this.undoStack.pop(); // a click, not an edit
    else { const o = this.obj(this.sel); if (o) this.layer.sync(o); this.updateSelection(); }
    this.renderPanel();
  }

  key(e) {
    if (!this.active || document.querySelector('.modal-back')) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const done = () => { e.preventDefault(); e.stopPropagation(); };
    if (ctrl && e.code === 'KeyZ') { done(); return e.shiftKey ? this.redo() : this.undo(); }
    if (ctrl && e.code === 'KeyY') { done(); return this.redo(); }
    if (e.code === 'Escape' && (this.placing || this.sel)) {
      done();
      if (this.placing) { const id = this.placing; this.placing = null; this.undoStack.length && this.restore(this.undoStack.pop()); this.ctl.toast('Placement cancelled.'); void id; }
      else this.select(null);
      return;
    }
    if (!this.sel) return;
    const o = this.obj(this.sel);
    if (e.code === 'Delete' || e.code === 'Backspace') { done(); return this.remove(); }
    if (ctrl && e.code === 'KeyD') { done(); return this.duplicate(); }
    const step = this.snap || 1;
    const nudge = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.code];
    if (nudge) { done(); this.edit(o.id, { x: o.x + nudge[0], z: o.z + nudge[1] }, { rebuild: true }); this.renderPanel(); return; }
    if (e.code === 'KeyQ' || e.code === 'KeyE') { done(); this.edit(o.id, { rot: o.rot + (e.code === 'KeyQ' ? 15 : -15) }); this.renderPanel(); }
  }

  /* ---------------- panel ---------------- */

  openLibrary() {
    const tpl = loadTemplates();
    const card = (kind, label, color) => `<button class="lib-item" data-k="${esc(kind)}"><span class="sw" style="background:${esc(color)}"></span>${esc(label)}</button>`;
    const body = el(`<div class="library">
      ${LIBRARY.map(g => `<h3>${esc(g.group)}</h3><div class="lib-grid">${g.items.map(i => card(i.kind, i.label, i.p.color || '#888')).join('')}</div>`).join('')}
      <h3>My objects</h3>
      ${tpl.length ? `<div class="lib-grid">${tpl.map(t => `<div class="lib-tpl">${card('tpl:' + t.id, t.name, t.color)}<button class="ghost" data-del="${esc(t.id)}" title="Delete this saved object">✕</button></div>`).join('')}</div>`
        : '<p class="small">Select an object and press <b>Save to my objects</b> to reuse it in any field and season.</p>'}
    </div>`);
    const m = modal('Add a custom element', body, { wide: true });
    body.querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
      m.close();
      const k = b.dataset.k;
      if (k.startsWith('tpl:')) { const t = tpl.find(x => x.id === k.slice(4)); if (t) this.add(normalizeObject({ ...JSON.parse(JSON.stringify(t)), id: newId() })); }
      else this.addKind(k);
    });
    body.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { if (confirm('Delete this saved object from "My objects"?')) { deleteTemplate(b.dataset.del); m.close(); this.openLibrary(); } });
  }

  renderPanel() {
    if (!this.active) return;
    const panel = this.ctl.panel, doc = this.doc;
    const o = this.sel && this.obj(this.sel);
    const sc = doc.scenario;
    panel.innerHTML = `<h2>Field builder</h2>
      ${this.ctl.fieldTools()}
      <div class="row wrap">
        <button class="primary" data-b="lib">+ ADD CUSTOM ELEMENT</button><button data-b="goal">+ ADD GOAL</button>
      </div>
      <div class="row wrap">
        <button data-b="undo" title="Undo (Ctrl+Z)">↶ Undo</button><button data-b="redo" title="Redo (Ctrl+Y)">↷ Redo</button>
        <button data-b="dup" ${o ? '' : 'disabled'} title="Duplicate (Ctrl+D)">Duplicate</button><button data-b="del" class="danger" ${o ? '' : 'disabled'} title="Delete (Del)">Delete</button>
      </div>
      <div class="row wrap">
        <label class="inline">Snap <select data-b="snap">${[0, 1, 3, 6, 12].map(g => `<option value="${g}" ${g === this.snap ? 'selected' : ''}>${g ? g + ' in grid' : 'Free placement'}</option>`).join('')}</select></label>
        <button data-b="top">Top-down</button><button data-b="persp">3D orbit</button><button data-b="zin" title="Zoom in">＋</button><button data-b="zout" title="Zoom out">−</button>
      </div>
      <p class="hint">Click an object to select it. Drag it to move (hold <b>Alt</b> for free placement). Drag the ring knob to rotate, the lime cubes to resize, the cone (3D view) to change height. Arrows nudge, Q/E rotate 15°, Del deletes. In 3D orbit, drag empty space to turn the camera and scroll to zoom.</p>
      <div class="coll"></div>
      ${o ? this.propsHTML(o) : '<p class="small">No object selected.</p>'}
      <h3>Objects (${this.objects.length})</h3>
      <ol class="objlist">${this.objects.map(x => `<li data-id="${esc(x.id)}" class="${x.id === this.sel ? 'sel' : ''}">${esc(x.name)} <small>${esc(SHAPES[x.shape])}${x.visible ? '' : ' · hidden'}</small></li>`).join('') || '<li class="small">Empty — press + ADD CUSTOM ELEMENT.</li>'}</ol>
      <h3>Scenario / challenge</h3>
      <label>Type <select data-s="type">${Object.entries(SCENARIO_TYPES).map(([k, v]) => `<option value="${k}" ${sc.type === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
      <div class="grid3"><label>Time limit <small>(s)</small><input type="number" data-s="timeLimit" value="${sc.timeLimit}" min="10" max="600"></label>
        <label>Target <small>(pts)</small><input type="number" data-s="target" value="${sc.target}" min="1" max="5000"></label></div>
      <p class="small">Robot start: ${sc.start ? `x ${sc.start.x.toFixed(0)}, z ${sc.start.z.toFixed(0)}, ${Math.round(sc.start.h * 180 / Math.PI)}°` : 'first start position in the list (a Starting zone, or the season\'s)'}.</p>
      <div class="row wrap"><button data-b="start">Set start to the robot's spot</button><button data-b="nostart" ${sc.start ? '' : 'disabled'}>Clear</button></div>
      <label>Notes <textarea data-s="notes" maxlength="400" rows="2">${esc(sc.notes)}</textarea></label>
      <button class="primary big" data-b="play">▶ Play this scenario</button>`;
    const q = s => panel.querySelector(`[data-b="${s}"]`);
    this.ctl.bindFieldTools(panel);
    q('lib').onclick = () => this.openLibrary();
    q('goal').onclick = () => this.addKind('goal');
    q('undo').onclick = () => this.undo(); q('redo').onclick = () => this.redo();
    q('dup').onclick = () => this.duplicate(); q('del').onclick = () => this.remove();
    q('snap').onchange = () => { this.snap = +q('snap').value; store.set('buildSnap', this.snap); this.grid.visible = this.snap > 0; };
    q('top').onclick = () => { this.ctl.setCamera('top'); this.updateSelection(); };
    q('persp').onclick = () => { this.ctl.setCamera('free'); this.updateSelection(); };
    const zoom = f => { if (this.rig.mode === 'top') { this.rig.topZoom = Math.min(4, Math.max(0.6, this.rig.topZoom * f)); this.rig.updateOrtho(); } else if (this.rig.mode === 'free') this.rig.free.dist = Math.min(900, Math.max(20, this.rig.free.dist / f)); };
    q('zin').onclick = () => zoom(1.25); q('zout').onclick = () => zoom(0.8);
    q('start').onclick = () => { sc.start = { x: +this.robot.x.toFixed(1), z: +this.robot.z.toFixed(1), h: +this.robot.h.toFixed(3) }; this.ctl.changed(); this.renderPanel(); };
    q('nostart').onclick = () => { sc.start = null; this.ctl.changed(); this.renderPanel(); };
    q('play').onclick = () => this.ctl.playScenario();
    panel.querySelectorAll('[data-s]').forEach(i => i.onchange = () => {
      const k = i.dataset.s; sc[k] = i.type === 'number' ? Number(i.value) : i.value;
      Object.assign(sc, this.ctl.normalizeScenario(sc)); this.ctl.changed(); this.renderPanel();
    });
    panel.querySelectorAll('.objlist li[data-id]').forEach(li => li.onclick = () => this.select(li.dataset.id));
    if (o) this.bindProps(panel, o);
    this.renderCollisions();
  }

  propsHTML(o) {
    const n = (label, k, v, attrs = '') => `<label>${label}<input type="number" step="any" data-o="${k}" value="${v}" ${attrs}></label>`;
    const sel = (label, k, v, opts) => `<label>${label}<select data-o="${k}">${Object.entries(opts).map(([a, b]) => `<option value="${a}" ${a === String(v) ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></label>`;
    const chk = (label, k, v) => `<label class="chk"><input type="checkbox" data-o="${k}" ${v ? 'checked' : ''}> ${label}</label>`;
    const isGoal = o.shape === 'goal' || o.shape === 'basket', isZone = o.shape === 'zone', isMech = ['gate', 'spinner', 'conveyor'].includes(o.shape);
    const names = this.objects.filter(x => x.id !== o.id).map(x => x.name);
    return `<fieldset class="props"><legend>Selected: ${esc(o.name)}</legend>
      <label>Name <input data-o="name" value="${esc(o.name)}" maxlength="40"></label>
      <div class="grid3">${sel('Type', 'shape', o.shape, SHAPES)}<label>Colour <input type="color" data-o="color" value="${o.color}"></label>${sel('Material', 'material', o.material, MATERIALS)}</div>
      <div class="grid3">${n('Width (L/R) in', 'w', o.w)}${n('Depth in', 'd', o.d)}${n('Height in', 'h', o.h)}</div>
      <div class="grid3">${n('X in', 'x', o.x)}${n('Y (raised) in', 'y', o.y)}${n('Z in', 'z', o.z)}</div>
      <div class="grid3">${n('Rotation °', 'rot', o.rot)}${chk('Visible', 'visible', o.visible)}${chk('Collision', 'collide', o.collide)}</div>
      <h4>Physics &amp; interaction</h4>
      <div class="grid3">${sel('Body', 'body', o.body, BODIES)}${n('Mass lb', 'mass', o.mass)}${chk('Robot can pick it up', 'pickup', o.pickup)}</div>
      <div class="grid3">${chk('Scoring object', 'scoring', o.scoring)}${n('Points', 'points', o.points)}<label>Tag <input data-o="tag" value="${esc(o.tag)}" maxlength="24"></label></div>
      ${isGoal ? `<h4>Goal</h4>
      <div class="grid3">${chk('Goal enabled', 'goal.enabled', o.goal.enabled)}<label>Accepts tag <input data-o="goal.accepts" value="${esc(o.goal.accepts)}" maxlength="24"></label>${n('Goal points', 'goal.points', o.goal.points)}</div>
      <div class="grid3">${sel('Scoring', 'goal.mode', o.goal.mode, { each: 'Points for every object', complete: 'Bonus when complete' })}${n('Objects required', 'goal.required', o.goal.required, 'min="1" step="1"')}${chk('Must reach the rim height', 'goal.needReach', o.goal.needReach)}</div>
      <p class="small">An object scores when the robot releases it while facing the goal (raised goals need the lift/arm to reach the rim). Scoring objects pushed into a floor goal also count.</p>` : ''}
      ${isZone ? `<h4>Zone</h4>
      <div class="grid3">${sel('Role', 'zone.role', o.zone.role, ZONE_ROLES)}${n('Zone points', 'zone.points', o.zone.points)}${sel('Alliance', 'zone.alliance', o.zone.alliance, { any: 'Any', red: 'Red', blue: 'Blue' })}</div>
      <label>Accepts tag <input data-o="zone.accepts" value="${esc(o.zone.accepts)}" maxlength="24"></label>
      <p class="small">Scoring zones count objects inside at the end of a period; parking zones give points if at least half the robot is inside.</p>` : ''}
      <h4>Trigger</h4>
      ${chk('Trigger zone (fires when the robot drives in)', 'trigger', o.trigger)}
      ${o.trigger ? `<div class="grid3">${sel('Action', 'triggerAction', o.triggerAction, TRIGGER_ACTIONS)}${n('Points', 'triggerPoints', o.triggerPoints)}${chk('Only once', 'triggerOnce', o.triggerOnce)}</div>
      ${o.triggerAction === 'toggle' ? `<label>Target object <select data-o="triggerTarget"><option value="">—</option>${names.map(x => `<option ${x === o.triggerTarget ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>` : ''}
      ${o.triggerAction === 'checkpoint' ? n('Order', 'triggerOrder', o.triggerOrder, 'min="1" step="1"') : ''}
      ${o.triggerAction === 'message' ? `<label>Message <input data-o="message" value="${esc(o.message)}" maxlength="120"></label>` : ''}` : ''}
      ${isMech ? `<h4>Mechanism</h4><div class="grid3">${o.shape !== 'gate' ? n(o.shape === 'spinner' ? 'Speed °/s' : 'Speed in/s', 'mech.speed', o.mech.speed) : ''}${o.shape === 'gate' ? chk('Starts open', 'mech.open', o.mech.open) : ''}</div>
      <p class="small">${o.shape === 'gate' ? 'Opens/closes with Interact (A / X key) within 16 in, or from a Toggle trigger.' : o.shape === 'spinner' ? 'The bar turns all the time and pushes the robot.' : 'Moves the robot and loose objects toward the arrows.'}</p>` : ''}
      <div class="row wrap"><button data-b="tpl">Save to my objects</button></div>
    </fieldset>`;
  }

  bindProps(panel, o) {
    panel.querySelectorAll('[data-o]').forEach(inp => inp.addEventListener('change', () => {
      const path = inp.dataset.o.split('.');
      const v = inp.type === 'checkbox' ? inp.checked : inp.type === 'number' ? Number(inp.value) : inp.value;
      const patch = path.length === 2 ? { [path[0]]: { [path[1]]: v } } : { [path[0]]: v };
      this.edit(o.id, patch);
      this.renderPanel();
    }));
    panel.querySelector('[data-b="tpl"]').onclick = () => { const t = saveTemplate(o); this.ctl.toast(t ? `Saved "${o.name}" to My objects (all seasons).` : 'Could not save (storage full or blocked).', t ? 'ok' : 'bad'); };
  }
}
