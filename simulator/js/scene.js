// scene.js — renderer, lights, the common FTC field base and a small "field kit"
// that season files use to place their own elements. Units: inches. Origin: field centre.
// +x = right and +z = toward the audience, as seen from the audience.
import * as THREE from 'three';
import { World, boxPoly, FIELD_HALF } from './physics.js';

export const COLORS = {
  red: 0xe02424, blue: 0x1f5fe0, white: 0xf2f2f2, yellow: 0xffd21a,
  orange: 0xff7a1a, lime: 0xd4ff1a, tile: 0x6f7377, gray: 0x8a8f96,
};

export function createRenderer(container, settings) {
  const renderer = new THREE.WebGLRenderer({ antialias: settings.graphics !== 'low', preserveDrawingBuffer: false, alpha: false });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d0d0c);
  scene.fog = new THREE.Fog(0x0d0d0c, 420, 900);

  const hemi = new THREE.HemisphereLight(0xffffff, 0x2a2a2a, 1.1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(60, 220, 120);
  sun.castShadow = true;
  sun.shadow.camera.left = -110; sun.shadow.camera.right = 110;
  sun.shadow.camera.top = 110; sun.shadow.camera.bottom = -110;
  sun.shadow.camera.near = 50; sun.shadow.camera.far = 500;
  sun.shadow.bias = -0.0005;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xffd7b0, 0.35);
  fill.position.set(-120, 90, -80);
  scene.add(fill);

  // venue floor
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), new THREE.MeshStandardMaterial({ color: 0x1a1a19, roughness: 1 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.62; floor.receiveShadow = true;
  scene.add(floor);

  function applySettings(s) {
    const perf = s.performance;
    const pr = perf ? Math.min(1, window.devicePixelRatio) * 0.75
      : s.graphics === 'low' ? Math.min(1, window.devicePixelRatio)
      : s.graphics === 'medium' ? Math.min(1.5, window.devicePixelRatio) : Math.min(2, window.devicePixelRatio);
    renderer.setPixelRatio(pr);
    const shadows = s.shadows && !perf;
    sun.castShadow = shadows;
    renderer.shadowMap.enabled = shadows;
    const size = s.graphics === 'high' && !perf ? 2048 : 1024;
    if (sun.shadow.mapSize.x !== size) { sun.shadow.mapSize.set(size, size); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
    scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
  }

  function resize() {
    const w = container.clientWidth || window.innerWidth, h = container.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = w + 'px';
    renderer.domElement.style.height = h + 'px';
    return [w, h];
  }

  applySettings(settings);
  return { renderer, scene, applySettings, resize, sun };
}

/* ---------------- Text + texture helpers ---------------- */

export function textSprite(text, { size = 5, color = '#ffffff', bg = 'rgba(0,0,0,0.55)', font = '600 44px "Space Grotesk", system-ui, sans-serif' } = {}) {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + 28;
  c.width = w; c.height = 64;
  ctx.font = font;
  ctx.fillStyle = bg;
  const r = 14;
  ctx.beginPath(); ctx.roundRect(0, 0, w, 64, r); ctx.fill();
  ctx.fillStyle = color; ctx.textBaseline = 'middle';
  ctx.fillText(text, 14, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(size * w / 64, size, 1);
  s.renderOrder = 10;
  return s;
}

function tileTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#6c7074';
  ctx.fillRect(0, 0, 1024, 1024);
  // subtle foam speckle
  for (let i = 0; i < 9000; i++) {
    ctx.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${Math.random() * 0.05})`;
    ctx.fillRect(Math.random() * 1024, Math.random() * 1024, 2, 2);
  }
  // tile seams with interlocking tabs (6 x 6 tiles)
  ctx.strokeStyle = 'rgba(25,25,25,0.75)';
  ctx.lineWidth = 3;
  const t = 1024 / 6;
  for (let i = 1; i < 6; i++) {
    for (const vertical of [true, false]) {
      ctx.beginPath();
      for (let k = 0; k <= 48; k++) {
        const along = (k / 48) * 1024;
        const off = (k % 2 === 0 ? -1 : 1) * 4;
        const x = vertical ? i * t + off : along, y = vertical ? along : i * t + off;
        k === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/* ---------------- Field kit ---------------- */

export class FieldKit {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    scene.add(this.root);
    this.labels = new THREE.Group();
    this.root.add(this.labels);
    this.world = new World();
    this.zones = {};
    this.targets = [];
    this.mats = new Map();
  }

  mat(color, opts = {}) {
    const key = color + JSON.stringify(opts);
    if (!this.mats.has(key)) this.mats.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1, ...opts }));
    return this.mats.get(key);
  }

  // Common base: 6x6 tiles, 12 in walls, alliance areas.
  base({ left = 'red', right = 'blue', allianceArea = { w: 96, d: 54 }, allianceZ = 0 } = {}) {
    const H = FIELD_HALF;
    const tiles = new THREE.Mesh(new THREE.BoxGeometry(2 * H, 0.6, 2 * H),
      [this.mat(0x5f6366), this.mat(0x5f6366), new THREE.MeshStandardMaterial({ map: tileTexture(), roughness: 0.95 }),
        this.mat(0x5f6366), this.mat(0x5f6366), this.mat(0x5f6366)]);
    tiles.position.y = -0.3; tiles.receiveShadow = true;
    this.root.add(tiles);
    // walls: clear panels on an aluminium frame, ~12 in tall
    const wallMat = new THREE.MeshPhysicalMaterial({ color: 0xcfe6ff, transparent: true, opacity: 0.18, roughness: 0.1, metalness: 0, depthWrite: false });
    const railMat = this.mat(0xb9bec4, { metalness: 0.8, roughness: 0.35 });
    const T = 1.2;
    for (const [x, z, w, d] of [[0, -H - T / 2, 2 * H + 2 * T, T], [0, H + T / 2, 2 * H + 2 * T, T], [-H - T / 2, 0, T, 2 * H], [H + T / 2, 0, T, 2 * H]]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(w, 11, d), wallMat);
      panel.position.set(x, 5.5, z); this.root.add(panel);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 1, d + 0.6), railMat);
      rail.position.set(x, 11.5, z); rail.castShadow = true; this.root.add(rail);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 1, d + 0.6), railMat);
      foot.position.set(x, 0.2, z); this.root.add(foot);
    }
    // alliance areas outside the left/right walls
    const area = (side, color) => {
      const sx = side === 'left' ? -1 : 1;
      const cx = sx * (H + 4 + allianceArea.d / 2);
      const pts = boxPoly(cx, allianceZ, allianceArea.d, allianceArea.w);
      this.tape([...pts, pts[0]], COLORS[color], 2, -0.55);
      const fill = new THREE.Mesh(new THREE.PlaneGeometry(allianceArea.d, allianceArea.w),
        new THREE.MeshBasicMaterial({ color: COLORS[color], transparent: true, opacity: 0.12 }));
      fill.rotation.x = -Math.PI / 2; fill.position.set(cx, -0.58, allianceZ); this.root.add(fill);
      this.label(`${color.toUpperCase()} ALLIANCE AREA`, cx, 4, allianceZ, { size: 4 });
    };
    area('left', left); area('right', right);
    this.label('AUDIENCE', 0, 3, H + 22, { size: 5, bg: 'rgba(212,255,26,0.85)', color: '#000' });
  }

  // Flat tape polyline on the tiles.
  tape(points, color, width = 1, y = 0.03) {
    const mat = new THREE.MeshBasicMaterial({ color, polygonOffset: true, polygonOffsetFactor: -2 });
    for (let i = 0; i < points.length - 1; i++) {
      const [ax, az] = points[i], [bx, bz] = points[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1e-3) continue;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(len + width * 0.5, width), mat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = -Math.atan2(bz - az, bx - ax);
      m.position.set((ax + bx) / 2, y, (az + bz) / 2);
      m.receiveShadow = true;
      this.root.add(m);
    }
  }

  // A named zone (polygon in x/z). Drawn as a translucent fill; optional tape border.
  zone(id, pts, { color = COLORS.white, opacity = 0.16, border = true, borderWidth = 1, label = null } = {}) {
    this.zones[id] = pts;
    const shape = new THREE.Shape();
    // Shape lives in x/y; we map y = -z then rotate -90deg about x so it lands on the floor.
    pts.forEach(([x, z], i) => (i ? shape.lineTo(x, -z) : shape.moveTo(x, -z)));
    const m = new THREE.Mesh(new THREE.ShapeGeometry(shape),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.02;
    this.root.add(m);
    if (border) this.tape([...pts, pts[0]], color, borderWidth);
    if (label) {
      const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cz = pts.reduce((a, p) => a + p[1], 0) / pts.length;
      this.label(label, cx, 2.5, cz, { size: 2.6 });
    }
    return m;
  }

  box({ x = 0, y = 0, z = 0, w, h, d, rot = 0, color = COLORS.gray, collide = false, name = 'structure', mat = null, cast = true, opacity }) {
    const material = mat || (opacity != null ? new THREE.MeshStandardMaterial({ color, transparent: true, opacity, roughness: 0.5 }) : this.mat(color));
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    m.position.set(x, y + h / 2, z); m.rotation.y = rot;
    m.castShadow = cast; m.receiveShadow = true;
    this.root.add(m);
    if (collide) this.world.addPoly(boxPoly(x, z, w, d, rot), name);
    return m;
  }

  // Cylinder/pipe between two 3D points.
  pipe(a, b, r = 0.6, color = COLORS.gray, opts = {}) {
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
    const len = va.distanceTo(vb);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12), opts.mat || this.mat(color, { metalness: 0.6, roughness: 0.35 }));
    m.position.copy(va).add(vb).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize());
    m.castShadow = true;
    this.root.add(m);
    return m;
  }

  post(x, z, r, h, color = COLORS.gray, name = 'structure', collide = true) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 12), this.mat(color, { metalness: 0.6, roughness: 0.35 }));
    m.position.set(x, h / 2, z); m.castShadow = true;
    this.root.add(m);
    if (collide) this.world.addCircle(x, z, r, name);
    return m;
  }

  collidePoly(pts, name) { this.world.addPoly(pts, name); }

  label(text, x, y, z, opts) {
    const s = textSprite(text, opts);
    s.position.set(x, y, z);
    this.labels.add(s);
    return s;
  }

  // A flat panel with a visual AprilTag-style marker + its official ID number.
  tagPanel(id, x, y, z, rotY, size = 6) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#000'; ctx.fillRect(12, 12, 104, 104);
    ctx.fillStyle = '#fff'; ctx.fillRect(28, 28, 72, 72);
    ctx.fillStyle = '#000'; ctx.font = 'bold 40px Orbitron, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(id), 64, 66);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.rotation.y = rotY;
    this.root.add(m);
    return m;
  }

  target(t) { this.targets.push(t); return t; }

  setLabelsVisible(v) { this.labels.visible = v; }
}

/* ---------------- Game piece meshes ---------------- */

const pieceGeoCache = new Map();
export function pieceMesh(kind, color) {
  let geo;
  const key = kind;
  if (!pieceGeoCache.has(key)) {
    if (kind === 'hex') geo = new THREE.CylinderGeometry(1.5 / Math.cos(Math.PI / 6), 1.5 / Math.cos(Math.PI / 6), 0.5, 6);
    else if (kind === 'sample') geo = new THREE.BoxGeometry(1.5, 1.5, 3.5);
    else if (kind.startsWith('ball')) geo = new THREE.SphereGeometry(parseFloat(kind.slice(4)) / 2, 20, 14);
    pieceGeoCache.set(key, geo);
  }
  geo = pieceGeoCache.get(key);
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.55 }));
  m.castShadow = true;
  return m;
}
